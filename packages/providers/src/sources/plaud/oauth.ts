import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

/**
 * Plaud sign-in for a self-hosted server: OAuth 2.1 authorization code + PKCE (S256) against
 * the authorization server of Plaud's official MCP server, with dynamic client registration
 * (each OpenNotetaker instance registers itself; no shared client secret).
 * Metadata verified 2026-11-28 at https://mcp.plaud.ai/.well-known/oauth-authorization-server.
 */
export const PLAUD_ISSUER = "https://mcp.plaud.ai";
export const PLAUD_MCP_URL = "https://mcp.plaud.ai/mcp";

type Fetch = typeof fetch;

export class PlaudAuthError extends Error {
  constructor(
    message: string,
    /** true → the user must sign in to Plaud again (refresh token rejected/expired). */
    readonly reauth: boolean,
  ) {
    super(message);
    this.name = "PlaudAuthError";
  }
}

const Metadata = z.object({
  issuer: z.string(),
  authorization_endpoint: z.string().url(),
  token_endpoint: z.string().url(),
  registration_endpoint: z.string().url(),
  code_challenge_methods_supported: z.array(z.string()).optional(),
});
export type PlaudAuthMetadata = z.infer<typeof Metadata>;

const TokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive().optional(),
  token_type: z.string().optional(),
});

export interface PlaudTokens {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms. */
  expiresAt: number;
}

/** Same-origin https endpoints only: a tampered metadata document can't redirect tokens elsewhere. */
function assertIssuerUrl(url: string, issuer: string) {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.origin !== new URL(issuer).origin) {
    throw new Error("Plaud OAuth metadata points outside the issuer");
  }
}

export async function discoverPlaud(
  fetchImpl: Fetch = fetch,
  issuer = PLAUD_ISSUER,
): Promise<PlaudAuthMetadata> {
  const res = await fetchImpl(`${issuer}/.well-known/oauth-authorization-server`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Plaud discovery failed (${res.status})`);
  const meta = Metadata.parse(await res.json());
  for (const url of [
    meta.authorization_endpoint,
    meta.token_endpoint,
    meta.registration_endpoint,
  ]) {
    assertIssuerUrl(url, issuer);
  }
  if (
    meta.code_challenge_methods_supported &&
    !meta.code_challenge_methods_supported.includes("S256")
  ) {
    throw new Error("Plaud does not support PKCE S256");
  }
  return meta;
}

/** Dynamic client registration (public client, PKCE): returns the client_id for this redirect URI. */
export async function registerPlaudClient(
  meta: PlaudAuthMetadata,
  redirectUri: string,
  fetchImpl: Fetch = fetch,
): Promise<string> {
  const res = await fetchImpl(meta.registration_endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_name: "OpenNotetaker",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Plaud client registration failed (${res.status})`);
  const { client_id } = z.object({ client_id: z.string().min(1) }).parse(await res.json());
  return client_id;
}

export function createPkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(24).toString("base64url");
  return { verifier, challenge, state };
}

export function plaudAuthorizeUrl(
  meta: PlaudAuthMetadata,
  p: { clientId: string; redirectUri: string; challenge: string; state: string },
): string {
  const url = new URL(meta.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    code_challenge: p.challenge,
    code_challenge_method: "S256",
    state: p.state,
  }).toString();
  return url.toString();
}

async function tokenRequest(
  meta: PlaudAuthMetadata,
  body: Record<string, string>,
  previousRefresh: string | null,
  fetchImpl: Fetch,
  now: number,
): Promise<PlaudTokens> {
  const res = await fetchImpl(meta.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 400 || res.status === 401) {
    // invalid_grant & co: the grant is dead, only a new sign-in fixes it. Never echo the body.
    throw new PlaudAuthError(`Plaud token request rejected (${res.status})`, true);
  }
  if (!res.ok) throw new PlaudAuthError(`Plaud token endpoint error (${res.status})`, false);
  const tok = TokenResponse.parse(await res.json());
  const refreshToken = tok.refresh_token ?? previousRefresh;
  if (!refreshToken) throw new PlaudAuthError("Plaud returned no refresh token", true);
  return {
    accessToken: tok.access_token,
    refreshToken, // Plaud may omit it on refresh: keep the previous one.
    expiresAt: now + (tok.expires_in ?? 3600) * 1000,
  };
}

export function exchangePlaudCode(
  meta: PlaudAuthMetadata,
  p: { clientId: string; code: string; verifier: string; redirectUri: string },
  fetchImpl: Fetch = fetch,
  now = Date.now(),
) {
  return tokenRequest(
    meta,
    {
      grant_type: "authorization_code",
      client_id: p.clientId,
      code: p.code,
      code_verifier: p.verifier,
      redirect_uri: p.redirectUri,
    },
    null,
    fetchImpl,
    now,
  );
}

export function refreshPlaudTokens(
  meta: PlaudAuthMetadata,
  p: { clientId: string; refreshToken: string },
  fetchImpl: Fetch = fetch,
  now = Date.now(),
) {
  return tokenRequest(
    meta,
    { grant_type: "refresh_token", client_id: p.clientId, refresh_token: p.refreshToken },
    p.refreshToken,
    fetchImpl,
    now,
  );
}

/** Refresh a little before expiry so a sync never starts with a token about to die. */
export const needsRefresh = (t: PlaudTokens, now = Date.now()) => t.expiresAt - now < 5 * 60_000;
