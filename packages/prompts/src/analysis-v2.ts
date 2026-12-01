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

/**
 * "Conversation climate": how the conversation went, from WHAT WAS SAID (text), never from
 * voice or faces and never as people's emotions (EU AI Act art. 5.1.f; docs/PRIVACY.md).
 * "Laura said the deadline worries her" is a fact about her words; "Laura was nervous" is not
 * allowed.
 */
export const CLIMATE_TONES = ["agreement", "progress", "neutral", "doubt", "friction"] as const;
export const CLIMATE_MOMENTS = [
  "agreement",
  "objection",
  "concern",
  "interest",
  "decision",
  "open_question",
] as const;

export const ConversationClimate = z.object({
  /** Consecutive stretches of the conversation and the tone of what was said in them. */
  phases: z
    .array(
      z.object({
        start: z.number().min(0),
        end: z.number().min(0),
        tone: z.enum(CLIMATE_TONES),
        topic: z.string(),
      }),
    )
    .max(12),
  /** Turning points, each tied to what someone said. */
  moments: z
    .array(
      z.object({
        kind: z.enum(CLIMATE_MOMENTS),
        speaker: z.string().nullable(),
        said: z.string(),
        quote: z.string().nullable(),
        t: z.number().min(0).nullable(),
      }),
    )
    .max(10),
  /** Objections, doubts or conditions still open at the end. */
  unresolved: z.array(z.string()).max(5),
});

/**
 * "Report": the long read of the conversation, by theme, for someone who wasn't there. Each
 * point keeps its minute so the reader can jump to where it was said.
 */
export const ReportPoint = z.object({
  /** Short bold lead ("Pago", "Plazo"), or null for a plain point. */
  label: z.string().nullable(),
  text: z.string(),
  t: z.number().min(0).nullable(),
});

export const ReportSection = z.object({
  title: z.string(),
  intro: z.string().nullable(),
  points: z.array(ReportPoint).max(8),
});

export const ConversationReport = z.object({
  /** 2–4 sentences on what the conversation was and where it landed (analysis.v2.4+). */
  overview: z.string().nullable().optional(),
  sections: z.array(ReportSection).max(10),
});

/**
 * "Visual brief" (analysis.v2.4): the infographic as a page of designed blocks (cards, numbered
 * steps, a quote, a status table…). Same idea as the insights: one uniform block shape and a
 * closed list of kinds, tones and icons, so the UI and the PDF draw it with our own components
 * and the JSON schema stays small (structured outputs compile it into a grammar). Never HTML.
 */
export const VISUAL_KINDS = [
  "cards", // grid of small cards: label = card title, text = description
  "steps", // numbered process: label = step, text = caption
  "bullets", // points with a bold lead: label = lead, text = detail
  "quote", // items[0].text = literal quote, label = who said it; intro = what it means
  "status", // decisions table: label = topic, status = state, text = detail
  "figures", // big numbers: text = value ("48.000 €"), label = what it is
] as const;
export const VISUAL_TONES = ["blue", "teal", "amber", "violet", "rose", "slate"] as const;
export const VISUAL_WIDTHS = ["full", "wide", "narrow"] as const;
export const VISUAL_STATUSES = [
  "agreed",
  "done",
  "in_progress",
  "pending",
  "postponed",
  "undecided",
  "blocked",
] as const;
export const VISUAL_ICONS = [
  "grid",
  "check",
  "flow",
  "folder",
  "mic",
  "list",
  "users",
  "building",
  "trending",
  "chart",
  "cpu",
  "clock",
  "calendar",
  "money",
  "file",
  "shield",
  "image",
  "layers",
  "target",
  "alert",
  "lightbulb",
  "mail",
  "rocket",
  "scale",
] as const;

export const VisualItem = z.object({
  icon: z.enum(VISUAL_ICONS).nullable(),
  label: z.string().nullable(),
  text: z.string(),
  status: z.enum(VISUAL_STATUSES).nullable(),
  t: z.number().min(0).nullable(),
});

export const VisualBlock = z.object({
  kind: z.enum(VISUAL_KINDS),
  title: z.string(),
  /** Small pill next to the title ("Uso interno", "Pipeline de ventas"), or null. */
  badge: z.string().nullable(),
  tone: z.enum(VISUAL_TONES),
  icon: z.enum(VISUAL_ICONS),
  width: z.enum(VISUAL_WIDTHS),
  intro: z.string().nullable(),
  items: z.array(VisualItem).max(8),
});

export const VisualBrief = z.object({
  /** Category chip above the title ("Arquitectura y producto interno"). */
  tag: z.string(),
  title: z.string(),
  subtitle: z.string(),
  blocks: z.array(VisualBlock).max(7),
});

/**
 * Follow-up meetings agreed in the conversation ("nos vemos el lunes a las 11"), analysis.v2.5.
 * Only proposed to the user: an event is created only after they confirm it.
 */
export const FollowUpMeeting = z.object({
  title: z.string(),
  /** YYYY-MM-DD when unambiguous, else null. */
  date: z.string().nullable(),
  /** HH:MM (24 h) when said, else null (then it's an all-day reminder). */
  time: z.string().nullable(),
  duration_min: z.number().int().min(5).max(600).nullable(),
  /** As said: "el lunes a las 11". */
  when_text: z.string(),
  t: z.number().min(0).nullable(),
});

export const AnalysisV2 = AnalysisV1.extend({
  executive_summary: ExecutiveSummary.nullable(),
  insights: z.array(InsightBlock).max(6),
  climate: ConversationClimate,
  report: ConversationReport,
  visual: VisualBrief,
  meetings: z.array(FollowUpMeeting).max(3),
});

export type InsightItem = z.infer<typeof InsightItem>;
export type InsightBlock = z.infer<typeof InsightBlock>;
export type InsightFormat = (typeof INSIGHT_FORMATS)[number];
export type InsightIcon = (typeof INSIGHT_ICONS)[number];
export type AnalysisV2 = z.infer<typeof AnalysisV2>;
export type ExecutiveSummary = z.infer<typeof ExecutiveSummary>;
export type ConversationClimate = z.infer<typeof ConversationClimate>;
export type ClimateTone = (typeof CLIMATE_TONES)[number];
export type ClimateMoment = (typeof CLIMATE_MOMENTS)[number];
export type ReportPoint = z.infer<typeof ReportPoint>;
export type ReportSection = z.infer<typeof ReportSection>;
export type ConversationReport = z.infer<typeof ConversationReport>;
export type FollowUpMeeting = z.infer<typeof FollowUpMeeting>;
export type VisualItem = z.infer<typeof VisualItem>;
export type VisualBlock = z.infer<typeof VisualBlock>;
export type VisualBrief = z.infer<typeof VisualBrief>;
export type VisualKind = (typeof VISUAL_KINDS)[number];
export type VisualTone = (typeof VISUAL_TONES)[number];
export type VisualIcon = (typeof VISUAL_ICONS)[number];
export type VisualStatus = (typeof VISUAL_STATUSES)[number];

/** What the UI reads: older v1 analyses simply have no insights. */
export type StoredAnalysis = AnalysisV1 & {
  insights?: InsightBlock[];
  executive_summary?: ExecutiveSummary | null;
  /** Analyses before analysis.v2.2 don't have it. */
  climate?: ConversationClimate;
  /** Analyses before analysis.v2.3 don't have it. */
  report?: ConversationReport;
  /** Analyses before analysis.v2.4 don't have it (the UI falls back to `infographic`). */
  visual?: VisualBrief;
  /** Analyses before analysis.v2.5 don't have it. */
  meetings?: FollowUpMeeting[];
};
