import type { TimedSegment } from "./plan";

/**
 * Objective conversation dynamics computed from timestamps and text only.
 * Deliberately NO emotion, stress or lie inference: unreliable, and inferring emotions from
 * voice is prohibited at work and in education by the EU AI Act (art. 5(1)(f)).
 */

export interface SpeakerDynamics {
  speaker: string;
  words: number;
  /** Words per minute while speaking. */
  wpm: number;
  /** Times this speaker started talking while someone else was still talking. */
  interruptionsMade: number;
  interruptionsReceived: number;
  /** Median seconds between someone else finishing and this speaker starting. */
  medianResponseS: number | null;
  /** Longest uninterrupted stretch, seconds. */
  longestMonologueS: number;
  questions: number;
  fillers: number;
  topFillers: { word: string; count: number }[];
}

export interface ConversationDynamics {
  speakers: SpeakerDynamics[];
  /** Gaps of 3 s or more between turns. */
  longSilences: number;
  longestSilenceS: number;
  overlaps: number;
}

const FILLERS: Record<string, string[]> = {
  es: [
    "eh",
    "em",
    "ehm",
    "este",
    "o sea",
    "vale",
    "bueno",
    "pues",
    "en plan",
    "digamos",
    "tipo",
    "sabes",
    "¿no?",
  ],
  en: ["uh", "um", "erm", "like", "you know", "i mean", "basically", "actually", "so", "right?"],
};
const LONG_SILENCE_S = 3;
/** Gaps longer than this are a pause or topic change, not "time to answer". */
const MAX_RESPONSE_GAP_S = 20;
const OVERLAP_TOLERANCE_S = 0.3;

const countWords = (t: string) => (t.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) ?? []).length;

function countFillers(text: string, list: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  const lower = ` ${text.toLowerCase()} `;
  for (const filler of list) {
    const escaped = filler.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?<![\\p{L}])${escaped}(?![\\p{L}])`, "gu");
    const n = lower.match(re)?.length ?? 0;
    if (n > 0) counts.set(filler, n);
  }
  return counts;
}

const median = (xs: number[]) => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return (
    Math.round(
      (s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2) * 10,
    ) / 10
  );
};

export function conversationDynamics(
  segments: TimedSegment[],
  language = "es",
): ConversationDynamics {
  const fillerList = FILLERS[language.slice(0, 2)] ?? [];
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const acc = new Map<
    string,
    {
      words: number;
      talkS: number;
      made: number;
      received: number;
      responses: number[];
      questions: number;
      fillers: Map<string, number>;
    }
  >();
  const get = (sp: string) => {
    let a = acc.get(sp);
    if (!a) {
      a = {
        words: 0,
        talkS: 0,
        made: 0,
        received: 0,
        responses: [],
        questions: 0,
        fillers: new Map(),
      };
      acc.set(sp, a);
    }
    return a;
  };

  let longSilences = 0;
  let longestSilenceS = 0;
  let overlaps = 0;
  const monologue = new Map<string, number>();
  let run: { speaker: string; start: number; end: number } | null = null;

  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i] as TimedSegment;
    const a = get(s.speaker);
    a.words += countWords(s.text);
    a.talkS += Math.max(0, s.end - s.start);
    a.questions += (s.text.match(/\?/g) ?? []).length;
    for (const [w, n] of countFillers(s.text, fillerList))
      a.fillers.set(w, (a.fillers.get(w) ?? 0) + n);

    const prev = sorted[i - 1];
    if (prev && prev.speaker !== s.speaker) {
      const gap = s.start - prev.end;
      if (gap < -OVERLAP_TOLERANCE_S) {
        overlaps++;
        a.made++;
        get(prev.speaker).received++;
      } else if (gap <= MAX_RESPONSE_GAP_S) {
        a.responses.push(Math.max(0, gap));
      }
    }
    if (prev) {
      const gap = s.start - prev.end;
      if (gap >= LONG_SILENCE_S) longSilences++;
      longestSilenceS = Math.max(longestSilenceS, gap);
    }

    if (run && run.speaker === s.speaker) run.end = Math.max(run.end, s.end);
    else {
      if (run)
        monologue.set(run.speaker, Math.max(monologue.get(run.speaker) ?? 0, run.end - run.start));
      run = { speaker: s.speaker, start: s.start, end: s.end };
    }
  }
  if (run)
    monologue.set(run.speaker, Math.max(monologue.get(run.speaker) ?? 0, run.end - run.start));

  const speakers = [...acc.entries()]
    .map(([speaker, a]) => {
      const top = [...a.fillers.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3);
      return {
        speaker,
        words: a.words,
        wpm: a.talkS > 0 ? Math.round(a.words / (a.talkS / 60)) : 0,
        interruptionsMade: a.made,
        interruptionsReceived: a.received,
        medianResponseS: median(a.responses),
        longestMonologueS: Math.round(monologue.get(speaker) ?? 0),
        questions: a.questions,
        fillers: [...a.fillers.values()].reduce((x, y) => x + y, 0),
        topFillers: top.map(([word, count]) => ({ word, count })),
      };
    })
    .sort((x, y) => y.words - x.words);

  return {
    speakers,
    longSilences,
    longestSilenceS: Math.round(Math.max(0, longestSilenceS)),
    overlaps,
  };
}
