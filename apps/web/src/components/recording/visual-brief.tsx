import {
  layoutSpans,
  type Span,
  type VisualBlock,
  type VisualBrief as VisualBriefSpec,
  type VisualIcon,
  type VisualStatus,
  type VisualTone,
} from "@opennotetaker/prompts";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarDays,
  CheckSquare,
  Clock,
  Cpu,
  Euro,
  FileText,
  Folder,
  GitBranch,
  ImageIcon,
  Layers,
  LayoutGrid,
  Lightbulb,
  ListChecks,
  type LucideIcon,
  Mail,
  Mic,
  Rocket,
  Scale,
  ShieldCheck,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const ICONS: Record<VisualIcon, LucideIcon> = {
  grid: LayoutGrid,
  check: CheckSquare,
  flow: GitBranch,
  folder: Folder,
  mic: Mic,
  list: ListChecks,
  users: Users,
  building: Building2,
  trending: TrendingUp,
  chart: BarChart3,
  cpu: Cpu,
  clock: Clock,
  calendar: CalendarDays,
  money: Euro,
  file: FileText,
  shield: ShieldCheck,
  image: ImageIcon,
  layers: Layers,
  target: Target,
  alert: AlertTriangle,
  lightbulb: Lightbulb,
  mail: Mail,
  rocket: Rocket,
  scale: Scale,
};

/** Soft tinted panels (light) / low-alpha tints (dark), like a printed brief. */
const TONES: Record<VisualTone, { panel: string; accent: string; chip: string; bar: string }> = {
  blue: {
    bar: "border-sky-400",
    panel: "border-sky-200/70 bg-sky-50/80 dark:border-sky-400/15 dark:bg-sky-400/[0.06]",
    accent: "text-sky-700 dark:text-sky-300",
    chip: "border-sky-200 bg-sky-100/80 text-sky-800 dark:border-sky-400/20 dark:bg-sky-400/10 dark:text-sky-200",
  },
  teal: {
    bar: "border-teal-500",
    panel: "border-teal-200/70 bg-teal-50/80 dark:border-teal-400/15 dark:bg-teal-400/[0.06]",
    accent: "text-teal-700 dark:text-teal-300",
    chip: "border-teal-200 bg-teal-100/80 text-teal-800 dark:border-teal-400/20 dark:bg-teal-400/10 dark:text-teal-200",
  },
  amber: {
    bar: "border-amber-400",
    panel: "border-amber-200/70 bg-amber-50/80 dark:border-amber-400/15 dark:bg-amber-400/[0.06]",
    accent: "text-amber-700 dark:text-amber-300",
    chip: "border-amber-200 bg-amber-100/80 text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200",
  },
  violet: {
    bar: "border-violet-400",
    panel:
      "border-violet-200/70 bg-violet-50/80 dark:border-violet-400/15 dark:bg-violet-400/[0.06]",
    accent: "text-violet-700 dark:text-violet-300",
    chip: "border-violet-200 bg-violet-100/80 text-violet-800 dark:border-violet-400/20 dark:bg-violet-400/10 dark:text-violet-200",
  },
  rose: {
    bar: "border-rose-400",
    panel: "border-rose-200/70 bg-rose-50/80 dark:border-rose-400/15 dark:bg-rose-400/[0.06]",
    accent: "text-rose-700 dark:text-rose-300",
    chip: "border-rose-200 bg-rose-100/80 text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200",
  },
  slate: {
    bar: "border-slate-400",
    panel: "border-slate-200/80 bg-slate-50/80 dark:border-white/10 dark:bg-white/[0.03]",
    accent: "text-slate-700 dark:text-slate-300",
    chip: "border-slate-200 bg-white text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200",
  },
};

/** Decision states: colour AND a dot + word (never colour alone). */
const STATUS_STYLE: Record<VisualStatus, string> = {
  agreed:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-200",
  done: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-200",
  in_progress:
    "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-400/25 dark:bg-sky-400/10 dark:text-sky-200",
  pending:
    "border-dashed border-slate-300 bg-transparent text-slate-700 dark:border-white/20 dark:text-slate-200",
  postponed:
    "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-400/25 dark:bg-orange-400/10 dark:text-orange-200",
  undecided:
    "border-dashed border-slate-300 bg-transparent text-slate-600 dark:border-white/20 dark:text-slate-300",
  blocked:
    "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-200",
};
const FILLED: VisualStatus[] = ["agreed", "done", "in_progress", "postponed", "blocked"];

const SPAN: Record<Span, string> = {
  full: "md:col-span-3",
  wide: "md:col-span-2",
  narrow: "md:col-span-1",
};

/** The infographic as designed blocks, drawn from the validated JSON (never model HTML). */
export function VisualBrief({
  spec,
  meta,
}: {
  spec: VisualBriefSpec;
  meta: { date: string; duration: string };
}) {
  const spans = layoutSpans(spec.blocks);
  return (
    <div>
      <header>
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <span className={cn("rounded-full border px-2.5 py-0.5 font-medium", TONES.blue.chip)}>
            {spec.tag}
          </span>
          <span className="text-muted-foreground">
            {meta.date} · {meta.duration}
          </span>
        </p>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {spec.title}
        </h2>
        <p className="mt-1.5 text-sm font-medium text-muted-foreground sm:text-base">
          {spec.subtitle}
        </p>
      </header>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {spec.blocks.map((block, i) => (
          <Block key={`${block.kind}|${block.title}`} block={block} span={spans[i] ?? "full"} />
        ))}
      </div>
    </div>
  );
}

function Block({ block, span }: { block: VisualBlock; span: Span }) {
  const tone = TONES[block.tone];
  const Icon = ICONS[block.icon];
  return (
    <section className={cn("min-w-0 rounded-2xl border p-4 sm:p-5", tone.panel, SPAN[span])}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-2 text-base font-semibold sm:text-lg">
          <Icon className={cn("size-4 shrink-0", tone.accent)} aria-hidden />
          <span className="min-w-0 text-balance">{block.title}</span>
        </h3>
        {block.badge && (
          <span className={cn("rounded-full border px-2.5 py-0.5 text-xs", tone.chip)}>
            {block.badge}
          </span>
        )}
      </div>
      {block.intro && block.kind !== "quote" && (
        <p className="mt-2 text-sm text-muted-foreground">{block.intro}</p>
      )}
      <BlockBody block={block} />
    </section>
  );
}

function BlockBody({ block }: { block: VisualBlock }) {
  const t = useTranslations("recording.infographic.status");
  const tone = TONES[block.tone];
  const items = block.items;
  switch (block.kind) {
    case "cards":
      return (
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {items.map((it) => {
            const I = it.icon ? ICONS[it.icon] : null;
            return (
              <div
                key={`${it.label}|${it.text}`}
                className="rounded-xl border border-black/5 bg-white/70 p-3 dark:border-white/10 dark:bg-white/[0.04]"
              >
                {it.label && (
                  <p className="flex items-center gap-1.5 text-sm font-semibold">
                    {I && <I className={cn("size-3.5", tone.accent)} aria-hidden />}
                    {it.label}
                  </p>
                )}
                <p className="mt-1 text-sm text-muted-foreground">{it.text}</p>
              </div>
            );
          })}
        </div>
      );
    case "steps":
      return (
        <ol className="mt-3 space-y-2 sm:grid sm:grid-flow-col sm:auto-cols-fr sm:gap-2.5 sm:space-y-0">
          {items.map((it, i) => (
            <li
              key={`${it.label}|${it.text}`}
              className="flex items-center gap-3 rounded-xl border border-black/5 bg-white/70 p-3 sm:flex-col sm:gap-0 sm:text-center dark:border-white/10 dark:bg-white/[0.04]"
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                  i === items.length - 1 ? "border-transparent bg-teal-500 text-white" : tone.chip,
                )}
              >
                {i + 1}
              </span>
              <div className="min-w-0">
                {it.label && (
                  <p className="text-sm font-semibold text-balance sm:mt-2">{it.label}</p>
                )}
                <p className="text-xs text-muted-foreground text-balance sm:mt-0.5">{it.text}</p>
              </div>
            </li>
          ))}
        </ol>
      );
    case "bullets":
      return (
        <ul className="mt-3 space-y-2.5">
          {items.map((it) => {
            const I = it.icon ? ICONS[it.icon] : null;
            return (
              <li key={`${it.label}|${it.text}`} className="flex gap-2.5 text-sm">
                {I ? (
                  <I className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                ) : (
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground" />
                )}
                <p>
                  {it.label && <span className="font-semibold">{it.label}: </span>}
                  <span className="text-muted-foreground">{it.text}</span>
                </p>
              </li>
            );
          })}
        </ul>
      );
    case "quote": {
      const q = items[0];
      return (
        <div className="mt-3 space-y-3">
          {q && (
            <blockquote
              className={cn("rounded-xl border-l-4 bg-white/80 p-4 dark:bg-white/[0.05]", tone.bar)}
            >
              <p className="text-sm italic sm:text-base">«{q.text}»</p>
              {q.label && (
                <footer className="mt-2 text-xs text-muted-foreground">— {q.label}</footer>
              )}
            </blockquote>
          )}
          {block.intro && <p className="text-sm text-muted-foreground">{block.intro}</p>}
        </div>
      );
    }
    case "status": {
      const pill = (status: VisualStatus) => (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs whitespace-nowrap",
            STATUS_STYLE[status],
          )}
        >
          {FILLED.includes(status) && (
            <span className="size-1.5 rounded-full bg-current" aria-hidden />
          )}
          {t(status)}
        </span>
      );
      return (
        <>
          <ul className="mt-3 space-y-2 sm:hidden">
            {items.map((it) => (
              <li
                key={`${it.label}|${it.text}`}
                className="rounded-xl border border-black/5 bg-white/70 p-3 dark:border-white/10 dark:bg-white/[0.04]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{it.label}</p>
                  {it.status && pill(it.status)}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{it.text}</p>
              </li>
            ))}
          </ul>
          <table className="mt-3 hidden w-full text-left text-sm sm:table">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1.5 pr-3 font-medium">{t("topic")}</th>
                <th className="py-1.5 pr-3 font-medium">{t("state")}</th>
                <th className="py-1.5 font-medium">{t("detail")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr
                  key={`${it.label}|${it.text}`}
                  className="border-t border-black/5 dark:border-white/10"
                >
                  <td className="py-2 pr-3 align-top font-medium">{it.label}</td>
                  <td className="py-2 pr-3 align-top">{it.status && pill(it.status)}</td>
                  <td className="py-2 align-top text-muted-foreground">{it.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    }
    case "figures":
      return (
        <div
          className={cn(
            "mt-3 grid grid-cols-2 gap-2.5",
            items.length === 3 && "sm:grid-cols-3",
            items.length >= 4 && "sm:grid-cols-4",
          )}
        >
          {items.map((it) => (
            <div
              key={`${it.label}|${it.text}`}
              className="rounded-xl border border-black/5 bg-white/70 p-3 dark:border-white/10 dark:bg-white/[0.04]"
            >
              <p className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">
                {it.text}
              </p>
              {it.label && <p className="mt-0.5 text-xs text-muted-foreground">{it.label}</p>}
            </div>
          ))}
        </div>
      );
  }
}
