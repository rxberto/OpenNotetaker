import { describe, expect, it } from "vitest";
import { clampHighlight, highlightMessages, highlightWindow } from "./highlight";

const seg = (start: number, text: string) => ({ start, end: start + 9, speaker: "S1", text });
const segments = Array.from({ length: 100 }, (_, i) => seg(i * 10, `frase ${i}`));

describe("highlight", () => {
  it("sends only the 4 minutes before the tap and a few seconds after", () => {
    const w = highlightWindow(segments, 600);
    expect(w[0]?.start).toBe(360);
    expect(w.at(-1)?.start).toBe(620);
  });

  it("names speakers the user named and marks the tapped minute", () => {
    const [system, user] = highlightMessages({
      segments,
      t: 600,
      language: "es",
      speakerNames: { S1: "Laura" },
    });
    expect(system?.content).toContain("10:00");
    expect(user?.content).toContain("[06:00 Laura] frase 36");
    expect(user?.content).not.toContain("frase 10");
  });

  it("keeps the span around the tapped moment and inside the window", () => {
    expect(
      clampHighlight({ start: 10, end: 2000, title: "t", summary: "s" }, 600, 1000),
    ).toMatchObject({ start: 360, end: 620 });
    expect(
      clampHighlight({ start: 700, end: 500, title: "t", summary: "s" }, 600, 1000),
    ).toMatchObject({ start: 600, end: 600 });
    expect(
      clampHighlight({ start: 550, end: 610, title: "t", summary: "s" }, 600, 605),
    ).toMatchObject({
      start: 550,
      end: 605,
    });
  });
});
