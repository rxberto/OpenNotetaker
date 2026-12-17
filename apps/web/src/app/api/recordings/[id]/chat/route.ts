import { budgetExceeded, schema } from "@opennotetaker/db";
import {
  CHAT_RECORDING_PROMPT_VERSION,
  recordingChatSystemPrompt,
  recordingChatUserMessage,
} from "@opennotetaker/prompts";
import {
  nameSpeakersInAnalysis,
  speakerDirectory,
  speakerNameMap,
  speakerWord,
  withSpeakerNames,
} from "@opennotetaker/report";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { streamAnswer } from "@/lib/server/chat-stream";
import { getChatLlm, LlmNotConfiguredError } from "@/lib/server/llm";
import { getRecordingDetail, getUserSettings } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";
import { RateLimiter } from "@/lib/server/tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({
  message: z.string().trim().min(1).max(4000),
  quote: z.string().trim().max(1500).nullish(),
});

let limiter: RateLimiter | undefined;
const HISTORY = 20;

/**
 * Chat with one recording. Streams plain text; the full exchange is stored in chats/messages
 * and its cost in the usage ledger. Content is never logged.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "not_found" }, { status: 404 });

  limiter ??= new RateLimiter(20, 60_000);
  if (!limiter.allow(userId)) return Response.json({ error: "rate_limited" }, { status: 429 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const [detail, settings] = await Promise.all([
    getRecordingDetail(userId, id),
    getUserSettings(userId),
  ]);
  if (!detail) return Response.json({ error: "not_found" }, { status: 404 });
  if (process.env.AI_PROVIDERS !== "fixtures" && (await budgetExceeded(db))) {
    return Response.json({ error: "budget" }, { status: 402 });
  }

  let llm: Awaited<ReturnType<typeof getChatLlm>>;
  try {
    llm = await getChatLlm();
  } catch (err) {
    if (err instanceof LlmNotConfiguredError)
      return Response.json({ error: "not_configured" }, { status: 503 });
    throw err;
  }

  // One running conversation per user and recording.
  let chat = await db.query.chats.findFirst({
    where: and(eq(schema.chats.userId, userId), eq(schema.chats.recordingId, id)),
    orderBy: desc(schema.chats.createdAt),
  });
  if (!chat) {
    [chat] = await db
      .insert(schema.chats)
      .values({ userId, recordingId: id, title: detail.recording.title })
      .returning();
  }
  if (!chat) return Response.json({ error: "error" }, { status: 500 });
  const chatId = chat.id;

  const history = (
    await db.query.messages.findMany({
      where: eq(schema.messages.chatId, chatId),
      orderBy: desc(schema.messages.createdAt),
      limit: HISTORY,
    })
  ).reverse();
  const userContent = recordingChatUserMessage(parsed.data.message, parsed.data.quote);
  await db.insert(schema.messages).values({ chatId, role: "user", content: userContent });

  // The model reads (and so answers with) the names the transcript shows, never "S1".
  const word = speakerWord(settings?.locale);
  const names = speakerNameMap(
    speakerDirectory(
      [...new Set(detail.segments.map((s) => s.speaker))],
      detail.analysis,
      6,
      word,
      detail.recording.speakerNames,
    ),
  );
  const system = recordingChatSystemPrompt({
    title: detail.recording.title ?? detail.analysis?.title ?? "Grabación",
    recordedAt: formatDateTime(
      detail.recording.recordedAt,
      process.env.DEFAULT_TIMEZONE ?? "Europe/Madrid",
    ),
    segments: withSpeakerNames(detail.segments, names),
    analysis: detail.analysis && nameSpeakersInAnalysis(detail.analysis, names, word),
    persona: settings?.persona,
    useCases: settings?.useCases,
    contextProfile: settings?.contextProfile,
    glossary: settings?.glossary,
  });
  const turns = [
    { role: "system" as const, content: system },
    ...history
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
    { role: "user" as const, content: userContent },
  ];

  return streamAnswer({
    llm,
    turns,
    chatId,
    userId,
    recordingId: id,
    headers: { "X-Prompt-Version": CHAT_RECORDING_PROMPT_VERSION },
  });
}

/** Clears the conversation for this recording. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  await getDb()
    .delete(schema.chats)
    .where(and(eq(schema.chats.userId, userId), eq(schema.chats.recordingId, id)));
  return new Response(null, { status: 204 });
}
