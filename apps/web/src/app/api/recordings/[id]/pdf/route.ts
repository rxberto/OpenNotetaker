import { conversationDynamics } from "@opennotetaker/audio";
import { loadWebEnv } from "@opennotetaker/config";
import { getTranslations } from "next-intl/server";
import { buildSpeakers } from "@/components/recording/speakers";
import { formatDateTime, formatDay, formatDuration } from "@/lib/format";
import type { PdfLabels } from "@/lib/pdf/recording-pdf";
import { pdfFileName, renderRecordingPdf } from "@/lib/pdf/render";
import { getRecordingDetail } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Branded PDF of the whole conversation: analysis, tasks, insights and full transcript. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await currentUserId();
  if (!userId) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const detail = await getRecordingDetail(userId, id);
  if (!detail) return new Response(null, { status: 404 });

  const tz = loadWebEnv().DEFAULT_TIMEZONE;
  const t = await getTranslations();
  const { recording, analysis, segments, stats, actionItems } = detail;
  const title = recording.title ?? analysis?.title ?? t("recording.untitled");
  const speakers = Object.fromEntries(
    [...buildSpeakers([...new Set(segments.map((s) => s.speaker))], analysis)].map(
      ([label, info]) => [label, { name: info.name, colorIndex: info.colorIndex }],
    ),
  );
  const labels = Object.fromEntries(
    (Object.keys(t.raw("pdf")) as (keyof PdfLabels)[]).map((k) => [k, t(`pdf.${k}`)]),
  ) as unknown as PdfLabels;

  const pdf = await renderRecordingPdf(
    {
      title,
      typeLabel: t(`meetingType.${analysis?.meeting_type ?? "other"}`),
      dateLabel: formatDateTime(recording.recordedAt, tz),
      durationLabel: formatDuration(recording.durationS),
      generatedAt: formatDay(new Date(), tz),
      analysis,
      stats,
      dynamics:
        stats?.dynamics ??
        (segments.length > 0
          ? conversationDynamics(segments, recording.language ?? analysis?.language ?? "es")
          : null),
      segments,
      speakers,
      tasks: actionItems.map((a) => ({
        text: a.text,
        owner: a.owner,
        dueDate: a.dueDate,
        done: a.status === "done",
      })),
    },
    labels,
  );

  const filename = pdfFileName(title, recording.recordedAt);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
