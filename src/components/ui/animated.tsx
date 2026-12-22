/**
 * Subtle motion for figures: bars grow to their new width and numbers roll
 * to their new value when data changes. Both snap instantly for people who
 * asked their system to reduce motion.
 */

import { useEffect, useState } from "react";
import {
  prefersReducedMotion,
  useAnimatedNumber,
} from "@/hooks/useAnimatedNumber";
import { cn } from "@/lib/utils";

export function AnimatedNumber({
  value,
  format,
}: {
  value: number;
  format: (n: number) => string;
}) {
  return <>{format(useAnimatedNumber(value))}</>;
}

/** Horizontal progress bar. Mounts empty and grows; later changes slide to the new width. */
export function AnimatedBar({
  pct,
  color,
  thick,
  minPct = 0,
}: {
  pct: number;
  color: string;
  thick?: boolean;
  minPct?: number;
}) {
  const target = Math.max(minPct, Math.min(100, pct));
  const [width, setWidth] = useState(prefersReducedMotion() ? target : 0);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setWidth(target));
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return (
    <div
      className={cn(
        "w-full overflow-hidden rounded-full bg-muted",
        thick ? "h-3.5" : "h-2.5",
      )}
      role="presentation"
    >
      <div
        className="h-full rounded-full [-webkit-print-color-adjust:exact] [print-color-adjust:exact] motion-safe:transition-[width] motion-safe:duration-500 motion-safe:ease-out"
        style={{ width: `${width}%`, backgroundColor: color }}
      />
    </div>
  );
}

/** Vertical column for charts. Same idea as AnimatedBar, growing upwards inside a parent of fixed height. */
export function AnimatedColumn({
  pct,
  color,
  className,
}: {
  pct: number;
  color: string;
  className?: string;
}) {
  // A value above zero always shows a sliver, so tiny months are not mistaken for empty ones.
  const target = pct > 0 ? Math.max(1.5, Math.min(100, pct)) : 0;
  const [height, setHeight] = useState(prefersReducedMotion() ? target : 0);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setHeight(target));
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return (
    <div
      className={cn(
        "w-full rounded-t-md [-webkit-print-color-adjust:exact] [print-color-adjust:exact] motion-safe:transition-[height] motion-safe:duration-500 motion-safe:ease-out",
        className,
      )}
      style={{ height: `${height}%`, backgroundColor: color }}
    />
  );
}
