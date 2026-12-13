/**
 * Big at-a-glance verdict for a scanned QR: green "Authorized" or red "Not valid".
 * The guard reads the colour first (often outdoors, one hand), so the icon and
 * title are large and the reason sits right under them.
 */

import { IconCheck, IconX } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

interface ScanResultHeroProps {
  ok: boolean;
  title: string;
  subtitle: string;
}

export function ScanResultHero({ ok, title, subtitle }: ScanResultHeroProps) {
  const Icon = ok ? IconCheck : IconX;
  return (
    <div
      role={ok ? "status" : "alert"}
      className={cn(
        "flex flex-col items-center gap-3 rounded-gates-lg px-6 py-8 text-center",
        ok ? "bg-gates-success-bg" : "bg-gates-error-bg",
      )}
    >
      <span className={cn("flex size-20 items-center justify-center rounded-full text-gates-text-inverse", ok ? "bg-gates-success" : "bg-gates-error")}>
        <Icon className="size-11" stroke={2.5} aria-hidden />
      </span>
      <p className={cn("text-3xl font-semibold", ok ? "text-gates-success" : "text-gates-error")}>{title}</p>
      <p className="text-base text-gates-text-primary">{subtitle}</p>
    </div>
  );
}
