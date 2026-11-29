import { type NextRequest, NextResponse } from "next/server";
import { canonicalForwardedHeaders } from "@/lib/canonical-host";
import { buildCsp } from "@/lib/csp";

/** Fresh CSP nonce per page request (Next applies it to its own scripts automatically). */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce, {
    dev: process.env.NODE_ENV === "development",
    https: (process.env.AUTH_URL ?? "").startsWith("https://"),
  });
  // Behind proxy chains/tunnels the last hop rewrites X-Forwarded-Host: pin it to AUTH_URL so the
  // Server Actions origin check accepts the public URL (and still rejects any other origin).
  const requestHeaders = canonicalForwardedHeaders(request.headers, process.env.AUTH_URL);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source:
        "/((?!api|_next/static|_next/image|icons|sw.js|favicon.ico|icon.svg|manifest.webmanifest).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
