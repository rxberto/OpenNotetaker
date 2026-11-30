import type { StoredAnalysis } from "@opennotetaker/prompts";
import type { ShareParts } from "./share-parts";

/**
 * The analysis a shared page may send to the browser: ONLY the fields of the parts the owner
 * ticked. Everything rendered by client components ends up in the page payload, so hiding a
 * tab is not enough — what isn't shared must never leave the server. Never shared, whatever
 * the parts: "For you" blocks, conversation climate, sentiment notes and speaker roles.
 */
export function redactForShare(a: StoredAnalysis, parts: ShareParts): StoredAnalysis {
  const out: StoredAnalysis = {
    title: a.title,
    language: a.language,
    meeting_type: a.meeting_type,
    summary: { tldr: "", bullets: [] },
    speaker_map: [],
    topics: [],
    decisions: [],
    action_items: [],
    deadlines: [],
    commitments: [],
    open_questions: [],
    people_mentioned: [],
    amounts: [],
    sentiment: { overall: "neutral", notes: "" },
    infographic: { headline: "", key_figures: [], highlights: [], next_steps: [] },
    executive_summary: null,
  };
  if (parts.summary) {
    out.summary = a.summary;
    out.executive_summary = a.executive_summary ?? null;
    out.decisions = a.decisions;
    out.open_questions = a.open_questions;
    out.people_mentioned = a.people_mentioned;
    out.amounts = a.amounts;
    out.infographic = { ...out.infographic, key_figures: a.infographic.key_figures };
  }
  if (parts.report && a.report) out.report = a.report;
  if (parts.tasks) {
    out.action_items = a.action_items;
    out.deadlines = a.deadlines;
    out.commitments = a.commitments;
  }
  if (parts.infographic) {
    out.infographic = a.infographic;
    out.topics = a.topics;
    if (a.visual) out.visual = a.visual;
  }
  return out;
}
