/**
 * Renders the modal for confirm()/confirmDelete()/confirmAction() calls
 * (lib/confirm.ts). Mounted once in the app frame.
 */

import { useEffect, useState } from "react";
import { IconAlertTriangle, IconHelpCircle } from "@tabler/icons-react";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/i18n/useI18n";
import { subscribeToConfirm, type ConfirmOptions } from "@/lib/confirm";
import { cn } from "@/lib/utils";

export function ConfirmDialogHost() {
  const { t } = useI18n();
  // Kept after closing so the content doesn't vanish during the exit animation.
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const [isWorking, setIsWorking] = useState(false);

  useEffect(
    () =>
      subscribeToConfirm((next) => {
        setOptions(next);
        setOpen(true);
      }),
    [],
  );

  const handleConfirm = async () => {
    if (!options) return;
    setIsWorking(true);
    try {
      await options.onConfirm();
    } finally {
      setIsWorking(false);
      setOpen(false);
    }
  };

  const destructive = options?.destructive ?? false;

  return (
    <Dialog open={open} onOpenChange={(next) => !isWorking && setOpen(next)}>
      <DialogContent className="max-w-lg gap-6 p-6 sm:p-8">
        <DialogHeader className="gap-4 space-y-0 text-left">
          <div
            className={cn(
              "flex h-14 w-14 items-center justify-center rounded-full",
              destructive ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
            )}
          >
            {destructive ? <IconAlertTriangle className="h-7 w-7" /> : <IconHelpCircle className="h-7 w-7" />}
          </div>
          <DialogTitle className="text-2xl leading-tight">{options?.title}</DialogTitle>
          {options?.description && (
            <DialogDescription className="text-base leading-relaxed">{options.description}</DialogDescription>
          )}
        </DialogHeader>
        <DialogFooter className="gap-3 sm:gap-3 sm:space-x-0">
          <Button variant="outline" className="text-base" onClick={() => setOpen(false)} disabled={isWorking}>
            {t("common.cancel")}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            className="text-base"
            onClick={() => void handleConfirm()}
            disabled={isWorking}
          >
            {isWorking ? <Spinner size="sm" /> : options?.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
