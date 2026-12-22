/** Timezones a residential can pick. Values are IANA names (Postgres `at time zone`). */

export const DEFAULT_TIMEZONE = "America/El_Salvador";

/** Default zone for each country Vecinoo operates in; the form pre-fills it when the country changes. */
export const COUNTRY_TIMEZONE: Record<string, string> = {
  SV: "America/El_Salvador",
  GT: "America/Guatemala",
  HN: "America/Tegucigalpa",
  NI: "America/Managua",
  CR: "America/Costa_Rica",
  PA: "America/Panama",
  BZ: "America/Belize",
};

export function timezoneForCountry(code: string): string {
  return COUNTRY_TIMEZONE[code] ?? DEFAULT_TIMEZONE;
}

const TIMEZONES: { value: string; label: string }[] = [
  { value: "America/El_Salvador", label: "El Salvador" },
  { value: "America/Guatemala", label: "Guatemala" },
  { value: "America/Tegucigalpa", label: "Honduras" },
  { value: "America/Managua", label: "Nicaragua" },
  { value: "America/Costa_Rica", label: "Costa Rica" },
  { value: "America/Belize", label: "Belice" },
  { value: "America/Panama", label: "Panamá" },
  { value: "America/Mexico_City", label: "México (Centro)" },
  { value: "America/Cancun", label: "México (Cancún)" },
  { value: "America/Tijuana", label: "México (Pacífico norte)" },
  { value: "America/Bogota", label: "Colombia" },
  { value: "America/Lima", label: "Perú" },
  { value: "America/Guayaquil", label: "Ecuador" },
  { value: "America/Caracas", label: "Venezuela" },
  { value: "America/La_Paz", label: "Bolivia" },
  { value: "America/Santiago", label: "Chile" },
  { value: "America/Argentina/Buenos_Aires", label: "Argentina" },
  { value: "America/Montevideo", label: "Uruguay" },
  { value: "America/Asuncion", label: "Paraguay" },
  { value: "America/Sao_Paulo", label: "Brasil (Brasilia)" },
  { value: "America/Santo_Domingo", label: "República Dominicana" },
  { value: "America/Puerto_Rico", label: "Puerto Rico" },
  { value: "America/New_York", label: "EE. UU. (Este)" },
  { value: "America/Chicago", label: "EE. UU. (Centro)" },
  { value: "America/Denver", label: "EE. UU. (Montaña)" },
  { value: "America/Los_Angeles", label: "EE. UU. (Pacífico)" },
  { value: "Europe/Madrid", label: "España" },
];

/** The list, plus the current value when it was set outside it (e.g. by SQL), so it never renders blank. */
export function timezoneOptions(current: string): { value: string; label: string }[] {
  return TIMEZONES.some((tz) => tz.value === current) ? TIMEZONES : [{ value: current, label: current }, ...TIMEZONES];
}

function partsIn(timezone: string, date: Date): { y: string; m: string; d: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** Today as YYYY-MM-DD in the given timezone (not the browser's). */
export function todayIn(timezone: string, date: Date = new Date()): string {
  const { y, m, d } = partsIn(timezone, date);
  return `${y}-${m}-${d}`;
}

/** Current month as YYYY-MM in the given timezone. */
export function monthIn(timezone: string, date: Date = new Date()): string {
  const { y, m } = partsIn(timezone, date);
  return `${y}-${m}`;
}
