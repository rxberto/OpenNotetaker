import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { describe, expect, it } from "vitest";
import {
  DRIVE_CHUNK,
  DriveClient,
  DriveError,
  DriveStorageProvider,
  q,
  safeDriveName,
} from "./drive";
import { FakeDrive } from "./fake-drive";
import {
  CALENDAR_APP_SCOPE,
  DRIVE_FILE_SCOPE,
  exchangeGoogleCode,
  GoogleAuthError,
  googleAuthorizeUrl,
  refreshGoogleTokens,
} from "./oauth";

const client = { clientId: "cid.apps.googleusercontent.com", clientSecret: "secret" };

const tokenFetch =
  (status: number, body: unknown): typeof fetch =>
  async () =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("Google OAuth (Drive)", () => {
  it("asks only for drive.file, offline, with PKCE and forced consent", () => {
    const url = new URL(
      googleAuthorizeUrl(client, {
        redirectUri: "https://notes.example.com/api/integrations/google/callback",
        challenge: "chal",
        state: "st",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe(DRIVE_FILE_SCOPE);
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("include_granted_scopes")).toBe("false");
  });

  it("exchanges the code and requires the Drive scope to be granted", async () => {
    const ok = await exchangeGoogleCode(
      client,
      { code: "c", verifier: "v", redirectUri: "r" },
      tokenFetch(200, {
        access_token: "at",
        refresh_token: "rt",
        expires_in: 3599,
        scope: DRIVE_FILE_SCOPE,
      }),
      0,
    );
    expect(ok).toEqual({
      accessToken: "at",
      refreshToken: "rt",
      expiresAt: 3_599_000,
      scopes: [DRIVE_FILE_SCOPE],
    });
    // Granular consent: the user unticked Drive.
    await expect(
      exchangeGoogleCode(
        client,
        { code: "c", verifier: "v", redirectUri: "r" },
        tokenFetch(200, { access_token: "at", refresh_token: "rt", scope: "openid" }),
      ),
    ).rejects.toThrow(/not granted/);
    // Calendar requested on top of Drive: both must come back.
    await expect(
      exchangeGoogleCode(
        client,
        {
          code: "c",
          verifier: "v",
          redirectUri: "r",
          required: [DRIVE_FILE_SCOPE, CALENDAR_APP_SCOPE],
        },
        tokenFetch(200, { access_token: "at", refresh_token: "rt", scope: DRIVE_FILE_SCOPE }),
      ),
    ).rejects.toThrow(/not granted/);
  });

  it("keeps the refresh token Google omits on refresh and flags invalid_grant as reauth", async () => {
    const t = await refreshGoogleTokens(
      client,
      "old-rt",
      tokenFetch(200, { access_token: "new", expires_in: 60 }),
      0,
    );
    expect(t.refreshToken).toBe("old-rt");
    const dead = await refreshGoogleTokens(
      client,
      "rt",
      tokenFetch(400, { error: "invalid_grant" }),
    ).catch((e) => e);
    expect(dead).toBeInstanceOf(GoogleAuthError);
    expect(dead.reauth).toBe(true);
    expect(dead.message).not.toContain("rt");
    const outage = await refreshGoogleTokens(client, "rt", tokenFetch(503, {})).catch((e) => e);
    expect(outage.reauth).toBe(false);
  });
});

describe("DriveClient against a fake Drive", () => {
  const setup = () => {
    const drive = new FakeDrive();
    const api = new DriveClient({ getAccessToken: async () => drive.token, fetch: drive.fetch });
    return { drive, api };
  };

  it("escapes query literals", () => {
    expect(q("it's a \\ test")).toBe("'it\\'s a \\\\ test'");
    expect(safeDriveName("a/b\u0007 c ")).toBe("a-b c");
    expect(safeDriveName("   ")).toBe("Sin título");
  });

  it("creates folders once and renames them when the title changes", async () => {
    const { drive, api } = setup();
    const root = await api.ensureFolder("OpenNotetaker", "root");
    expect(await api.ensureFolder("OpenNotetaker", "root")).toBe(root);
    const sub = await api.ensureFolder("2026-11-29 – Demo", "rec:1", root);
    expect(await api.ensureFolder("2026-11-29 – Demo final", "rec:1", root)).toBe(sub);
    expect(drive.live()).toHaveLength(2);
    expect(drive.pathOf(sub)).toBe("OpenNotetaker/2026-11-29 – Demo final");
  });

  it("upserts files idempotently and skips unchanged content", async () => {
    const { drive, api } = setup();
    const parentId = await api.ensureFolder("OpenNotetaker", "root");
    const put = (body: string, sha: string) =>
      api.upsertFile({
        name: "notas.md",
        key: "rec:1:md",
        parentId,
        mime: "text/markdown",
        data: Buffer.from(body),
        size: Buffer.byteLength(body),
        sha256: sha,
      });
    const first = await put("hola", "a");
    expect(first.action).toBe("created");
    expect((await put("hola", "a")).action).toBe("unchanged");
    const third = await put("adiós", "b");
    expect(third).toEqual({ id: first.id, action: "updated" });
    expect(drive.live()).toHaveLength(2);
    expect(await text(await api.download(first.id))).toBe("adiós");
  });

  it("replace: changed content becomes a new file and the old one goes to the trash", async () => {
    const { drive, api } = setup();
    const parentId = await api.ensureFolder("OpenNotetaker", "root");
    const put = (body: string, sha: string) =>
      api.upsertFile({
        name: "audio.m4a",
        key: "rec:9:audio",
        parentId,
        mime: "audio/mp4",
        data: Buffer.from(body),
        size: Buffer.byteLength(body),
        sha256: sha,
        replace: true,
      });
    const first = await put("con el tramo", "a");
    expect((await put("con el tramo", "a")).action).toBe("unchanged");
    const second = await put("sin el tramo", "b");
    expect(second.id).not.toBe(first.id);
    expect(drive.files.get(first.id)?.trashed).toBe(true);
    expect(drive.blobs.get(second.id)?.toString()).toBe("sin el tramo");
  });

  it("trashByKey sends a recording's folder to the trash", async () => {
    const { drive, api } = setup();
    const root = await api.ensureFolder("OpenNotetaker", "root");
    const folder = await api.ensureFolder("2026-11-30 – Reunión", "rec:7", root);
    expect(await api.trashByKey("rec:7")).toBe(true);
    expect(drive.files.get(folder)?.trashed).toBe(true);
    expect(await api.trashByKey("rec:7")).toBe(false);
  });

  it("uploads large streams in chunks with bounded memory", async () => {
    const { drive, api } = setup();
    const parentId = await api.ensureFolder("OpenNotetaker", "root");
    const size = DRIVE_CHUNK * 2 + 1234;
    const parts = [
      Buffer.alloc(DRIVE_CHUNK + 10, 1),
      Buffer.alloc(DRIVE_CHUNK - 10, 2),
      Buffer.alloc(1234, 3),
    ];
    const { id } = await api.upsertFile({
      name: "audio.mp3",
      key: "rec:1:audio",
      parentId,
      mime: "audio/mpeg",
      data: Readable.from(parts),
      size,
    });
    expect(drive.blobs.get(id)?.length).toBe(size);
    expect(drive.calls.filter((c) => c.startsWith("PUT"))).toHaveLength(3);
  });

  it("rejects a size mismatch instead of storing a truncated file", async () => {
    const { api } = setup();
    const parentId = await api.ensureFolder("OpenNotetaker", "root");
    await expect(
      api.upsertFile({
        name: "x",
        key: "k",
        parentId,
        mime: "text/plain",
        data: Buffer.from("abc"),
        size: 10,
      }),
    ).rejects.toThrow(/size/);
  });

  it("classifies API errors and never sends the token elsewhere", async () => {
    const { drive, api } = setup();
    drive.failNext = { status: 503, count: 1 };
    const err = await api.list("trashed = false").catch((e) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect(err.retryable).toBe(true);
    const bad = new DriveClient({ getAccessToken: async () => "wrong", fetch: drive.fetch });
    const denied = await bad.list("trashed = false").catch((e) => e);
    expect(denied.status).toBe(401);
    expect(denied.retryable).toBe(false);
  });

  it("refuses an upload session outside Google's upload host", async () => {
    const evil: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/drive/v3/files?")) return new Response(JSON.stringify({ files: [] }));
      if (url.includes("/upload/") && init?.method === "POST")
        return new Response(null, { headers: { location: "https://evil.example/upload" } });
      throw new Error("unexpected");
    };
    const api = new DriveClient({ getAccessToken: async () => "t", fetch: evil });
    await expect(
      api.upsertFile({
        name: "x",
        key: "k",
        parentId: "p",
        mime: "text/plain",
        data: Buffer.from("a"),
        size: 1,
      }),
    ).rejects.toThrow(/upload location/);
  });

  it("works as a StorageProvider: paths map to folders, delete only trashes", async () => {
    const { drive, api } = setup();
    const storage = new DriveStorageProvider(api);
    const { ref } = await storage.put(
      "OpenNotetaker/Copias/db.dump.enc",
      Buffer.from("x"),
      "application/octet-stream",
    );
    const again = await storage.put(
      "OpenNotetaker/Copias/db.dump.enc",
      Buffer.from("y"),
      "application/octet-stream",
    );
    expect(again.ref).toBe(ref);
    expect(drive.pathOf(ref)).toBe("OpenNotetaker/Copias/db.dump.enc");
    expect(await text(await storage.get(ref))).toBe("y");
    await storage.delete(ref);
    expect(drive.files.get(ref)?.trashed).toBe(true);
    expect(drive.blobs.has(ref)).toBe(true); // trashed, not purged
  });
});
