import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { slugify } from "../build";
import { registerFonts } from "./fonts";
import { type PdfData, type PdfLabels, RecordingPdf } from "./recording-pdf";

export async function renderRecordingPdf(data: PdfData, labels: PdfLabels): Promise<Buffer> {
  registerFonts();
  // biome-ignore lint/suspicious/noExplicitAny: react-pdf expects a <Document> element
  return renderToBuffer(createElement(RecordingPdf, { data, labels }) as any);
}

export function pdfFileName(title: string, date: Date): string {
  return `${date.toISOString().slice(0, 10)}-${slugify(title) || "grabacion"}.pdf`;
}
