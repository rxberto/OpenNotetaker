import { sampleAnalysis } from "@opennotetaker/prompts/fixtures";
import { describe, expect, it } from "vitest";
import { DEFAULT_SHARE_PARTS, type ShareParts } from "./share-parts";
import { redactForShare } from "./share-redact";

const none: ShareParts = {
  summary: false,
  report: false,
  tasks: false,
  infographic: false,
  transcript: true,
  audio: false,
};
const json = (v: unknown) => JSON.stringify(v);

describe("shared analysis only carries the ticked parts", () => {
  it("never includes insights, climate, sentiment notes or speaker roles", () => {
    const all = { ...DEFAULT_SHARE_PARTS, audio: true };
    const r = redactForShare(sampleAnalysis, all);
    expect(r.insights).toBeUndefined();
    expect(r.climate).toBeUndefined();
    expect(r.sentiment.notes).toBe("");
    expect(r.speaker_map).toEqual([]);
    const out = json(r);
    expect(out).not.toContain(sampleAnalysis.insights[0]?.title ?? "§");
    expect(out).not.toContain(sampleAnalysis.climate.moments[0]?.said ?? "§");
  });

  it("transcript only: no summary, report, tasks or infographic text at all", () => {
    const out = json(redactForShare(sampleAnalysis, none));
    expect(out).not.toContain(sampleAnalysis.summary.tldr);
    expect(out).not.toContain(sampleAnalysis.report.sections[0]?.title ?? "§");
    expect(out).not.toContain(sampleAnalysis.action_items[0]?.text ?? "§");
    expect(out).not.toContain(sampleAnalysis.infographic.headline);
    expect(out).not.toContain(sampleAnalysis.visual.title);
    expect(out).not.toContain(sampleAnalysis.report.overview ?? "§");
    expect(out).not.toContain(sampleAnalysis.decisions[0]?.text ?? "§");
  });

  it("each part brings exactly its own fields", () => {
    const summary = redactForShare(sampleAnalysis, { ...none, summary: true });
    expect(summary.summary).toEqual(sampleAnalysis.summary);
    expect(summary.action_items).toEqual([]);
    expect(summary.report).toBeUndefined();

    const report = redactForShare(sampleAnalysis, { ...none, report: true });
    expect(report.report).toEqual(sampleAnalysis.report);
    expect(report.summary.tldr).toBe("");

    const tasks = redactForShare(sampleAnalysis, { ...none, tasks: true });
    expect(tasks.action_items).toEqual(sampleAnalysis.action_items);
    expect(tasks.decisions).toEqual([]);

    const info = redactForShare(sampleAnalysis, { ...none, infographic: true });
    expect(info.infographic).toEqual(sampleAnalysis.infographic);
    expect(info.visual).toEqual(sampleAnalysis.visual);
    expect(info.amounts).toEqual([]);
    expect(summary.visual).toBeUndefined();
  });
});
