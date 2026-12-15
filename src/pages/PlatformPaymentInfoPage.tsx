/**
 * Platform payment info: where residentials pay Vecinoo and who to contact, per country.
 * A residential that is suspended sees the accounts and contact of its own country.
 * Everything is billed in USD, so accounts carry no currency.
 */

import { IconEdit, IconPlus, IconTrash } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AppSidebar } from "@/components/AppSidebar";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/useI18n";
import { COUNTRIES, DEFAULT_COUNTRY_CODE, countryName } from "@/lib/countries";
import { authService, platformPaymentInfoService } from "@/services";
import { useSession } from "@/state/useSession";
import {
  PAYMENT_ACCOUNT_KINDS,
  type PaymentAccount,
  type PaymentAccountInput,
  type PlatformContact,
} from "@/types/platformPaymentInfo.types";

const emptyAccount = (country: string): PaymentAccountInput => ({
  country_code: country,
  label: "",
  kind: "bank_transfer",
  bank_name: null,
  account_holder: null,
  account_number: null,
  account_type: null,
  instructions: null,
  is_active: true,
});

const emptyContact = (country: string): PlatformContact => ({
  country_code: country,
  whatsapp: null,
  email: null,
  phone: null,
  hours: null,
  message: null,
});

const blank = (v: string) => v.trim() || null;

export function PlatformPaymentInfoPage() {
  const { t, locale } = useI18n();
  const { session } = useSession();
  const [country, setCountry] = useState(DEFAULT_COUNTRY_CODE);
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [contacts, setContacts] = useState<PlatformContact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [contact, setContact] = useState<PlatformContact>(emptyContact(DEFAULT_COUNTRY_CODE));
  const [editing, setEditing] = useState<PaymentAccountInput | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    const [a, c] = await Promise.all([platformPaymentInfoService.listAccounts(), platformPaymentInfoService.listContacts()]);
    setIsLoading(false);
    if (a.success) setAccounts(a.data);
    else toast.error(a.error.message);
    if (c.success) setContacts(c.data);
    else toast.error(c.error.message);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Show the saved contact of the selected country (or an empty form).
  useEffect(() => {
    setContact(contacts.find((c) => c.country_code === country) ?? emptyContact(country));
  }, [country, contacts]);

  const countryAccounts = useMemo(() => accounts.filter((a) => a.country_code === country), [accounts, country]);
  const countByCountry = (code: string) => accounts.filter((a) => a.country_code === code && a.is_active).length;

  const saveContact = async () => {
    setIsSaving(true);
    const result = await platformPaymentInfoService.saveContact({
      country_code: country,
      whatsapp: blank(contact.whatsapp ?? ""),
      email: blank(contact.email ?? ""),
      phone: blank(contact.phone ?? ""),
      hours: blank(contact.hours ?? ""),
      message: blank(contact.message ?? ""),
    });
    setIsSaving(false);
    if (!result.success) return void toast.error(result.error.message);
    toast.success(t("paymentInfo.contact.saved"));
    await load();
  };

  const saveAccount = async () => {
    if (!editing || !editing.label.trim()) return;
    setIsSaving(true);
    const result = await platformPaymentInfoService.saveAccount({
      ...editing,
      label: editing.label.trim(),
      bank_name: blank(editing.bank_name ?? ""),
      account_holder: blank(editing.account_holder ?? ""),
      account_number: blank(editing.account_number ?? ""),
      account_type: blank(editing.account_type ?? ""),
      instructions: blank(editing.instructions ?? ""),
    });
    setIsSaving(false);
    if (!result.success) return void toast.error(result.error.message);
    toast.success(t("paymentInfo.account.saved"));
    setEditing(null);
    await load();
  };

  const toggleActive = async (account: PaymentAccount, isActive: boolean) => {
    const result = await platformPaymentInfoService.setAccountActive(account.id, isActive);
    if (!result.success) return void toast.error(result.error.message);
    await load();
  };

  const confirmDelete = (account: PaymentAccount) => {
    const toastId = toast(t("paymentInfo.account.deleteTitle", { name: account.label }), {
      description: t("paymentInfo.account.deleteDescription"),
      duration: Infinity,
      action: {
        label: t("common.delete"),
        onClick: async () => {
          toast.dismiss(toastId);
          const result = await platformPaymentInfoService.deleteAccount(account.id);
          if (!result.success) return void toast.error(result.error.message);
          toast.success(t("paymentInfo.account.deleted"));
          await load();
        },
      },
      cancel: { label: t("common.cancel"), onClick: () => toast.dismiss(toastId) },
    });
  };

  const setField = <K extends keyof PaymentAccountInput>(key: K, value: PaymentAccountInput[K]) =>
    setEditing((prev) => (prev ? { ...prev, [key]: value } : prev));
  const setContactField = (key: keyof PlatformContact, value: string) => setContact((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="min-h-screen">
      <AppSidebar userEmail={session?.user?.email} onSignOut={() => authService.signOut()} showUserMenu isPlatformAdmin />

      <div className="lg:pl-64">
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
          <Card>
            <CardHeader className="space-y-2">
              <CardTitle>{t("paymentInfo.title")}</CardTitle>
              <CardDescription className="text-sm leading-relaxed">{t("paymentInfo.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs value={country} onValueChange={setCountry}>
                <TabsList className="flex-wrap">
                  {COUNTRIES.map((c) => (
                    <TabsTrigger key={c.code} value={c.code}>
                      {countryName(c.code, locale)} ({countByCountry(c.code)})
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </CardContent>
          </Card>

          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : (
            <>
              <Card>
                <CardHeader className="space-y-1">
                  <CardTitle className="text-base">{t("paymentInfo.contact.title", { country: countryName(country, locale) })}</CardTitle>
                  <CardDescription>{t("paymentInfo.contact.description")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    <Input label={t("paymentInfo.contact.whatsapp")} value={contact.whatsapp ?? ""} onChange={(e) => setContactField("whatsapp", e.target.value)} />
                    <Input label={t("paymentInfo.contact.phone")} value={contact.phone ?? ""} onChange={(e) => setContactField("phone", e.target.value)} />
                    <Input label={t("paymentInfo.contact.email")} type="email" value={contact.email ?? ""} onChange={(e) => setContactField("email", e.target.value)} />
                    <Input label={t("paymentInfo.contact.hours")} value={contact.hours ?? ""} onChange={(e) => setContactField("hours", e.target.value)} />
                  </div>
                  <Textarea
                    label={t("paymentInfo.contact.message")}
                    value={contact.message ?? ""}
                    onChange={(e) => setContactField("message", e.target.value)}
                  />
                  <div className="flex justify-end">
                    <Button onClick={() => void saveContact()} disabled={isSaving}>
                      {isSaving ? <Spinner size="sm" /> : t("common.save")}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                  <div className="space-y-1">
                    <CardTitle className="text-base">{t("paymentInfo.accounts.title", { country: countryName(country, locale) })}</CardTitle>
                    <CardDescription>{t("paymentInfo.accounts.description")}</CardDescription>
                  </div>
                  <Button onClick={() => setEditing(emptyAccount(country))}>
                    <IconPlus className="mr-1 h-4 w-4" />
                    {t("paymentInfo.accounts.add")}
                  </Button>
                </CardHeader>
                <CardContent>
                  {countryAccounts.length === 0 ? (
                    <div className="py-6 text-center text-sm text-muted-foreground">{t("paymentInfo.accounts.empty")}</div>
                  ) : (
                    <div className="rounded-lg border bg-card">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t("paymentInfo.account.label")}</TableHead>
                            <TableHead>{t("paymentInfo.account.details")}</TableHead>
                            <TableHead>{t("paymentInfo.account.active")}</TableHead>
                            <TableHead className="text-right" />
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {countryAccounts.map((a) => (
                            <TableRow key={a.id}>
                              <TableCell className="font-medium">
                                {a.label}
                                <span className="mt-1 block">
                                  <StatusBadge tone="neutral" hideDot>
                                    {t(`paymentInfo.kind.${a.kind}`)}
                                  </StatusBadge>
                                </span>
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {[a.bank_name, a.account_type, a.account_number].filter(Boolean).join(" · ") || "—"}
                                {a.account_holder ? <span className="block">{a.account_holder}</span> : null}
                              </TableCell>
                              <TableCell>
                                <Switch checked={a.is_active} onCheckedChange={(v) => void toggleActive(a, v)} aria-label={t("paymentInfo.account.active")} />
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1">
                                  <Button size="icon" variant="ghost" aria-label={t("common.edit")} onClick={() => setEditing({ ...a })}>
                                    <IconEdit className="h-4 w-4" />
                                  </Button>
                                  <Button size="icon" variant="ghost" aria-label={t("common.delete")} onClick={() => confirmDelete(a)}>
                                    <IconTrash className="h-4 w-4" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      <Dialog open={!!editing} onOpenChange={(open) => (!open ? setEditing(null) : undefined)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? t("paymentInfo.account.edit") : t("paymentInfo.accounts.add")}</DialogTitle>
            <DialogDescription>{t("paymentInfo.account.dialogDescription", { country: countryName(country, locale) })}</DialogDescription>
          </DialogHeader>
          {editing ? (
            <div className="space-y-4">
              <Input label={t("paymentInfo.account.label")} value={editing.label} onChange={(e) => setField("label", e.target.value)} />
              <Select value={editing.kind} onValueChange={(v) => setField("kind", v as PaymentAccountInput["kind"])}>
                <SelectTrigger label={t("paymentInfo.account.kind")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_ACCOUNT_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(`paymentInfo.kind.${k}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label={t("paymentInfo.account.bank")} value={editing.bank_name ?? ""} onChange={(e) => setField("bank_name", e.target.value)} />
                <Input label={t("paymentInfo.account.type")} value={editing.account_type ?? ""} onChange={(e) => setField("account_type", e.target.value)} />
                <Input label={t("paymentInfo.account.holder")} value={editing.account_holder ?? ""} onChange={(e) => setField("account_holder", e.target.value)} />
                <Input label={t("paymentInfo.account.number")} value={editing.account_number ?? ""} onChange={(e) => setField("account_number", e.target.value)} />
              </div>
              <Textarea
                label={t("paymentInfo.account.instructions")}
                value={editing.instructions ?? ""}
                onChange={(e) => setField("instructions", e.target.value)}
              />
              <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                <span className="text-sm">{t("paymentInfo.account.activeHint")}</span>
                <Switch checked={editing.is_active} onCheckedChange={(v) => setField("is_active", v)} aria-label={t("paymentInfo.account.active")} />
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={isSaving}>
              {t("common.cancel")}
            </Button>
            <Button onClick={() => void saveAccount()} disabled={isSaving || !editing?.label.trim()}>
              {isSaving ? <Spinner size="sm" /> : t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
