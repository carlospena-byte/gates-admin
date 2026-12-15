/**
 * Shown instead of the admin when the user's residential is deactivated.
 *  - non-payment + owner/admin: amount due, payment accounts of their country and contact.
 *  - anything else (discontinued, or a security/member user): a notice with the contact, nothing else.
 * The database already blocks all residential data; this screen only explains why.
 */

import { useCallback, useEffect, useState } from "react";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/useI18n";
import { formatCurrency } from "@/lib/utils";
import { authService, suspensionService } from "@/services";
import type { SuspensionInfo, SuspensionReason } from "@/services/suspensionService";

export function SuspendedResidentialScreen({
  residentialId,
  reason,
  isAdmin,
}: {
  residentialId: string;
  reason: SuspensionReason;
  isAdmin: boolean;
}) {
  const { t, locale } = useI18n();
  const [info, setInfo] = useState<SuspensionInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    setIsLoading(true);
    const result = await suspensionService.getSuspensionInfo(residentialId);
    setIsLoading(false);
    if (result.success) {
      setInfo(result.data);
      // Paid and reactivated meanwhile: reload to enter normally.
      if (result.data?.is_active) window.location.reload();
    }
  }, [residentialId]);

  useEffect(() => {
    void load();
  }, [load]);

  const showPayment = reason === "non_payment" && isAdmin;
  const total = info?.invoices.reduce((sum, i) => sum + Number(i.amount), 0) ?? 0;
  const fmtDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale);
  const contact = info?.contact;
  const name = info?.residential_name ?? "";

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-6 py-12">
      <Card>
        <CardHeader className="space-y-2">
          <CardTitle>{t(reason === "non_payment" ? "suspended.title.nonPayment" : "suspended.title.discontinued")}</CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            {reason === "discontinued"
              ? t("suspended.description.discontinued", { name })
              : isAdmin
                ? t("suspended.description.nonPayment", { name })
                : t("suspended.description.member", { name })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {isLoading ? (
            <div className="flex justify-center py-4">
              <Spinner />
            </div>
          ) : (
            <>
              {showPayment && info ? (
                <>
                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold">{t("suspended.amountDue")}</h3>
                    {info.invoices.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("suspended.noInvoices")}</p>
                    ) : (
                      <div className="rounded-lg border bg-muted/40 p-4">
                        <p className="text-2xl font-semibold">{formatCurrency(total)}</p>
                        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                          {info.invoices.map((i) => (
                            <li key={i.id}>
                              {t("suspended.invoiceLine", { date: fmtDate(i.due_date), amount: formatCurrency(Number(i.amount)) })}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>

                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold">{t("suspended.accounts")}</h3>
                    {info.accounts.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("suspended.noAccounts")}</p>
                    ) : (
                      <ul className="space-y-3">
                        {info.accounts.map((a) => (
                          <li key={a.id} className="rounded-lg border p-4 text-sm">
                            <p className="font-medium">{a.label}</p>
                            <p className="text-muted-foreground">
                              {[a.bank_name, a.account_type].filter(Boolean).join(" · ")}
                            </p>
                            {a.account_holder ? <p>{a.account_holder}</p> : null}
                            {a.account_number ? <p className="font-mono">{a.account_number}</p> : null}
                            {a.instructions ? <p className="mt-1 text-muted-foreground">{a.instructions}</p> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              ) : null}

              {contact ? (
                <section className="space-y-1 text-sm">
                  <h3 className="text-sm font-semibold">{t("suspended.contact")}</h3>
                  {contact.message ? <p className="text-muted-foreground">{contact.message}</p> : null}
                  {contact.whatsapp ? <p>WhatsApp: {contact.whatsapp}</p> : null}
                  {contact.phone ? <p>{t("paymentInfo.contact.phone")}: {contact.phone}</p> : null}
                  {contact.email ? <p>{t("paymentInfo.contact.email")}: {contact.email}</p> : null}
                  {contact.hours ? <p className="text-muted-foreground">{contact.hours}</p> : null}
                </section>
              ) : null}
            </>
          )}

          <div className="flex flex-wrap gap-2">
            {showPayment ? (
              <Button onClick={() => void load()} disabled={isLoading}>
                {t("suspended.refresh")}
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => authService.signOut()}>
              {t("common.signOut")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
