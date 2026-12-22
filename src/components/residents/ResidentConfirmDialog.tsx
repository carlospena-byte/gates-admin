/**
 * Confirmation modal for the consequential resident actions: remove,
 * deactivate, and changing (transferring / clearing) the unit owner. Shows
 * who is affected and spells out each consequence as a short list, instead of
 * a single small paragraph.
 */

import { useState } from "react";
import { IconAlertTriangle, IconCrown } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RESIDENT_STATUS_BADGE_VARIANT, residentStatusMessageKey } from "@/components/residents/residentStatus";
import { useI18n } from "@/i18n/useI18n";
import { cn } from "@/lib/utils";
import type { ResidentWithStatus } from "@/types/unit-wizard.types";

export type ResidentConfirmMode = "remove" | "deactivate" | "transfer" | "unsetOwner";

interface ResidentConfirmDialogProps {
  resident: ResidentWithStatus | null;
  mode: ResidentConfirmMode;
  /** Current owner of the unit, for `transfer` (they lose the role). */
  previousOwnerName?: string | null;
  onClose: () => void;
  onConfirm: (resident: ResidentWithStatus) => Promise<unknown>;
}

const OWNER_MODES: ResidentConfirmMode[] = ["transfer", "unsetOwner"];

function bulletKeys(mode: ResidentConfirmMode, hasAccess: boolean): string[] {
  switch (mode) {
    case "remove":
      return hasAccess
        ? ["residents.dialog.revokeAccess", "residents.dialog.endSession", "residents.dialog.irreversible"]
        : ["residents.dialog.cancelInvitation", "residents.dialog.irreversible"];
    case "deactivate":
      return hasAccess
        ? ["residents.dialog.revokeAccess", "residents.dialog.endSession", "residents.dialog.keepData"]
        : ["residents.dialog.cancelInvitation", "residents.dialog.keepData"];
    case "transfer":
      return ["residents.dialog.previousOwnerLoses", "residents.dialog.newOwnerOnly"];
    case "unsetOwner":
      return ["residents.dialog.noOwner", "residents.dialog.noVotes"];
  }
}

export function ResidentConfirmDialog({
  resident,
  mode,
  previousOwnerName,
  onClose,
  onConfirm,
}: ResidentConfirmDialogProps) {
  const { t } = useI18n();
  const [isWorking, setIsWorking] = useState(false);

  const isOwnerMode = OWNER_MODES.includes(mode);
  const hasAccess = resident?.status === "active";
  const params = { name: resident?.full_name ?? "", previous: previousOwnerName ?? "" };

  const handleConfirm = async () => {
    if (!resident) return;
    setIsWorking(true);
    try {
      await onConfirm(resident);
    } finally {
      setIsWorking(false);
      onClose();
    }
  };

  return (
    <Dialog open={resident !== null} onOpenChange={(open) => !open && !isWorking && onClose()}>
      <DialogContent className="max-w-xl gap-6 p-6 sm:p-8">
        <DialogHeader className="gap-4 space-y-0 text-left">
          <div
            className={cn(
              "flex h-14 w-14 items-center justify-center rounded-full",
              isOwnerMode ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive",
            )}
          >
            {isOwnerMode ? <IconCrown className="h-7 w-7" /> : <IconAlertTriangle className="h-7 w-7" />}
          </div>
          <DialogTitle className="text-2xl leading-tight">{t(`residents.${mode}.dialogTitle`, params)}</DialogTitle>
          <DialogDescription className="text-base leading-relaxed">
            {t(`residents.${mode}.dialogDescription`, params)}
          </DialogDescription>
        </DialogHeader>

        {resident && (
          <div className="flex items-center justify-between gap-3 rounded-gates-lg border bg-muted/40 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-base font-medium">{resident.full_name}</p>
              <p className="truncate text-sm text-muted-foreground">{resident.email}</p>
            </div>
            <Badge variant={RESIDENT_STATUS_BADGE_VARIANT[resident.status]}>
              {t(residentStatusMessageKey(resident.status))}
            </Badge>
          </div>
        )}

        <ul className="space-y-3 text-base leading-snug">
          {bulletKeys(mode, hasAccess).map((key) => (
            <li key={key} className="flex gap-3">
              <span
                aria-hidden
                className={cn("mt-2 h-2 w-2 shrink-0 rounded-full", isOwnerMode ? "bg-primary" : "bg-destructive")}
              />
              <span>{t(key as never, params)}</span>
            </li>
          ))}
        </ul>

        <DialogFooter className="gap-3 sm:gap-3 sm:space-x-0">
          <Button variant="outline" className="text-base" onClick={onClose} disabled={isWorking}>
            {t("common.cancel")}
          </Button>
          <Button
            variant={isOwnerMode ? "default" : "destructive"}
            className="text-base"
            onClick={handleConfirm}
            disabled={isWorking}
          >
            {t(`residents.${mode}.confirmAction`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
