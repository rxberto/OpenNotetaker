import { z } from "zod";

/**
 * "Connect Google Drive": a separate OAuth grant from the sign-in (which only asks for
 * openid/email/profile). Authorization code + PKCE with the instance's Google OAuth client,
 * `access_type=offline` for a refresh token and only the non-sensitive `drive.file` scope:
 * the app sees exclusively the files it created itself, never the rest of the user's Drive.
 * Verified 2026-11-29: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
 * and https://developers.google.com/identity/protocols/oauth2/web-server
 */
export const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

type Fetch = typeof fetch;

export class GoogleAuthError extends Error {
  constructor(
    message: string,
    /** true → the user must connect Google Drive again (grant revoked or expired). */
    readonly reauth: boolean,
  ) {
    super(message);
    this.name = "GoogleAuthError";
  }
}

export interface GoogleClient {
  clientId: string;
  clientSecret: string;
}

export interface GoogleTokens {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms. */
  expiresAt: number;
  scopes: string[];
}

const TokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive().optional(),
  scope: z.string().optional(),
});

export function googleAuthorizeUrl(
  client: GoogleClient,
  p: { redirectUri: string; challenge: string; state: string; loginHint?: string },
): string {
  const url = new URL(GOOGLE_AUTHORIZE_URL);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: client.clientId,
    redirect_uri: p.redirectUri,
    scope: DRIVE_FILE_SCOPE,
    access_type: "offline",
    // Always show consent so Google issues a fresh refresh token (it only does on first consent).
    prompt: "consent",
    include_granted_scopes: "false",
    code_challenge: p.challenge,
    code_challenge_method: "S256",
    state: p.state,
    ...(p.loginHint ? { login_hint: p.loginHint } : {}),
  }).toString();
  return url.toString();
}

async function tokenRequest(
  body: Record<string, string>,
  previousRefresh: string | null,
  fetchImpl: Fetch,
  now: number,
): Promise<GoogleTokens> {
  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    // Only the error code is read (never logged with the body): invalid_grant = revoked/expired.
    const code = await res
      .json()
      .then((j: unknown) => (j as { error?: unknown }).error)
      .catch(() => null);
    throw new GoogleAuthError(
      `Google token request failed (${res.status}${typeof code === "string" ? ` ${code}` : ""})`,
      code === "invalid_grant",
    );
  }
  const tok = TokenResponse.parse(await res.json());
  const refreshToken = tok.refresh_token ?? previousRefresh;
  if (!refreshToken) throw new GoogleAuthError("Google returned no refresh token", true);
  return {
    accessToken: tok.access_token,
    refreshToken,
    expiresAt: now + (tok.expires_in ?? 3600) * 1000,
    scopes: tok.scope?.split(" ").filter(Boolean) ?? [],
  };
}

export async function exchangeGoogleCode(
  client: GoogleClient,
  p: { code: string; verifier: string; redirectUri: string },
  fetchImpl: Fetch = fetch,
  now = Date.now(),
): Promise<GoogleTokens> {
  const tokens = await tokenRequest(
    {
      grant_type: "authorization_code",
      client_id: client.clientId,
      client_secret: client.clientSecret,
      code: p.code,
      code_verifier: p.verifier,
      redirect_uri: p.redirectUri,
    },
    null,
    fetchImpl,
    now,
  );
  // Granular consent lets the user untick Drive: without the scope there is nothing to do.
  if (!tokens.scopes.includes(DRIVE_FILE_SCOPE)) {
    throw new GoogleAuthError("Drive access was not granted", false);
  }
  return tokens;
}

export function refreshGoogleTokens(
  client: GoogleClient,
  refreshToken: string,
  fetchImpl: Fetch = fetch,
  now = Date.now(),
): Promise<GoogleTokens> {
  return tokenRequest(
    {
      grant_type: "refresh_token",
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: refreshToken,
    },
    refreshToken,
    fetchImpl,
    now,
  );
}

/** Best effort: disconnecting also revokes the grant on Google's side. */
export async function revokeGoogleToken(token: string, fetchImpl: Fetch = fetch) {
  await fetchImpl(GOOGLE_REVOKE_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }).toString(),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {});
}
