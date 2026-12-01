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

/** Where people actually speak, from ffmpeg's silencedetect (free, local). */
export interface SpeechProfile {
  /** Seconds that are not silence. */
  speechS: number;
  /** End of the last non-silent stretch (start of the trailing silence, or the duration). */
  lastSpeechEndS: number;
}

/** Parses `silencedetect` output (stderr). Pure, so it is unit-tested without ffmpeg. */
export function parseSilence(stderr: string, durationS: number): SpeechProfile {
  let silent = 0;
  let open: number | null = null;
  let lastSpeechEndS = durationS;
  for (const line of stderr.split("\n")) {
    const start = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (start) {
      open = Math.max(0, Number(start[1]));
      continue;
    }
    const end = /silence_end:\s*([\d.]+)/.exec(line);
    if (end && open !== null) {
      const endS = Math.min(durationS, Number(end[1]));
      silent += Math.max(0, endS - open);
      // Silence that runs to the very end of the file is trailing silence.
      if (endS >= durationS - 0.5) lastSpeechEndS = open;
      open = null;
    }
  }
  if (open !== null) {
    silent += Math.max(0, durationS - open);
    lastSpeechEndS = open;
  }
  return { speechS: Math.max(0, durationS - silent), lastSpeechEndS };
}

export async function speechProfile(
  file: string,
  durationS: number,
  ffmpeg = "ffmpeg",
): Promise<SpeechProfile> {
  const args = ["-hide_banner", "-nostats", "-i", file, "-vn"];
  args.push("-af", "silencedetect=noise=-40dB:d=2", "-f", "null", "-");
  const { stderr } = await run(ffmpeg, args, { timeout: 15 * 60_000, maxBuffer: 32 * 1024 * 1024 });
  return parseSilence(stderr, durationS);
}

/**
 * Writes only `keep` (sorted ranges of the original) joined together, as AAC in .m4a. Re-encoded
 * so cuts are exact and nothing outside `keep` survives in the file. Covers removing stretches
 * (keep = what's left) and extracting one (keep = that stretch).
 */
export async function keepAudio(
  input: string,
  output: string,
  keep: { start: number; end: number }[],
  ffmpeg = "ffmpeg",
): Promise<void> {
  if (keep.length === 0) throw new UnsupportedAudioError("nothing to keep");
  const parts = keep.map(
    (r, i) =>
      `[0:a]atrim=start=${r.start.toFixed(3)}:end=${r.end.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`,
  );
  const join =
    keep.length > 1
      ? `${keep.map((_, i) => `[a${i}]`).join("")}concat=n=${keep.length}:v=0:a=1[out]`
      : "[a0]anull[out]";
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-vn"];
  args.push("-filter_complex", [...parts, join].join(";"), "-map", "[out]");
  args.push("-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", output);
  try {
    await run(ffmpeg, args, { timeout: 30 * 60_000 });
  } catch {
    throw new UnsupportedAudioError("ffmpeg could not cut the audio");
  }
}

/** Removes [start, end) from the audio (see keepAudio). */
export async function cutAudio(
  input: string,
  output: string,
  span: { start: number; end: number; durationS: number },
  ffmpeg = "ffmpeg",
): Promise<void> {
  const keep = [
    { start: 0, end: span.start },
    { start: span.end, end: span.durationS },
  ].filter((r) => r.end - r.start > 0.05);
  await keepAudio(input, output, keep, ffmpeg);
}
