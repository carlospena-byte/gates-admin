/**
 * Drop-in replacement for the Dialog primitives that renders a right-hand
 * sheet instead of a centered modal, with a sticky header and footer. Lets
 * form dialogs adopt the app's sheet standard by changing only their import.
 * Width: a `max-w-*` class on DialogContent becomes the sheet's `sm:max-w-*`.
 */

import * as React from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

// Spelled out so Tailwind can see every class.
const WIDTHS: Record<string, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  xl: "sm:max-w-xl",
  "2xl": "sm:max-w-2xl",
  "3xl": "sm:max-w-3xl",
  "4xl": "sm:max-w-4xl",
};

const Dialog = Sheet;
const DialogTitle = SheetTitle;
const DialogDescription = SheetDescription;

const DialogContent = React.forwardRef<React.ElementRef<typeof SheetContent>, React.ComponentPropsWithoutRef<typeof SheetContent>>(
  ({ className, ...props }, ref) => {
    const width = /(?:^|\s)max-w-(\S+)/.exec(className ?? "")?.[1] ?? "lg";
    const rest = (className ?? "").replace(/(?:^|\s)max-w-\S+/g, "");
    return (
      <SheetContent
        ref={ref}
        side="right"
        className={cn("flex w-full flex-col gap-5 overflow-y-auto", WIDTHS[width] ?? WIDTHS.lg, rest)}
        {...props}
      />
    );
  },
);
DialogContent.displayName = "DialogContent";

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "sticky -top-4 z-10 -mx-4 -mt-4 flex flex-col space-y-1 border-b bg-background px-4 pb-4 pt-4 pr-14 text-left sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6",
      className,
    )}
    {...props}
  />
);

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "sticky -bottom-4 z-10 -mx-4 -mb-4 mt-auto flex flex-col-reverse gap-2 border-t bg-background px-4 py-4 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:flex-row sm:justify-end sm:px-6",
      className,
    )}
    {...props}
  />
);

export { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle };
