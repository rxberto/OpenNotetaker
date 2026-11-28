import { describe, expect, it } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { buildPayload } from "./notify";

describe("push notifications", () => {
  it("builds payloads that open the recording", () => {
    expect(buildPayload({ id: "r1", title: "Reunión con Acme" }, "done")).toEqual({
      title: "Grabación lista",
      body: "Reunión con Acme",
      url: "/recordings/r1",
      tag: "r1",
    });
    expect(buildPayload({ id: "r1", title: null }, "failed").title).toBe("No se pudo procesar");
  });

  it("can generate VAPID keys with the installed web-push", () => {
    const keys = generateVAPIDKeys();
    expect(keys.publicKey.length).toBeGreaterThan(60);
    expect(keys.privateKey.length).toBeGreaterThan(30);
  });
});
