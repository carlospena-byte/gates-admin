/**
 * Shown instead of the admin when the user's residential is deactivated.
 *  - non-payment + owner/admin: amount due, payment accounts of their country and contact.
 *  - anything else (discontinued, or a security/member user): a notice with the contact, nothing else.
 * The database already blocks all residential data; this screen only explains why.
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  IconBrandWhatsapp,
  IconBuildingBank,
  IconClock,
  IconHeadset,
  IconLock,
  IconMail,
  IconPhone,
  IconReceipt,
  IconRefresh,
} from "@tabler/icons-react";
import { MeshBackground } from "@/components/MeshBackground";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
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

  const showContactMessage = Boolean(contact?.message);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <MeshBackground />
      <div className="relative w-full max-w-xl overflow-hidden rounded-[28px] border border-border/70 bg-card shadow-[0_24px_60px_-28px_hsl(var(--gates-text-primary)/0.35)]">
        <div className="flex items-start gap-4 border-b border-border/70 bg-[hsl(var(--gates-bg-warm)/0.35)] px-7 py-6">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-card text-[hsl(var(--gates-status-warning))] shadow-sm">
            <IconLock size={24} stroke={1.8} />
          </span>
          <div className="min-w-0 space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight">
              {t(reason === "non_payment" ? "suspended.title.nonPayment" : "suspended.title.discontinued")}
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {reason === "discontinued"
                ? t("suspended.description.discontinued", { name })
                : isAdmin
                  ? t("suspended.description.nonPayment", { name })
                  : t("suspended.description.member", { name })}
            </p>
          </div>
        </div>

        <div className="space-y-7 px-7 py-7">
          {isLoading ? (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : (
            <>
              {showPayment && info ? (
                <>
                  <section className="space-y-3">
                    <SectionTitle icon={<IconReceipt size={16} stroke={1.8} />}>{t("suspended.amountDue")}</SectionTitle>
                    {info.invoices.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("suspended.noInvoices")}</p>
                    ) : (
                      <div className="rounded-2xl bg-secondary p-5">
                        <p className="text-3xl font-bold tracking-tight">{formatCurrency(total)}</p>
                        <ul className="mt-3 space-y-1.5 border-t border-border/80 pt-3 text-sm text-muted-foreground">
                          {info.invoices.map((i) => (
                            <li key={i.id}>
                              {t("suspended.invoiceLine", { date: fmtDate(i.due_date), amount: formatCurrency(Number(i.amount)) })}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>

                  <section className="space-y-3">
                    <SectionTitle icon={<IconBuildingBank size={16} stroke={1.8} />}>{t("suspended.accounts")}</SectionTitle>
                    {info.accounts.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("suspended.noAccounts")}</p>
                    ) : (
                      <ul className="space-y-3">
                        {info.accounts.map((a) => (
                          <li key={a.id} className="rounded-2xl border border-border p-4 text-sm">
                            <p className="font-semibold">{a.label}</p>
                            <p className="text-muted-foreground">
                              {[a.bank_name, a.account_type].filter(Boolean).join(" · ")}
                            </p>
                            {a.account_holder ? <p className="mt-1">{a.account_holder}</p> : null}
                            {a.account_number ? <p className="font-mono tracking-wide">{a.account_number}</p> : null}
                            {a.instructions ? <p className="mt-1 text-muted-foreground">{a.instructions}</p> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              ) : null}

              {contact ? (
                <section className="space-y-3">
                  <SectionTitle icon={<IconHeadset size={16} stroke={1.8} />}>{t("suspended.contact")}</SectionTitle>
                  {showContactMessage ? <p className="text-sm text-muted-foreground">{contact.message}</p> : null}
                  <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border text-sm">
                    {contact.whatsapp ? (
                      <ContactRow icon={<IconBrandWhatsapp size={18} stroke={1.8} />} label="WhatsApp" value={contact.whatsapp} />
                    ) : null}
                    {contact.phone ? (
                      <ContactRow icon={<IconPhone size={18} stroke={1.8} />} label={t("paymentInfo.contact.phone")} value={contact.phone} />
                    ) : null}
                    {contact.email ? (
                      <ContactRow icon={<IconMail size={18} stroke={1.8} />} label={t("paymentInfo.contact.email")} value={contact.email} />
                    ) : null}
                    {contact.hours ? (
                      <ContactRow icon={<IconClock size={18} stroke={1.8} />} label={contact.hours} />
                    ) : null}
                  </ul>
                </section>
              ) : null}
            </>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {showPayment ? (
              <Button className="rounded-full" onClick={() => void load()} disabled={isLoading}>
                <IconRefresh size={16} stroke={2} className={isLoading ? "animate-spin" : undefined} />
                {t("suspended.refresh")}
              </Button>
            ) : null}
            <Button variant="outline" className="rounded-full" onClick={() => authService.signOut()}>
              {t("common.signOut")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-semibold">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-accent-foreground">{icon}</span>
      {children}
    </h3>
  );
}

function ContactRow({ icon, label, value }: { icon: ReactNode; label: string; value?: string }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="text-muted-foreground">{icon}</span>
      {value ? (
        <>
          <span className="text-muted-foreground">{label}</span>
          <span className="ml-auto font-medium">{value}</span>
        </>
      ) : (
        <span className="text-muted-foreground">{label}</span>
      )}
    </li>
  );
}
