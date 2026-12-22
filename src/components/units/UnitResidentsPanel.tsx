/**
 * Residents authorized to live in a unit — contact info only (name, email,
 * phone), not tied to a registered app account. New residents are added via
 * a side sheet (AddResidentSheet) rather than an always-visible inline
 * form, matching the Add-ons assignment flow.
 */

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IconCrown, IconCrownOff, IconMailForward, IconUsers } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/LoadingStates";
import { DeleteIcon, PlusIcon } from "@/components/icons";
import { AddResidentSheet, type NewResidentFields } from "@/components/units/AddResidentSheet";
import { SectionEmptyState } from "@/components/units/SectionEmptyState";
import { ResidentConfirmDialog, type ResidentConfirmMode } from "@/components/residents/ResidentConfirmDialog";
import { useI18n } from "@/i18n/useI18n";
import { inviteOrLinkResident, unitResidentService } from "@/services";
import { RESIDENT_STATUS_BADGE_VARIANT, residentStatusMessageKey } from "@/components/residents/residentStatus";
import type { ResidentWithStatus } from "@/types/unit-wizard.types";

export function UnitResidentsPanel({
  unitId,
  residentialId,
  canManage,
}: {
  unitId: string;
  residentialId: string;
  canManage: boolean;
}) {
  const { t } = useI18n();
  const [residents, setResidents] = useState<ResidentWithStatus[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pending, setPending] = useState<{ resident: ResidentWithStatus; mode: ResidentConfirmMode } | null>(null);

  const previousOwner = residents.find((r) => r.is_owner) ?? null;

  const load = async () => {
    setIsLoading(true);
    const result = await unitResidentService.listByUnitWithStatus(unitId);
    if (result.success) {
      setResidents(result.data);
    } else {
      toast.error(result.error.message);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitId]);

  // Creates the contact row and immediately invites (or links, if the email
  // already has an account) — same single-step flow as the residential-wide
  // Residents page.
  const handleAdd = async (fields: NewResidentFields): Promise<boolean> => {
    setIsSubmitting(true);
    const createResult = await unitResidentService.create({
      unit_id: unitId,
      residential_id: residentialId,
      first_name: fields.firstName.trim(),
      last_name: fields.lastName.trim() || null,
      email: fields.email.trim(),
      phone: fields.phone.trim() || null,
    });

    if (!createResult.success) {
      setIsSubmitting(false);
      toast.error(createResult.error.message);
      return false;
    }

    const inviteResult = await inviteOrLinkResident(createResult.data);
    setIsSubmitting(false);

    if (!inviteResult.success) {
      toast.error(inviteResult.error.message);
    } else if (inviteResult.data.kind === "linked_existing") {
      toast.success(t("residents.invite.linkedExisting", { name: createResult.data.full_name }));
    } else if (inviteResult.data.emailSent) {
      toast.success(t("residents.invite.sentWithEmail", { email: createResult.data.email, code: inviteResult.data.code }));
    } else {
      toast.success(t("residents.invite.sentNoEmail", { name: createResult.data.full_name, code: inviteResult.data.code }));
    }

    await load();
    return true;
  };

  const handleReinvite = async (resident: ResidentWithStatus) => {
    setIsSubmitting(true);
    const result = await inviteOrLinkResident(resident);
    setIsSubmitting(false);

    if (!result.success) {
      toast.error(result.error.message);
    } else if (result.data.kind === "linked_existing") {
      toast.success(t("residents.invite.linkedExisting", { name: resident.full_name }));
    } else if (result.data.emailSent) {
      toast.success(t("residents.invite.sentWithEmail", { email: resident.email, code: result.data.code }));
    } else {
      toast.success(t("residents.invite.sentNoEmail", { name: resident.full_name, code: result.data.code }));
    }
    await load();
  };

  // Removes the contact and — unlike a plain unit_residents delete — also
  // revokes any real access (unit_members), pending invitation and mobile
  // session it had. The warning modal confirms before this runs.
  const handleDelete = async (resident: ResidentWithStatus) => {
    const result = await unitResidentService.removeResident(resident.id);
    if (!result.success) {
      toast.error(result.error.message);
      return;
    }
    toast.success(result.data ? t("residents.remove.revokedAccess") : t("residents.remove.success"));
    await load();
  };

  // Marking a resident when the unit already has an owner transfers the role,
  // and clearing it leaves the unit without one: both ask first. The very
  // first owner is set directly.
  const requestOwnerChange = (resident: ResidentWithStatus) => {
    if (resident.is_owner) setPending({ resident, mode: "unsetOwner" });
    else if (previousOwner) setPending({ resident, mode: "transfer" });
    else void handleSetOwner(resident, true);
  };

  // One owner per unit: marking a new one transfers the role.
  const handleSetOwner = async (resident: ResidentWithStatus, isOwner: boolean) => {
    const result = await unitResidentService.setOwner(resident.id, isOwner);
    if (!result.success) {
      toast.error(result.error.message);
      return;
    }
    toast.success(
      t(isOwner ? "residents.owner.setSuccess" : "residents.owner.unsetSuccess", { name: resident.full_name }),
    );
    await load();
  };

  // Deactivate keeps the resident's data; reactivate restores their access
  // (if they had it) without a new invitation.
  const handleSetActive = async (resident: ResidentWithStatus, active: boolean) => {
    const result = await unitResidentService.setResidentActive(resident.id, active);
    if (!result.success) {
      toast.error(result.error.message);
      return;
    }
    if (active) {
      toast.success(result.data ? t("residents.reactivate.restoredAccess") : t("residents.reactivate.success"));
    } else {
      toast.success(result.data ? t("residents.deactivate.revokedAccess") : t("residents.deactivate.success"));
    }
    await load();
  };

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
        <div>
          <p className="text-sm font-medium">{t("residents.panel.title")}</p>
          <p className="text-xs text-muted-foreground">{t("residents.panel.description")}</p>
        </div>
        {canManage && (
          <Button variant="outline" size="sm" onClick={() => setSheetOpen(true)}>
            <PlusIcon /> <span className="ml-2">{t("residents.create.submit")}</span>
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-4">
            <Spinner />
          </div>
        ) : residents.length === 0 ? (
          <SectionEmptyState
            icon={IconUsers}
            title={t("residents.panel.emptyTitle")}
            description={t("residents.panel.emptyDescription")}
          />
        ) : (
          <div className="space-y-2">
            {residents.map((resident) => (
              <div key={resident.id} className="flex items-start justify-between gap-2 rounded-md border p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-medium">{resident.full_name}</p>
                    <Badge variant={RESIDENT_STATUS_BADGE_VARIANT[resident.status]}>
                      {t(residentStatusMessageKey(resident.status))}
                    </Badge>
                    {resident.is_owner && <Badge variant="secondary">{t("residents.owner.badge")}</Badge>}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{resident.email}</p>
                  {resident.phone && <p className="truncate text-xs text-muted-foreground">{resident.phone}</p>}
                </div>
                {canManage && (
                  <div className="flex shrink-0 items-center">
                    {resident.status !== "active" && resident.status !== "inactive" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleReinvite(resident)}
                        disabled={isSubmitting}
                        title={
                          resident.status === "not_invited"
                            ? t("residents.table.invite")
                            : t("residents.table.reinvite")
                        }
                      >
                        <IconMailForward className="h-4 w-4" />
                      </Button>
                    )}
                    {resident.is_active && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => requestOwnerChange(resident)}
                        disabled={isSubmitting}
                        title={resident.is_owner ? t("residents.owner.unset") : t("residents.owner.set")}
                      >
                        {resident.is_owner ? <IconCrownOff className="h-4 w-4" /> : <IconCrown className="h-4 w-4" />}
                      </Button>
                    )}
                    <Switch
                      className="mx-2"
                      checked={resident.is_active}
                      onCheckedChange={(checked) =>
                        checked ? void handleSetActive(resident, true) : setPending({ resident, mode: "deactivate" })
                      }
                      disabled={isSubmitting}
                      aria-label={t("residents.table.setActiveAriaLabel", {
                        name: resident.full_name,
                        status: resident.is_active ? t("common.inactive") : t("common.active"),
                      })}
                    />
                    <Button size="sm" variant="ghost" onClick={() => setPending({ resident, mode: "remove" })} disabled={isSubmitting}>
                      <DeleteIcon />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <ResidentConfirmDialog
        resident={pending?.resident ?? null}
        mode={pending?.mode ?? "remove"}
        previousOwnerName={previousOwner?.full_name}
        onClose={() => setPending(null)}
        onConfirm={(resident) => {
          switch (pending?.mode) {
            case "deactivate":
              return handleSetActive(resident, false);
            case "transfer":
              return handleSetOwner(resident, true);
            case "unsetOwner":
              return handleSetOwner(resident, false);
            default:
              return handleDelete(resident);
          }
        }}
      />
      <AddResidentSheet open={sheetOpen} onOpenChange={setSheetOpen} isSubmitting={isSubmitting} onCreate={handleAdd} />
    </Card>
  );
}
