import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { registerFonts } from "./fonts";
import { type PdfData, type PdfLabels, RecordingPdf } from "./recording-pdf";

export async function renderRecordingPdf(data: PdfData, labels: PdfLabels): Promise<Buffer> {
  registerFonts();
  // biome-ignore lint/suspicious/noExplicitAny: react-pdf expects a <Document> element
  return renderToBuffer(createElement(RecordingPdf, { data, labels }) as any);
}

/** "Reunión semanal con Acme" → "reunion-semanal-con-acme" */
export function pdfFileName(title: string, date: Date): string {
  const slug = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return `${date.toISOString().slice(0, 10)}-${slug || "grabacion"}.pdf`;
}
