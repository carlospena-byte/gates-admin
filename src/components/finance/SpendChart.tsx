/**
 * Smooth area chart of spending over a period, optionally against another
 * period (plotted by day index, so "Dec 1–18" lines up with "Nov 1–18").
 * Plain SVG: no chart library needed for two series.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { fromIso } from "@/lib/date-iso";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

interface Series {
  label: string;
  dates: string[];
  values: number[];
}

interface SpendChartProps {
  current: Series;
  previous?: Series | null;
  currency: string;
  locale: string;
  ariaLabel: string;
  className?: string;
}

const HEIGHT = 210;
const PAD = { top: 12, right: 12, bottom: 26, left: 46 };

/** Monotone cubic interpolation: smooth, never overshoots the data. */
function smoothPath(points: [number, number][]): string {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) return `M${points[0][0]},${points[0][1]}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1][0] - points[i][0]);
    slope.push((points[i + 1][1] - points[i][1]) / (dx[i] || 1));
  }
  const tangent: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    tangent.push(
      slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2,
    );
  }
  tangent.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const h = Math.hypot(a, b);
    if (h > 3) {
      tangent[i] = (3 * a * slope[i]) / h;
      tangent[i + 1] = (3 * b * slope[i]) / h;
    }
  }
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    d += ` C${x0 + dx[i] / 3},${y0 + (tangent[i] * dx[i]) / 3} ${x1 - dx[i] / 3},${y1 - (tangent[i + 1] * dx[i]) / 3} ${x1},${y1}`;
  }
  return d;
}

/** A round step so three grid lines land on friendly numbers ($1K, $2K, $3K). */
function niceStep(value: number): number {
  if (value <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  const n = value / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}

const GRID_LINES = 3;

function compactMoney(value: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function SpendChart({
  current,
  previous,
  currency,
  locale,
  ariaLabel,
  className,
}: SpendChartProps) {
  const uid = useId().replace(/:/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    observer.observe(el);
    setWidth(Math.floor(el.getBoundingClientRect().width));
    return () => observer.disconnect();
  }, []);

  const count = Math.max(current.values.length, previous?.values.length ?? 0);
  const step = useMemo(
    () =>
      niceStep(
        Math.max(0, ...current.values, ...(previous?.values ?? [])) /
          GRID_LINES,
      ),
    [current, previous],
  );
  const maxValue = step * GRID_LINES;

  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) =>
    PAD.left + (count <= 1 ? innerW / 2 : (i / (count - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / maxValue) * innerH;

  const toPoints = (values: number[]): [number, number][] =>
    values.map((v, i) => [x(i), y(v)]);
  const line = (values: number[]) => smoothPath(toPoints(values));
  const area = (values: number[]) => {
    if (values.length === 0) return "";
    return `${line(values)} L${x(values.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  };

  const dayLabel = (iso: string | undefined, long = false) => {
    const d = iso ? fromIso(iso) : null;
    return d
      ? d.toLocaleDateString(
          locale,
          long
            ? { weekday: "short", day: "numeric", month: "short" }
            : { day: "numeric", month: "short" },
        )
      : "";
  };

  const tickCount = Math.min(count, width < 420 ? 4 : 7);
  const ticks =
    count <= 1
      ? [0]
      : Array.from({ length: tickCount }, (_, k) =>
          Math.round((k / (tickCount - 1)) * (count - 1)),
        );
  const gridValues = Array.from(
    { length: GRID_LINES },
    (_, k) => step * (k + 1),
  );

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (count === 0 || innerW === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left - PAD.left) / innerW;
    setHover(Math.min(count - 1, Math.max(0, Math.round(ratio * (count - 1)))));
  };

  if (count === 0) return null;

  const tipLeft = hover !== null ? x(hover) : 0;
  const flip = width > 0 && tipLeft > width * 0.6;

  return (
    <div ref={wrapRef} className={cn("relative w-full select-none", className)}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          className="touch-pan-y overflow-visible"
        >
          <defs>
            <linearGradient id={`${uid}-cur`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor="hsl(147 32% 42%)"
                stopOpacity="0.38"
              />
              <stop
                offset="100%"
                stopColor="hsl(147 32% 42%)"
                stopOpacity="0.03"
              />
            </linearGradient>
          </defs>

          {gridValues.map((value) => (
            <g key={value}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(value)}
                y2={y(value)}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={y(value) + 4}
                textAnchor="end"
                className="fill-muted-foreground text-[11px] tabular-nums"
              >
                {compactMoney(value, currency, locale)}
              </text>
            </g>
          ))}
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={y(0)}
            y2={y(0)}
            className="stroke-border"
            strokeWidth={1}
          />

          {previous && previous.values.length > 0 && (
            <g className="text-[hsl(41_65%_50%)]">
              <path
                d={line(previous.values)}
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                strokeDasharray="6 4"
                strokeLinecap="round"
              />
            </g>
          )}

          <g className="text-gates-brand">
            <path d={area(current.values)} fill={`url(#${uid}-cur)`} />
            <path
              d={line(current.values)}
              fill="none"
              stroke="currentColor"
              strokeWidth={2.75}
              strokeLinecap="round"
            />
          </g>

          {ticks.map((i) => (
            <text
              key={i}
              x={x(i)}
              y={HEIGHT - 6}
              textAnchor={
                i === 0 ? "start" : i === count - 1 ? "end" : "middle"
              }
              className="fill-muted-foreground text-[11px]"
            >
              {dayLabel(current.dates[i] ?? previous?.dates[i])}
            </text>
          ))}

          {hover !== null && (
            <g>
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.top}
                y2={y(0)}
                className="stroke-muted-foreground/40"
                strokeDasharray="3 3"
              />
              {previous && hover < previous.values.length && (
                <circle
                  cx={x(hover)}
                  cy={y(previous.values[hover])}
                  r={4}
                  className="fill-background stroke-[hsl(41_65%_50%)]"
                  strokeWidth={2.5}
                />
              )}
              {hover < current.values.length && (
                <circle
                  cx={x(hover)}
                  cy={y(current.values[hover])}
                  r={4.5}
                  className="fill-background stroke-gates-brand"
                  strokeWidth={3}
                />
              )}
            </g>
          )}
        </svg>
      )}

      {hover !== null && width > 0 && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
          style={{
            left: tipLeft,
            transform: `translateX(${flip ? "calc(-100% - 12px)" : "12px"})`,
          }}
        >
          <p className="mb-1 font-semibold text-popover-foreground">
            {dayLabel(current.dates[hover] ?? previous?.dates[hover], true)}
          </p>
          {hover < current.values.length && (
            <p className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="size-2.5 rounded-full bg-gates-brand"
                  aria-hidden
                />{" "}
                {dayLabel(current.dates[hover])}
              </span>
              <span className="font-medium tabular-nums">
                {formatMoney(current.values[hover], currency)}
              </span>
            </p>
          )}
          {previous && hover < previous.values.length && (
            <p className="flex items-center justify-between gap-4 text-muted-foreground">
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="size-2.5 rounded-full bg-[hsl(41_65%_50%)]"
                  aria-hidden
                />{" "}
                {dayLabel(previous.dates[hover])}
              </span>
              <span className="tabular-nums">
                {formatMoney(previous.values[hover], currency)}
              </span>
            </p>
          )}
        </div>
      )}

      <div className="mt-2 flex items-center justify-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-gates-brand" aria-hidden />{" "}
          {current.label}
        </span>
        {previous && previous.values.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-full bg-[hsl(41_65%_50%)]"
              aria-hidden
            />{" "}
            {previous.label}
          </span>
        )}
      </div>
    </div>
  );
}
