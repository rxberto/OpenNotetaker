/**
 * Strict Content-Security-Policy. Scripts only run with this request's nonce
 * ('strict-dynamic'), so injected markup can't execute code or act with the user's session.
 * Inline style attributes are allowed (progress bars, waveform); styles can't run code.
 */
export function buildCsp(nonce: string, opts: { dev: boolean; https: boolean }) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    // Google sign-in posts to our auth route, which redirects to Google.
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
    ...(opts.https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
