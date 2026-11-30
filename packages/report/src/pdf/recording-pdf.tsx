/** @jsxRuntime automatic @jsxImportSource react */
// (pragma: tsx/esbuild in the worker would otherwise compile JSX to classic React.createElement)
import type { ConversationDynamics, SpeakerStats, TimedSegment } from "@opennotetaker/audio";
import {
  type InsightBlock,
  type InsightFormat,
  layoutSpans,
  type StoredAnalysis,
  type VisualBlock,
  type VisualStatus,
  type VisualTone,
} from "@opennotetaker/prompts";
import { Document, Page, Path, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { parseEmphasis, plainText } from "../emphasis";
import { formatClock, formatIsoDate } from "../format";

/**
 * Branded report of a whole conversation. Visual language: each section is a pastel tinted
 * card with a title and a small badge; key figures are big and coloured; tasks are grouped
 * by owner. All content comes from validated JSON (never model HTML).
 */

/** Hex versions of the app's speaker palette (sky, emerald, violet, amber, rose, cyan). */
const SPEAKER_HEX = ["#0ea5e9", "#10b981", "#8b5cf6", "#f59e0b", "#f43f5e", "#06b6d4"];

const C = { fg: "#111111", muted: "#6b6b6b", line: "#e7e5e4", white: "#ffffff" };

/** Pastel tints for section cards: background, border, accent (titles, badges, big numbers). */
const TINT = {
  sand: { bg: "#fbf7ec", border: "#efe4c6", accent: "#7a5d14", badge: "#f1e6c6" },
  mint: { bg: "#eff8f1", border: "#cfe8d6", accent: "#1d6b3e", badge: "#d7eedd" },
  sky: { bg: "#eef5fc", border: "#cfe0f2", accent: "#1d5b96", badge: "#d6e6f6" },
  lilac: { bg: "#f4f1fc", border: "#ddd5f2", accent: "#53409c", badge: "#e4dcf6" },
  rose: { bg: "#fcf0f1", border: "#f2d3d7", accent: "#9c2f45", badge: "#f6dade" },
  stone: { bg: "#f7f6f4", border: "#e7e5e4", accent: "#44403c", badge: "#eceae7" },
} as const;
type Tint = keyof typeof TINT;
const FIGURE_TINTS: Tint[] = ["sky", "mint", "lilac", "sand"];
const INSIGHT_TINTS: Record<InsightFormat, Tint> = {
  draft: "sky",
  checklist: "mint",
  key_values: "sand",
  scorecard: "lilac",
  quotes: "stone",
  qa: "sky",
  timeline: "lilac",
  bullets: "rose",
};

const VISUAL_TINTS: Record<VisualTone, Tint> = {
  blue: "sky",
  teal: "mint",
  amber: "sand",
  violet: "lilac",
  rose: "rose",
  slate: "stone",
};
/** Decision states in the PDF: a coloured word (the label itself carries the meaning). */
const STATUS_HEX: Record<VisualStatus, string> = {
  agreed: "#1d6b3e",
  done: "#1d6b3e",
  in_progress: "#1d5b96",
  pending: "#57534e",
  postponed: "#9a4a12",
  undecided: "#57534e",
  blocked: "#9c2f45",
};

const s = StyleSheet.create({
  page: {
    paddingTop: 70,
    paddingBottom: 54,
    paddingHorizontal: 40,
    fontFamily: "Geist",
    fontSize: 9.5,
    color: C.fg,
    lineHeight: 1.45,
  },
  header: {
    position: "absolute",
    top: 22,
    left: 40,
    right: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 9,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 6 },
  brandName: { fontSize: 10, fontWeight: 600 },
  headerMeta: { fontSize: 8, color: C.muted },
  footerLeft: {
    position: "absolute",
    bottom: 18,
    left: 40,
    height: 20,
    fontSize: 8,
    lineHeight: 1,
    fontWeight: 400,
    color: C.muted,
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  pill: {
    fontSize: 8,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    alignSelf: "flex-start",
  },
  title: { fontSize: 22, fontWeight: 700, marginTop: 8, lineHeight: 1.2 },
  subtitle: { fontSize: 11, color: "#44403c", marginTop: 4, fontWeight: 500 },
  card: { borderRadius: 10, borderWidth: 1, padding: 12, marginTop: 10 },
  cardHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 7,
  },
  cardTitle: { fontSize: 11.5, fontWeight: 700 },
  inner: {
    backgroundColor: C.white,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: C.line,
    padding: 9,
  },
  row: { flexDirection: "row", gap: 6, marginBottom: 3.5 },
  dot: { width: 3.5, height: 3.5, borderRadius: 2, marginTop: 5 },
  time: { fontFamily: "GeistMono", fontSize: 7.5, color: C.muted },
  muted: { color: C.muted },
  figures: { flexDirection: "row", gap: 8, marginTop: 12 },
  figure: { flex: 1, borderRadius: 10, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 11 },
  figureValue: { fontSize: 18, fontWeight: 700, lineHeight: 1.15 },
  figureLabel: { fontSize: 8, marginTop: 3 },
  checkbox: {
    width: 8.5,
    height: 8.5,
    borderWidth: 1,
    borderColor: "#a8a29e",
    borderRadius: 4.5,
    marginTop: 2,
  },
  avatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  bar: { height: 6, borderRadius: 3, backgroundColor: "#eceae7", marginTop: 3 },
  th: { fontSize: 7.5, color: C.muted, flex: 1 },
  td: { fontSize: 8.5, flex: 1 },
  tr: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 4.5,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  turn: { flexDirection: "row", gap: 10, marginBottom: 7 },
  turnSide: { width: 78 },
  speaker: { fontSize: 8.5, fontWeight: 600 },
  h2: { fontSize: 13, fontWeight: 700, marginBottom: 8 },
});

export interface PdfLabels {
  generatedWith: string;
  tldr: string;
  keyPoints: string;
  decisions: string;
  tasks: string;
  deadlines: string;
  commitments: string;
  openQuestions: string;
  forYou: string;
  talkTime: string;
  topics: string;
  transcript: string;
  dynamics: string;
  dynamicsPace: string;
  dynamicsResponse: string;
  dynamicsInterruptions: string;
  dynamicsMonologue: string;
  dynamicsQuestions: string;
  dynamicsFillers: string;
  dynamicsNote: string;
  executive: string;
  report: string;
  infographic: string;
  visualStatus: Record<VisualStatus, string>;
  outcomes: string;
  risks: string;
  recommendation: string;
  noDate: string;
  unassigned: string;
  done: string;
  badgeEssential: string;
  badgeAgreed: string;
  badgeNextSteps: string;
  badgeWatch: string;
  badgeAnalytics: string;
  fmtDraft: string;
  fmtChecklist: string;
  fmtKeyValues: string;
  fmtScorecard: string;
  fmtQuotes: string;
  fmtQa: string;
  fmtTimeline: string;
  fmtBullets: string;
}

export interface PdfData {
  title: string;
  typeLabel: string;
  dateLabel: string;
  durationLabel: string;
  generatedAt: string;
  analysis: StoredAnalysis | null;
  stats: SpeakerStats | null;
  dynamics: ConversationDynamics | null;
  segments: TimedSegment[];
  speakers: Record<string, { name: string; colorIndex: number }>;
  tasks: { text: string; owner: string | null; dueDate: string | null; done: boolean }[];
}

const FORMAT_LABEL: Record<InsightFormat, Exclude<keyof PdfLabels, "visualStatus">> = {
  draft: "fmtDraft",
  checklist: "fmtChecklist",
  key_values: "fmtKeyValues",
  scorecard: "fmtScorecard",
  quotes: "fmtQuotes",
  qa: "fmtQa",
  timeline: "fmtTimeline",
  bullets: "fmtBullets",
};

/** Model text with safe `**bold**` emphasis as nested <Text> runs. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {parseEmphasis(text).map((r, i) =>
        r.strong ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static runs of one string
          <Text key={i} style={{ fontWeight: 600 }}>
            {r.text}
          </Text>
        ) : (
          r.text
        ),
      )}
    </>
  );
}

function Logo() {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24">
      <Rect x={0} y={0} width={24} height={24} rx={6} fill={C.fg} />
      <Path
        d="M5 11v2M8.5 8v8M12 5.5v13M15.5 9v6M19 11v2"
        stroke="#ffffff"
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function VisualRows({ blocks, labels }: { blocks: VisualBlock[]; labels: PdfLabels }) {
  const spans = layoutSpans(blocks);
  const rows: { block: VisualBlock; flex: number }[][] = [];
  blocks.forEach((block, i) => {
    const span = spans[i] ?? "full";
    const prev = rows.at(-1);
    if (span !== "full" && prev && prev.length === 1 && prev[0]?.flex !== 3) {
      prev.push({ block, flex: span === "wide" ? 2 : 1 });
    } else rows.push([{ block, flex: span === "full" ? 3 : span === "wide" ? 2 : 1 }]);
  });
  return (
    <View>
      {rows.map((row) => (
        <View
          key={row.map((r) => r.block.title).join("|")}
          style={{ flexDirection: "row", gap: 10 }}
        >
          {row.map(({ block, flex }) => (
            <View key={block.title} style={{ flex }}>
              <Section
                title={block.title}
                badge={block.badge ?? undefined}
                tint={VISUAL_TINTS[block.tone]}
              >
                {block.intro && block.kind !== "quote" ? (
                  <Text style={{ marginBottom: 6 }}>{block.intro}</Text>
                ) : null}
                <VisualBody block={block} labels={labels} />
              </Section>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function VisualBody({ block, labels }: { block: VisualBlock; labels: PdfLabels }) {
  const tint = TINT[VISUAL_TINTS[block.tone]];
  const items = block.items;
  if (block.kind === "quote") {
    const q = items[0];
    return (
      <View>
        {q ? (
          <View style={[s.inner, { borderLeftWidth: 3, borderLeftColor: tint.accent }]}>
            <Text style={{ fontSize: 10.5, color: tint.accent }}>«{q.text}»</Text>
            {q.label ? <Text style={[s.muted, { marginTop: 3 }]}>— {q.label}</Text> : null}
          </View>
        ) : null}
        {block.intro ? <Text style={{ marginTop: 6 }}>{block.intro}</Text> : null}
      </View>
    );
  }
  if (block.kind === "steps" || block.kind === "figures") {
    return (
      <View style={{ flexDirection: "row", gap: 6 }}>
        {items.map((it, i) => (
          <View key={`${it.label}|${it.text}`} style={[s.inner, { flex: 1, alignItems: "center" }]}>
            {block.kind === "steps" ? (
              <>
                <Text style={{ fontWeight: 700, color: tint.accent }}>{i + 1}</Text>
                <Text style={{ fontWeight: 600, textAlign: "center" }}>{it.label}</Text>
                <Text style={[s.muted, { textAlign: "center", fontSize: 8 }]}>{it.text}</Text>
              </>
            ) : (
              <>
                <Text
                  style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.25, color: tint.accent }}
                >
                  {it.text}
                </Text>
                <Text style={[s.muted, { textAlign: "center", fontSize: 8, marginTop: 3 }]}>
                  {it.label}
                </Text>
              </>
            )}
          </View>
        ))}
      </View>
    );
  }
  if (block.kind === "status") {
    return (
      <View>
        {items.map((it) => (
          <View
            key={`${it.label}|${it.text}`}
            style={{
              flexDirection: "row",
              gap: 8,
              paddingVertical: 3,
              borderTopWidth: 1,
              borderTopColor: C.line,
            }}
            wrap={false}
          >
            <Text style={{ width: "28%", fontWeight: 600 }}>{it.label}</Text>
            <Text
              style={{
                width: "18%",
                fontWeight: 600,
                color: it.status ? STATUS_HEX[it.status] : C.muted,
              }}
            >
              {it.status ? labels.visualStatus[it.status] : ""}
            </Text>
            <Text style={[s.muted, { flex: 1 }]}>{it.text}</Text>
          </View>
        ))}
      </View>
    );
  }
  // cards and bullets: label in bold, then the text.
  return (
    <View>
      {items.map((it) => (
        <View key={`${it.label}|${it.text}`} style={s.row} wrap={false}>
          <View style={[s.dot, { backgroundColor: tint.accent }]} />
          <Text style={{ flex: 1 }}>
            {it.label ? <Text style={{ fontWeight: 600 }}>{it.label}: </Text> : null}
            {it.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Pill({ text, tint }: { text: string; tint: Tint }) {
  return (
    <Text style={[s.pill, { backgroundColor: TINT[tint].badge, color: TINT[tint].accent }]}>
      {text}
    </Text>
  );
}

/** Tinted section card with a title and a badge on the right. */
function Section({
  title,
  badge,
  tint,
  children,
  wrap = false,
}: {
  title: string;
  badge?: string;
  tint: Tint;
  children: React.ReactNode;
  wrap?: boolean;
}) {
  const t = TINT[tint];
  return (
    <View style={[s.card, { backgroundColor: t.bg, borderColor: t.border }]} wrap={wrap}>
      <View style={s.cardHead}>
        <Text style={[s.cardTitle, { color: C.fg }]}>{title}</Text>
        {badge ? <Pill text={badge} tint={tint} /> : null}
      </View>
      {children}
    </View>
  );
}

function Bullets({ items, color = C.muted }: { items: string[]; color?: string }) {
  return (
    <View>
      {items.map((t) => (
        <View key={t} style={s.row} wrap={false}>
          <View style={[s.dot, { backgroundColor: color }]} />
          <Text style={{ flex: 1 }}>
            <Rich text={t} />
          </Text>
        </View>
      ))}
    </View>
  );
}

function Insight({ block, labels }: { block: InsightBlock; labels: PdfLabels }) {
  const tint = INSIGHT_TINTS[block.format] ?? "stone";
  return (
    <Section
      title={block.title}
      badge={labels[FORMAT_LABEL[block.format]]}
      tint={tint}
      wrap={block.format === "draft"}
    >
      {block.intro ? <Text style={[s.muted, { marginBottom: 6 }]}>{block.intro}</Text> : null}
      <View style={s.inner}>
        {block.format === "draft" ? (
          <Text style={{ fontSize: 9.5, lineHeight: 1.45 }}>
            {plainText(block.body ?? "").replace(/\n{2,}/g, "\n")}
          </Text>
        ) : (
          block.items.map((it) => (
            <View key={`${it.label}-${it.text}`} style={s.row} wrap={false}>
              {block.format === "quotes" ? (
                <Text style={{ flex: 1 }}>
                  “{plainText(it.text)}” <Text style={s.muted}>— {it.speaker ?? ""}</Text>
                </Text>
              ) : (
                <>
                  {block.format === "checklist" ? (
                    <View style={s.checkbox} />
                  ) : (
                    <View style={[s.dot, { backgroundColor: TINT[tint].accent }]} />
                  )}
                  <Text style={{ flex: 1 }}>
                    {it.label ? <Text style={{ fontWeight: 600 }}>{it.label}: </Text> : null}
                    <Rich text={it.text} />
                    {it.score != null ? (
                      <Text style={{ color: TINT[tint].accent, fontWeight: 600 }}>
                        {" "}
                        {it.score}/5
                      </Text>
                    ) : null}
                  </Text>
                </>
              )}
              {it.t != null ? <Text style={s.time}>{formatClock(it.t)}</Text> : null}
            </View>
          ))
        )}
      </View>
    </Section>
  );
}

const initial = (name: string) => name.trim().charAt(0).toUpperCase() || "?";

export function RecordingPdf({ data, labels }: { data: PdfData; labels: PdfLabels }) {
  const a = data.analysis;
  const turns: { speaker: string; start: number; text: string }[] = [];
  for (const seg of data.segments) {
    const last = turns.at(-1);
    if (last && last.speaker === seg.speaker) last.text += ` ${seg.text}`;
    else turns.push({ speaker: seg.speaker, start: seg.start, text: seg.text });
  }
  const colorOf = (label: string) =>
    SPEAKER_HEX[(data.speakers[label]?.colorIndex ?? 0) % SPEAKER_HEX.length];

  // Tasks grouped by owner (like a responsibility plan).
  const byOwner = new Map<string, PdfData["tasks"]>();
  for (const task of data.tasks) {
    const owner = task.owner ?? labels.unassigned;
    byOwner.set(owner, [...(byOwner.get(owner) ?? []), task]);
  }
  const owners = [...byOwner.entries()];

  return (
    <Document
      title={data.title}
      author="OpenNotetaker"
      creator="OpenNotetaker"
      producer="OpenNotetaker"
      language="es"
    >
      <Page size="A4" style={s.page}>
        <View style={s.header} fixed>
          <View style={s.brand}>
            <Logo />
            <Text style={s.brandName}>OpenNotetaker</Text>
          </View>
          <Text style={s.headerMeta}>{data.title}</Text>
        </View>
        <Text style={s.footerLeft} fixed>
          {labels.generatedWith} · {data.generatedAt}
        </Text>

        <View style={s.topRow}>
          <Pill text={data.typeLabel} tint="sand" />
          <Pill text={`${data.dateLabel} · ${data.durationLabel}`} tint="stone" />
        </View>
        <Text style={s.title}>{data.title}</Text>
        {a?.infographic.headline ? (
          <Text style={s.subtitle}>{plainText(a.infographic.headline)}</Text>
        ) : null}

        {a ? (
          <>
            {a.infographic.key_figures.length > 0 ? (
              <View style={s.figures}>
                {a.infographic.key_figures.slice(0, 4).map((f, i) => {
                  const tint = TINT[FIGURE_TINTS[i % FIGURE_TINTS.length] as Tint];
                  return (
                    <View
                      key={f.label}
                      style={[s.figure, { backgroundColor: tint.bg, borderColor: tint.border }]}
                    >
                      <Text style={[s.figureValue, { color: tint.accent }]}>{f.value}</Text>
                      <Text style={[s.figureLabel, { color: tint.accent }]}>{f.label}</Text>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {a.executive_summary ? (
              <Section title={labels.executive} badge={labels.badgeEssential} tint="sand">
                <Text style={{ fontSize: 10, lineHeight: 1.5 }}>
                  <Rich text={a.executive_summary.situation} />
                </Text>
                <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                  {a.executive_summary.outcomes.length > 0 ? (
                    <View style={[s.inner, { flex: 1 }]}>
                      <Text style={{ fontWeight: 600, color: TINT.mint.accent, marginBottom: 4 }}>
                        ✓ {labels.outcomes}
                      </Text>
                      <Bullets items={a.executive_summary.outcomes} color={TINT.mint.accent} />
                    </View>
                  ) : null}
                  {a.executive_summary.risks.length > 0 ? (
                    <View style={[s.inner, { flex: 1 }]}>
                      <Text style={{ fontWeight: 600, color: TINT.rose.accent, marginBottom: 4 }}>
                        ! {labels.risks}
                      </Text>
                      <Bullets items={a.executive_summary.risks} color={TINT.rose.accent} />
                    </View>
                  ) : null}
                </View>
                {a.executive_summary.recommendation ? (
                  <View
                    style={{ marginTop: 8, padding: 9, borderRadius: 7, backgroundColor: C.fg }}
                  >
                    <Text style={{ color: C.white }}>
                      <Text style={{ fontWeight: 700 }}>→ {labels.recommendation}: </Text>
                      {plainText(a.executive_summary.recommendation)}
                    </Text>
                  </View>
                ) : null}
              </Section>
            ) : null}

            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 3 }}>
                <Section title={labels.tldr} tint="sky">
                  <Text style={{ fontSize: 10.5, lineHeight: 1.5 }}>
                    <Rich text={a.summary.tldr} />
                  </Text>
                  {a.summary.bullets.length > 0 ? (
                    <View style={[s.inner, { marginTop: 8 }]}>
                      <Bullets items={a.summary.bullets} color={TINT.sky.accent} />
                    </View>
                  ) : null}
                </Section>
              </View>
              {a.decisions.length > 0 ? (
                <View style={{ flex: 2 }}>
                  <Section title={labels.decisions} badge={labels.badgeAgreed} tint="mint">
                    {a.decisions.map((d) => (
                      <View key={d.text} style={[s.inner, { marginBottom: 5 }]} wrap={false}>
                        <Text>
                          <Text style={{ color: TINT.mint.accent, fontWeight: 700 }}>✓ </Text>
                          <Rich text={d.text} />
                        </Text>
                        {d.t != null ? (
                          <Text style={[s.time, { marginTop: 2 }]}>{formatClock(d.t)}</Text>
                        ) : null}
                      </View>
                    ))}
                  </Section>
                </View>
              ) : null}
            </View>

            {owners.length > 0 ? (
              <Section title={labels.tasks} badge={labels.badgeNextSteps} tint="stone" wrap>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {owners.map(([owner, tasks], i) => {
                    const tint = TINT[FIGURE_TINTS[i % FIGURE_TINTS.length] as Tint];
                    return (
                      <View key={owner} style={[s.inner, { width: "48.8%" }]} wrap={false}>
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 7,
                            marginBottom: 6,
                          }}
                        >
                          <View style={[s.avatar, { backgroundColor: tint.badge }]}>
                            <Text style={{ fontSize: 9, fontWeight: 700, color: tint.accent }}>
                              {initial(owner)}
                            </Text>
                          </View>
                          <Text style={{ fontWeight: 600 }}>{owner}</Text>
                        </View>
                        {tasks.map((task) => (
                          <View key={task.text} style={s.row}>
                            <View
                              style={[
                                s.checkbox,
                                task.done
                                  ? { backgroundColor: tint.accent, borderColor: tint.accent }
                                  : {},
                              ]}
                            />
                            <View style={{ flex: 1 }}>
                              <Text
                                style={
                                  task.done
                                    ? { color: C.muted, textDecoration: "line-through" }
                                    : {}
                                }
                              >
                                {plainText(task.text)}
                              </Text>
                              <Text
                                style={{
                                  fontSize: 7.5,
                                  color: task.dueDate ? TINT.sand.accent : C.muted,
                                  fontWeight: 600,
                                }}
                              >
                                {task.dueDate ? formatIsoDate(task.dueDate) : labels.noDate}
                              </Text>
                            </View>
                          </View>
                        ))}
                      </View>
                    );
                  })}
                </View>
              </Section>
            ) : null}

            {a.deadlines.length > 0 || a.commitments.length > 0 || a.open_questions.length > 0 ? (
              <View style={{ flexDirection: "row", gap: 10 }} wrap={false}>
                {a.deadlines.length > 0 ? (
                  <View style={{ flex: 1 }}>
                    <Section title={labels.deadlines} tint="sand">
                      {a.deadlines.map((d) => (
                        <View key={d.text} style={[s.inner, { marginBottom: 5 }]}>
                          <Text style={{ fontWeight: 700, color: TINT.sand.accent, fontSize: 11 }}>
                            {d.date ? formatIsoDate(d.date) : d.date_text}
                          </Text>
                          <Text>{plainText(d.text)}</Text>
                        </View>
                      ))}
                    </Section>
                  </View>
                ) : null}
                {a.commitments.length > 0 ? (
                  <View style={{ flex: 1 }}>
                    <Section title={labels.commitments} tint="lilac">
                      {a.commitments.map((c) => (
                        <View key={c.text} style={[s.inner, { marginBottom: 5 }]}>
                          <Text>{plainText(c.text)}</Text>
                          <Text style={{ fontSize: 8, color: TINT.lilac.accent, fontWeight: 600 }}>
                            {c.who}
                            {c.to_whom ? ` → ${c.to_whom}` : ""}
                          </Text>
                        </View>
                      ))}
                    </Section>
                  </View>
                ) : null}
                {a.open_questions.length > 0 ? (
                  <View style={{ flex: 1 }}>
                    <Section title={labels.openQuestions} tint="rose">
                      <View style={s.inner}>
                        <Bullets items={a.open_questions} color={TINT.rose.accent} />
                      </View>
                    </Section>
                  </View>
                ) : null}
              </View>
            ) : null}

            {a.insights && a.insights.length > 0 ? (
              <View break>
                <Text style={s.h2}>{labels.forYou}</Text>
                {a.insights.map((b) => (
                  <Insight key={b.key} block={b} labels={labels} />
                ))}
              </View>
            ) : null}

            {(data.stats && data.stats.speakers.length > 0) || a.topics.length > 0 ? (
              <View style={{ flexDirection: "row", gap: 10 }} wrap={false}>
                {data.stats && data.stats.speakers.length > 0 ? (
                  <View style={{ flex: 1 }}>
                    <Section title={labels.talkTime} badge={labels.badgeAnalytics} tint="sky">
                      <View style={s.inner}>
                        {data.stats.speakers.map((sp) => (
                          <View key={sp.speaker} style={{ marginBottom: 5 }}>
                            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                              <Text style={{ fontWeight: 600 }}>
                                {data.speakers[sp.speaker]?.name ?? sp.speaker}
                              </Text>
                              <Text style={s.muted}>{Math.round(sp.share * 100)} %</Text>
                            </View>
                            <View style={s.bar}>
                              <View
                                style={{
                                  height: 6,
                                  borderRadius: 3,
                                  width: `${sp.share * 100}%`,
                                  backgroundColor: colorOf(sp.speaker),
                                }}
                              />
                            </View>
                          </View>
                        ))}
                      </View>
                    </Section>
                  </View>
                ) : null}
                {a.topics.length > 0 ? (
                  <View style={{ flex: 1 }}>
                    <Section title={labels.topics} tint="lilac">
                      <View style={s.inner}>
                        {a.topics.map((tp) => (
                          <View key={`${tp.name}-${tp.start}`} style={s.row}>
                            <Text style={[s.time, { width: 30 }]}>{formatClock(tp.start)}</Text>
                            <Text style={{ flex: 1 }}>
                              <Text style={{ fontWeight: 600 }}>{tp.name}. </Text>
                              <Text style={s.muted}>{plainText(tp.summary)}</Text>
                            </Text>
                          </View>
                        ))}
                      </View>
                    </Section>
                  </View>
                ) : null}
              </View>
            ) : null}

            {data.dynamics && data.dynamics.speakers.length > 0 ? (
              <Section title={labels.dynamics} tint="mint">
                <View style={s.inner}>
                  <View style={s.tr}>
                    <Text style={[s.th, { flex: 1.4 }]} />
                    <Text style={s.th}>{labels.dynamicsPace}</Text>
                    <Text style={s.th}>{labels.dynamicsResponse}</Text>
                    <Text style={s.th}>{labels.dynamicsInterruptions}</Text>
                    <Text style={s.th}>{labels.dynamicsMonologue}</Text>
                    <Text style={s.th}>{labels.dynamicsQuestions}</Text>
                    <Text style={s.th}>{labels.dynamicsFillers}</Text>
                  </View>
                  {data.dynamics.speakers.map((d) => (
                    <View key={d.speaker} style={s.tr}>
                      <Text
                        style={[s.td, { flex: 1.4, fontWeight: 600, color: colorOf(d.speaker) }]}
                      >
                        {data.speakers[d.speaker]?.name ?? d.speaker}
                      </Text>
                      <Text style={s.td}>{d.wpm} p/min</Text>
                      <Text style={s.td}>
                        {d.medianResponseS == null ? "—" : `${d.medianResponseS} s`}
                      </Text>
                      <Text style={s.td}>
                        {d.interruptionsMade} / {d.interruptionsReceived}
                      </Text>
                      <Text style={s.td}>{d.longestMonologueS} s</Text>
                      <Text style={s.td}>{d.questions}</Text>
                      <Text style={s.td}>{d.fillers}</Text>
                    </View>
                  ))}
                </View>
                <Text style={[s.muted, { fontSize: 7, marginTop: 5 }]}>{labels.dynamicsNote}</Text>
              </Section>
            ) : null}
          </>
        ) : null}

        {a?.visual && a.visual.blocks.length > 0 ? (
          <View break>
            <Text style={s.h2}>{labels.infographic}</Text>
            <View style={s.topRow}>
              <Pill text={a.visual.tag} tint="sky" />
            </View>
            <Text
              style={{
                fontSize: 15,
                fontWeight: 700,
                lineHeight: 1.3,
                marginTop: 6,
                marginBottom: 3,
              }}
            >
              {a.visual.title}
            </Text>
            <Text style={[s.muted, { marginBottom: 10 }]}>{a.visual.subtitle}</Text>
            <VisualRows blocks={a.visual.blocks} labels={labels} />
          </View>
        ) : null}

        {a?.report && a.report.sections.length > 0 ? (
          <View break>
            <Text style={s.h2}>{labels.report}</Text>
            {a.report.overview ? (
              <Text style={{ fontSize: 10.5, lineHeight: 1.5, marginBottom: 12 }}>
                <Rich text={a.report.overview} />
              </Text>
            ) : null}
            {a.report.sections.map((sec) => (
              <View key={sec.title} style={{ marginBottom: 12 }}>
                <Text style={[s.cardTitle, { color: C.fg, marginBottom: 4 }]} minPresenceAhead={40}>
                  {sec.title}
                </Text>
                {sec.intro ? (
                  <Text style={{ marginBottom: 4 }}>
                    <Rich text={sec.intro} />
                  </Text>
                ) : null}
                {sec.points.map((p) => (
                  <View key={`${p.label}-${p.text}`} style={s.row} wrap={false}>
                    <View style={[s.dot, { backgroundColor: C.muted }]} />
                    <Text style={{ flex: 1 }}>
                      {p.label ? <Text style={{ fontWeight: 600 }}>{p.label}: </Text> : null}
                      <Rich text={p.text} />
                      {p.t != null ? <Text style={s.muted}> · {formatClock(p.t)}</Text> : null}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ) : null}

        {turns.length > 0 ? (
          <View break={!!a}>
            <Text style={s.h2}>{labels.transcript}</Text>
            {turns.map((turn) => (
              <View key={`${turn.speaker}-${turn.start}`} style={s.turn} wrap={false}>
                <View style={s.turnSide}>
                  <Text style={[s.speaker, { color: colorOf(turn.speaker) }]}>
                    {data.speakers[turn.speaker]?.name ?? turn.speaker}
                  </Text>
                  <Text style={s.time}>{formatClock(turn.start)}</Text>
                </View>
                <Text style={{ flex: 1 }}>{turn.text}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </Page>
    </Document>
  );
}
