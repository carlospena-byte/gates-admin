/**
 * Onboarding for residentials that already existed: loads past debt.
 * Two ways in:
 *  - file: one row per unit + charge + month with its own amount, due date
 *    and (optionally) what was already paid. Validated server-side before
 *    anything is saved; invalid rows never block the rest.
 *  - range: generate every missing month between two dates with the
 *    charges' current rules (fixed fees that never changed).
 * Both can waive the late fee on what they load, and the last load can be
 * undone from the confirmation step.
 */

import { IconDownload, IconUpload } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog-sheet";
import { MonthPicker } from "@/components/ui/month-picker";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Spinner } from "@/components/LoadingStates";
import { useI18n } from "@/i18n/useI18n";
import { downloadCsv } from "@/lib/csv";
import { downloadInstallmentTemplate, parseInstallmentImport } from "@/lib/installmentImport";
import { formatCurrency } from "@/lib/utils";
import type {
  InstallmentImportResponse,
  InstallmentImportRow,
  InstallmentImportRowResult,
} from "@/types/billing.types";

type Mode = "file" | "range";
type Step = "upload" | "preview" | "done";

interface HistoricalBillingDialogProps {
  open: boolean;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  /** Validates (dryRun) or loads the rows; null when the call itself failed. */
  onImport: (
    rows: InstallmentImportRow[],
    dryRun: boolean,
    waiveLateFee: boolean,
  ) => Promise<InstallmentImportResponse | null>;
  /** Returns the batch id, or null when the call failed. */
  onGenerateRange: (fromMonth: string, toMonth: string, waiveLateFee: boolean) => Promise<string | null>;
  onRevert: (batchId: string) => Promise<boolean>;
}

function previousMonth(): string {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function HistoricalBillingDialog({
  open,
  isSubmitting,
  onOpenChange,
  onImport,
  onGenerateRange,
  onRevert,
}: HistoricalBillingDialogProps) {
  const { t } = useI18n();
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("file");
  const [step, setStep] = useState<Step>("upload");
  const [waiveLateFee, setWaiveLateFee] = useState(true);
  const [fileError, setFileError] = useState<string | null>(null);
  const [rows, setRows] = useState<InstallmentImportRow[]>([]);
  const [results, setResults] = useState<InstallmentImportRowResult[]>([]);
  const [imported, setImported] = useState(0);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [reverted, setReverted] = useState(false);
  const [fromMonth, setFromMonth] = useState("");
  const [toMonth, setToMonth] = useState(previousMonth);

  useEffect(() => {
    if (!open) return;
    setMode("file");
    setStep("upload");
    setWaiveLateFee(true);
    setFileError(null);
    setRows([]);
    setResults([]);
    setImported(0);
    setBatchId(null);
    setReverted(false);
    setFromMonth("");
    setToMonth(previousMonth());
  }, [open]);

  const rowByNumber = useMemo(() => new Map(rows.map((r) => [r.row, r])), [rows]);
  const valid = results.filter((r) => r.ok);
  const invalid = results.filter((r) => !r.ok);
  const validTotal = valid.reduce((sum, r) => sum + (r.amount ?? 0), 0);

  const describeRow = (result: InstallmentImportRowResult) => {
    const source = rowByNumber.get(result.row);
    return [source?.unit, source?.charge, source?.period].filter(Boolean).join(" · ") || "—";
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);

    const parsed = parseInstallmentImport(await file.text());
    if (parsed.fatal) {
      setFileError(t(`billing.backfill.fatal.${parsed.fatal}`));
      return;
    }

    let serverResults: InstallmentImportRowResult[] = [];
    if (parsed.rows.length) {
      const response = await onImport(parsed.rows, true, waiveLateFee);
      if (!response) return;
      serverResults = response.results;
    }
    setRows(parsed.rows);
    setResults([...parsed.rejected, ...serverResults].sort((a, b) => a.row - b.row));
    setStep("preview");
  };

  const handleConfirm = async () => {
    const validRows = valid.map((r) => rowByNumber.get(r.row)).filter((r): r is InstallmentImportRow => !!r);
    const response = await onImport(validRows, false, waiveLateFee);
    if (!response) return;
    // The real run re-validates; report what actually happened.
    setImported(response.results.filter((r) => r.ok).length);
    setBatchId(response.installment_ids.length ? response.batch_id : null);
    setResults((prev) => [...prev.filter((r) => !r.ok), ...response.results.filter((r) => !r.ok)]);
    setStep("done");
  };

  const handleGenerate = async () => {
    const id = await onGenerateRange(fromMonth, toMonth, waiveLateFee);
    if (id === null) return;
    setBatchId(id);
    setStep("done");
  };

  const handleRevert = async () => {
    if (!batchId) return;
    if (await onRevert(batchId)) {
      setReverted(true);
      setBatchId(null);
    }
  };

  const handleDownloadErrors = () => {
    downloadCsv(
      `deuda-historica-con-errores-${new Date().toISOString().slice(0, 10)}.csv`,
      [t("billing.import.col.row"), t("billing.import.col.detail"), t("billing.import.col.status")],
      invalid.map((r) => [r.row, describeRow(r), t(`billing.backfill.error.${r.error ?? "invalid_value"}`)]),
    );
  };

  const rangeInvalid = !fromMonth || !toMonth || fromMonth > toMonth;

  const description = () => {
    if (step === "upload") return t("billing.backfill.description");
    if (step === "preview") {
      return t("billing.import.summary", { valid: valid.length, invalid: invalid.length, total: results.length });
    }
    if (reverted) return t("billing.backfill.revertedNote");
    return mode === "file" ? t("billing.backfill.done", { count: imported }) : t("billing.backfill.rangeDone");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("billing.backfill.title")}</DialogTitle>
          <DialogDescription>{description()}</DialogDescription>
        </DialogHeader>

        {step === "upload" && (
          <div className="grid gap-4">
            <Tabs value={mode} onValueChange={(value) => setMode(value as Mode)}>
              <TabsList>
                <TabsTrigger value="file">{t("billing.backfill.mode.file")}</TabsTrigger>
                <TabsTrigger value="range">{t("billing.backfill.mode.range")}</TabsTrigger>
              </TabsList>
            </Tabs>

            {mode === "file" ? (
              <>
                <div className="rounded-gates-lg border p-4">
                  <p className="text-sm font-medium">{t("billing.import.step1")}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{t("billing.backfill.templateHint")}</p>
                  <Button
                    variant="outline"
                    className="mt-3"
                    onClick={() => downloadInstallmentTemplate("plantilla-deuda-historica.csv")}
                  >
                    <IconDownload className="mr-1 h-4 w-4" /> {t("billing.import.template")}
                  </Button>
                </div>
                <div className="rounded-gates-lg border p-4">
                  <p className="text-sm font-medium">{t("billing.import.step2")}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{t("billing.import.fileHint")}</p>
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
                  <Button className="mt-3" onClick={() => fileInput.current?.click()} disabled={isSubmitting}>
                    {isSubmitting ? <Spinner size="sm" /> : <IconUpload className="mr-1 h-4 w-4" />}
                    {t("billing.import.chooseFile")}
                  </Button>
                  {fileError && <p className="mt-2 text-sm text-destructive">{fileError}</p>}
                </div>
              </>
            ) : (
              <div className="rounded-gates-lg border p-4">
                <p className="text-sm text-muted-foreground">{t("billing.backfill.rangeHint")}</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <MonthPicker label={t("billing.backfill.from")} value={fromMonth} onChange={setFromMonth} />
                  <MonthPicker label={t("billing.backfill.to")} value={toMonth} onChange={setToMonth} />
                </div>
              </div>
            )}

            <Checkbox
              checked={waiveLateFee}
              onCheckedChange={setWaiveLateFee}
              label={
                <span className="text-sm">
                  {t("billing.backfill.waive")}
                  <span className="block text-muted-foreground">{t("billing.backfill.waiveHint")}</span>
                </span>
              }
            />
          </div>
        )}

        {mode === "file" && (step === "preview" || step === "done") && (
          <div className="max-h-[50vh] overflow-auto rounded-gates-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("billing.import.col.row")}</TableHead>
                  <TableHead>{t("billing.import.col.detail")}</TableHead>
                  <TableHead className="text-right">{t("billing.import.col.amount")}</TableHead>
                  <TableHead>{t("billing.import.col.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(step === "done" ? invalid : results).map((result) => (
                  <TableRow key={result.row}>
                    <TableCell>{result.row}</TableCell>
                    <TableCell>{describeRow(result)}</TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(result.ok ? result.amount : rowByNumber.get(result.row)?.amount)}
                    </TableCell>
                    <TableCell>
                      {result.ok ? (
                        <Badge variant="success">{t("billing.import.ready")}</Badge>
                      ) : (
                        <Badge variant="destructive">
                          {t(`billing.backfill.error.${result.error ?? "invalid_value"}`)}
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {step === "done" && invalid.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground">
                      {t("billing.backfill.noErrors")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}

        <DialogFooter>
          {step === "upload" && (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              {mode === "range" && (
                <Button onClick={handleGenerate} disabled={isSubmitting || rangeInvalid}>
                  {isSubmitting ? <Spinner size="sm" /> : t("billing.backfill.generate")}
                </Button>
              )}
            </>
          )}
          {step === "preview" && (
            <>
              <Button variant="outline" onClick={() => setStep("upload")} disabled={isSubmitting}>
                {t("common.back")}
              </Button>
              <Button onClick={handleConfirm} disabled={isSubmitting || valid.length === 0}>
                {isSubmitting ? (
                  <Spinner size="sm" />
                ) : (
                  t("billing.backfill.confirm", { count: valid.length, total: formatCurrency(validTotal) })
                )}
              </Button>
            </>
          )}
          {step === "done" && (
            <>
              {mode === "file" && invalid.length > 0 && (
                <Button variant="outline" onClick={handleDownloadErrors}>
                  <IconDownload className="mr-1 h-4 w-4" /> {t("billing.import.downloadErrors")}
                </Button>
              )}
              {batchId && (
                <Button variant="outline" onClick={handleRevert} disabled={isSubmitting}>
                  {isSubmitting ? <Spinner size="sm" /> : t("billing.backfill.revert")}
                </Button>
              )}
              <Button onClick={() => onOpenChange(false)}>{t("common.close")}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
