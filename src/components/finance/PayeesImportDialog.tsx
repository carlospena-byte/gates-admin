/**
 * Adds many suppliers from a CSV. Pick the file (with a template to start
 * from), review which rows are valid, then import those. Rows with problems
 * never block the rest; they are listed so they can be fixed and re-uploaded.
 */

import { IconDownload, IconUpload } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/LoadingStates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog-sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useI18n } from "@/i18n/useI18n";
import { downloadCsv } from "@/lib/csv";
import {
  PAYEE_TEMPLATE_EXAMPLE,
  PAYEE_TEMPLATE_HEADER,
  parsePayeeImport,
  type PayeeImportParsed,
  type PayeeImportRow,
} from "@/lib/payeeImport";
import type { FinPayee } from "@/types/finance.types";

type Step = "upload" | "preview" | "done";

interface PayeesImportDialogProps {
  open: boolean;
  existing: FinPayee[];
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves true when every row was created. */
  onImport: (rows: PayeeImportRow[]) => Promise<boolean>;
}

export function PayeesImportDialog({
  open,
  existing,
  isSubmitting,
  onOpenChange,
  onImport,
}: PayeesImportDialogProps) {
  const { t } = useI18n();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("upload");
  const [fileError, setFileError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<PayeeImportParsed>({
    rows: [],
    rejected: [],
  });
  const [imported, setImported] = useState(0);

  useEffect(() => {
    if (!open) return;
    setStep("upload");
    setFileError(null);
    setParsed({ rows: [], rejected: [] });
    setImported(0);
  }, [open]);

  const total = parsed.rows.length + parsed.rejected.length;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    const result = parsePayeeImport(
      await file.text(),
      existing.map((p) => p.name),
    );
    if (result.fatal) {
      setFileError(t(`finance.payees.import.fatal.${result.fatal}`));
      return;
    }
    setParsed(result);
    setStep("preview");
  };

  const handleConfirm = async () => {
    if (await onImport(parsed.rows)) {
      setImported(parsed.rows.length);
      setStep("done");
    }
  };

  const downloadTemplate = () =>
    downloadCsv("plantilla-proveedores.csv", PAYEE_TEMPLATE_HEADER, [
      PAYEE_TEMPLATE_EXAMPLE,
    ]);

  const downloadErrors = () =>
    downloadCsv(
      `proveedores-con-errores-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        t("billing.import.col.row"),
        t("common.name"),
        t("billing.import.col.status"),
      ],
      parsed.rejected.map((r) => [
        r.row,
        r.name,
        t(`finance.payees.import.error.${r.error}`),
      ]),
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("finance.payees.import.title")}</DialogTitle>
          <DialogDescription>
            {step === "upload" && t("finance.payees.import.description")}
            {step === "preview" &&
              t("finance.payees.import.summary", {
                valid: parsed.rows.length,
                invalid: parsed.rejected.length,
                total,
              })}
            {step === "done" &&
              t("finance.payees.import.done", { count: imported })}
          </DialogDescription>
        </DialogHeader>

        {step === "upload" && (
          <div className="grid gap-4">
            <div className="rounded-gates-lg border p-4">
              <p className="text-sm font-medium">{t("billing.import.step1")}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("finance.payees.import.templateHint")}
              </p>
              <Button
                variant="outline"
                className="mt-3"
                onClick={downloadTemplate}
              >
                <IconDownload className="mr-1 h-4 w-4" />{" "}
                {t("billing.import.template")}
              </Button>
            </div>
            <div className="rounded-gates-lg border p-4">
              <p className="text-sm font-medium">{t("billing.import.step2")}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("billing.import.fileHint")}
              </p>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  void handleFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <Button
                className="mt-3"
                onClick={() => fileInput.current?.click()}
                disabled={isSubmitting}
              >
                <IconUpload className="mr-1 h-4 w-4" />{" "}
                {t("billing.import.chooseFile")}
              </Button>
              {fileError && (
                <p className="mt-2 text-sm text-destructive">{fileError}</p>
              )}
            </div>
          </div>
        )}

        {(step === "preview" || step === "done") && (
          <div className="max-h-[50vh] overflow-auto rounded-gates-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("billing.import.col.row")}</TableHead>
                  <TableHead>{t("common.name")}</TableHead>
                  <TableHead>{t("common.type")}</TableHead>
                  <TableHead>{t("billing.import.col.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {step === "preview" &&
                  parsed.rows.map((r) => (
                    <TableRow key={`ok-${r.row}`}>
                      <TableCell>{r.row}</TableCell>
                      <TableCell>{r.name}</TableCell>
                      <TableCell>{t(`finance.payeeKind.${r.kind}`)}</TableCell>
                      <TableCell>
                        <Badge variant="success">
                          {t("billing.import.ready")}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                {parsed.rejected.map((r) => (
                  <TableRow key={`bad-${r.row}`}>
                    <TableCell>{r.row}</TableCell>
                    <TableCell>{r.name || "—"}</TableCell>
                    <TableCell>—</TableCell>
                    <TableCell>
                      <Badge variant="destructive">
                        {t(`finance.payees.import.error.${r.error}`)}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {step === "done" && parsed.rejected.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="text-center text-muted-foreground"
                    >
                      {t("billing.import.noErrors")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}

        <DialogFooter>
          {step === "upload" && (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
          )}
          {step === "preview" && (
            <>
              <Button
                variant="outline"
                onClick={() => setStep("upload")}
                disabled={isSubmitting}
              >
                {t("common.back")}
              </Button>
              <Button
                onClick={() => void handleConfirm()}
                disabled={isSubmitting || parsed.rows.length === 0}
              >
                {isSubmitting ? (
                  <Spinner size="sm" />
                ) : (
                  t("finance.payees.import.confirm", {
                    count: parsed.rows.length,
                  })
                )}
              </Button>
            </>
          )}
          {step === "done" && (
            <>
              {parsed.rejected.length > 0 && (
                <Button variant="outline" onClick={downloadErrors}>
                  <IconDownload className="mr-1 h-4 w-4" />{" "}
                  {t("billing.import.downloadErrors")}
                </Button>
              )}
              <Button onClick={() => onOpenChange(false)}>
                {t("common.close")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
