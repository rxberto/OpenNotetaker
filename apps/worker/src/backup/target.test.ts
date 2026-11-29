import { describe, expect, it } from "vitest";
import { sameDatabase } from "./target";

describe("restore target guard", () => {
  const live = "postgres://ont:pw@db:5432/opennotetaker?sslmode=disable";
  it("recognises the live database however it is spelled", () => {
    expect(sameDatabase("postgres://other:x@DB/opennotetaker", live)).toBe(true);
    expect(sameDatabase("postgresql://ont:pw@db:5432/opennotetaker", live)).toBe(true);
    expect(sameDatabase("not a url", live)).toBe(true);
  });
  it("lets a scratch database through", () => {
    expect(sameDatabase("postgres://ont:pw@db:5432/restore_test", live)).toBe(false);
    expect(sameDatabase("postgres://ont:pw@db:5433/opennotetaker", live)).toBe(false);
  });
});
