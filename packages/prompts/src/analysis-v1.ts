import { z } from "zod";

/**
 * AnalysisV1: the structured analysis of one recording (docs/PROMPTS.md).
 * Array sizes are enforced; string lengths are guided by the prompt rather than enforced,
 * so a slightly long sentence never fails a whole (paid) analysis.
 * `t` / `start` / `end` are seconds from the beginning of the recording.
 */
const seconds = z.number().min(0);
const nullableSeconds = seconds.nullable();

export const MEETING_TYPES = [
  "meeting",
  "call",
  "interview",
  "class",
  "consultation",
  "note",
  "other",
] as const;

export const AnalysisV1 = z.object({
  title: z.string(),
  language: z.string(),
  meeting_type: z.enum(MEETING_TYPES),
  summary: z.object({
    tldr: z.string(),
    bullets: z.array(z.string()).max(10),
  }),
  speaker_map: z.array(
    z.object({
      label: z.string(),
      suggested_name: z.string().nullable(),
      role: z.string().nullable(),
      confidence: z.number().min(0).max(1),
    }),
  ),
  topics: z
    .array(z.object({ name: z.string(), start: seconds, end: seconds, summary: z.string() }))
    .max(12),
  decisions: z.array(z.object({ text: z.string(), t: nullableSeconds })),
  action_items: z.array(
    z.object({
      text: z.string(),
      owner: z.string().nullable(),
      due: z.string().nullable(),
      due_text: z.string().nullable(),
      t: nullableSeconds,
    }),
  ),
  deadlines: z.array(
    z.object({
      text: z.string(),
      date: z.string().nullable(),
      date_text: z.string(),
      importance: z.enum(["low", "medium", "high"]),
      t: nullableSeconds,
    }),
  ),
  commitments: z.array(
    z.object({
      who: z.string(),
      to_whom: z.string().nullable(),
      text: z.string(),
      t: nullableSeconds,
    }),
  ),
  open_questions: z.array(z.string()),
  people_mentioned: z.array(z.object({ name: z.string(), context: z.string() })),
  amounts: z.array(z.object({ value: z.string(), context: z.string(), t: nullableSeconds })),
  /** Tone of what was said (agreement, friction, progress), never people's emotions (EU AI Act art. 5). */
  sentiment: z.object({
    overall: z.enum(["positive", "neutral", "negative", "mixed"]),
    notes: z.string(),
  }),
  infographic: z.object({
    headline: z.string(),
    key_figures: z.array(z.object({ label: z.string(), value: z.string() })).max(6),
    highlights: z.array(z.string()).max(5),
    next_steps: z.array(z.string()).max(5),
  }),
});

export type AnalysisV1 = z.infer<typeof AnalysisV1>;
export type InfographicSpec = AnalysisV1["infographic"];
