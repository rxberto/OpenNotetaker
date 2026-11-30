import "server-only";
import { budgetExceeded, schema } from "@opennotetaker/db";
import {
  clampHighlight,
  Highlight,
  highlightMessages,
  highlightWindow,
} from "@opennotetaker/prompts";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getChatLlm, LlmNotConfiguredError } from "@/lib/server/llm";
import { RateLimiter } from "@/lib/server/tokens";

export interface HighlightView {
  id: string;
  t: number;
  start: number;
  end: number;
  title: string;
  summary: string;
}

/** Per recording: plenty for real use, a hard stop for a stuck button or a script. */
const MAX_PER_RECORDING = 60;
let limiter: RateLimiter | undefined;

export type HighlightError =
  | "not_ready"
  | "budget"
  | "not_configured"
  | "rate_limited"
  | "limit"
  | "failed";

export async function listHighlights(
  userId: string,
  recordingId: string,
): Promise<HighlightView[]> {
  const H = schema.highlights;
  const rows = await getDb()
    .select()
    .from(H)
    .where(and(eq(H.recordingId, recordingId), eq(H.userId, userId)))
    .orderBy(asc(H.startS));
  return rows.map((r) => ({
    id: r.id,
    t: r.t,
    start: r.startS,
    end: r.endS,
    title: r.title,
    summary: r.summary,
  }));
}

/**
 * The user tapped "Highlight" at second `t`: one small LLM call over the ~4 minutes before it
 * finds where that idea started and ended and sums it up. Billed to the ledger like the chat;
 * refused when the monthly cap is reached. The caller has already checked ownership.
 */
export async function createHighlight(
  userId: string,
  recording: {
    id: string;
    durationS: number | null;
    language: string | null;
    speakerNames: Record<string, string>;
  },
  t: number,
): Promise<{ ok: HighlightView } | { error: HighlightError }> {
  const db = getDb();
  limiter ??= new RateLimiter(10, 60_000);
  if (!limiter.allow(userId)) return { error: "rate_limited" };
  const H = schema.highlights;
  const [n] = await db.select({ n: count() }).from(H).where(eq(H.recordingId, recording.id));
  if ((n?.n ?? 0) >= MAX_PER_RECORDING) return { error: "limit" };

  const transcript = await db.query.transcripts.findFirst({
    where: eq(schema.transcripts.recordingId, recording.id),
    orderBy: desc(schema.transcripts.createdAt),
    columns: { segments: true, language: true },
  });
  if (!transcript || highlightWindow(transcript.segments, t).length === 0)
    return { error: "not_ready" };
  if (process.env.AI_PROVIDERS !== "fixtures" && (await budgetExceeded(db)))
    return { error: "budget" };

  let llm: Awaited<ReturnType<typeof getChatLlm>>;
  try {
    llm = await getChatLlm();
  } catch (err) {
    return { error: err instanceof LlmNotConfiguredError ? "not_configured" : "failed" };
  }
  let result: { data: Highlight; usage: { units: number; unit: string; costEur: number } };
  try {
    result = await llm.generateStructured(
      Highlight,
      highlightMessages({
        segments: transcript.segments,
        t,
        language: transcript.language ?? recording.language ?? "es",
        speakerNames: recording.speakerNames,
      }),
      { maxTokens: 2000, effort: "low" },
    );
  } catch {
    return { error: "failed" };
  }
  const h = clampHighlight(result.data, t, recording.durationS ?? 0);
  const [row] = await db.transaction(async (tx) => {
    await tx.insert(schema.usageLedger).values({
      userId,
      recordingId: recording.id,
      provider: llm.id,
      kind: "llm",
      units: result.usage.units,
      unit: result.usage.unit,
      costEur: result.usage.costEur,
    });
    return tx
      .insert(H)
      .values({
        recordingId: recording.id,
        userId,
        t,
        startS: h.start,
        endS: h.end,
        title: h.title,
        summary: h.summary,
      })
      .returning();
  });
  if (!row) return { error: "failed" };
  return {
    ok: {
      id: row.id,
      t: row.t,
      start: row.startS,
      end: row.endS,
      title: row.title,
      summary: row.summary,
    },
  };
}
