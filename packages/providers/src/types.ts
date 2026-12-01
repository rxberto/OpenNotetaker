import type { Readable } from "node:stream";
import type { Usage } from "@opennotetaker/core";
import type { ZodType } from "zod";

/**
 * Provider interfaces (see docs/ARCHITECTURE.md → Interfaces de proveedor).
 * Adapters live in transcription/, llm/, storage/ and sources/ and are the ONLY place
 * allowed to import a provider SDK. Concrete adapters arrive in phase 1+.
 */

export interface Segment {
  start: number;
  end: number;
  speaker: string;
  text: string;
}

export interface AudioInput {
  path: string;
  mime: string;
  durationS: number;
}

export interface TranscriptionResult {
  segments: Segment[];
  language: string;
  durationS: number;
  usage: Usage;
}

export interface TranscriptionProvider {
  id: string;
  /** Model identifier stored with the transcript (idempotency key part). */
  readonly model: string;
  /** Max audio length the provider accepts; longer audio is chunked by ffmpeg. */
  maxDurationS?: number;
  /** List price in EUR for `durationS` seconds (logged before each paid request). */
  estimateCostEur?(durationS: number, opts?: { glossary?: boolean }): number;
  transcribe(
    input: AudioInput,
    opts: { language?: string; diarize: boolean; glossary?: string[] },
  ): Promise<TranscriptionResult>;
}

export interface Msg {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmOpts {
  model?: string;
  maxTokens?: number;
  temperature?: number;
  /** Cache the system prompt / fixed context where the provider supports it. */
  cacheSystem?: boolean;
  /** How much the model reasons before answering (Claude `output_config.effort`). */
  effort?: "low" | "medium" | "high";
}

export type ChatChunk = { type: "text"; text: string } | { type: "done"; usage: Usage };

export interface LlmProvider {
  id: string;
  readonly model: string;
  generateStructured<T>(
    schema: ZodType<T>,
    messages: Msg[],
    opts: LlmOpts,
  ): Promise<{ data: T; usage: Usage }>;
  chat(messages: Msg[], opts: LlmOpts): AsyncIterable<ChatChunk>;
  /** Plain-text answer about one image (the last user message is the question). */
  describeImage?(
    image: { data: Buffer; mime: "image/jpeg" | "image/png" },
    messages: Msg[],
    opts: LlmOpts,
  ): Promise<{ text: string; usage: Usage }>;
}

export interface StorageProvider {
  id: "drive" | "local" | "s3";
  put(path: string, data: Readable, mime: string): Promise<{ ref: string }>;
  get(ref: string): Promise<Readable>;
  getPlaybackUrl(ref: string): Promise<string>;
  delete(ref: string): Promise<void>;
}

export interface SourceItem {
  externalId: string;
  title?: string;
  recordedAt?: Date;
  durationS?: number;
}

export interface RecordingSource {
  id: "plaud" | "upload" | "api";
  listNew(cursor?: string): Promise<{ items: SourceItem[]; cursor: string }>;
  download(externalId: string): Promise<Readable>;
  /** Only called when the user explicitly enabled it (off by default). */
  deleteRemote?(externalId: string): Promise<void>;
}
