import { describe, expect, it } from "vitest";
import listFiles from "../../__fixtures__/plaud/list-files.json";
import metadata from "../../__fixtures__/plaud/oauth-metadata.json";
import {
  assertSafeAudioUrl,
  createPkce,
  discoverPlaud,
  exchangePlaudCode,
  needsRefresh,
  PlaudAuthError,
  PlaudSource,
  parsePlaudDate,
  plaudAuthorizeUrl,
  refreshPlaudTokens,
  registerPlaudClient,
} from "./index";

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;
function fakeFetch(handler: Handler) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    calls.push({ url: url.toString(), init });
    return handler(url, init);
  }) as typeof fetch;
  return { fetch: f, calls };
}
const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
  });

describe("Plaud OAuth", () => {
  it("discovers the authorization server and refuses endpoints outside the issuer", async () => {
    const ok = fakeFetch(() => json(metadata));
    await expect(discoverPlaud(ok.fetch)).resolves.toMatchObject({
      token_endpoint: "https://mcp.plaud.ai/token",
    });
    const evil = fakeFetch(() =>
      json({ ...metadata, token_endpoint: "https://evil.example/token" }),
    );
    await expect(discoverPlaud(evil.fetch)).rejects.toThrow(/outside the issuer/);
  });

  it("registers a public PKCE client and builds the authorize URL", async () => {
    const reg = fakeFetch(() => json({ client_id: "cid-123" }));
    const meta = await discoverPlaud(fakeFetch(() => json(metadata)).fetch);
    const clientId = await registerPlaudClient(
      meta,
      "https://notes.example.com/api/integrations/plaud/callback",
      reg.fetch,
    );
    expect(clientId).toBe("cid-123");
    const sent = JSON.parse(String(reg.calls[0]?.init.body));
    expect(sent).toMatchObject({
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
    });

    const { challenge, state, verifier } = createPkce();
    expect(verifier).not.toBe(challenge);
    const url = new URL(
      plaudAuthorizeUrl(meta, { clientId, redirectUri: "https://n.example/cb", challenge, state }),
    );
    expect(url.origin + url.pathname).toBe("https://mcp.plaud.ai/authorize");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe(state);
  });

  it("exchanges the code and keeps the previous refresh token when Plaud omits it", async () => {
    const meta = await discoverPlaud(fakeFetch(() => json(metadata)).fetch);
    const now = 1_000_000;
    const first = await exchangePlaudCode(
      meta,
      { clientId: "c", code: "code", verifier: "v", redirectUri: "https://n.example/cb" },
      fakeFetch(() => json({ access_token: "a1", refresh_token: "r1", expires_in: 86400 })).fetch,
      now,
    );
    expect(first).toEqual({ accessToken: "a1", refreshToken: "r1", expiresAt: now + 86_400_000 });
    const second = await refreshPlaudTokens(
      meta,
      { clientId: "c", refreshToken: "r1" },
      fakeFetch(() => json({ access_token: "a2", expires_in: 60 })).fetch,
      now,
    );
    expect(second.refreshToken).toBe("r1");
    expect(needsRefresh(second, now)).toBe(true);
    expect(needsRefresh(first, now)).toBe(false);
  });

  it("asks for a new sign-in when the refresh token is rejected", async () => {
    const meta = await discoverPlaud(fakeFetch(() => json(metadata)).fetch);
    const err = await refreshPlaudTokens(
      meta,
      { clientId: "c", refreshToken: "dead" },
      fakeFetch(() => json({ error: "invalid_grant" }, { status: 400 })).fetch,
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlaudAuthError);
    expect((err as PlaudAuthError).reauth).toBe(true);
    expect(String((err as Error).message)).not.toContain("invalid_grant");
  });
});

/** A fake Plaud MCP server: JSON-RPC over HTTP, answering some calls as SSE. */
function fakeMcp({
  sse = false,
  audioUrl = "https://plaud-audio.s3.amazonaws.com/f-new-1.ogg?sig=x",
} = {}) {
  return fakeFetch(async (url, init) => {
    if (url.hostname.endsWith("amazonaws.com")) return new Response(new Uint8Array([1, 2, 3]));
    const auth = new Headers(init.headers).get("authorization");
    if (auth !== "Bearer good") return new Response("", { status: 401 });
    const msg = JSON.parse(String(init.body)) as {
      id?: number;
      method: string;
      params?: { name?: string; arguments?: Record<string, string> };
    };
    if (msg.id === undefined) return new Response(null, { status: 202 });
    const reply = (result: unknown) => {
      const body = { jsonrpc: "2.0", id: msg.id, result };
      return sse
        ? new Response(`event: message\ndata: ${JSON.stringify(body)}\n\n`, {
            headers: { "content-type": "text/event-stream", "mcp-session-id": "s1" },
          })
        : json(body, { headers: { "mcp-session-id": "s1" } });
    };
    if (msg.method === "initialize")
      return reply({
        protocolVersion: "2025-06-18",
        capabilities: {},
        serverInfo: { name: "plaud" },
      });
    if (msg.method === "tools/list")
      return reply({
        tools: [
          {
            name: "get_file",
            inputSchema: {
              type: "object",
              properties: { file_id: { type: "string" } },
              required: ["file_id"],
            },
          },
        ],
      });
    if (msg.params?.name === "list_files")
      return reply({ content: [{ type: "text", text: JSON.stringify(listFiles) }] });
    if (msg.params?.name === "get_file") {
      if (msg.params.arguments?.file_id !== "f-new-1") return reply({ isError: true, content: [] });
      return reply({ structuredContent: { id: "f-new-1", presigned_url: audioUrl } });
    }
    return json({ jsonrpc: "2.0", id: msg.id, error: { code: -32601 } });
  });
}

describe("PlaudSource", () => {
  const now = () => new Date("2026-11-28T12:00:00Z");

  for (const sse of [false, true]) {
    it(`lists only recordings newer than the cursor (${sse ? "SSE" : "JSON"} responses)`, async () => {
      const { fetch, calls } = fakeMcp({ sse });
      const source = new PlaudSource("good", fetch, undefined, now);
      const { items, cursor } = await source.listNew("2026-11-27T00:00:00.000Z");
      expect(items.map((i) => i.externalId)).toEqual(["f-new-1", "f-new-2"]);
      expect(items[0]).toMatchObject({ title: "Reunión con Acme", durationS: 3128 });
      expect(items[0]?.recordedAt?.toISOString()).toBe("2026-11-28T09:02:00.000Z");
      expect(cursor).toBe("2026-11-28T11:30:00.000Z");
      const listCall = calls
        .map((c) => JSON.parse(String(c.init.body ?? "{}")))
        .find((b) => b.params?.name === "list_files");
      expect(listCall.params.arguments).toEqual({ date_from: "2026-11-26", date_to: "2026-11-29" });
      expect(calls.every((c) => !c.url.includes("good"))).toBe(true); // token only in the header
    });
  }

  it("downloads the audio using the argument name the server declares", async () => {
    const source = new PlaudSource("good", fakeMcp().fetch, undefined, now);
    const stream = await source.download("f-new-1");
    const chunks: Buffer[] = [];
    for await (const c of stream) chunks.push(Buffer.from(c));
    expect(Buffer.concat(chunks)).toEqual(Buffer.from([1, 2, 3]));
  });

  it("refuses audio URLs outside Plaud's storage (SSRF guard)", async () => {
    for (const bad of [
      "http://plaud-audio.s3.amazonaws.com/x",
      "https://169.254.169.254/latest",
      "https://evil.example/x",
      "https://u:p@x.plaud.ai/a",
    ]) {
      expect(() => assertSafeAudioUrl(bad)).toThrow();
    }
    expect(assertSafeAudioUrl("https://cdn.plaud.ai/a.ogg").hostname).toBe("cdn.plaud.ai");
    const source = new PlaudSource(
      "good",
      fakeMcp({ audioUrl: "https://evil.example/a.ogg" }).fetch,
      undefined,
      now,
    );
    await expect(source.download("f-new-1")).rejects.toThrow(/refused/);
  });

  it("surfaces an expired access token as an auth error (refresh, not reconnect)", async () => {
    const source = new PlaudSource("expired", fakeMcp().fetch, undefined, now);
    const err = await source.listNew().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlaudAuthError);
    expect((err as PlaudAuthError).reauth).toBe(false);
  });

  it("parses Plaud timestamps without a zone as UTC", () => {
    expect(parsePlaudDate("2026-10-26T10:30:29.542000")?.toISOString()).toBe(
      "2026-10-26T10:30:29.542Z",
    );
    expect(parsePlaudDate("2026-10-26T10:30:29+01:00")?.toISOString()).toBe(
      "2026-10-26T09:30:29.000Z",
    );
    expect(parsePlaudDate("nope")).toBeUndefined();
  });
});
