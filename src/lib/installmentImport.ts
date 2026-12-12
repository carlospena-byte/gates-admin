/**
 * CSV side of the historical debt import: the template an admin downloads
 * and the parser for the file they upload back. Like paymentImport, parsing
 * only checks the *shape* of each cell; resolving unit/charge, duplicates and
 * amounts is the server's job (import_charge_installments).
 */

import { downloadCsv, parseCsv } from "@/lib/csv";
import { IMPORT_MAX_ROWS, METHODS, normalizeHeader, parseAmount, parseDate, parsePeriod } from "@/lib/paymentImport";
import type { InstallmentImportRow, InstallmentImportRowResult } from "@/types/billing.types";

export const INSTALLMENT_TEMPLATE_HEADER = [
  "unidad",
  "cargo",
  "periodo",
  "monto",
  "vencimiento",
  "monto_pagado",
  "fecha_pago",
  "metodo",
  "notas",
] as const;

type Column =
  | "unidad"
  | "cargo"
  | "periodo"
  | "monto"
  | "vencimiento"
  | "monto_pagado"
  | "fecha_pago"
  | "metodo"
  | "notas";

const ALIASES: Record<string, Column> = {
  unidad: "unidad",
  unit: "unidad",
  cargo: "cargo",
  concepto: "cargo",
  charge: "cargo",
  periodo: "periodo",
  period: "periodo",
  mes: "periodo",
  monto: "monto",
  importe: "monto",
  amount: "monto",
  vencimiento: "vencimiento",
  fecha_vencimiento: "vencimiento",
  due_date: "vencimiento",
  monto_pagado: "monto_pagado",
  pagado: "monto_pagado",
  paid_amount: "monto_pagado",
  fecha_pago: "fecha_pago",
  paid_on: "fecha_pago",
  metodo: "metodo",
  metodo_de_pago: "metodo",
  method: "metodo",
  notas: "notas",
  notes: "notas",
};

export interface ParsedInstallmentImport {
  rows: InstallmentImportRow[];
  /** Rows rejected here, shaped like server results so the UI lists both alike. */
  rejected: InstallmentImportRowResult[];
  fatal: "empty" | "no_columns" | "too_many_rows" | null;
}

export function parseInstallmentImport(text: string): ParsedInstallmentImport {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], rejected: [], fatal: "empty" };

  const columns = new Map<Column, number>();
  table[0].forEach((header, index) => {
    const column = ALIASES[normalizeHeader(header)];
    if (column && !columns.has(column)) columns.set(column, index);
  });
  if (!columns.has("unidad") || !columns.has("cargo") || !columns.has("periodo")) {
    return { rows: [], rejected: [], fatal: "no_columns" };
  }

  const body = table.slice(1);
  if (body.length > IMPORT_MAX_ROWS) return { rows: [], rejected: [], fatal: "too_many_rows" };

  const rows: InstallmentImportRow[] = [];
  const rejected: InstallmentImportRowResult[] = [];

  body.forEach((cells, index) => {
    // Spreadsheet row number: the header is row 1.
    const row = index + 2;
    const cell = (column: Column) => (columns.has(column) ? (cells[columns.get(column)!] ?? "").trim() : "");
    const reject = (error: InstallmentImportRowResult["error"]) => rejected.push({ row, ok: false, error });

    const item: InstallmentImportRow = { row, unit: cell("unidad"), charge: cell("cargo") };
    if (!item.unit) return reject("unit_not_found");
    if (!item.charge) return reject("charge_not_found");

    const period = parsePeriod(cell("periodo"));
    if (!period) return reject("invalid_value");
    item.period = period;

    const amountRaw = cell("monto");
    if (amountRaw) {
      const amount = parseAmount(amountRaw);
      if (!Number.isFinite(amount) || amount <= 0) return reject("invalid_amount");
      item.amount = amount;
    }

    const dueRaw = cell("vencimiento");
    if (dueRaw) {
      const due = parseDate(dueRaw);
      if (!due) return reject("invalid_value");
      item.due_date = due;
    }

    const paidRaw = cell("monto_pagado");
    if (paidRaw) {
      const paid = parseAmount(paidRaw);
      if (!Number.isFinite(paid)) return reject("invalid_amount");
      item.paid_amount = paid;
    }

    const paidOnRaw = cell("fecha_pago");
    if (paidOnRaw) {
      const paidOn = parseDate(paidOnRaw);
      if (!paidOn) return reject("invalid_value");
      item.paid_on = paidOn;
    }

    const methodRaw = cell("metodo");
    if (methodRaw) {
      const method = METHODS[normalizeHeader(methodRaw)];
      if (!method) return reject("invalid_method");
      item.method = method;
    }

    item.notes = cell("notas") || undefined;
    rows.push(item);
  });

  return { rows, rejected, fatal: null };
}

/** Downloads a template with two example rows the admin overwrites. */
export function downloadInstallmentTemplate(filename: string): void {
  downloadCsv(
    filename,
    [...INSTALLMENT_TEMPLATE_HEADER],
    // monto blank = the charge's current amount; vencimiento blank = its due day;
    // monto_pagado blank = nothing paid yet (open debt).
    [
      ["Casa 12", "Mantenimiento", "2024-03", "", "", "", "", "", "Ejemplo: deuda abierta"],
      ["Casa 13", "Mantenimiento", "2024-03", 450, "2024-03-10", 450, "2024-03-08", "transferencia", "Ejemplo: ya pagada"],
    ],
  );
}
