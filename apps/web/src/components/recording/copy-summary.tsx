"use client";

import type { StoredAnalysis as AnalysisV1 } from "@opennotetaker/prompts";
import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

/** Copies a clean Markdown summary (to paste in an email, Slack or notes). */
export function CopySummaryButton({ analysis }: { analysis: AnalysisV1 }) {
  const t = useTranslations("recording");
  const [copied, setCopied] = useState(false);
  const markdown = [
    `# ${analysis.title}`,
    "",
    analysis.summary.tldr,
    "",
    ...analysis.summary.bullets.map((b) => `- ${b}`),
    ...(analysis.decisions.length
      ? ["", "## Decisiones", ...analysis.decisions.map((d) => `- ${d.text}`)]
      : []),
    ...(analysis.action_items.length
      ? [
          "",
          "## Tareas",
          ...analysis.action_items.map(
            (a) =>
              `- [ ] ${a.text}${a.owner ? ` (${a.owner})` : ""}${a.due_text ? ` · ${a.due_text}` : ""}`,
          ),
        ]
      : []),
  ].join("\n");
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(markdown);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      {copied ? t("copied") : t("copySummary")}
    </button>
  );
}
