import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Spinner } from "@/components/LoadingStates";
import { GoogleMapPicker } from "@/components/GoogleMapPicker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  COUNTRIES,
  DEFAULT_COUNTRY_CODE,
  countryCenter,
  countryName,
} from "@/lib/countries";
import {
  DEFAULT_TIMEZONE,
  timezoneForCountry,
  timezoneOptions,
} from "@/lib/timezones";
import { toIso } from "@/lib/date-iso";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatCurrency } from "@/lib/utils";
import {
  BILLING_INTERVALS,
  DEFAULT_BILLING_INTERVAL,
  LIST_PRICE_PER_UNIT,
  MIN_MONTHLY_PRICE,
  MIN_NEGOTIATED_PRICE_PER_UNIT,
} from "@/lib/planPricing";
import { useI18n } from "@/i18n/useI18n";
import {
  platformResidentialService,
  profileService,
  residentialService,
  RESIDENTIAL_CODE_RE,
  type ResidentialWithOwner,
} from "@/services";

/** One calendar month from today (yyyy-mm-dd), the default free trial. */
function defaultTrialEnd() {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return toIso(d);
}

/**
 * Create (no `residential`) or edit (`residential` given) form. Same fields in both modes;
 * in edit mode the owner's email is read-only because it is their sign-in identity.
 */
export function ResidentialFormSheet({
  open,
  onOpenChange,
  onSaved,
  residential,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  residential?: ResidentialWithOwner | null;
}) {
  const { t, locale } = useI18n();
  const isEdit = !!residential;
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [code, setCode] = useState("");
  const [agreedPrice, setAgreedPrice] = useState(String(LIST_PRICE_PER_UNIT));
  const [priceNote, setPriceNote] = useState("");
  const [unitLimit, setUnitLimit] = useState("");
  const [trialEndsAt, setTrialEndsAt] = useState(defaultTrialEnd);
  const [billingInterval, setBillingInterval] = useState<number>(
    DEFAULT_BILLING_INTERVAL,
  );
  const [isBillable, setIsBillable] = useState(true);
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [timezone, setTimezone] = useState<string>(DEFAULT_TIMEZONE);
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerFirstName, setOwnerFirstName] = useState("");
  const [ownerLastName, setOwnerLastName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !residential) return;
    setName(residential.name);
    setAddress(residential.address ?? "");
    setLocation(
      residential.location_lat != null && residential.location_lng != null
        ? { lat: residential.location_lat, lng: residential.location_lng }
        : null,
    );
    setCode(residential.code);
    setAgreedPrice(
      String(residential.price_per_unit_override ?? LIST_PRICE_PER_UNIT),
    );
    setPriceNote(residential.price_note ?? "");
    setUnitLimit(
      residential.unit_limit != null ? String(residential.unit_limit) : "",
    );
    setTrialEndsAt(residential.trial_ends_at ?? defaultTrialEnd());
    setBillingInterval(
      residential.billing_interval_months ?? DEFAULT_BILLING_INTERVAL,
    );
    setIsBillable(residential.is_billable ?? true);
    setCountryCode(residential.country_code ?? DEFAULT_COUNTRY_CODE);
    setTimezone(residential.timezone ?? DEFAULT_TIMEZONE);
    setOwnerEmail(residential.profiles?.email ?? "");
    setOwnerFirstName(residential.profiles?.first_name ?? "");
    setOwnerLastName(residential.profiles?.last_name ?? "");
    setError(null);
  }, [open, residential]);

  const handleLocation = useCallback(
    (v: { lat: number; lng: number }) => setLocation(v),
    [],
  );
  // A saved code stays valid as-is (legacy codes may be lowercase); only a changed code must match the format.
  const codeValid =
    (isEdit && code === residential?.code) || RESIDENTIAL_CODE_RE.test(code);
  const agreedPriceNumber = agreedPrice.trim()
    ? Number(agreedPrice)
    : LIST_PRICE_PER_UNIT;
  const agreedPriceInvalid =
    !Number.isFinite(agreedPriceNumber) ||
    agreedPriceNumber < MIN_NEGOTIATED_PRICE_PER_UNIT;
  // A negotiated (non-list) price needs a reason; when editing, a changed price needs its own new reason.
  const adjusted =
    !agreedPriceInvalid && agreedPriceNumber !== LIST_PRICE_PER_UNIT;
  const originalPrice = residential
    ? (residential.price_per_unit_override ?? LIST_PRICE_PER_UNIT)
    : LIST_PRICE_PER_UNIT;
  const priceChanged = isEdit && agreedPriceNumber !== originalPrice;
  const noteMissing = adjusted && !priceNote.trim();
  const noteStale =
    adjusted &&
    priceChanged &&
    priceNote.trim() === (residential?.price_note ?? "").trim();
  const noteError = noteMissing
    ? t("platformAdmin.residentials.agreedPrice.noteRequired")
    : noteStale
      ? t("platformAdmin.residentials.agreedPrice.noteChanged")
      : null;
  // Editing: once the trial ended the billing anchor is fixed (invoices already follow it).
  const trialLocked =
    isEdit &&
    !!residential?.trial_ends_at &&
    residential.trial_ends_at <= toIso(new Date());
  const unitLimitNumber = Number(unitLimit);
  // Existing residentials created before the limit existed may keep it empty (no limit) while editing.
  const unitLimitInvalid = unitLimit.trim()
    ? !Number.isInteger(unitLimitNumber) || unitLimitNumber < 1
    : !isEdit;
  // Monthly total preview. The list price has a monthly minimum; a negotiated price overrides it.
  // "Old" = saved price (edit) or list price (create).
  const monthlyFor = (price: number) =>
    price === LIST_PRICE_PER_UNIT
      ? Math.max(price * unitLimitNumber, MIN_MONTHLY_PRICE)
      : price * unitLimitNumber;
  const showTotals =
    !unitLimitInvalid && unitLimit.trim() !== "" && !agreedPriceInvalid;
  const priceDiffers = agreedPriceNumber !== originalPrice;
  const emailChanged =
    isEdit &&
    ownerEmail.trim().toLowerCase() !==
      (residential?.profiles?.email ?? "").toLowerCase();
  const canSubmit =
    (!isBillable || !agreedPriceInvalid) &&
    !unitLimitInvalid &&
    !!trialEndsAt &&
    (!isBillable || !noteError) &&
    name.trim() &&
    address.trim() &&
    location &&
    codeValid &&
    /\S+@\S+\.\S+/.test(ownerEmail) &&
    !isSubmitting;
  const ownerEmailHint =
    isEdit && emailChanged
      ? t("platformAdmin.residentials.edit.ownerEmailHint")
      : null;

  const submitEdit = async () => {
    if (!location || !residential) return;
    setIsSubmitting(true);
    setError(null);
    if (emailChanged) {
      const emailResult = await platformResidentialService.updateOwnerEmail(
        residential.id,
        ownerEmail.trim(),
      );
      if (!emailResult.success) {
        setIsSubmitting(false);
        setError(
          emailResult.error.message === "email_taken"
            ? t("platformAdmin.residentials.edit.emailTaken")
            : emailResult.error.message,
        );
        return;
      }
    }
    const result = await residentialService.update(residential.id, {
      name: name.trim(),
      address: address.trim(),
      location_lat: location.lat,
      location_lng: location.lng,
      code,
      price_per_unit_override:
        agreedPriceNumber === LIST_PRICE_PER_UNIT ? null : agreedPriceNumber,
      price_note: adjusted ? priceNote.trim() : null,
      unit_limit: unitLimit.trim() ? unitLimitNumber : null,
      country_code: countryCode,
      timezone,
      billing_interval_months: billingInterval,
      is_billable: isBillable,
      ...(trialLocked ? {} : { trial_ends_at: trialEndsAt }),
    });
    if (!result.success) {
      setIsSubmitting(false);
      setError(
        /residentials_code_unique|duplicate key/i.test(result.error.message)
          ? t("platformAdmin.residentials.new.codeTaken")
          : /unit_limit_below_count/i.test(result.error.message)
            ? t("platformAdmin.residentials.unitLimit.belowCount")
            : /billing_interval_locked/i.test(result.error.message)
              ? t("platformAdmin.residentials.billingInterval.locked")
              : result.error.message,
      );
      return;
    }
    if (residential.owner_user_id) {
      const profile = await profileService.updateProfile(
        residential.owner_user_id,
        {
          first_name: ownerFirstName.trim() || null,
          last_name: ownerLastName.trim() || null,
        },
      );
      if (!profile.success) {
        setIsSubmitting(false);
        setError(profile.error.message);
        return;
      }
    }
    setIsSubmitting(false);
    toast.success(
      t("platformAdmin.residentials.edit.saved", { name: name.trim() }),
    );
    onOpenChange(false);
    onSaved();
  };

  const submit = async () => {
    if (isEdit) return submitEdit();
    if (!location) return;
    setIsSubmitting(true);
    setError(null);
    const result = await platformResidentialService.create({
      name: name.trim(),
      address: address.trim(),
      lat: location.lat,
      lng: location.lng,
      code,
      unitLimit: unitLimitNumber,
      // Only store an override when it differs from the list price.
      pricePerUnitOverride:
        agreedPriceNumber === LIST_PRICE_PER_UNIT
          ? undefined
          : agreedPriceNumber,
      priceNote: adjusted ? priceNote.trim() : undefined,
      trialEndsAt,
      countryCode,
      timezone,
      ownerEmail: ownerEmail.trim(),
      ownerFirstName: ownerFirstName.trim() || undefined,
      ownerLastName: ownerLastName.trim() || undefined,
    });
    if (!result.success) {
      setIsSubmitting(false);
      setError(
        result.error.message === "code_taken"
          ? t("platformAdmin.residentials.new.codeTaken")
          : result.error.message,
      );
      return;
    }
    // The create function doesn't take the interval: set it right after (no invoices exist yet, so it isn't locked).
    if (billingInterval !== DEFAULT_BILLING_INTERVAL) {
      const intervalResult = await residentialService.update(
        result.data.residentialId,
        {
          billing_interval_months: billingInterval,
        },
      );
      if (!intervalResult.success) toast.error(intervalResult.error.message);
    }
    if (!isBillable) {
      const billableResult = await residentialService.update(
        result.data.residentialId,
        { is_billable: false },
      );
      if (!billableResult.success) toast.error(billableResult.error.message);
    }
    setIsSubmitting(false);
    toast.success(
      t("platformAdmin.residentials.new.created", { name: name.trim() }),
    );
    setName("");
    setAddress("");
    setLocation(null);
    setCode("");
    setAgreedPrice(String(LIST_PRICE_PER_UNIT));
    setPriceNote("");
    setUnitLimit("");
    setTrialEndsAt(defaultTrialEnd());
    setBillingInterval(DEFAULT_BILLING_INTERVAL);
    setIsBillable(true);
    setCountryCode(DEFAULT_COUNTRY_CODE);
    setTimezone(DEFAULT_TIMEZONE);
    setOwnerEmail("");
    setOwnerFirstName("");
    setOwnerLastName("");
    onOpenChange(false);
    onSaved();
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto sm:max-w-4xl"
      >
        <SheetHeader>
          <SheetTitle>
            {isEdit
              ? t("platformAdmin.residentials.edit.title")
              : t("platformAdmin.residentials.new.title")}
          </SheetTitle>
          <SheetDescription>
            {isEdit
              ? t("platformAdmin.residentials.edit.description")
              : t("platformAdmin.residentials.new.description")}
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-8 py-6">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <section className="space-y-4 border-t border-border pt-6 first:border-t-0 first:pt-0">
            <h3 className="text-sm font-semibold">
              {t("platformAdmin.residentials.new.section.owner")}
            </h3>
            <div className="grid gap-4 md:grid-cols-3">
              <Input
                label={t("common.firstName")}
                value={ownerFirstName}
                onChange={(e) => setOwnerFirstName(e.target.value)}
                disabled={isSubmitting}
              />
              <Input
                label={t("common.lastName")}
                value={ownerLastName}
                onChange={(e) => setOwnerLastName(e.target.value)}
                disabled={isSubmitting}
              />
              <Input
                label={t("common.email")}
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                autoComplete="off"
                disabled={isSubmitting}
              />
            </div>
            {ownerEmailHint ? (
              <p className="text-xs text-muted-foreground">{ownerEmailHint}</p>
            ) : null}
          </section>

          <section className="space-y-4 border-t border-border pt-6 first:border-t-0 first:pt-0">
            <h3 className="text-sm font-semibold">
              {t("platformAdmin.residentials.new.section.residential")}
            </h3>
            <div className="grid items-stretch gap-4 md:grid-cols-2">
              <div className="space-y-4">
                <Input
                  label={t("common.name")}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isSubmitting}
                />
                <div className="space-y-1">
                  <Input
                    label={t("platformAdmin.residentials.new.code")}
                    value={code}
                    onChange={(e) =>
                      setCode(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^0-9A-Z]/g, "")
                          .slice(0, 10),
                      )
                    }
                    autoComplete="off"
                    disabled={isSubmitting}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("platformAdmin.residentials.new.codeHint")}
                    {isEdit
                      ? ` ${t("platformAdmin.residentials.edit.codeChangeHint")}`
                      : ""}
                  </p>
                </div>
                <Select
                  value={countryCode}
                  onValueChange={(code) => {
                    setCountryCode(code);
                    // Each country has its own default zone; it can still be changed below.
                    setTimezone(timezoneForCountry(code));
                  }}
                  disabled={isSubmitting}
                >
                  <SelectTrigger
                    label={t("platformAdmin.residentials.country.label")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COUNTRIES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {countryName(c.code, locale)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="space-y-1">
                  <Input
                    label={t("platformAdmin.residentials.new.fullAddress")}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    disabled={isSubmitting}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("platformAdmin.residentials.new.mapHint")}
                  </p>
                </div>
                <div className="space-y-1">
                  <Select
                    value={timezone}
                    onValueChange={setTimezone}
                    disabled={isSubmitting}
                  >
                    <SelectTrigger
                      label={t("platformAdmin.residentials.timezone.label")}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {timezoneOptions(timezone).map((tz) => (
                        <SelectItem key={tz.value} value={tz.value}>
                          {tz.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {t("platformAdmin.residentials.timezone.help")}
                  </p>
                </div>
              </div>
              <GoogleMapPicker
                apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY}
                value={location}
                onChange={handleLocation}
                onAddressSelect={setAddress}
                defaultCenter={countryCenter(countryCode)}
                regionCode={countryCode}
              />
            </div>
          </section>

          <section className="space-y-4 border-t border-border pt-6 first:border-t-0 first:pt-0">
            <h3 className="text-sm font-semibold">
              {t("platformAdmin.residentials.new.section.plan")}
            </h3>
            <div className="grid items-start gap-4 md:grid-cols-2">
              <div className="flex items-start justify-between gap-4 rounded-lg border p-4 md:col-span-2">
                <div className="space-y-1">
                  <p className="text-sm font-medium">
                    {t("platformAdmin.residentials.billable.label")}
                  </p>
                  <p className="text-sm text-foreground/75">
                    {t("platformAdmin.residentials.billable.hint")}
                  </p>
                </div>
                <Switch
                  checked={isBillable}
                  onCheckedChange={setIsBillable}
                  disabled={isSubmitting}
                />
              </div>
              <div className="space-y-1">
                <Input
                  label={t("platformAdmin.residentials.unitLimit.label")}
                  type="number"
                  min={1}
                  step="1"
                  value={unitLimit}
                  onChange={(e) => setUnitLimit(e.target.value)}
                  disabled={isSubmitting}
                />
                <p
                  className={
                    unitLimitInvalid && unitLimit.trim()
                      ? "text-xs text-destructive"
                      : "text-xs text-muted-foreground"
                  }
                >
                  {t("platformAdmin.residentials.unitLimit.hint")}
                </p>
              </div>
              {isBillable ? (
                <>
                  <div className="space-y-1">
                    <Input
                      label={t("platformAdmin.residentials.agreedPrice.label")}
                      type="number"
                      min={MIN_NEGOTIATED_PRICE_PER_UNIT}
                      step="0.01"
                      value={agreedPrice}
                      onChange={(e) => setAgreedPrice(e.target.value)}
                      disabled={isSubmitting}
                    />
                    <p
                      className={
                        agreedPriceInvalid
                          ? "text-xs text-destructive"
                          : "text-xs text-muted-foreground"
                      }
                    >
                      {agreedPriceInvalid
                        ? t("platformAdmin.residentials.agreedPrice.tooLow", {
                            min: formatCurrency(MIN_NEGOTIATED_PRICE_PER_UNIT),
                          })
                        : t("platformAdmin.residentials.agreedPrice.hint", {
                            listPrice: formatCurrency(LIST_PRICE_PER_UNIT),
                            min: formatCurrency(MIN_NEGOTIATED_PRICE_PER_UNIT),
                            monthlyMin: formatCurrency(MIN_MONTHLY_PRICE),
                          })}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Select
                      value={String(billingInterval)}
                      onValueChange={(v) => setBillingInterval(Number(v))}
                      disabled={isSubmitting}
                    >
                      <SelectTrigger
                        label={t(
                          "platformAdmin.residentials.billingInterval.label",
                        )}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BILLING_INTERVALS.map((m) => (
                          <SelectItem key={m} value={String(m)}>
                            {t(
                              `platformAdmin.residentials.billingInterval.option.${m}`,
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {t("platformAdmin.residentials.billingInterval.hint")}
                    </p>
                  </div>
                  {showTotals ? (
                    <div className="space-y-2 rounded-lg border bg-muted/40 p-4 md:col-span-2">
                      <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                        {t("platformAdmin.residentials.totals.title")}
                      </h4>
                      {priceDiffers ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <p className="text-xs text-muted-foreground">
                              {isEdit
                                ? t("platformAdmin.residentials.totals.old")
                                : t("platformAdmin.residentials.totals.list")}
                            </p>
                            <p className="text-sm text-muted-foreground line-through">
                              {formatCurrency(originalPrice)} ×{" "}
                              {unitLimitNumber} ={" "}
                              {formatCurrency(monthlyFor(originalPrice))}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">
                              {t("platformAdmin.residentials.totals.new")}
                            </p>
                            <p className="text-sm font-semibold">
                              {formatCurrency(agreedPriceNumber)} ×{" "}
                              {unitLimitNumber} ={" "}
                              {formatCurrency(monthlyFor(agreedPriceNumber))}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm font-semibold">
                          {formatCurrency(agreedPriceNumber)} ×{" "}
                          {unitLimitNumber} ={" "}
                          {formatCurrency(monthlyFor(agreedPriceNumber))}
                        </p>
                      )}
                      {billingInterval > 1 ? (
                        <p className="text-sm font-semibold">
                          {t(
                            "platformAdmin.residentials.billingInterval.perInvoice",
                            {
                              months: billingInterval,
                              amount: formatCurrency(
                                monthlyFor(agreedPriceNumber) * billingInterval,
                              ),
                            },
                          )}
                        </p>
                      ) : null}
                      {agreedPriceNumber === LIST_PRICE_PER_UNIT &&
                      agreedPriceNumber * unitLimitNumber <
                        MIN_MONTHLY_PRICE ? (
                        <p className="text-xs text-muted-foreground">
                          {t("platformAdmin.residentials.totals.minApplied", {
                            min: formatCurrency(MIN_MONTHLY_PRICE),
                          })}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="space-y-1">
                    <DatePicker
                      mode="single"
                      label={t("platformAdmin.residentials.trial.label")}
                      value={trialEndsAt}
                      onChange={setTrialEndsAt}
                      min={toIso(new Date())}
                      disabled={isSubmitting || trialLocked}
                    />
                    <p className="text-xs text-muted-foreground">
                      {trialLocked
                        ? t("platformAdmin.residentials.trial.locked")
                        : t("platformAdmin.residentials.trial.hint")}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Input
                      label={t("platformAdmin.residentials.agreedPrice.note")}
                      value={priceNote}
                      onChange={(e) => setPriceNote(e.target.value)}
                      disabled={isSubmitting}
                    />
                    {noteError ? (
                      <p className="text-xs text-destructive">{noteError}</p>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          </section>
        </div>
        <SheetFooter>
          <Button
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            {t("common.cancel")}
          </Button>
          <Button onClick={submit} disabled={!canSubmit}>
            {isSubmitting ? (
              <Spinner size="sm" />
            ) : isEdit ? (
              t("common.save")
            ) : (
              t("common.create")
            )}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
