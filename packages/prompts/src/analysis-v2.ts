import { z } from "zod";
import { AnalysisV1 } from "./analysis-v1";

/**
 * analysis.v2 = v1 + `insights`: 2–6 extra blocks the model chooses for THIS conversation
 * (a follow-up email after a sales call, a candidate scorecard after an interview, study
 * questions after a class…). The shape is uniform on purpose: the model picks a `format`
 * from a closed list and the UI/PDF render it with our own components. Never HTML.
 */
export const INSIGHT_FORMATS = [
  "checklist", // things to do/verify
  "bullets", // plain points
  "key_values", // label → text (facts, glossary, positions)
  "scorecard", // label + score 1–5 + evidence
  "quotes", // literal quotes with speaker and time
  "qa", // question (label) → answer (text)
  "timeline", // dated/ordered events
  "draft", // ready-to-use text in `body` (email, message, minutes)
] as const;

export const INSIGHT_ICONS = [
  "mail",
  "target",
  "alert",
  "lightbulb",
  "graduation",
  "user_check",
  "scale",
  "quote",
  "calendar",
  "list",
  "chart",
  "heart",
  "shield",
  "rocket",
  "question",
] as const;

export const InsightItem = z.object({
  label: z.string().nullable(),
  text: z.string(),
  score: z.number().int().min(1).max(5).nullable(),
  speaker: z.string().nullable(),
  t: z.number().min(0).nullable(),
});

export const InsightBlock = z.object({
  key: z.string(),
  title: z.string(),
  icon: z.enum(INSIGHT_ICONS),
  format: z.enum(INSIGHT_FORMATS),
  intro: z.string().nullable(),
  items: z.array(InsightItem).max(12),
  body: z.string().nullable(),
});

/** One-page brief for long conversations (≈ 20 min or more); null for short ones. */
export const ExecutiveSummary = z.object({
  situation: z.string(),
  outcomes: z.array(z.string()).max(6),
  risks: z.array(z.string()).max(5),
  recommendation: z.string().nullable(),
});

export const AnalysisV2 = AnalysisV1.extend({
  executive_summary: ExecutiveSummary.nullable(),
  insights: z.array(InsightBlock).max(6),
});

export type InsightItem = z.infer<typeof InsightItem>;
export type InsightBlock = z.infer<typeof InsightBlock>;
export type InsightFormat = (typeof INSIGHT_FORMATS)[number];
export type InsightIcon = (typeof INSIGHT_ICONS)[number];
export type AnalysisV2 = z.infer<typeof AnalysisV2>;
export type ExecutiveSummary = z.infer<typeof ExecutiveSummary>;

/** What the UI reads: older v1 analyses simply have no insights. */
export type StoredAnalysis = AnalysisV1 & {
  insights?: InsightBlock[];
  executive_summary?: ExecutiveSummary | null;
};
