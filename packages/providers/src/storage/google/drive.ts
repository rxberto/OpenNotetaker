import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { z } from "zod";
import type { StorageProvider } from "../../types";

/**
 * Minimal Google Drive v3 client over fetch (no SDK): just what the archive and backups need.
 * With the `drive.file` scope every query only ever sees files this app created.
 *
 * Idempotency: each file and folder carries an `appProperties.ontKey`. Writing the same key
 * again updates that file in place (or skips it when the content hash matches), so retries
 * never duplicate anything in the user's Drive.
 */
export const DRIVE_API = "https://www.googleapis.com";
const FOLDER_MIME = "application/vnd.google-apps.folder";
/** Resumable upload chunk: a multiple of 256 KiB, so memory stays bounded for long recordings. */
export const DRIVE_CHUNK = 8 * 1024 * 1024;

type Fetch = typeof fetch;

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "DriveError";
  }
  /** 401 → the access token was rejected; 429/5xx → try again later. */
  get retryable() {
    return this.status === 429 || this.status >= 500 || this.status === 0;
  }
}

const DriveFile = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string().optional(),
  createdTime: z.string().optional(),
  size: z.string().optional(),
  appProperties: z.record(z.string(), z.string()).optional(),
});
export type DriveFile = z.infer<typeof DriveFile>;
const FIELDS = "id,name,mimeType,createdTime,size,appProperties";

/** Drive query string literal: backslash and single quote are escaped. */
export const q = (v: string) => `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** Drive forbids nothing in names, but "/" reads badly in folder paths and control chars break UIs. */
export function safeDriveName(name: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters on purpose
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[/\\]/g, "-");
  return clean.trim().slice(0, 120) || "Sin título";
}

export interface DriveClientOptions {
  /** Returns a valid access token (refreshing it when needed). */
  getAccessToken: () => Promise<string>;
  fetch?: Fetch;
}

export interface UpsertResult {
  id: string;
  action: "created" | "updated" | "unchanged";
}

export class DriveClient {
  private readonly fetchImpl: Fetch;

  constructor(private readonly opts: DriveClientOptions) {
    this.fetchImpl = opts.fetch ?? fetch;
  }

  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await this.opts.getAccessToken();
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        ...init,
        headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
        redirect: "error",
        signal: init.signal ?? AbortSignal.timeout(60_000),
      });
    } catch (err) {
      throw new DriveError(`Drive request failed: ${(err as Error).name}`, 0);
    }
    // 308 = "resume incomplete" during resumable uploads; anything else non-2xx is an error.
    if (!res.ok && res.status !== 308) {
      await res.body?.cancel().catch(() => {});
      throw new DriveError(`Drive API error (${res.status})`, res.status);
    }
    return res;
  }

  async list(query: string): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const url = new URL(`${DRIVE_API}/drive/v3/files`);
      url.search = new URLSearchParams({
        q: query,
        spaces: "drive",
        pageSize: "100",
        fields: `nextPageToken,files(${FIELDS})`,
        ...(pageToken ? { pageToken } : {}),
      }).toString();
      const body = z
        .object({ files: z.array(DriveFile), nextPageToken: z.string().optional() })
        .parse(await (await this.request(url.toString())).json());
      out.push(...body.files);
      pageToken = body.nextPageToken;
    } while (pageToken);
    return out;
  }

  async findByKey(key: string, parentId?: string): Promise<DriveFile | null> {
    const clauses = [
      `appProperties has { key='ontKey' and value=${q(key)} }`,
      "trashed = false",
      ...(parentId ? [`${q(parentId)} in parents`] : []),
    ];
    const [first] = await this.list(clauses.join(" and "));
    return first ?? null;
  }

  /** Children of a folder created by this app (newest first is not guaranteed: sort yourself). */
  listChildren(parentId: string): Promise<DriveFile[]> {
    return this.list(`${q(parentId)} in parents and trashed = false`);
  }

  /** Finds the folder by key (renaming it if the title changed) or creates it. */
  async ensureFolder(name: string, key: string, parentId?: string): Promise<string> {
    const safe = safeDriveName(name);
    const existing = await this.findByKey(key, parentId);
    if (existing) {
      if (existing.name !== safe) await this.patch(existing.id, { name: safe });
      return existing.id;
    }
    const res = await this.request(`${DRIVE_API}/drive/v3/files?fields=${FIELDS}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: safe,
        mimeType: FOLDER_MIME,
        ...(parentId ? { parents: [parentId] } : {}),
        appProperties: { ontKey: key },
      }),
    });
    return DriveFile.parse(await res.json()).id;
  }

  /**
   * Creates or updates the file identified by `key` inside `parentId`. When `sha256` matches the
   * stored one the upload is skipped entirely (retries cost nothing). With `replace`, changed
   * content goes into a NEW file and the old one is moved to the trash, so Drive's version history
   * of the file never keeps the previous content (e.g. a stretch removed from a recording).
   */
  async upsertFile(p: {
    /** Changed content: trash the old file and create a new one instead of a new revision. */
    replace?: boolean;
    name: string;
    key: string;
    parentId: string;
    mime: string;
    data: Buffer | Readable;
    size: number;
    sha256?: string;
    appProperties?: Record<string, string>;
  }): Promise<UpsertResult> {
    const existing = await this.findByKey(p.key, p.parentId);
    if (existing && p.sha256 && existing.appProperties?.ontSha === p.sha256) {
      if (!Buffer.isBuffer(p.data)) p.data.destroy();
      return { id: existing.id, action: "unchanged" };
    }
    if (existing && p.replace) {
      await this.trash(existing.id);
      const created = await this.upsertFile({ ...p, replace: false });
      return { id: created.id, action: "updated" };
    }
    const metadata = {
      name: safeDriveName(p.name),
      mimeType: p.mime,
      appProperties: {
        ...p.appProperties,
        ontKey: p.key,
        ...(p.sha256 ? { ontSha: p.sha256 } : {}),
      },
      ...(existing ? {} : { parents: [p.parentId] }),
    };
    const init = await this.request(
      existing
        ? `${DRIVE_API}/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=resumable&fields=${FIELDS}`
        : `${DRIVE_API}/upload/drive/v3/files?uploadType=resumable&fields=${FIELDS}`,
      {
        method: existing ? "PATCH" : "POST",
        headers: {
          "content-type": "application/json; charset=UTF-8",
          "x-upload-content-type": p.mime,
          "x-upload-content-length": String(p.size),
        },
        body: JSON.stringify(metadata),
      },
    );
    const session = init.headers.get("location");
    // The session URI receives the file bytes: it must stay on Google's upload host.
    if (!session || new URL(session).origin !== DRIVE_API) {
      throw new DriveError("Drive returned an unexpected upload location", 502);
    }
    const file = await this.uploadChunks(session, p.data, p.size);
    return { id: file.id, action: existing ? "updated" : "created" };
  }

  private async uploadChunks(session: string, data: Buffer | Readable, size: number) {
    const source = Buffer.isBuffer(data) ? Readable.from([data]) : data;
    let offset = 0;
    let pending = Buffer.alloc(0);
    const send = async (chunk: Buffer, last: boolean) => {
      const end = offset + chunk.length - 1;
      const range =
        chunk.length === 0 ? `bytes */${size}` : `bytes ${offset}-${end}/${last ? size : "*"}`;
      const res = await this.request(session, {
        method: "PUT",
        headers: { "content-range": range },
        body: new Uint8Array(chunk),
      });
      offset += chunk.length;
      if (last) {
        if (res.status === 308) throw new DriveError("Drive upload incomplete", 502);
        return DriveFile.parse(await res.json());
      }
      await res.body?.cancel().catch(() => {});
      return null;
    };
    for await (const part of source) {
      pending = Buffer.concat([pending, Buffer.from(part as Buffer)]);
      while (pending.length >= DRIVE_CHUNK && offset + DRIVE_CHUNK < size) {
        await send(pending.subarray(0, DRIVE_CHUNK), false);
        pending = pending.subarray(DRIVE_CHUNK);
      }
    }
    if (offset + pending.length !== size) {
      throw new DriveError("Upload size does not match the declared size", 400);
    }
    const file = await send(pending, true);
    if (!file) throw new DriveError("Drive upload incomplete", 502);
    return file;
  }

  async download(id: string): Promise<Readable> {
    const res = await this.request(
      `${DRIVE_API}/drive/v3/files/${encodeURIComponent(id)}?alt=media`,
      { signal: AbortSignal.timeout(10 * 60_000) },
    );
    if (!res.body) throw new DriveError("Empty Drive download", 502);
    return Readable.fromWeb(res.body as import("node:stream/web").ReadableStream);
  }

  async patch(id: string, body: Record<string, unknown>) {
    const res = await this.request(
      `${DRIVE_API}/drive/v3/files/${encodeURIComponent(id)}?fields=${FIELDS}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return DriveFile.parse(await res.json());
  }

  /**
   * Moves the file or folder created with `key` to the trash (a folder takes its files with it).
   * Returns false when there is nothing to trash.
   */
  async trashByKey(key: string): Promise<boolean> {
    const found = await this.findByKey(key);
    if (!found) return false;
    await this.trash(found.id);
    return true;
  }

  /** Moves a file to the Drive trash (the user can still restore it for 30 days). Never purges. */
  async trash(id: string) {
    await this.patch(id, { trashed: true });
  }
}

/** Stable, short appProperties key for a storage path (Drive caps key+value at 124 bytes). */
export const pathKey = (path: string) =>
  `p:${createHash("sha256").update(path).digest("base64url").slice(0, 32)}`;

/**
 * StorageProvider on top of Drive: `put("A/B/file.ext")` creates/reuses the folders A and A/B
 * and upserts the file (same path → same file). `delete` moves to the trash, never purges.
 */
export class DriveStorageProvider implements StorageProvider {
  readonly id = "drive" as const;

  constructor(readonly client: DriveClient) {}

  async folderFor(dir: string[]): Promise<string> {
    let parent: string | undefined;
    for (let i = 0; i < dir.length; i++) {
      parent = await this.client.ensureFolder(
        dir[i] as string,
        pathKey(dir.slice(0, i + 1).join("/")),
        parent,
      );
    }
    if (!parent) throw new Error("A Drive path needs at least one folder");
    return parent;
  }

  async put(path: string, data: Readable | Buffer, mime: string, size?: number) {
    const parts = path.split("/").filter(Boolean);
    const name = parts.pop();
    if (!name) throw new Error("Empty Drive path");
    const parentId = await this.folderFor(parts);
    const buf = Buffer.isBuffer(data) ? data : undefined;
    const bytes = size ?? buf?.length;
    if (bytes === undefined) throw new Error("Drive uploads need the size up front");
    const { id } = await this.client.upsertFile({
      name,
      key: pathKey(path),
      parentId,
      mime,
      data,
      size: bytes,
    });
    return { ref: id };
  }

  get(ref: string) {
    return this.client.download(ref);
  }

  /** Drive files are never streamed to the browser directly (that would need the user's token). */
  async getPlaybackUrl(): Promise<string> {
    throw new Error("Drive files are not played back directly");
  }

  delete(ref: string) {
    return this.client.trash(ref);
  }
}
