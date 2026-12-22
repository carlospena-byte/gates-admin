/** Receipts of one movement: view them (short-lived signed links) and add more. */

import { IconFileTypePdf, IconPaperclip } from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/LoadingStates";
import { Button } from "@/components/ui/button";
import { FormSheet } from "@/components/finance/FormSheet";
import { useI18n } from "@/i18n/useI18n";
import { financeErrorMessage } from "@/lib/financeErrors";
import { financeService } from "@/services";
import {
  RECEIPT_MAX_BYTES,
  RECEIPT_MIME_TYPES,
} from "@/services/financeService";
import type { FinAttachment } from "@/types/finance.types";

interface ReceiptsDialogProps {
  open: boolean;
  residentialId: string;
  transactionId: string | null;
  title: string;
  canAdd: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called when receipts were added, so lists can refresh their counts. */
  onChanged: () => void;
}

interface ReceiptItem extends FinAttachment {
  url: string | null;
}

export function ReceiptsDialog({
  open,
  residentialId,
  transactionId,
  title,
  canAdd,
  onOpenChange,
  onChanged,
}: ReceiptsDialogProps) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<ReceiptItem[] | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const load = useCallback(async () => {
    if (!transactionId) return;
    const result = await financeService.listAttachments(transactionId);
    if (!result.success) {
      toast.error(financeErrorMessage(result.error.message, t));
      setItems([]);
      return;
    }
    const withUrls = await Promise.all(
      result.data.map(async (attachment) => {
        const url = await financeService.getReceiptUrl(attachment.storage_path);
        return { ...attachment, url: url.success ? url.data : null };
      }),
    );
    setItems(withUrls);
  }, [transactionId, t]);

  useEffect(() => {
    if (!open) return;
    setItems(null);
    void load();
  }, [open, load]);

  const upload = async (list: FileList | null) => {
    if (!list || !transactionId) return;
    setIsUploading(true);
    let added = 0;
    for (const file of Array.from(list)) {
      if (!RECEIPT_MIME_TYPES.includes(file.type)) {
        toast.error(t("finance.expense.receiptType", { name: file.name }));
        continue;
      }
      if (file.size > RECEIPT_MAX_BYTES) {
        toast.error(t("finance.expense.receiptTooLarge", { name: file.name }));
        continue;
      }
      const result = await financeService.uploadReceipt({
        residentialId,
        transactionId,
        file,
      });
      if (result.success) added += 1;
      else toast.error(financeErrorMessage(result.error.message, t));
    }
    setIsUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    if (added > 0) {
      await load();
      onChanged();
    }
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("finance.receipts.title")}
      description={title}
      footer={
        canAdd ? (
          <>
            <input
              ref={fileRef}
              type="file"
              accept={RECEIPT_MIME_TYPES.join(",")}
              multiple
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => void upload(e.target.files)}
            />
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full border-dashed sm:w-auto"
              onClick={() => fileRef.current?.click()}
              disabled={isUploading}
            >
              {isUploading ? (
                <Spinner size="sm" />
              ) : (
                <IconPaperclip className="mr-2 size-4" aria-hidden />
              )}
              {t("finance.receipts.add")}
            </Button>
          </>
        ) : undefined
      }
    >
      {items === null ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t("finance.receipts.empty")}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="overflow-hidden rounded-lg border bg-gates-surface"
            >
              <a
                href={item.url ?? undefined}
                target="_blank"
                rel="noreferrer"
                className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {item.mime_type?.startsWith("image/") && item.url ? (
                  <img
                    src={item.url}
                    alt={item.file_name}
                    className="h-32 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-32 items-center justify-center bg-muted text-muted-foreground">
                    <IconFileTypePdf className="size-10" aria-hidden />
                  </div>
                )}
                <p className="truncate px-3 py-2 text-xs">{item.file_name}</p>
              </a>
            </li>
          ))}
        </ul>
      )}
    </FormSheet>
  );
}
