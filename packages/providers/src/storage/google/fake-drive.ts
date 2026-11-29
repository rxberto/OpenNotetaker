import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DRIVE_API } from "./drive";

/**
 * In-process stand-in for the slice of the Drive v3 API that DriveClient uses: queries by
 * parent / appProperties / trashed, folder creation, resumable uploads (chunked), downloads,
 * patch and trash. Used by the unit tests (memory) and by fixtures mode in dev/e2e, where it
 * persists to a directory so the e2e can inspect what was "uploaded".
 */
interface FakeFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties: Record<string, string>;
  trashed: boolean;
  createdTime: string;
  size: number;
}

interface Session {
  fileId: string | null;
  meta: Partial<FakeFile>;
  chunks: Buffer[];
  received: number;
}

export class FakeDrive {
  files = new Map<string, FakeFile>();
  blobs = new Map<string, Buffer>();
  private sessions = new Map<string, Session>();
  /** Requests seen (method + path), for assertions. */
  calls: string[] = [];
  /** Fail the next N requests with this status (e.g. 503 to test retries). */
  failNext: { status: number; count: number } | null = null;

  constructor(
    readonly token = "fake-access-token",
    private readonly dir?: string,
  ) {
    if (dir) this.load();
  }

  private load() {
    const index = path.join(this.dir as string, "index.json");
    if (!existsSync(index)) return;
    for (const f of JSON.parse(readFileSync(index, "utf8")) as FakeFile[]) {
      this.files.set(f.id, f);
      const blob = path.join(this.dir as string, "blobs", f.id);
      if (existsSync(blob)) this.blobs.set(f.id, readFileSync(blob));
    }
  }

  private save(changedBlob?: string) {
    if (!this.dir) return;
    mkdirSync(path.join(this.dir, "blobs"), { recursive: true });
    writeFileSync(path.join(this.dir, "index.json"), JSON.stringify([...this.files.values()]));
    if (changedBlob) {
      writeFileSync(
        path.join(this.dir, "blobs", changedBlob),
        this.blobs.get(changedBlob) ?? Buffer.alloc(0),
      );
    }
  }

  /** Path of a file from the root, e.g. "OpenNotetaker/2026-11-29 – Demo/notas.md". */
  pathOf(id: string): string {
    const parts: string[] = [];
    let cur = this.files.get(id);
    while (cur) {
      parts.unshift(cur.name);
      cur = cur.parents[0] ? this.files.get(cur.parents[0]) : undefined;
    }
    return parts.join("/");
  }

  live() {
    return [...this.files.values()].filter((f) => !f.trashed);
  }

  private matches(f: FakeFile, query: string): boolean {
    const clauses: ((f: FakeFile) => boolean)[] = [];
    const unq = (s: string) => s.replace(/\\(.)/g, "$1");
    const str = "'((?:[^'\\\\]|\\\\.)*)'";
    let rest = query;
    rest = rest.replace(
      new RegExp(`appProperties has \\{ key=${str} and value=${str} \\}`, "g"),
      (_, k, v) => {
        clauses.push((x) => x.appProperties[unq(k)] === unq(v));
        return "";
      },
    );
    rest = rest.replace(new RegExp(`${str} in parents`, "g"), (_, p) => {
      clauses.push((x) => x.parents.includes(unq(p)));
      return "";
    });
    rest = rest.replace(new RegExp(`name = ${str}`, "g"), (_, n) => {
      clauses.push((x) => x.name === unq(n));
      return "";
    });
    rest = rest.replace(/trashed = (true|false)/g, (_, t) => {
      clauses.push((x) => x.trashed === (t === "true"));
      return "";
    });
    if (rest.replace(/\band\b/g, "").trim())
      throw new Error(`FakeDrive: unsupported query ${query}`);
    return clauses.every((c) => c(f));
  }

  private json(body: unknown, status = 200, headers: Record<string, string> = {}) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...headers },
    });
  }

  private view(f: FakeFile) {
    return {
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      createdTime: f.createdTime,
      size: String(f.size),
      appProperties: f.appProperties,
    };
  }

  private apply(f: FakeFile, meta: Partial<FakeFile>) {
    if (meta.name !== undefined) f.name = meta.name;
    if (meta.mimeType !== undefined) f.mimeType = meta.mimeType;
    if (meta.trashed !== undefined) f.trashed = meta.trashed;
    if (meta.appProperties) f.appProperties = { ...f.appProperties, ...meta.appProperties };
  }

  private create(meta: Partial<FakeFile>): FakeFile {
    const f: FakeFile = {
      id: randomUUID().replace(/-/g, ""),
      name: meta.name ?? "Untitled",
      mimeType: meta.mimeType ?? "application/octet-stream",
      parents: meta.parents ?? [],
      appProperties: meta.appProperties ?? {},
      trashed: false,
      createdTime: new Date().toISOString(),
      size: 0,
    };
    this.files.set(f.id, f);
    return f;
  }

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : (input as Request).url);
    const method = (init?.method ?? "GET").toUpperCase();
    this.calls.push(`${method} ${url.pathname}`);
    if (url.origin !== DRIVE_API) throw new Error(`FakeDrive: unexpected host ${url.origin}`);
    const headers = new Headers(init?.headers);
    if (headers.get("authorization") !== `Bearer ${this.token}`) {
      return this.json({ error: { code: 401 } }, 401);
    }
    if (this.failNext && this.failNext.count > 0) {
      this.failNext.count--;
      return this.json({ error: { code: this.failNext.status } }, this.failNext.status);
    }
    const body = init?.body;
    const bodyText = () => (typeof body === "string" ? body : "");

    // Resumable upload: session PUTs.
    const uploadId = url.searchParams.get("upload_id");
    if (uploadId && method === "PUT") {
      const s = this.sessions.get(uploadId);
      if (!s) return this.json({ error: { code: 404 } }, 404);
      const chunk = Buffer.from(body as Uint8Array);
      const range = headers.get("content-range") ?? "";
      const m = /^bytes (?:(\d+)-(\d+)|\*)\/(\d+|\*)$/.exec(range);
      if (!m) return this.json({ error: { code: 400 } }, 400);
      if (m[1] !== undefined && Number(m[1]) !== s.received) return this.json({}, 400);
      s.chunks.push(chunk);
      s.received += chunk.length;
      if (m[3] === "*" || s.received < Number(m[3])) {
        return new Response(null, { status: 308, headers: { range: `bytes=0-${s.received - 1}` } });
      }
      this.sessions.delete(uploadId);
      const f = s.fileId ? (this.files.get(s.fileId) as FakeFile) : this.create(s.meta);
      if (s.fileId) this.apply(f, s.meta);
      const data = Buffer.concat(s.chunks);
      this.blobs.set(f.id, data);
      f.size = data.length;
      this.save(f.id);
      return this.json(this.view(f), s.fileId ? 200 : 201);
    }

    // Resumable upload: session start (create or update content).
    if (url.pathname.startsWith("/upload/drive/v3/files")) {
      if (url.searchParams.get("uploadType") !== "resumable") return this.json({}, 400);
      const fileId = url.pathname.split("/")[5] ?? null;
      if (fileId && !this.files.has(fileId)) return this.json({ error: { code: 404 } }, 404);
      const id = randomUUID();
      this.sessions.set(id, {
        fileId,
        meta: JSON.parse(bodyText() || "{}"),
        chunks: [],
        received: 0,
      });
      return new Response(null, {
        status: 200,
        headers: {
          location: `${DRIVE_API}/upload/drive/v3/files?uploadType=resumable&upload_id=${id}`,
        },
      });
    }

    if (url.pathname === "/drive/v3/files" && method === "GET") {
      const query = url.searchParams.get("q") ?? "";
      const files = [...this.files.values()].filter((f) => this.matches(f, query));
      return this.json({ files: files.map((f) => this.view(f)) });
    }
    if (url.pathname === "/drive/v3/files" && method === "POST") {
      const f = this.create(JSON.parse(bodyText()));
      this.save();
      return this.json(this.view(f));
    }
    const fileId = /^\/drive\/v3\/files\/([^/]+)$/.exec(url.pathname)?.[1];
    const f = fileId ? this.files.get(fileId) : undefined;
    if (!f) return this.json({ error: { code: 404 } }, 404);
    if (method === "GET" && url.searchParams.get("alt") === "media") {
      return new Response(new Uint8Array(this.blobs.get(f.id) ?? Buffer.alloc(0)));
    }
    if (method === "PATCH") {
      this.apply(f, JSON.parse(bodyText()));
      this.save();
      return this.json(this.view(f));
    }
    return this.json({ error: { code: 405 } }, 405);
  };
}
