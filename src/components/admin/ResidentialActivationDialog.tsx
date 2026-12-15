/**
 * Turns a residential off (asking why) or back on. The reason decides who is restricted:
 *  - "no continuará": nobody gets in; reactivating restarts billing from a chosen first charge date.
 *  - "falta de pago": residents and security are blocked, owner/admins only see a lock screen;
 *    reactivating grants a grace window until the next billing cycle.
 */

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useI18n } from "@/i18n/useI18n";
import { toIso } from "@/lib/date-iso";
import { platformBillingService, platformResidentialService } from "@/services";
import type { DeactivationReason } from "@/services/platformResidentialService";

export interface ActivationTarget {
  id: string;
  name: string;
  is_active: boolean;
  deactivation_reason?: string | null;
}

export function ResidentialActivationDialog({
  residential,
  onClose,
  onDone,
}: {
  residential: ActivationTarget | null;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState<DeactivationReason>("non_payment");
  const [firstCharge, setFirstCharge] = useState(toIso(new Date()));
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (residential) {
      setReason("non_payment");
      setFirstCharge(toIso(new Date()));
    }
  }, [residential]);

  if (!residential) return null;
  const reactivating = !residential.is_active;
  const wasDiscontinued = residential.deactivation_reason === "discontinued";

  const submit = async () => {
    setIsSubmitting(true);
    const result = !reactivating
      ? await platformResidentialService.deactivate(residential.id, reason)
      : wasDiscontinued
        ? await platformResidentialService.reactivateWithBilling(residential.id, firstCharge)
        : await platformBillingService.reactivate(residential.id);
    setIsSubmitting(false);
    if (!result.success) {
      toast.error(result.error.message);
      return;
    }
    toast.success(
      t(reactivating ? "platformAdmin.residentials.activated" : "platformAdmin.residentials.suspended", {
        name: residential.name,
      }),
    );
    onClose();
    await onDone();
  };

  return (
    <Dialog open onOpenChange={(open) => (!open && !isSubmitting ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t(reactivating ? "platformAdmin.activation.reactivateTitle" : "platformAdmin.activation.deactivateTitle", {
              name: residential.name,
            })}
          </DialogTitle>
          <DialogDescription>
            {reactivating
              ? t(wasDiscontinued ? "platformAdmin.activation.reactivateDiscontinued" : "platformAdmin.activation.reactivatePayment")
              : t("platformAdmin.activation.deactivateDescription")}
          </DialogDescription>
        </DialogHeader>

        {!reactivating ? (
          <RadioGroup value={reason} onValueChange={(v) => setReason(v as DeactivationReason)} disabled={isSubmitting}>
            <RadioGroupItem
              value="non_payment"
              label={
                <span>
                  <span className="block text-sm font-medium">{t("platformAdmin.activation.reason.nonPayment")}</span>
                  <span className="block text-xs text-muted-foreground">{t("platformAdmin.activation.reason.nonPaymentHint")}</span>
                </span>
              }
            />
            <RadioGroupItem
              value="discontinued"
              label={
                <span>
                  <span className="block text-sm font-medium">{t("platformAdmin.activation.reason.discontinued")}</span>
                  <span className="block text-xs text-muted-foreground">{t("platformAdmin.activation.reason.discontinuedHint")}</span>
                </span>
              }
            />
          </RadioGroup>
        ) : wasDiscontinued ? (
          <DatePicker
            mode="single"
            label={t("platformAdmin.activation.firstCharge")}
            helperText={t("platformAdmin.activation.firstChargeHint")}
            value={firstCharge}
            onChange={setFirstCharge}
            min={toIso(new Date())}
            disabled={isSubmitting}
          />
        ) : null}

        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void submit()} disabled={isSubmitting || (reactivating && wasDiscontinued && !firstCharge)}>
            {isSubmitting ? <Spinner size="sm" /> : t(reactivating ? "platformAdmin.activation.reactivate" : "platformAdmin.activation.deactivate")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
