/**
 * Connection errors that happen BEFORE the request reaches the provider (DNS, refused, no
 * route, connect timeout): nothing was processed, so nothing was billed. Any other failure
 * (timeout while waiting, connection reset mid-request) may have been processed and billed.
 */
const NOT_SENT = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

export function requestNeverSent(err: unknown): boolean {
  let e: unknown = err;
  for (let depth = 0; e && depth < 5; depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string" && NOT_SENT.has(code)) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}
