import { describe, expect, it } from "vitest";
import { isoDateOrNull, normalizeTask } from "./analyze";

describe("analyze helpers", () => {
  it("keeps only real ISO dates", () => {
    expect(isoDateOrNull("2026-12-05")).toBe("2026-12-05");
    expect(isoDateOrNull("viernes")).toBeNull();
    expect(isoDateOrNull("2026-13-45")).toBeNull();
    expect(isoDateOrNull(null)).toBeNull();
  });

  it("matches tasks ignoring case, accents and punctuation", () => {
    expect(normalizeTask("Enviar la propuesta, del PILOTO.")).toBe(
      normalizeTask("enviar la propuesta del piloto"),
    );
    expect(normalizeTask("Revisión")).toBe("revision");
  });
});
