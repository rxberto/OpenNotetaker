"use client";

import { useId, useState } from "react";
import { formatEur } from "@/lib/format";
import { useIntlLocale } from "@/lib/use-intl-locale";

const formatWith = (lc: string) => (v: number) => (v === 0 ? "0 €" : formatEur(v, lc));

export interface StackedDatum {
  key: string;
  label: string;
  /** Long label for tooltip / table (e.g. "28 nov"). */
  fullLabel: string;
  values: number[];
}

const H = 180;
const PAD = { top: 8, right: 8, bottom: 24, left: 44 };
const GAP = 2;

/** Rect with only the top corners rounded (data-end), square at the baseline. */
function topRounded(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const n = v / exp;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * exp;
}

/**
 * Stacked columns (one baseline, ≤24px bars, 2px surface gap between segments, 4px rounded
 * data-end), hairline grid, per-bar hover tooltip, legend, and a table view.
 */
export function StackedBars({
  data,
  series,
  tickEvery = 1,
  tableLabel,
  title,
  compact = false,
}: {
  data: StackedDatum[];
  series: { label: string; color: string }[];
  tickEvery?: number;
  tableLabel: string;
  title: string;
  /** Narrow cards: a smaller canvas so labels keep a readable size. */
  compact?: boolean;
}) {
  const format = formatWith(useIntlLocale());
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const W = compact ? 380 : 640;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(...data.map((d) => d.values.reduce((a, b) => a + b, 0)), 0));
  const band = innerW / data.length;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const ticks = [0, max / 2, max];
  const active = hover != null ? data[hover] : null;

  return (
    <figure className="space-y-3" aria-labelledby={`${id}-title`}>
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span id={`${id}-title`} className="text-sm font-medium">
          {title}
        </span>
        <span className="flex gap-3 text-xs text-muted-foreground">
          {series.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </span>
      </figcaption>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--viz-grid)"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 6}
                y={y(t) + 3}
                textAnchor="end"
                className="fill-muted-foreground text-[10px] tabular-nums"
              >
                {format(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = PAD.left + band * i + band / 2;
            let acc = 0;
            const total = d.values.reduce((a, b) => a + b, 0);
            const lastNonZero = d.values.reduce((last, v, j) => (v > 0 ? j : last), -1);
            return (
              <g key={d.key}>
                {d.values.map((v, j) => {
                  if (v <= 0) return null;
                  const yTop = y(acc + v);
                  const h = Math.max(0, y(acc) - yTop - (acc > 0 ? GAP : 0));
                  acc += v;
                  const x = cx - barW / 2;
                  return j === lastNonZero ? (
                    <path
                      key={series[j]?.label}
                      d={topRounded(x, yTop, barW, h, 4)}
                      fill={series[j]?.color}
                      opacity={hover == null || hover === i ? 1 : 0.45}
                    />
                  ) : (
                    <rect
                      key={series[j]?.label}
                      x={x}
                      y={yTop}
                      width={barW}
                      height={h}
                      fill={series[j]?.color}
                      opacity={hover == null || hover === i ? 1 : 0.45}
                    />
                  );
                })}
                {i % tickEvery === 0 && (
                  <text
                    x={cx}
                    y={H - 8}
                    textAnchor="middle"
                    className="fill-muted-foreground text-[10px]"
                  >
                    {d.label}
                  </text>
                )}
                {/* Hit target: the whole band, taller than the mark. */}
                {/* biome-ignore lint/a11y/noStaticElementInteractions: focusable SVG hit area; the table view is the accessible alternative */}
                <rect
                  x={PAD.left + band * i}
                  y={PAD.top}
                  width={band}
                  height={innerH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  tabIndex={total > 0 ? 0 : -1}
                  aria-label={`${d.fullLabel}: ${format(total)}`}
                />
              </g>
            );
          })}
        </svg>
        {active && hover != null && (
          <div
            className="pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
            style={{ left: `${((PAD.left + band * hover + band / 2) / W) * 100}%` }}
          >
            <p className="font-medium">{active.fullLabel}</p>
            {series.map((s, j) => (
              <p key={s.label} className="mt-1 flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-2 rounded-sm" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="tabular-nums">{format(active.values[j] ?? 0)}</span>
              </p>
            ))}
            <p className="mt-1 flex justify-between gap-3 border-t pt-1 font-medium">
              <span>Total</span>
              <span className="tabular-nums">
                {format(active.values.reduce((a, b) => a + b, 0))}
              </span>
            </p>
          </div>
        )}
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
          {tableLabel}
        </summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 font-normal" />
              {series.map((s) => (
                <th key={s.label} className="py-1 text-right font-normal">
                  {s.label}
                </th>
              ))}
              <th className="py-1 text-right font-normal">Total</th>
            </tr>
          </thead>
          <tbody>
            {data
              .filter((d) => d.values.some((v) => v > 0))
              .map((d) => (
                <tr key={d.key} className="border-t">
                  <td className="py-1">{d.fullLabel}</td>
                  {d.values.map((v, j) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed series order
                    <td key={j} className="py-1 text-right">
                      {format(v)}
                    </td>
                  ))}
                  <td className="py-1 text-right">{format(d.values.reduce((a, b) => a + b, 0))}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
