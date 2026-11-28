"use client";

import type { InsightBlock, InsightIcon } from "@opennotetaker/prompts";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  Check,
  Copy,
  GraduationCap,
  Heart,
  HelpCircle,
  Lightbulb,
  List,
  Mail,
  Quote,
  Rocket,
  Scale,
  Shield,
  Sparkles,
  Target,
  UserCheck,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { reanalyzeRecording } from "@/app/(app)/actions";
import { Emph } from "@/components/emph";
import { Button } from "@/components/ui/button";
import { plainText } from "@/lib/emphasis";
import { cn } from "@/lib/utils";
import { Timestamp } from "./player";

const ICONS: Record<InsightIcon, React.ComponentType<{ className?: string }>> = {
  mail: Mail,
  target: Target,
  alert: AlertTriangle,
  lightbulb: Lightbulb,
  graduation: GraduationCap,
  user_check: UserCheck,
  scale: Scale,
  quote: Quote,
  calendar: CalendarDays,
  list: List,
  chart: BarChart3,
  heart: Heart,
  shield: Shield,
  rocket: Rocket,
  question: HelpCircle,
};

function CopyButton({ text }: { text: string }) {
  const t = useTranslations("recording");
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      {copied ? t("copied") : t("insights.copy")}
    </button>
  );
}

function Score({ value }: { value: number }) {
  return (
    <span className="flex gap-0.5" role="img" aria-label={`${value}/5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span
          key={n}
          className={cn("h-1.5 w-4 rounded-full", n <= value ? "bg-foreground" : "bg-muted")}
        />
      ))}
    </span>
  );
}

function BlockBody({ block }: { block: InsightBlock }) {
  const items = block.items;
  switch (block.format) {
    case "draft":
      return (
        <p className="text-sm leading-relaxed whitespace-pre-line">{plainText(block.body ?? "")}</p>
      );
    case "checklist":
      return (
        <ul className="space-y-2 text-sm">
          {items.map((it) => (
            <li key={it.text} className="flex items-start gap-2.5">
              <span className="mt-0.5 size-4 shrink-0 rounded border border-foreground/30" />
              <span className="flex-1">
                {it.label && <span className="font-medium">{it.label}: </span>}
                <Emph text={it.text} />
              </span>
              <Timestamp t={it.t} />
            </li>
          ))}
        </ul>
      );
    case "key_values":
      return (
        <dl className="divide-y text-sm">
          {items.map((it) => (
            <div
              key={`${it.label}-${it.text}`}
              className="grid gap-1 py-2 first:pt-0 last:pb-0 sm:grid-cols-[180px_1fr]"
            >
              <dt className="text-muted-foreground">{it.label}</dt>
              <dd className="flex items-start justify-between gap-2">
                <Emph text={it.text} />
                <Timestamp t={it.t} />
              </dd>
            </div>
          ))}
        </dl>
      );
    case "scorecard":
      return (
        <ul className="space-y-3 text-sm">
          {items.map((it) => (
            <li key={`${it.label}-${it.text}`}>
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{it.label}</span>
                {it.score != null && <Score value={it.score} />}
              </div>
              <p className="mt-1 text-muted-foreground">
                <Emph text={it.text} /> <Timestamp t={it.t} />
              </p>
            </li>
          ))}
        </ul>
      );
    case "quotes":
      return (
        <ul className="space-y-3">
          {items.map((it) => (
            <li key={it.text} className="border-l-2 border-foreground/20 pl-3">
              <p className="text-[15px] leading-relaxed">“{plainText(it.text)}”</p>
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                {it.speaker}
                <Timestamp t={it.t} />
              </p>
            </li>
          ))}
        </ul>
      );
    case "qa":
      return (
        <ul className="space-y-3 text-sm">
          {items.map((it) => (
            <li key={`${it.label}-${it.text}`}>
              <p className="font-medium">{it.label}</p>
              <p className="mt-0.5 text-muted-foreground">
                <Emph text={it.text} /> <Timestamp t={it.t} />
              </p>
            </li>
          ))}
        </ul>
      );
    case "timeline":
      return (
        <ol className="relative space-y-3 border-l pl-4 text-sm">
          {items.map((it) => (
            <li key={`${it.label}-${it.text}`} className="relative">
              <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-foreground" />
              {it.label && <p className="text-xs text-muted-foreground">{it.label}</p>}
              <p>
                <Emph text={it.text} /> <Timestamp t={it.t} />
              </p>
            </li>
          ))}
        </ol>
      );
    default:
      return (
        <ul className="space-y-2 text-sm">
          {items.map((it) => (
            <li key={it.text} className="flex gap-2">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground/40" />
              <span className="flex-1">
                {it.label && <span className="font-medium">{it.label}: </span>}
                <Emph text={it.text} /> <Timestamp t={it.t} />
              </span>
            </li>
          ))}
        </ul>
      );
  }
}

/** Plain-text version of a block, for the copy button. */
function blockText(block: InsightBlock): string {
  if (block.format === "draft") return plainText(block.body ?? "");
  return [
    block.title,
    ...block.items.map((it) =>
      block.format === "quotes"
        ? `“${plainText(it.text)}” — ${it.speaker ?? ""}`
        : `- ${it.label ? `${it.label}: ` : ""}${plainText(it.text)}${it.score != null ? ` (${it.score}/5)` : ""}`,
    ),
  ].join("\n");
}

export function InsightsView({
  recordingId,
  insights,
  outdated,
}: {
  recordingId: string;
  insights: InsightBlock[];
  outdated: boolean;
}) {
  const t = useTranslations("recording.insights");
  const [pending, start] = useTransition();

  if (insights.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border bg-card p-6">
        <Sparkles className="size-5" />
        <p className="font-medium">{outdated ? t("outdatedTitle") : t("emptyTitle")}</p>
        <p className="text-sm text-muted-foreground">
          {outdated ? t("outdatedDescription") : t("emptyDescription")}
        </p>
        {outdated && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() => start(() => reanalyzeRecording(recordingId))}
          >
            <Sparkles /> {pending ? t("queued") : t("reanalyze")}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {insights.map((block) => {
        const Icon = ICONS[block.icon] ?? Sparkles;
        return (
          <section
            key={block.key}
            className={cn(
              "rounded-2xl border bg-card p-5",
              block.format === "draft" && "lg:col-span-2",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="flex items-center gap-2 font-medium">
                <span className="flex size-8 items-center justify-center rounded-lg bg-muted">
                  <Icon className="size-4" />
                </span>
                {block.title}
              </h3>
              <CopyButton text={blockText(block)} />
            </div>
            {block.intro && <p className="mt-2 text-sm text-muted-foreground">{block.intro}</p>}
            <div className="mt-4">
              <BlockBody block={block} />
            </div>
          </section>
        );
      })}
    </div>
  );
}
