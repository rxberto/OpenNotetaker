import { spawn } from "node:child_process";
import type { Readable } from "node:stream";
import type { RecordingSource, SourceItem } from "@opennotetaker/providers";

export const FIXTURE_PLAUD_ID = "plaud-demo-1";

/**
 * Offline stand-in for a Plaud account (AI_PROVIDERS=fixtures): one recording, with 30 s of
 * synthetic audio from ffmpeg. Lets dev, e2e and screenshots exercise connect → sync →
 * download → pipeline → push without a real account.
 */
export class FixturePlaudSource implements RecordingSource {
  readonly id = "plaud" as const;

  constructor(private readonly ffmpegPath: string) {}

  async listNew(cursor?: string): Promise<{ items: SourceItem[]; cursor: string }> {
    const now = new Date();
    const item: SourceItem = {
      externalId: FIXTURE_PLAUD_ID,
      title: "Reunión semanal con Acme (Plaud)",
      recordedAt: new Date(now.getTime() - 60 * 60_000),
      durationS: 30,
    };
    return { items: [item], cursor: cursor ?? now.toISOString() };
  }

  async download(): Promise<Readable> {
    const ff = spawn(
      this.ffmpegPath,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=330:sample_rate=16000",
        "-t",
        "30",
        "-f",
        "mp3",
        "pipe:1",
      ],
      { stdio: ["ignore", "pipe", "ignore"] },
    );
    return ff.stdout;
  }
}
