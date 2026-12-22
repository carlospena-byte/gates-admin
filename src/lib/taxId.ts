/**
 * Tax identification of suppliers, per country. The name of the document
 * changes (NIT, RTN, RUC…) and so does its shape. The check is deliberately
 * lenient (right kind of characters and length, no check digits): its job is
 * to catch typos, not to reject a valid number we don't know about, so the
 * UI only warns and never blocks saving.
 */

interface TaxIdRule {
  /** Name(s) of the document as the country calls it. Not translated: they are proper names. */
  label: string;
  /** Example shown as a hint when the value looks wrong. */
  example: string;
  test: (value: string) => boolean;
}

const digits = (value: string) => value.replace(/\D/g, "");
const compact = (value: string) => value.replace(/[\s.-]/g, "").toUpperCase();

const RULES: Record<string, TaxIdRule> = {
  // El Salvador: NIT (14 digits), DUI (9) or NRC (up to 7 digits + check digit).
  SV: {
    label: "NIT / NRC",
    example: "0614-010190-101-3",
    test: (v) =>
      [9, 14].includes(digits(v).length) || /^\d{1,7}-\d$/.test(v.trim()),
  },
  // Honduras: RTN, 14 digits.
  HN: {
    label: "RTN",
    example: "0801-1990-123456",
    test: (v) => digits(v).length === 14,
  },
  // Guatemala: NIT, up to 12 digits plus a check digit (a number or K).
  GT: {
    label: "NIT",
    example: "1234567-8",
    test: (v) => /^\d{2,12}[0-9K]$/.test(compact(v)),
  },
  // Nicaragua: RUC, 14 characters.
  NI: {
    label: "RUC",
    example: "0012345670001A",
    test: (v) => /^[A-Z0-9]{14}$/.test(compact(v)),
  },
  // Costa Rica: cédula física (9), jurídica (10) or DIMEX (11–12).
  CR: {
    label: "Cédula",
    example: "3-101-123456",
    test: (v) => digits(v).length >= 9 && digits(v).length <= 12,
  },
  // Panama: RUC, varies by taxpayer type.
  PA: {
    label: "RUC",
    example: "155612345-2-2019",
    test: (v) => /^[0-9A-Z]{5,20}$/.test(compact(v)),
  },
};

export function taxIdLabel(
  countryCode: string | null | undefined,
): string | null {
  return (countryCode && RULES[countryCode]?.label) || null;
}

export function taxIdExample(
  countryCode: string | null | undefined,
): string | null {
  return (countryCode && RULES[countryCode]?.example) || null;
}

/** True when the value is empty, the country has no rule, or it looks right. */
export function isPlausibleTaxId(
  countryCode: string | null | undefined,
  value: string,
): boolean {
  const trimmed = value.trim();
  if (trimmed === "") return true;
  const rule = countryCode ? RULES[countryCode] : undefined;
  return rule ? rule.test(trimmed) : true;
}
