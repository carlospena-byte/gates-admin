/**
 * Small (i) button that opens a popover explaining a field. Rendered inline
 * (no portal) so it keeps working inside a Sheet's focus trap.
 */

import { IconInfoCircle } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useI18n } from "@/i18n/useI18n";
import { cn } from "@/lib/utils";

export function FieldInfo({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  // Escape closes just this explanation: swallow it before the surrounding
  // Sheet's own Escape handler sees it.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("finance.account.hint.aria")}
          className={cn(
            "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <IconInfoCircle className="size-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        portal={false}
        side="top"
        align="center"
        sideOffset={6}
        collisionPadding={12}
        data-field-info
        className="w-64 text-sm leading-snug"
      >
        {text}
      </PopoverContent>
    </Popover>
  );
}

/** Wraps a field and pins the (i) to its top-right corner (`right` leaves room for a chevron). */
export function WithInfo({
  text,
  right = "right-3",
  children,
}: {
  text: string;
  right?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative">
      {children}
      <FieldInfo text={text} className={cn("absolute top-2.5 z-10", right)} />
    </div>
  );
}
