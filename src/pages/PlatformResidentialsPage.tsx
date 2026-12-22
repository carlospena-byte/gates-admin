import { useCallback, useEffect, useState } from "react";

import { AppSidebar } from "@/components/AppSidebar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ResidentialActivationDialog } from "@/components/admin/ResidentialActivationDialog";
import { ResidentialDeleteDialog } from "@/components/admin/ResidentialDeleteDialog";
import { ResidentialFormSheet } from "@/components/admin/ResidentialFormSheet";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableSkeleton } from "@/components/LoadingStates";
import { Pagination } from "@/components/Pagination";
import { navigateToPlatformResidentialDetail } from "@/config/routes";
import { usePaginatedSortedData } from "@/hooks/usePaginatedSortedData";
import { formatCurrency } from "@/lib/utils";
import { effectivePricePerUnit } from "@/lib/planPricing";
import { authService, residentialService, type ResidentialWithOwner } from "@/services";
import { useSession } from "@/state/useSession";
import { useI18n } from "@/i18n/useI18n";

export function PlatformResidentialsPage() {
  const { t } = useI18n();
  const { session } = useSession();
  const [residentials, setResidentials] = useState<ResidentialWithOwner[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [activationTarget, setActivationTarget] = useState<ResidentialWithOwner | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ResidentialWithOwner | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    const result = await residentialService.list();
    if (result.success) {
      setResidentials(result.data);
    } else {
      setError(result.error.message);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Turning off asks why (it decides who is blocked); turning on may ask for a new first charge date.
  const handleToggleActive = (residential: ResidentialWithOwner) => setActivationTarget(residential);

  const {
    paginatedData: paginatedResidentials,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    currentPage,
    setCurrentPage,
  } = usePaginatedSortedData<ResidentialWithOwner, "name">({
    data: residentials,
    defaultSortField: "name",
    itemsPerPage: 15,
  });

  return (
    <div className="min-h-screen">
      <AppSidebar
        userEmail={session?.user?.email}
        onSignOut={() => authService.signOut()}
        showUserMenu
        isPlatformAdmin
      />
      <div className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-foreground">{t("platformAdmin.residentials.title")}</h1>
              <p className="text-sm text-muted-foreground">{t("platformAdmin.residentials.description")}</p>
            </div>
            <Button onClick={() => setNewOpen(true)}>{t("platformAdmin.residentials.new.button")}</Button>
          </div>
          <ResidentialFormSheet open={newOpen} onOpenChange={setNewOpen} onSaved={() => void load()} />

          <Card>
            <CardHeader>
              <CardTitle>{t("platformAdmin.residentials.cardTitle")}</CardTitle>
              <CardDescription>
                {t("platformAdmin.residentials.cardDescription", { count: totalItems })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              {isLoading ? (
                <TableSkeleton rows={6} columns={5} />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("common.name")}</TableHead>
                        <TableHead>{t("common.owner")}</TableHead>
                        <TableHead>{t("platformAdmin.residentials.pricePerUnit")}</TableHead>
                        <TableHead className="w-[110px]">{t("common.active")}</TableHead>
                        <TableHead className="w-[200px] text-right">{t("dashboard.platform.open")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedResidentials.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {r.profiles?.email ?? "—"}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {r.is_billable === false
                              ? t("platformAdmin.residentials.billable.off")
                              : formatCurrency(effectivePricePerUnit(r.price_per_unit_override))}
                          </TableCell>
                          <TableCell>
                            <Switch
                              checked={r.is_active}
                                                            onCheckedChange={() => handleToggleActive(r)}
                              aria-label={
                                r.is_active
                                  ? t("platformAdmin.residentials.setSuspended", { name: r.name })
                                  : t("platformAdmin.residentials.setActive", { name: r.name })
                              }
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => navigateToPlatformResidentialDetail(r.id)}
                              >
                                {t("dashboard.platform.open")}
                              </Button>
                              <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleteTarget(r)}>
                                {t("platformAdmin.residentials.delete.button")}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                      {!residentials.length ? (
                        <TableRow>
                          <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                            {t("platform.empty")}
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>

                  <Pagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalItems={totalItems}
                    startIndex={startIndex}
                    endIndex={endIndex}
                    onPageChange={setCurrentPage}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ResidentialDeleteDialog
        residential={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDone={load}
      />
      <ResidentialActivationDialog
        residential={activationTarget}
        onClose={() => setActivationTarget(null)}
        onDone={load}
      />
    </div>
  );
}
