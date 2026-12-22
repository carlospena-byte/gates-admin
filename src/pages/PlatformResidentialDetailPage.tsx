import { useCallback, useEffect, useState } from "react";
import { IconArrowLeft } from "@tabler/icons-react";

import { AppSidebar } from "@/components/AppSidebar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ResidentialActivationDialog } from "@/components/admin/ResidentialActivationDialog";
import { ResidentialFormSheet } from "@/components/admin/ResidentialFormSheet";
import { Switch } from "@/components/ui/switch";
import { SummaryStat } from "@/components/ui/summary-stat";
import { Spinner } from "@/components/LoadingStates";
import { navigateTo } from "@/config/routes";
import {
  authService,
  dashboardMetricsService,
  platformResidentialService,
  residentialService,
  type PriceHistoryEntry,
  type OperationalMetrics,
  type ResidentialWithOwner,
} from "@/services";
import { computeMonthlyPrice, effectivePricePerUnit, type BillingInterval } from "@/lib/planPricing";
import { countryName } from "@/lib/countries";
import { toIso } from "@/lib/date-iso";
import { formatCurrency } from "@/lib/utils";
import { useSession } from "@/state/useSession";
import { useI18n } from "@/i18n/useI18n";

export function PlatformResidentialDetailPage({ residentialId }: { residentialId: string }) {
  const { t, locale } = useI18n();
  const todayIso = toIso(new Date());
  const { session } = useSession();
  const [residential, setResidential] = useState<ResidentialWithOwner | null>(null);
  const [metrics, setMetrics] = useState<OperationalMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [priceHistory, setPriceHistory] = useState<PriceHistoryEntry[]>([]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    const [residentialResult, metricsResult, historyResult] = await Promise.all([
      residentialService.getById(residentialId),
      dashboardMetricsService.getOperationalMetrics(residentialId),
      platformResidentialService.listPriceHistory(residentialId),
    ]);

    if (residentialResult.success) {
      setResidential(residentialResult.data);
    } else {
      setError(residentialResult.error.message);
    }
    if (metricsResult.success) setMetrics(metricsResult.data);
    if (historyResult.success) setPriceHistory(historyResult.data);

    setIsLoading(false);
  }, [residentialId]);

  useEffect(() => {
    void load();
  }, [load]);

  const [activationOpen, setActivationOpen] = useState(false);

  return (
    <div className="min-h-screen">
      <AppSidebar
        userEmail={session?.user?.email}
        onSignOut={() => authService.signOut()}
        showUserMenu
        isPlatformAdmin
      />
      <div className="lg:pl-64">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-6">
          <Button variant="ghost" size="sm" onClick={() => navigateTo("platformResidentials")}>
            <IconArrowLeft className="mr-2 h-4 w-4" />
            {t("common.back")}
          </Button>

          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {isLoading ? (
            <div className="flex justify-center py-12">
              <Spinner />
            </div>
          ) : residential ? (
            <>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold text-foreground">{residential.name}</h1>
                  <p className="text-sm text-muted-foreground">{residential.profiles?.email ?? "—"}</p>
                </div>
                <Button onClick={() => setEditOpen(true)}>{t("common.edit")}</Button>
              </div>
              <ResidentialFormSheet
                open={editOpen}
                onOpenChange={setEditOpen}
                residential={residential}
                onSaved={() => void load()}
              />

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <SummaryStat title={t("platformAdmin.metrics.units.title")} value={
                    residential.unit_limit != null
                      ? t("platformAdmin.residentials.unitLimit.usage", {
                          count: metrics?.activeProperties ?? 0,
                          limit: residential.unit_limit,
                        })
                      : String(metrics?.activeProperties ?? "—")
                  }
                />
                <SummaryStat title={t("platformAdmin.metrics.residents.title")} value={String(metrics?.activeResidents ?? "—")} />
                <SummaryStat title={t("platformAdmin.metrics.incidents.title")} value={String(metrics?.openIncidents ?? "—")} />
                <SummaryStat title={t("platformAdmin.metrics.payments.title")} value={String(metrics?.paymentsPendingValidation ?? "—")} />
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>{t("platformAdmin.residentials.detail.cardTitle")}</CardTitle>
                  <CardDescription>{t("platformAdmin.residentials.detail.cardDescription")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">{t("common.active")}</p>
                      <p className="text-xs text-muted-foreground">
                        {residential.is_active
                          ? t("platformAdmin.residentials.activeDescription")
                          : t("platformAdmin.residentials.suspendedDescription")}
                      </p>
                    </div>
                    <Switch
                      checked={residential.is_active}
                      onCheckedChange={() => setActivationOpen(true)}
                    />
                  </div>

                  <dl className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <dt className="text-muted-foreground">{t("platformAdmin.residentials.address")}</dt>
                      <dd className="text-foreground">{residential.address ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("platformAdmin.residentials.pricePerUnit")}</dt>
                      <dd className="text-foreground">
                        {residential.is_billable === false
                          ? t("platformAdmin.residentials.billable.off")
                          : formatCurrency(effectivePricePerUnit(residential.price_per_unit_override))}
                        {residential.price_note ? (
                          <span className="block text-xs text-muted-foreground">{residential.price_note}</span>
                        ) : null}
                      </dd>
                    </div>
                    {metrics ? (
                      <div>
                        <dt className="text-muted-foreground">{t("platformAdmin.residentials.estimatedMonthlyLabel")}</dt>
                        <dd className="text-foreground">
                          {formatCurrency(computeMonthlyPrice(residential.unit_limit ?? metrics.activeProperties, residential.price_per_unit_override))}
                        </dd>
                      </div>
                    ) : null}
                    <div>
                      <dt className="text-muted-foreground">{t("platformAdmin.residentials.billingInterval.label")}</dt>
                      <dd className="text-foreground">
                        {t(`platformAdmin.residentials.billingInterval.option.${(residential.billing_interval_months ?? 1) as BillingInterval}`)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("platformAdmin.residentials.country.label")}</dt>
                      <dd className="text-foreground">{countryName(residential.country_code, locale)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("platformAdmin.residentials.trial.detailLabel")}</dt>
                      <dd className="text-foreground">
                        {t(
                          residential.trial_ends_at > todayIso
                            ? "platformAdmin.residentials.trial.endsOn"
                            : "platformAdmin.residentials.trial.endedOn",
                          { date: new Date(`${residential.trial_ends_at}T00:00:00`).toLocaleDateString(locale) },
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("platformAdmin.residentials.createdAt")}</dt>
                      <dd className="text-foreground">
                        {new Date(residential.created_at).toLocaleDateString()}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t("platformAdmin.residentials.priceHistory.title")}</CardTitle>
                  <CardDescription>{t("platformAdmin.residentials.priceHistory.description")}</CardDescription>
                </CardHeader>
                <CardContent>
                  {priceHistory.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("platformAdmin.residentials.priceHistory.empty")}</p>
                  ) : (
                    <ul className="divide-y">
                      {priceHistory.map((entry) => (
                        <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                          <div>
                            <p className="font-medium text-foreground">
                              {entry.price_per_unit_override === null
                                ? t("platformAdmin.residentials.priceHistory.listPrice", {
                                    price: formatCurrency(effectivePricePerUnit(null)),
                                  })
                                : t("platformAdmin.residentials.priceHistory.perUnit", {
                                    price: formatCurrency(entry.price_per_unit_override),
                                  })}
                            </p>
                            {entry.price_note ? (
                              <p className="text-xs text-muted-foreground">{entry.price_note}</p>
                            ) : null}
                          </div>
                          <div className="text-right text-xs text-muted-foreground">
                            <p>{new Date(entry.created_at).toLocaleString()}</p>
                            {entry.profiles?.email ? <p>{entry.profiles.email}</p> : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </>
          ) : null}
        </div>
      </div>

      <ResidentialActivationDialog
        residential={activationOpen ? residential : null}
        onClose={() => setActivationOpen(false)}
        onDone={load}
      />
    </div>
  );
}
