import { UnsupportedAudioError } from "@opennotetaker/audio";
import { PipelineError } from "@opennotetaker/core";
import { describe, expect, it } from "vitest";
import { canFailOver, chooseFirst, combineErrors } from "./route";

const mistral = { id: "mistral", maxDurationS: 20 * 60 };
const eleven = { id: "elevenlabs", maxDurationS: 2 * 60 * 60 };
const base = { mode: "hybrid" as const, primary: mistral, secondary: eleven, retryCount: 0 };

describe("chooseFirst", () => {
  it("single mode or one key: always the configured provider", () => {
    expect(chooseFirst({ ...base, mode: "single", durationS: 7200 })).toEqual({
      which: "primary",
      route: "primary",
    });
    expect(chooseFirst({ ...base, secondary: null, durationS: 7200 })).toEqual({
      which: "primary",
      route: "primary",
    });
  });

  it("short audio stays with the primary (EU, cheapest to keep)", () => {
    expect(chooseFirst({ ...base, durationS: 15 * 60 })).toEqual({
      which: "primary",
      route: "primary",
    });
  });

  it("long audio goes to the provider that takes it in one request", () => {
    expect(chooseFirst({ ...base, durationS: 60 * 60 })).toEqual({
      which: "secondary",
      route: "long_audio",
    });
  });

  it("never routes away when the secondary takes shorter files than the primary", () => {
    expect(
      chooseFirst({ ...base, primary: eleven, secondary: mistral, durationS: 60 * 60 }),
    ).toEqual({
      which: "primary",
      route: "primary",
    });
  });

  it("from the third attempt, starts with the other provider", () => {
    expect(chooseFirst({ ...base, durationS: 300, retryCount: 2 })).toEqual({
      which: "secondary",
      route: "failover",
    });
  });

  it("long audio that failed twice with the long-audio provider switches to the primary", () => {
    expect(chooseFirst({ ...base, durationS: 2 * 60 * 60, retryCount: 2 })).toEqual({
      which: "primary",
      route: "failover",
    });
  });
});

describe("failover policy", () => {
  it("fails over on a rejected key, no credit or another 4xx, never on bad audio or transient errors", () => {
    expect(canFailOver(new PipelineError("fatal", "HTTP 401"))).toBe(true);
    expect(canFailOver(new PipelineError("quota", "HTTP 402"))).toBe(true);
    expect(canFailOver(new PipelineError("retryable", "HTTP 503"))).toBe(false);
    expect(canFailOver(new UnsupportedAudioError("no audio stream"))).toBe(false);
  });

  it("combines two failures: retryable > quota > fatal", () => {
    const fatal = new PipelineError("fatal", "Mistral 401");
    expect(combineErrors(fatal, new PipelineError("retryable", "11labs 503")).kind).toBe(
      "retryable",
    );
    expect(combineErrors(fatal, new PipelineError("quota", "11labs 402")).kind).toBe("quota");
    const both = combineErrors(fatal, new PipelineError("fatal", "11labs 401"));
    expect(both.kind).toBe("fatal");
    expect(both.message).toBe("Mistral 401 · then 11labs 401");
  });
});
