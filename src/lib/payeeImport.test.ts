import { describe, expect, it } from "vitest";
import { parsePayeeImport } from "./payeeImport";

describe("parsePayeeImport", () => {
  it("reads a Spanish file with accents, ';' delimiter and kind aliases", () => {
    const csv = "Nombre;Tipo;Identificación fiscal;Teléfono;Correo;Notas\nJardines Verdes;Proveedor;0614;2222;a@b.co;Poda\nMaría López;Empleado;;;;\n";
    const { rows, rejected, fatal } = parsePayeeImport(csv, []);
    expect(fatal).toBeUndefined();
    expect(rejected).toEqual([]);
    expect(rows.map((r) => [r.name, r.kind, r.tax_id, r.phone, r.email, r.notes])).toEqual([
      ["Jardines Verdes", "supplier", "0614", "2222", "a@b.co", "Poda"],
      ["María López", "employee", null, null, null, null],
    ]);
  });

  it("defaults an empty type to supplier and maps 'Servicio público' to utility", () => {
    const { rows } = parsePayeeImport("name,type\nA,\nB,Servicio público\n", []);
    expect(rows.map((r) => r.kind)).toEqual(["supplier", "utility"]);
  });

  it("rejects bad rows without blocking the good ones", () => {
    const csv = "Nombre,Tipo,Correo\n,Proveedor,\nX,Robot,\nY,Proveedor,no-es-correo\nOk,Otro,ok@x.com\nok,Otro,\nExiste,Proveedor,\n";
    const { rows, rejected } = parsePayeeImport(csv, ["existe"]);
    expect(rows.map((r) => r.name)).toEqual(["Ok"]);
    expect(rejected.map((r) => [r.row, r.error])).toEqual([
      [2, "missing_name"],
      [3, "invalid_kind"],
      [4, "invalid_email"],
      [6, "duplicate_in_file"],
      [7, "already_exists"],
    ]);
  });

  it("reports an empty file and a file without a name column", () => {
    expect(parsePayeeImport("", []).fatal).toBe("empty");
    expect(parsePayeeImport("Tipo,Correo\nA,b@c.co\n", []).fatal).toBe("noName");
  });
});
