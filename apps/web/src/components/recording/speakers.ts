import type { StoredAnalysis as AnalysisV1 } from "@opennotetaker/prompts";

const COLORS = [
  { dot: "bg-sky-500", bar: "bg-sky-500", text: "text-sky-700 dark:text-sky-300" },
  { dot: "bg-emerald-500", bar: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-300" },
  { dot: "bg-violet-500", bar: "bg-violet-500", text: "text-violet-700 dark:text-violet-300" },
  { dot: "bg-amber-500", bar: "bg-amber-500", text: "text-amber-700 dark:text-amber-300" },
  { dot: "bg-rose-500", bar: "bg-rose-500", text: "text-rose-700 dark:text-rose-300" },
  { dot: "bg-cyan-500", bar: "bg-cyan-500", text: "text-cyan-700 dark:text-cyan-300" },
] as const;

export type SpeakerInfo = {
  label: string;
  name: string;
  role: string | null;
  color: (typeof COLORS)[number];
  colorIndex: number;
};

/** Label → display info. Chunk-suffixed labels (S1-2) resolve through the analysis map. */
export function buildSpeakers(
  labels: string[],
  analysis: AnalysisV1 | null,
): Map<string, SpeakerInfo> {
  const byLabel = new Map(analysis?.speaker_map.map((s) => [s.label, s]) ?? []);
  const nameIndex = new Map<string, number>();
  const out = new Map<string, SpeakerInfo>();
  for (const label of labels) {
    if (out.has(label)) continue;
    const mapped = byLabel.get(label);
    const name = mapped?.suggested_name ?? label.replace(/^S/, "Hablante ");
    if (!nameIndex.has(name)) nameIndex.set(name, nameIndex.size);
    const colorIndex = (nameIndex.get(name) ?? 0) % COLORS.length;
    const color = COLORS[colorIndex] ?? COLORS[0];
    out.set(label, { label, name, role: mapped?.role ?? null, color, colorIndex });
  }
  return out;
}
