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
// Bricolage Grotesque + Instrument Serif, underlined fields and ink pill buttons.
const DISPLAY_FONT = "'Bricolage Grotesque', 'Manrope', system-ui, sans-serif";
const SERIF_FONT = "'Instrument Serif', Georgia, serif";
const landingField =
  "h-[68px] rounded-none border-0 border-b-[1.5px] border-[rgba(15,26,20,.14)] bg-transparent px-0 " +
  "focus-within:border-[#344f40] focus-within:ring-0 focus-within:ring-offset-0 " +
  "[&_label]:text-[11px] [&_label]:font-medium [&_label]:uppercase [&_label]:tracking-[.14em] [&_label]:text-[#6d776f] " +
  "[&_input]:text-[17px] [&_input]:font-medium [&_input]:text-[#0f1a14] [&_input]:placeholder:text-[#a2a99f]";
const landingButton =
  "h-[58px] w-full bg-[#0f1a14] text-[#f3f1e8] hover:bg-[#344f40] active:scale-[.97] " +
  "transition-[transform,background-color] duration-200 text-[15px]";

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
        <div className="relative hidden flex-col justify-between overflow-hidden rounded-[40px] bg-[#0c1510] p-10 text-[#f3f1e8] md:flex">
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
        <div className="flex flex-col justify-center overflow-y-auto p-8 md:p-12">
          <div className="mb-8 flex items-center justify-between">
            <p className="inline-flex items-center gap-2.5 text-xs font-medium uppercase tracking-[.14em]">
              <span className="h-[7px] w-[7px] rounded-full bg-[#344f40]" />
              Vecinoo
            </p>
          </div>

          <h1 className="text-4xl font-semibold tracking-[-0.04em] text-[#0f1a14]">{t("login.title")}</h1>
          <p className="mt-2 text-sm text-[#6d776f]">{t("login.description")}</p>

          <div className="mt-8 space-y-4">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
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
            <p className="text-xs text-[#6d776f]">{t("login.guard.forgotPin")}</p>
            <Button
              size="lg"
              className={landingButton}
              onClick={signInGuard}
              disabled={isSubmitting || !code.trim() || !username.trim() || pin.length < 4}
            >
              {isSubmitting ? <Spinner size="sm" /> : t("login.guard.submit")}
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
                {isSubmitting ? <Spinner size="sm" /> : t("login.sendOtp")}
              </Button>
            ) : (
              <Button size="lg" className={landingButton} onClick={verifyOtp} disabled={isSubmitting || !token.trim()}>
                {isSubmitting ? <Spinner size="sm" /> : t("login.verify")}
              </Button>
            )}

              </>
            )}

            <p className="text-center text-sm text-[#6d776f]">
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
