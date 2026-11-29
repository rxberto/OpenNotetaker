import { describe, expect, it } from "vitest";
import { canonicalForwardedHeaders } from "./canonical-host";

describe("canonical forwarded host", () => {
  const tunnel = new Headers({
    "x-forwarded-host": "node.tail1234.ts.net",
    "x-forwarded-proto": "https",
    origin: "https://notes.example.com",
  });

  it("pins x-forwarded-host/proto to AUTH_URL (proxy chains, tunnels)", () => {
    const h = canonicalForwardedHeaders(tunnel, "https://notes.example.com");
    expect(h.get("x-forwarded-host")).toBe("notes.example.com");
    expect(h.get("x-forwarded-proto")).toBe("https");
    expect(h.get("origin")).toBe("https://notes.example.com");
  });

  it("keeps the port of non-standard addresses", () => {
    expect(canonicalForwardedHeaders(tunnel, "http://localhost:3100").get("x-forwarded-host")).toBe(
      "localhost:3100",
    );
  });

  it("changes nothing without a valid AUTH_URL", () => {
    expect(canonicalForwardedHeaders(tunnel, undefined).get("x-forwarded-host")).toBe(
      "node.tail1234.ts.net",
    );
    expect(canonicalForwardedHeaders(tunnel, "not a url").get("x-forwarded-host")).toBe(
      "node.tail1234.ts.net",
    );
  });
});
