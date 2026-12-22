/**
 * Standard shell for forms in finance: a right-hand sheet with a fixed
 * header and footer and a scrolling body. Replaces centered modals for
 * anything with fields (small yes/no confirmations stay as dialogs).
 */

import type { ReactNode } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface FormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** When set, body + footer are wrapped in a <form> so Enter and the submit button work. */
  onSubmit?: () => void;
  /** Buttons for the fixed footer. Omit for read-only sheets. */
  footer?: ReactNode;
  /** Defaults to "md" (max-w-lg). */
  size?: "sm" | "md";
  bodyClassName?: string;
  onOpenAutoFocus?: (event: Event) => void;
  children: ReactNode;
}

export function FormSheet({
  open,
  onOpenChange,
  title,
  description,
  onSubmit,
  footer,
  size = "md",
  bodyClassName,
  onOpenAutoFocus,
  children,
}: FormSheetProps) {
  const body = (
    <>
      <div
        className={cn(
          "min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6",
          bodyClassName,
        )}
      >
        {children}
      </div>
      {footer && (
        <div className="flex flex-col-reverse gap-2 border-t bg-background px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          {footer}
        </div>
      )}
    </>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={cn(
          "flex w-full flex-col gap-0 p-0",
          size === "sm" ? "sm:max-w-md" : "sm:max-w-lg",
        )}
        onOpenAutoFocus={onOpenAutoFocus}
        onEscapeKeyDown={(event) => {
          // An open (i) explanation takes the first Escape.
          if (document.querySelector("[data-field-info]"))
            event.preventDefault();
        }}
      >
        <SheetHeader className="space-y-1 border-b px-5 pb-4 pt-5 pr-14 text-left sm:px-6">
          <SheetTitle>{title}</SheetTitle>
          {description ? (
            <SheetDescription>{description}</SheetDescription>
          ) : (
            <SheetDescription className="sr-only">{title}</SheetDescription>
          )}
        </SheetHeader>
        {onSubmit ? (
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit();
            }}
          >
            {body}
          </form>
        ) : (
          body
        )}
      </SheetContent>
    </Sheet>
  );
}
