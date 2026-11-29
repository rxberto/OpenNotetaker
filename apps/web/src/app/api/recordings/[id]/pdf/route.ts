import { loadWebEnv } from "@opennotetaker/config";
import { buildPdfData, pdfFileName, renderRecordingPdf, reportLabels } from "@opennotetaker/report";
import { getLocale, getTranslations } from "next-intl/server";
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

  const t = await getTranslations();
  const locale = await getLocale();
  const { recording, analysis, segments, stats, actionItems } = detail;
  const title = recording.title ?? analysis?.title ?? t("recording.untitled");
  const pdf = await renderRecordingPdf(
    buildPdfData(
      {
        title,
        recordedAt: recording.recordedAt,
        durationS: recording.durationS,
        language: recording.language,
        analysis,
        stats,
        segments,
        speakerNames: recording.speakerNames,
        tasks: actionItems.map((a) => ({
          text: a.text,
          owner: a.owner,
          dueDate: a.dueDate,
          done: a.status === "done",
        })),
      },
      {
        timeZone: loadWebEnv().DEFAULT_TIMEZONE,
        typeLabel: t(`meetingType.${analysis?.meeting_type ?? "other"}`),
        locale,
      },
    ),
    reportLabels(locale).pdf,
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
