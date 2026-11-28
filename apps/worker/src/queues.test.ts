import { describe, expect, it } from "vitest";
import { singletonKeyFor } from "./queues";

describe("singletonKeyFor", () => {
  it("builds recordingId:step", () => {
    expect(singletonKeyFor("rec_1", "transcribe")).toBe("rec_1:transcribe");
  });
});
