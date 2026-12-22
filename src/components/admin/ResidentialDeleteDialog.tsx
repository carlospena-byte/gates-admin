/**
 * Permanently deletes a residential and all its data. The admin must type the residential's name.
 * Users who also belong to another residential are not affected (enforced in the database).
 */

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/LoadingStates";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/useI18n";
import { platformResidentialService } from "@/services";

export function ResidentialDeleteDialog({
  residential,
  onClose,
  onDone,
}: {
  residential: { id: string; name: string } | null;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [typed, setTyped] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (residential) setTyped("");
  }, [residential]);

  if (!residential) return null;
  const matches = typed.trim() === residential.name.trim();

  const submit = async () => {
    setIsSubmitting(true);
    const result = await platformResidentialService.delete(residential.id, typed);
    setIsSubmitting(false);
    if (!result.success) {
      toast.error(result.error.message);
      return;
    }
    const { accountsRemoved, keptUsers, warnings } = result.data;
    if (warnings.length > 0) {
      toast.warning(t("platformAdmin.residentials.delete.warnings", { name: residential.name, warnings: warnings.join("; ") }));
    } else {
      toast.success(
        t("platformAdmin.residentials.delete.done", {
          name: residential.name,
          removed: accountsRemoved,
          kept: keptUsers,
        }),
      );
    }
    onClose();
    await onDone();
  };

  return (
    <Dialog open onOpenChange={(open) => (!open && !isSubmitting ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("platformAdmin.residentials.delete.title", { name: residential.name })}</DialogTitle>
          <DialogDescription>{t("platformAdmin.residentials.delete.description")}</DialogDescription>
        </DialogHeader>

        <Alert>
          <AlertDescription>{t("platformAdmin.residentials.delete.usersNote")}</AlertDescription>
        </Alert>

        <Input
          label={t("platformAdmin.residentials.delete.confirmLabel", { name: residential.name })}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          disabled={isSubmitting}
          autoComplete="off"
        />

        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t("common.cancel")}
          </Button>
          <Button variant="destructive" onClick={() => void submit()} disabled={isSubmitting || !matches}>
            {isSubmitting ? <Spinner size="sm" /> : t("platformAdmin.residentials.delete.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
