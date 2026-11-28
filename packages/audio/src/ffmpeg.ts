import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export interface ProbeResult {
  durationS: number;
  formatName: string;
  hasAudio: boolean;
  /** From the container's creation_time tag (e.g. iPhone voice memos), when present. */
  creationTime: Date | null;
}

export class UnsupportedAudioError extends Error {
  constructor(message = "File is not a supported audio file") {
    super(message);
    this.name = "UnsupportedAudioError";
  }
}

/**
 * Inspects the real container/streams with ffprobe (never trusts the extension or the
 * client-sent MIME type). Throws UnsupportedAudioError when there is no audio stream.
 */
export async function probeAudio(file: string, ffprobe = "ffprobe"): Promise<ProbeResult> {
  let stdout: string;
  try {
    ({ stdout } = await run(
      ffprobe,
      ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
      { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
    ));
  } catch {
    throw new UnsupportedAudioError();
  }
  const data = JSON.parse(stdout) as {
    format?: { duration?: string; format_name?: string; tags?: Record<string, string> };
    streams?: { codec_type?: string; duration?: string }[];
  };
  const audio = data.streams?.find((s) => s.codec_type === "audio");
  const durationS = Number(data.format?.duration ?? audio?.duration ?? Number.NaN);
  if (!audio || !Number.isFinite(durationS) || durationS <= 0) throw new UnsupportedAudioError();
  const created = data.format?.tags?.creation_time
    ? new Date(data.format.tags.creation_time)
    : null;
  const creationTime =
    created && !Number.isNaN(created.getTime()) && created <= new Date() ? created : null;
  return {
    durationS,
    formatName: data.format?.format_name ?? "unknown",
    hasAudio: true,
    creationTime,
  };
}

/** Mono, 16 kHz, 32 kbps MP3: tiny, lossless enough for speech, accepted by every STT API. */
export const NORMALIZED_MIME = "audio/mpeg";

export async function normalizeAudio(
  input: string,
  output: string,
  opts: { ffmpeg?: string; start?: number; duration?: number } = {},
): Promise<void> {
  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  if (opts.start !== undefined) args.push("-ss", String(opts.start));
  args.push("-i", input);
  if (opts.duration !== undefined) args.push("-t", String(opts.duration));
  args.push("-vn", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "32k", output);
  try {
    await run(opts.ffmpeg ?? "ffmpeg", args, { timeout: 30 * 60_000 });
  } catch {
    throw new UnsupportedAudioError("ffmpeg could not decode the audio");
  }
}
