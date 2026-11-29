/**
 * Canonical public host. With AUTH_URL set, the instance has exactly one public address. Requests
 * may reach it through a chain of proxies or tunnels (e.g. Vercel → Tailscale Funnel → server),
 * and the last hop overwrites `X-Forwarded-Host` with its own name. Next.js compares that header
 * with `Origin` to reject cross-site Server Action calls, so a legitimate call from the public URL
 * would fail. Pinning the forwarded host/proto to AUTH_URL keeps the CSRF check intact: actions are
 * accepted only from the canonical origin, and any other origin is still rejected.
 */
export function canonicalForwardedHeaders(headers: Headers, authUrl: string | undefined): Headers {
  // Always a copy: the incoming request headers are read-only.
  const out = new Headers(headers);
  if (!authUrl) return out;
  let url: URL;
  try {
    url = new URL(authUrl);
  } catch {
    return out;
  }
  out.set("x-forwarded-host", url.host);
  out.set("x-forwarded-proto", url.protocol.replace(":", ""));
  return out;
}
