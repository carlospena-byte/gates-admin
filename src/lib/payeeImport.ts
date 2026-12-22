/** Parses and validates a CSV of suppliers for bulk import. Pure: no network, no React. */

import { parseCsv } from "@/lib/csv";
import { normalize } from "@/lib/financeFormat";
import type { FinPayeeKind } from "@/types/finance.types";

export interface PayeeImportRow {
  /** 1-based line in the file (the header is line 1). */
  row: number;
  name: string;
  kind: FinPayeeKind;
  tax_id: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
}

export type PayeeImportError = "missing_name" | "invalid_kind" | "invalid_email" | "duplicate_in_file" | "already_exists";

export interface PayeeImportRejected {
  row: number;
  name: string;
  error: PayeeImportError;
}

export interface PayeeImportParsed {
  fatal?: "empty" | "noName";
  rows: PayeeImportRow[];
  rejected: PayeeImportRejected[];
}

type Field = "name" | "kind" | "tax_id" | "phone" | "email" | "notes";

const HEADERS: Record<Field, string[]> = {
  name: ["nombre", "name", "proveedor", "supplier"],
  kind: ["tipo", "type", "kind"],
  tax_id: ["identificacion fiscal", "identificacion", "nit", "tax id", "tax_id", "tax"],
  phone: ["telefono", "phone", "tel"],
  email: ["correo", "correo electronico", "email", "e-mail"],
  notes: ["notas", "notes", "nota"],
};

const KINDS: Record<string, FinPayeeKind> = {
  supplier: "supplier",
  proveedor: "supplier",
  employee: "employee",
  empleado: "employee",
  utility: "utility",
  servicio: "utility",
  servicios: "utility",
  "servicio publico": "utility",
  contractor: "contractor",
  contratista: "contractor",
  other: "other",
  otro: "other",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Header row + one example, in the order the importer reads. */
export const PAYEE_TEMPLATE_HEADER = ["Nombre", "Tipo", "Identificación fiscal", "Teléfono", "Correo", "Notas"];
export const PAYEE_TEMPLATE_EXAMPLE = ["Jardines Verdes S.A.", "Proveedor", "0614-010101-101-1", "2222-0000", "contacto@ejemplo.com", "Poda mensual"];

/**
 * @param existingNames names already in the residential (any state), so a
 *   re-upload doesn't trip the unique-name constraint.
 */
export function parsePayeeImport(text: string, existingNames: Iterable<string>): PayeeImportParsed {
  const table = parseCsv(text);
  if (table.length === 0) return { fatal: "empty", rows: [], rejected: [] };

  const header = table[0].map((cell) => normalize(cell.trim()));
  const index = {} as Record<Field, number>;
  (Object.keys(HEADERS) as Field[]).forEach((field) => {
    index[field] = header.findIndex((h) => HEADERS[field].includes(h));
  });
  if (index.name < 0) return { fatal: "noName", rows: [], rejected: [] };

  const cell = (line: string[], field: Field): string => (index[field] >= 0 ? (line[index[field]] ?? "").trim() : "");
  const taken = new Set([...existingNames].map((n) => normalize(n.trim())));
  const rows: PayeeImportRow[] = [];
  const rejected: PayeeImportRejected[] = [];

  table.slice(1).forEach((line, i) => {
    const row = i + 2;
    const name = cell(line, "name");
    const reject = (error: PayeeImportError) => rejected.push({ row, name, error });

    if (name === "") return reject("missing_name");

    const rawKind = normalize(cell(line, "kind"));
    const kind = rawKind === "" ? "supplier" : KINDS[rawKind];
    if (!kind) return reject("invalid_kind");

    const email = cell(line, "email");
    if (email !== "" && !EMAIL_RE.test(email)) return reject("invalid_email");

    const key = normalize(name);
    if (taken.has(key)) return reject(rows.some((r) => normalize(r.name) === key) ? "duplicate_in_file" : "already_exists");
    taken.add(key);

    rows.push({
      row,
      name,
      kind,
      tax_id: cell(line, "tax_id") || null,
      phone: cell(line, "phone") || null,
      email: email || null,
      notes: cell(line, "notes") || null,
    });
  });

  return { rows, rejected: rejected.sort((a, b) => a.row - b.row) };
}
