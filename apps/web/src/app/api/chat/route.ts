import { budgetExceeded, schema } from "@opennotetaker/db";
import { CHAT_GLOBAL_PROMPT_VERSION } from "@opennotetaker/prompts";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { headerJson, streamAnswer } from "@/lib/server/chat-stream";
import { buildGlobalContext } from "@/lib/server/global-chat";
import { getChatLlm, LlmNotConfiguredError } from "@/lib/server/llm";
import { getUserSettings } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";
import { RateLimiter } from "@/lib/server/tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({
  chatId: z.string().uuid().nullish(),
  message: z.string().trim().min(1).max(4000),
  /** Ask only about these recordings (empty/omitted = all). */
  recordingIds: z.array(z.string().uuid()).max(20).nullish(),
});

let limiter: RateLimiter | undefined;
const HISTORY = 12;

/**
 * Chat across all of the user's recordings. Retrieval (Postgres FTS + recent index) picks what
 * the model sees; the response streams plain text with [R2 12:31] citations, and the sources
 * travel in X-Sources so the UI can link them. Content is never logged.
 */
export async function POST(request: Request) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });

  limiter ??= new RateLimiter(20, 60_000);
  if (!limiter.allow(userId)) return Response.json({ error: "rate_limited" }, { status: 429 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  const { chatId: requestedId, message, recordingIds } = parsed.data;

  const db = getDb();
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

  // Continue the user's own global conversation, or start one titled after the question.
  let chat = requestedId
    ? await db.query.chats.findFirst({
        where: and(
          eq(schema.chats.id, requestedId),
          eq(schema.chats.userId, userId),
          isNull(schema.chats.recordingId),
        ),
      })
    : undefined;
  if (requestedId && !chat) return Response.json({ error: "not_found" }, { status: 404 });
  if (!chat) {
    [chat] = await db
      .insert(schema.chats)
      .values({
        userId,
        recordingId: null,
        scope: recordingIds?.length ? recordingIds : null,
        title: message.slice(0, 80),
      })
      .returning();
  }
  if (!chat) return Response.json({ error: "error" }, { status: 500 });
  const chatId = chat.id;
  // The picker can change mid-conversation; the latest choice is remembered on the chat.
  let scope = chat.scope;
  if (recordingIds !== undefined && requestedId) {
    scope = recordingIds?.length ? recordingIds : null;
    await db.update(schema.chats).set({ scope }).where(eq(schema.chats.id, chatId));
  }

  const history = (
    await db.query.messages.findMany({
      where: eq(schema.messages.chatId, chatId),
      orderBy: desc(schema.messages.createdAt),
      limit: HISTORY,
    })
  ).reverse();
  await db.insert(schema.messages).values({ chatId, role: "user", content: message });

  const settings = await getUserSettings(userId);
  const timeZone = process.env.DEFAULT_TIMEZONE ?? "Europe/Madrid";
  // Retrieval uses the last question plus this one, so follow-ups ("¿y de eso qué más?") still find context.
  const lastQuestion = history.filter((m) => m.role === "user").at(-1)?.content ?? "";
  const { system, sources } = await buildGlobalContext(
    userId,
    `${lastQuestion} ${message}`,
    settings,
    timeZone,
  );

  const turns = [
    { role: "system" as const, content: system },
    ...history
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
    { role: "user" as const, content: message },
  ];
  return streamAnswer({
    llm,
    turns,
    chatId,
    userId,
    recordingId: null,
    citations: sources,
    headers: {
      "X-Chat-Id": chatId,
      "X-Sources": headerJson(sources),
      "X-Prompt-Version": CHAT_GLOBAL_PROMPT_VERSION,
    },
  });
}
