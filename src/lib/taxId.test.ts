import { describe, expect, it } from "vitest";
import { isPlausibleTaxId, taxIdLabel } from "@/lib/taxId";

describe("taxId", () => {
  it("names the document of each country", () => {
    expect(taxIdLabel("SV")).toBe("NIT / NRC");
    expect(taxIdLabel("HN")).toBe("RTN");
    expect(taxIdLabel("BZ")).toBeNull();
  });

  it("accepts empty values and countries without a rule", () => {
    expect(isPlausibleTaxId("SV", "")).toBe(true);
    expect(isPlausibleTaxId("BZ", "anything")).toBe(true);
    expect(isPlausibleTaxId(null, "anything")).toBe(true);
  });

  it("accepts Salvadoran NIT, DUI and NRC with or without hyphens", () => {
    expect(isPlausibleTaxId("SV", "0614-010190-101-3")).toBe(true);
    expect(isPlausibleTaxId("SV", "06140101901013")).toBe(true);
    expect(isPlausibleTaxId("SV", "01234567-8")).toBe(true);
    expect(isPlausibleTaxId("SV", "123456-7")).toBe(true);
    expect(isPlausibleTaxId("SV", "12345")).toBe(false);
    expect(isPlausibleTaxId("SV", "ABCDEFGH")).toBe(false);
  });

  it("checks length for Honduras and Costa Rica", () => {
    expect(isPlausibleTaxId("HN", "0801-1990-123456")).toBe(true);
    expect(isPlausibleTaxId("HN", "0801-1990")).toBe(false);
    expect(isPlausibleTaxId("CR", "3-101-123456")).toBe(true);
    expect(isPlausibleTaxId("CR", "123")).toBe(false);
  });

  it("accepts a Guatemalan NIT with a K check digit", () => {
    expect(isPlausibleTaxId("GT", "1234567-K")).toBe(true);
    expect(isPlausibleTaxId("GT", "1")).toBe(false);
  });
});
