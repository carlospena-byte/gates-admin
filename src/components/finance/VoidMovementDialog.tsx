/** Asks for the reason and voids a movement. Shared by the statement and the expenses list. */

import { useEffect, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/useI18n";

interface VoidMovementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves true when the movement was voided (the dialog then closes). */
  onConfirm: (reason: string) => Promise<boolean>;
  /** Overrides for other things voided with a reason (e.g. a bill). */
  title?: string;
  description?: string;
  confirmLabel?: string;
}

export function VoidMovementDialog({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
  confirmLabel,
}: VoidMovementDialogProps) {
  const { t } = useI18n();
  const [reason, setReason] = useState("");
  const [isVoiding, setIsVoiding] = useState(false);

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  const confirm = async () => {
    setIsVoiding(true);
    const ok = await onConfirm(reason.trim());
    setIsVoiding(false);
    if (ok) onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !isVoiding && onOpenChange(next)}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title ?? t("finance.statement.voidTitle")}</DialogTitle>
          <DialogDescription>
            {description ?? t("finance.statement.voidDescription")}
          </DialogDescription>
        </DialogHeader>
        <Textarea
          label={t("finance.statement.voidReason")}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={isVoiding}
        />
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isVoiding}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => void confirm()}
            disabled={isVoiding || reason.trim() === ""}
          >
            {isVoiding ? (
              <Spinner size="sm" />
            ) : (
              (confirmLabel ?? t("finance.statement.voidConfirm"))
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
