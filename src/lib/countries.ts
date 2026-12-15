/**
 * Countries Vecinoo operates in (Central America for now). The ISO code is what the database stores
 * (residentials.country_code, platform_payment_accounts.country_code); names come from Intl so they
 * follow the UI language. Keep the list in sync with the create-residential Edge Function.
 */

export interface Country {
  code: string;
  /** Capital, used as the default map center when picking a location. */
  center: { lat: number; lng: number };
}

export const COUNTRIES: Country[] = [
  { code: "SV", center: { lat: 13.6929, lng: -89.2182 } }, // San Salvador
  { code: "GT", center: { lat: 14.6349, lng: -90.5069 } }, // Guatemala City
  { code: "HN", center: { lat: 14.0723, lng: -87.1921 } }, // Tegucigalpa
  { code: "NI", center: { lat: 12.1364, lng: -86.2514 } }, // Managua
  { code: "CR", center: { lat: 9.9281, lng: -84.0907 } }, // San José
  { code: "PA", center: { lat: 8.9824, lng: -79.5199 } }, // Panama City
  { code: "BZ", center: { lat: 17.2510, lng: -88.7590 } }, // Belmopan
];

export const DEFAULT_COUNTRY_CODE = "SV";

export function countryCenter(code: string) {
  return (COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0]).center;
}

export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
