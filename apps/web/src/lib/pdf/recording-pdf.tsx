import type { ConversationDynamics, SpeakerStats, TimedSegment } from "@opennotetaker/audio";
import type { InsightBlock, StoredAnalysis } from "@opennotetaker/prompts";
import { Document, Page, Path, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { parseEmphasis, plainText } from "@/lib/emphasis";
import { formatClock, formatIsoDate } from "@/lib/format";

/** Hex versions of the app's speaker palette (sky, emerald, violet, amber, rose, cyan). */
const SPEAKER_HEX = ["#0ea5e9", "#10b981", "#8b5cf6", "#f59e0b", "#f43f5e", "#06b6d4"];

const C = { fg: "#0a0a0a", muted: "#6b6b6b", line: "#e5e5e5", soft: "#f5f5f5", accent: "#0a0a0a" };

const s = StyleSheet.create({
  page: {
    paddingTop: 72,
    paddingBottom: 56,
    paddingHorizontal: 48,
    fontFamily: "Geist",
    fontSize: 10,
    color: C.fg,
    lineHeight: 1.45,
  },
  header: {
    position: "absolute",
    top: 24,
    left: 48,
    right: 48,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 6 },
  brandName: { fontSize: 10, fontWeight: 600 },
  headerMeta: { fontSize: 8, color: C.muted },
  footerLeft: {
    position: "absolute",
    bottom: 20,
    left: 48,
    height: 20,
    fontSize: 8,
    lineHeight: 1,
    fontWeight: 400,
    color: C.muted,
  },
  chip: {
    fontSize: 8,
    color: C.muted,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignSelf: "flex-start",
  },
  meta: { fontSize: 9, color: C.muted, marginTop: 6 },
  title: { fontSize: 22, fontWeight: 700, marginTop: 8, lineHeight: 1.2 },
  tldr: { marginTop: 16, padding: 14, backgroundColor: C.soft, borderRadius: 8 },
  tldrLabel: {
    fontSize: 7.5,
    color: C.muted,
    letterSpacing: 0.8,
    fontWeight: 600,
    marginBottom: 4,
  },
  tldrText: { fontSize: 11, lineHeight: 1.5 },
  figures: { flexDirection: "row", gap: 8, marginTop: 12 },
  figure: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.line,
    borderLeftWidth: 3,
    borderLeftColor: "#0ea5e9",
    borderRadius: 8,
    padding: 10,
  },
  exec: { marginTop: 16, padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 8 },
  execRec: { marginTop: 10, padding: 10, backgroundColor: C.fg, color: "#ffffff", borderRadius: 6 },
  figureValue: { fontSize: 15, fontWeight: 700 },
  figureLabel: { fontSize: 8, color: C.muted, marginTop: 2 },
  h2: { fontSize: 12, fontWeight: 600, marginTop: 20, marginBottom: 8 },
  h3: { fontSize: 10.5, fontWeight: 600, marginBottom: 6 },
  row: { flexDirection: "row", gap: 6, marginBottom: 4 },
  bullet: { width: 3, height: 3, borderRadius: 2, backgroundColor: C.muted, marginTop: 5 },
  time: { fontFamily: "GeistMono", fontSize: 8, color: C.muted, width: 34 },
  mutedText: { color: C.muted },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 8, padding: 12, marginBottom: 10 },
  taskRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  checkbox: {
    width: 9,
    height: 9,
    borderWidth: 1,
    borderColor: C.muted,
    borderRadius: 2,
    marginTop: 2,
  },
  pill: {
    fontSize: 8,
    backgroundColor: C.soft,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    marginRight: 4,
  },
  bar: { height: 6, borderRadius: 3, backgroundColor: C.soft, marginTop: 3 },
  th: { fontSize: 8, color: C.muted, flex: 1 },
  td: { fontSize: 9, flex: 1 },
  tr: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  turn: { flexDirection: "row", gap: 10, marginBottom: 8 },
  turnSide: { width: 82 },
  speaker: { fontSize: 9, fontWeight: 600 },
  draft: { fontSize: 10, lineHeight: 1.55 },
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
  outcomes: string;
  risks: string;
  recommendation: string;
  noDate: string;
  unassigned: string;
  done: string;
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
      <Rect x={0} y={0} width={24} height={24} rx={6} fill={C.accent} />
      <Path
        d="M5 11v2M8.5 8v8M12 5.5v13M15.5 9v6M19 11v2"
        stroke="#ffffff"
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <View>
      {items.map((t) => (
        <View key={t} style={s.row} wrap={false}>
          <View style={s.bullet} />
          <Text style={{ flex: 1 }}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

function Insight({ block }: { block: InsightBlock }) {
  return (
    <View style={s.card} wrap={block.format === "draft"}>
      <Text style={s.h3}>{block.title}</Text>
      {block.intro ? <Text style={[s.mutedText, { marginBottom: 6 }]}>{block.intro}</Text> : null}
      {block.format === "draft" ? (
        <Text style={s.draft}>{plainText(block.body ?? "")}</Text>
      ) : (
        block.items.map((it) => (
          <View key={`${it.label}-${it.text}`} style={s.row} wrap={false}>
            {block.format === "quotes" ? (
              <Text style={{ flex: 1 }}>
                “{plainText(it.text)}” <Text style={s.mutedText}>— {it.speaker ?? ""}</Text>
              </Text>
            ) : (
              <>
                <View style={block.format === "checklist" ? s.checkbox : s.bullet} />
                <Text style={{ flex: 1 }}>
                  {it.label ? <Text style={{ fontWeight: 600 }}>{it.label}: </Text> : null}
                  <Rich text={it.text} />
                  {it.score != null ? <Text style={s.mutedText}> ({it.score}/5)</Text> : null}
                </Text>
              </>
            )}
            {it.t != null ? (
              <Text style={[s.time, { textAlign: "right" }]}>{formatClock(it.t)}</Text>
            ) : null}
          </View>
        ))
      )}
    </View>
  );
}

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

        <Text style={s.chip}>{data.typeLabel}</Text>
        <Text style={s.title}>{data.title}</Text>
        <Text style={s.meta}>
          {data.dateLabel} · {data.durationLabel}
        </Text>

        {a ? (
          <>
            {a.executive_summary ? (
              <View style={s.exec} wrap={false}>
                <Text style={s.tldrLabel}>{labels.executive.toUpperCase()}</Text>
                <Text style={{ fontSize: 10.5, lineHeight: 1.5 }}>
                  <Rich text={a.executive_summary.situation} />
                </Text>
                <View style={{ flexDirection: "row", gap: 14, marginTop: 10 }}>
                  {a.executive_summary.outcomes.length > 0 ? (
                    <View style={{ flex: 1 }}>
                      <Text style={[s.h3, { color: "#059669" }]}>{labels.outcomes}</Text>
                      {a.executive_summary.outcomes.map((o) => (
                        <View key={o} style={s.row}>
                          <View style={[s.bullet, { backgroundColor: "#10b981" }]} />
                          <Text style={{ flex: 1 }}>
                            <Rich text={o} />
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {a.executive_summary.risks.length > 0 ? (
                    <View style={{ flex: 1 }}>
                      <Text style={[s.h3, { color: "#d97706" }]}>{labels.risks}</Text>
                      {a.executive_summary.risks.map((r) => (
                        <View key={r} style={s.row}>
                          <View style={[s.bullet, { backgroundColor: "#f59e0b" }]} />
                          <Text style={{ flex: 1 }}>
                            <Rich text={r} />
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
                {a.executive_summary.recommendation ? (
                  <View style={s.execRec}>
                    <Text style={{ color: "#ffffff" }}>
                      <Text style={{ fontWeight: 600 }}>{labels.recommendation}: </Text>
                      {plainText(a.executive_summary.recommendation)}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={s.tldr}>
              <Text style={s.tldrLabel}>{labels.tldr.toUpperCase()}</Text>
              <Text style={s.tldrText}>
                <Rich text={a.summary.tldr} />
              </Text>
            </View>

            {a.infographic.key_figures.length > 0 ? (
              <View style={s.figures}>
                {a.infographic.key_figures.slice(0, 4).map((f) => (
                  <View key={f.label} style={s.figure}>
                    <Text style={s.figureValue}>{f.value}</Text>
                    <Text style={s.figureLabel}>{f.label}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {a.summary.bullets.length > 0 ? (
              <>
                <Text style={s.h2} minPresenceAhead={60}>
                  {labels.keyPoints}
                </Text>
                <Bullets items={a.summary.bullets} />
              </>
            ) : null}

            {a.decisions.length > 0 ? (
              <>
                <Text style={s.h2} minPresenceAhead={60}>
                  {labels.decisions}
                </Text>
                {a.decisions.map((d) => (
                  <View key={d.text} style={s.row} wrap={false}>
                    <Text style={s.time}>{d.t != null ? formatClock(d.t) : ""}</Text>
                    <Text style={{ flex: 1 }}>
                      <Rich text={d.text} />
                    </Text>
                  </View>
                ))}
              </>
            ) : null}

            {data.tasks.length > 0 ? (
              <View wrap>
                <Text style={s.h2} minPresenceAhead={60}>
                  {labels.tasks}
                </Text>
                {data.tasks.map((task) => (
                  <View key={task.text} style={s.taskRow} wrap={false}>
                    <View style={[s.checkbox, task.done ? { backgroundColor: C.fg } : {}]} />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={task.done ? { color: C.muted, textDecoration: "line-through" } : {}}
                      >
                        {task.text}
                      </Text>
                      <View style={{ flexDirection: "row", marginTop: 3 }}>
                        <Text style={s.pill}>{task.owner ?? labels.unassigned}</Text>
                        <Text style={s.pill}>
                          {task.dueDate ? formatIsoDate(task.dueDate) : labels.noDate}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            {a.deadlines.length > 0 || a.commitments.length > 0 ? (
              <View style={{ flexDirection: "row", gap: 12 }} wrap={false}>
                {a.deadlines.length > 0 ? (
                  <View style={{ flex: 1 }}>
                    <Text style={s.h2} minPresenceAhead={60}>
                      {labels.deadlines}
                    </Text>
                    {a.deadlines.map((d) => (
                      <View key={d.text} style={{ marginBottom: 6 }} wrap={false}>
                        <Text>{d.text}</Text>
                        <Text style={s.mutedText}>
                          {d.date ? formatIsoDate(d.date) : d.date_text}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {a.commitments.length > 0 ? (
                  <View style={{ flex: 1 }}>
                    <Text style={s.h2} minPresenceAhead={60}>
                      {labels.commitments}
                    </Text>
                    {a.commitments.map((c) => (
                      <View key={c.text} style={{ marginBottom: 6 }} wrap={false}>
                        <Text>{c.text}</Text>
                        <Text style={s.mutedText}>
                          {c.who}
                          {c.to_whom ? ` → ${c.to_whom}` : ""}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}

            {a.open_questions.length > 0 ? (
              <>
                <Text style={s.h2} minPresenceAhead={60}>
                  {labels.openQuestions}
                </Text>
                <Bullets items={a.open_questions} />
              </>
            ) : null}

            {a.insights && a.insights.length > 0 ? (
              <>
                <Text style={s.h2} minPresenceAhead={60}>
                  {labels.forYou}
                </Text>
                {a.insights.map((b) => (
                  <Insight key={b.key} block={b} />
                ))}
              </>
            ) : null}

            {data.stats && data.stats.speakers.length > 0 ? (
              <View wrap={false}>
                <Text style={s.h2} minPresenceAhead={60}>
                  {labels.talkTime}
                </Text>
                {data.stats.speakers.map((sp) => (
                  <View key={sp.speaker} style={{ marginBottom: 6 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text>{data.speakers[sp.speaker]?.name ?? sp.speaker}</Text>
                      <Text style={s.mutedText}>
                        {Math.round(sp.share * 100)} % · {formatClock(sp.talkS)}
                      </Text>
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
            ) : null}

            {data.dynamics && data.dynamics.speakers.length > 0 ? (
              <View wrap={false}>
                <Text style={s.h2} minPresenceAhead={60}>
                  {labels.dynamics}
                </Text>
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
                    <Text style={[s.td, { flex: 1.4, fontWeight: 600, color: colorOf(d.speaker) }]}>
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
                <Text style={[s.mutedText, { fontSize: 7.5, marginTop: 4 }]}>
                  {labels.dynamicsNote}
                </Text>
              </View>
            ) : null}

            {a.topics.length > 0 ? (
              <>
                <Text style={s.h2} minPresenceAhead={60}>
                  {labels.topics}
                </Text>
                {a.topics.map((tp) => (
                  <View key={`${tp.name}-${tp.start}`} style={s.row} wrap={false}>
                    <Text style={s.time}>{formatClock(tp.start)}</Text>
                    <Text style={{ flex: 1 }}>
                      <Text style={{ fontWeight: 600 }}>{tp.name}. </Text>
                      <Text style={s.mutedText}>{tp.summary}</Text>
                    </Text>
                  </View>
                ))}
              </>
            ) : null}
          </>
        ) : null}

        {turns.length > 0 ? (
          <View break={!!a}>
            <Text style={[s.h2, { marginTop: 0 }]}>{labels.transcript}</Text>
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
