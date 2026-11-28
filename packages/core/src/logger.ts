import { type DestinationStream, type Logger, type LoggerOptions, pino } from "pino";

/**
 * Content must never reach the logs (CLAUDE.md → Reglas de seguridad).
 * Only IDs, durations, statuses and costs are allowed. These paths are a safety net,
 * not a licence to pass content to the logger.
 */
export const REDACTED_KEYS = [
  "text",
  "content",
  "prompt",
  "token",
  "accessToken",
  "refreshToken",
  "apiKey",
  "authorization",
  "transcript",
  "segments",
  "messages",
] as const;

const redactPaths = REDACTED_KEYS.flatMap((k) => [k, `*.${k}`, `*.*.${k}`]);

export function createLogger(
  name: string,
  options: LoggerOptions = {},
  destination?: DestinationStream,
): Logger {
  const config: LoggerOptions = {
    name,
    level: process.env.LOG_LEVEL ?? "info",
    ...options,
    redact: { paths: redactPaths, censor: "[redacted]" },
  };
  return destination ? pino(config, destination) : pino(config);
}

export type { Logger };
