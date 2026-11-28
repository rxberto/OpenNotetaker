import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger } from "./logger";

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  return { lines, stream };
}

describe("createLogger", () => {
  it("redacts content fields at any of the first three levels", () => {
    const { lines, stream } = capture();
    const logger = createLogger("test", {}, stream);

    logger.info(
      { recordingId: "rec_1", text: "secreto", job: { prompt: "p", data: { token: "t" } } },
      "step done",
    );

    const out = JSON.parse(lines[0] ?? "{}");
    expect(out.recordingId).toBe("rec_1");
    expect(out.text).toBe("[redacted]");
    expect(out.job.prompt).toBe("[redacted]");
    expect(out.job.data.token).toBe("[redacted]");
    expect(lines[0]).not.toContain("secreto");
  });
});
