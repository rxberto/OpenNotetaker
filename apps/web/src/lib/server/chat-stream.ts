import "server-only";
import { schema } from "@opennotetaker/db";
import type { LlmProvider } from "@opennotetaker/providers";
import { getDb } from "@/lib/db";

type Turn = { role: "system" | "user" | "assistant"; content: string };

/**
 * Streams an LLM answer as plain text, then stores it (with its sources) and records its cost
 * in the usage ledger. Content is never logged; on failure the user sees a short notice.
 */
export function streamAnswer({
  llm,
  turns,
  chatId,
  userId,
  recordingId,
  citations,
  headers,
}: {
  llm: LlmProvider;
  turns: Turn[];
  chatId: string;
  userId: string;
  recordingId: string | null;
  citations?: { ref: string; recordingId: string; title: string }[];
  headers?: Record<string, string>;
}): Response {
  const db = getDb();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let answer = "";
      try {
        for await (const chunk of llm.chat(turns, { cacheSystem: true, maxTokens: 4000 })) {
          if (chunk.type === "text") {
            answer += chunk.text;
            controller.enqueue(encoder.encode(chunk.text));
            continue;
          }
          await db.insert(schema.messages).values({
            chatId,
            role: "assistant",
            content: answer,
            citations: citations ?? null,
            model: llm.model,
            costEur: chunk.usage.costEur,
          });
          if (chunk.usage.costEur > 0 || process.env.AI_PROVIDERS !== "fixtures") {
            await db.insert(schema.usageLedger).values({
              userId,
              recordingId,
              provider: llm.id,
              kind: "llm",
              units: chunk.usage.units,
              unit: chunk.usage.unit,
              costEur: chunk.usage.costEur,
            });
          }
        }
      } catch {
        controller.enqueue(
          encoder.encode("\n\n⚠️ No se pudo completar la respuesta. Inténtalo de nuevo."),
        );
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

/** Base64url JSON for a response header (titles may contain any character). */
export function headerJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}
