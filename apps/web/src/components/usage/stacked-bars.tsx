"use client";

import { useEffect, useId, useRef, useState } from "react";
import { eurDecimals, formatEur } from "@/lib/format";
import { useIntlLocale } from "@/lib/use-intl-locale";

export interface StackedDatum {
  key: string;
  label: string;
  /** Long label for tooltip / table (e.g. "28 nov"). */
  fullLabel: string;
  values: number[];
}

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
  const lc = useIntlLocale();
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  // Draw at the container's real width so labels keep their size on phones (a fixed viewBox
  // scaled down to a phone shrinks 10px text to ~5px).
  const box = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setMeasured(Math.round(e?.contentRect.width ?? 0)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const W = measured && measured > 0 ? Math.max(280, measured) : compact ? 380 : 640;
  const H = W >= 600 ? 240 : 190;
  // Fewer day labels when space is tight.
  const step = Math.max(tickEvery, Math.ceil((data.length * 22) / Math.max(1, W - 60)));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(...data.map((d) => d.values.reduce((a, b) => a + b, 0)), 0));
  const band = innerW / data.length;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const ticks = [0, max / 2, max];
  // One precision per axis and per table, so values line up ("0,050 €" never next to "0,10 €").
  const axisDecimals = eurDecimals(ticks);
  const valueDecimals = eurDecimals(
    data.flatMap((d) => [...d.values, d.values.reduce((a, b) => a + b, 0)]),
  );
  const format = (v: number) => formatEur(v, lc, valueDecimals);
  const formatAxis = (v: number) => formatEur(v, lc, axisDecimals);
  const totalOf = (d: StackedDatum) => d.values.reduce((a, b) => a + b, 0);
  // Tooltips only for days with spending: an empty day has nothing to explain.
  const active = hover != null && data[hover] && totalOf(data[hover]) > 0 ? data[hover] : null;
  // Keep the tooltip inside the chart, away from the axis labels.
  const tipLeft = hover != null ? ((PAD.left + band * hover + band / 2) / W) * 100 : 0;
  const tipShift = tipLeft < 25 ? "0%" : tipLeft > 75 ? "-100%" : "-50%";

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
      <div ref={box} className="relative">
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
                className="fill-muted-foreground text-[11px] tabular-nums"
              >
                {formatAxis(t)}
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
                      opacity={active == null || hover === i ? 1 : 0.45}
                    />
                  ) : (
                    <rect
                      key={series[j]?.label}
                      x={x}
                      y={yTop}
                      width={barW}
                      height={h}
                      fill={series[j]?.color}
                      opacity={active == null || hover === i ? 1 : 0.45}
                    />
                  );
                })}
                {i % step === 0 && (
                  <text
                    x={cx}
                    y={H - 8}
                    textAnchor="middle"
                    className="fill-muted-foreground text-[11px]"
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
            className="ont-frost pointer-events-none absolute top-0 z-10 min-w-36 rounded-lg border px-3 py-2 text-xs"
            style={{
              left: `${Math.max(tipLeft, ((PAD.left + 4) / W) * 100)}%`,
              transform: `translateX(${tipShift})`,
            }}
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
