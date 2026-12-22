import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/LoadingStates";
import { useI18n } from "@/i18n/useI18n";
import { authService, guardService } from "@/services";
import { isGuardEmail } from "@/lib/guardAccount";

const GUARD_CODE_KEY = "guard_residential_code";

// Visual language of the vecinoo.app landing: paper background, deep-green panel, lime accent,
// Manrope (platform font) + Instrument Serif, underlined fields and ink pill buttons.
const DISPLAY_FONT = "'Manrope', system-ui, sans-serif";
const SERIF_FONT = "'Instrument Serif', Georgia, serif";
const HEADING_FONT = "'Bricolage Grotesque', 'Manrope', system-ui, sans-serif";
const landingField =
  "h-[68px] rounded-none border-0 border-b-[1.5px] border-[rgba(15,26,20,.14)] bg-transparent px-0 " +
  "transition-[border-color] duration-[250ms] ease-[cubic-bezier(.23,1,.32,1)] hover:border-[#8f978b] " +
  "focus-within:border-[#344f40] focus-within:ring-0 focus-within:ring-offset-0 " +
  "[&_label]:text-[11px] [&_label]:font-medium [&_label]:uppercase [&_label]:tracking-[.14em] [&_label]:text-[#56605a] " +
  "[&_input]:text-[17px] [&_input]:font-medium [&_input]:text-[#0f1a14] [&_input]:placeholder:text-[#a2a99f]";
const landingButton =
  "group h-[58px] w-full justify-between bg-[#344f40] pl-7 pr-3 text-[15px] text-[#f3f1e8] " +
  "hover:bg-[#243b2d] active:scale-[.97] disabled:opacity-60 " +
  "transition-[transform,background-color] duration-[250ms] ease-[cubic-bezier(.23,1,.32,1)] " +
  "focus-visible:ring-[#d3f26a] focus-visible:ring-offset-[#f3f1e8]";

// Landing's ".btn .arr": lime disc with an arrow that turns on hover.
function ButtonArrow({ busy }: { busy: boolean }) {
  return (
    <span className="grid h-[38px] w-[38px] place-items-center rounded-full bg-[#d3f26a] text-[#0f1a14]">
      {busy ? (
        <Spinner size="sm" />
      ) : (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden
          className="h-4 w-4 transition-transform duration-[400ms] ease-[cubic-bezier(.23,1,.32,1)] group-hover:[@media(hover:hover)]:-rotate-45"
        >
          <path d="M2 8h12M9 3l5 5-5 5" />
        </svg>
      )}
    </span>
  );
}

// The code rarely changes for a guardhouse device: remember it so guards only type user + PIN.
function readSavedCode(): string {
  try {
    return localStorage.getItem(GUARD_CODE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function LoginPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [mode, setMode] = useState<"email" | "guard">("email");
  const [code, setCode] = useState(readSavedCode);
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [phase, setPhase] = useState<"enter_email" | "enter_token">("enter_email");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendOtp = async () => {
    if (!email.trim()) return;
    // Guard accounts have a placeholder address, never a mailbox: they sign in with a PIN.
    if (isGuardEmail(email.trim())) {
      setError(t("login.guard.useGuardLogin"));
      return;
    }
    setIsSubmitting(true);
    setError(null);
    const result = await authService.signInWithOtp({ email: email.trim(), shouldCreateUser: false });
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error.message);
      return;
    }
    setPhase("enter_token");
  };

  const signInGuard = async () => {
    if (!code.trim() || !username.trim() || pin.length < 4) return;
    setIsSubmitting(true);
    setError(null);
    const result = await guardService.signIn(code.trim(), username.trim(), pin);
    setIsSubmitting(false);
    if (result.ok) {
      try {
        localStorage.setItem(GUARD_CODE_KEY, code.trim().toLowerCase());
      } catch {
        /* storage unavailable: the guard just retypes the code next time */
      }
      return;
    }
    setPin("");
    const { error: err } = result;
    if (err.kind === "locked") setError(t("login.guard.locked", { minutes: err.retryInMinutes }));
    else if (err.kind === "inactive") setError(t("login.guard.inactive"));
    else if (err.kind === "invalid") setError(t("login.guard.invalid"));
    else setError(err.message);
  };

  const switchMode = (next: "email" | "guard") => {
    setMode(next);
    setError(null);
    setPin("");
  };

  const verifyOtp = async () => {
    if (!email.trim() || !token.trim()) return;
    setIsSubmitting(true);
    setError(null);
    const result = await authService.verifyOtp({ email: email.trim(), token: token.trim() });
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error.message);
      return;
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f3f1e8] p-4 text-[#0f1a14]" style={{ fontFamily: DISPLAY_FONT }}>
      <div className="grid h-[640px] w-full max-w-5xl md:grid-cols-2">
        {/* Left panel — brand: inverse wordmark + connected "oo" symbol (Figma · Vecinoo / Identidad de marca) */}
        <div className="relative hidden flex-col justify-between overflow-hidden rounded-[40px] bg-[#344f40] p-10 text-[#f3f1e8] motion-safe:animate-login-rise md:flex">
          <p className="text-5xl font-semibold tracking-[-0.045em]">
            vecin
            <svg viewBox="0 0 76 48" fill="none" aria-hidden className="ml-[.04em] inline-block h-[.56em] w-auto overflow-visible">
              <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="8" />
              <circle cx="52" cy="24" r="20" stroke="#d3f26a" strokeWidth="8" />
            </svg>
          </p>
          <svg viewBox="0 0 159 96" fill="none" stroke="currentColor" strokeWidth="14.4" aria-hidden className="mx-auto w-44">
            <circle cx="48" cy="48" r="40.8" />
            <circle cx="110.4" cy="48" r="40.8" stroke="#d3f26a" />
          </svg>
          <div className="space-y-1">
            <p className="text-4xl leading-none text-[#d3f26a]" style={{ fontFamily: SERIF_FONT, fontStyle: "italic" }}>
              {t("login.brand.tagline")}
            </p>
            <p className="text-sm opacity-80">vecino.app</p>
          </div>
        </div>

        {/* Right panel — sign in form */}
        <div className="flex flex-col justify-center overflow-y-auto p-8 motion-safe:animate-login-rise md:p-12">
          <p className="mb-10 text-3xl font-semibold tracking-[-0.045em] text-[#344f40] md:hidden">
            vecin
            <svg viewBox="0 0 76 48" fill="none" aria-hidden className="ml-[.04em] inline-block h-[.56em] w-auto overflow-visible">
              <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="8" />
              <circle cx="52" cy="24" r="20" stroke="#d3f26a" strokeWidth="8" />
            </svg>
          </p>
          <div className="mb-8 flex items-center justify-between">
            <p className="inline-flex items-center gap-2.5 text-xs font-medium uppercase tracking-[.14em]">
              <span className="h-[7px] w-[7px] rounded-full bg-current" />
              Vecinoo
            </p>
          </div>

          <h1
            className="text-[44px] font-semibold leading-none tracking-[-0.055em] text-[#0f1a14]"
            style={{ fontFamily: HEADING_FONT }}
          >
            {t("login.title")}
          </h1>
          <p className="mt-3 text-sm text-[#56605a]">{t("login.description")}</p>

          <div className="mt-8 space-y-5">
            {error ? (
              <Alert variant="destructive" className="rounded-2xl border-[#b3261e]/30 bg-[#b3261e]/5">
                <AlertDescription className="text-[13px] font-medium text-[#b3261e]">{error}</AlertDescription>
              </Alert>
            ) : null}

            {mode === "guard" ? (
              <>
            <Input
              className={landingField}
              label={t("login.guard.codeLabel")}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              disabled={isSubmitting}
            />
            <Input
              className={landingField}
              label={t("login.guard.usernameLabel")}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              disabled={isSubmitting}
            />
            <Input
              className={landingField}
              label={t("login.guard.pinLabel")}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
              onKeyDown={(e) => {
                if (e.key === "Enter") void signInGuard();
              }}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              placeholder="••••••"
              disabled={isSubmitting}
            />
            <p className="text-xs text-[#56605a]">{t("login.guard.forgotPin")}</p>
            <Button
              size="lg"
              className={landingButton}
              onClick={signInGuard}
              disabled={isSubmitting || !code.trim() || !username.trim() || pin.length < 4}
            >
              {t("login.guard.submit")}
              <ButtonArrow busy={isSubmitting} />
            </Button>
              </>
            ) : (
              <>
            <Input
              className={landingField}
              label={t("login.email.label")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("login.email.placeholder")}
              autoComplete="email"
              disabled={isSubmitting || phase === "enter_token"}
            />

            {phase === "enter_token" ? (
              <Input
              className={landingField}
                label={t("login.otp.label")}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={t("login.otp.placeholder")}
                inputMode="numeric"
                autoComplete="one-time-code"
                disabled={isSubmitting}
              />
            ) : null}

            {phase === "enter_email" ? (
              <Button size="lg" className={landingButton} onClick={sendOtp} disabled={isSubmitting || !email.trim()}>
                {t("login.sendOtp")}
                <ButtonArrow busy={isSubmitting} />
              </Button>
            ) : (
              <Button size="lg" className={landingButton} onClick={verifyOtp} disabled={isSubmitting || !token.trim()}>
                {t("login.verify")}
                <ButtonArrow busy={isSubmitting} />
              </Button>
            )}

              </>
            )}

            <p className="text-center text-sm text-[#56605a]">
              <button
                type="button"
                className="font-semibold text-[#344f40] underline underline-offset-4"
                onClick={() => switchMode(mode === "guard" ? "email" : "guard")}
                disabled={isSubmitting}
              >
                {mode === "guard" ? t("login.guard.backToEmail") : t("login.guard.switch")}
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
