/** Selectable models per provider (ids verified against each provider's docs, 2026-11-28). */
export const MODELS = {
  anthropic: [
    { id: "claude-sonnet-5-5", recommended: true },
    { id: "claude-opus-5-5", recommended: false },
    { id: "claude-haiku-5-5", recommended: false },
  ],
  mistral: [
    { id: "voxtral-small-transcribe-3", recommended: true },
    { id: "voxtral-mini-transcribe-3", recommended: false },
  ],
  elevenlabs: [
    { id: "scribe_v3", recommended: true },
    { id: "scribe_v2", recommended: false },
  ],
} as const;
