/**
 * Income and expense categories. The standard ones that come with finance
 * can be hidden but not renamed (they're translated); custom ones can be
 * created, renamed, hidden and (when unused) deleted.
 */

import { IconLock, IconPlus } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/LoadingStates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RowActions } from "@/components/finance/RowActions";
import { ConfirmDeleteDialog } from "@/components/finance/ConfirmDeleteDialog";
import { FormSheet } from "@/components/finance/FormSheet";
import { Input } from "@/components/ui/input";
import { useCategoryLabel } from "@/hooks/useCategoryLabel";
import { useI18n } from "@/i18n/useI18n";
import type { FinCategory } from "@/types/finance.types";

interface CategoriesTabProps {
  categories: FinCategory[];
  canManage: boolean;
  isSubmitting: boolean;
  onCreate: (kind: "income" | "expense", name: string) => Promise<boolean>;
  onRename: (category: FinCategory, name: string) => Promise<boolean>;
  onToggle: (category: FinCategory, isActive: boolean) => Promise<void>;
  /** Resolves true when it was deleted. */
  onDelete: (category: FinCategory) => Promise<boolean>;
}

export function CategoriesTab({
  categories,
  canManage,
  isSubmitting,
  onCreate,
  onRename,
  onToggle,
  onDelete,
}: CategoriesTabProps) {
  const { t } = useI18n();
  const label = useCategoryLabel();
  // null = closed; kind + no category = create; category = rename
  const [dialog, setDialog] = useState<{
    kind: "income" | "expense";
    category: FinCategory | null;
  } | null>(null);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<FinCategory | null>(null);

  useEffect(() => {
    if (dialog) setName(dialog.category?.name ?? "");
  }, [dialog]);

  const submit = async () => {
    if (!dialog || name.trim() === "") return;
    const ok = dialog.category
      ? await onRename(dialog.category, name.trim())
      : await onCreate(dialog.kind, name.trim());
    if (ok) setDialog(null);
  };

  const column = (kind: "income" | "expense") => {
    const list = categories.filter((c) => c.kind === kind);
    return (
      <section
        className="space-y-2"
        aria-label={t(`finance.categories.${kind}`)}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            {t(`finance.categories.${kind}`)}
          </h3>
          {canManage && (
            <Button
              size="sm"
              className="rounded-full"
              onClick={() => setDialog({ kind, category: null })}
            >
              <IconPlus className="mr-1 h-4 w-4" />{" "}
              {t("finance.categories.new")}
            </Button>
          )}
        </div>
        <ul className="divide-y rounded-lg border bg-gates-surface">
          {list.map((category) => (
            <li key={category.id} className="flex items-center gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                <p
                  className={
                    category.is_active
                      ? "text-sm font-medium"
                      : "text-sm font-medium text-muted-foreground line-through"
                  }
                >
                  {label(category)}
                </p>
                {category.system_key && (
                  <Badge variant="secondary" className="gap-1">
                    <IconLock className="size-3" aria-hidden />{" "}
                    {t("finance.categories.standard")}
                  </Badge>
                )}
              </div>
              {canManage && (
                <RowActions
                  name={label(category)}
                  active={category.is_active}
                  onToggle={(checked) => void onToggle(category, checked)}
                  onEdit={
                    category.system_key
                      ? undefined
                      : () => setDialog({ kind, category })
                  }
                  onDelete={
                    category.system_key
                      ? undefined
                      : () => setDeleting(category)
                  }
                  disabled={isSubmitting}
                />
              )}
            </li>
          ))}
        </ul>
      </section>
    );
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {t("finance.categories.help")}
      </p>
      <div className="grid gap-5 lg:grid-cols-2">
        {column("expense")}
        {column("income")}
      </div>

      <ConfirmDeleteDialog
        open={deleting !== null}
        title={t("finance.categories.deleteTitle")}
        description={t("finance.categories.deleteDescription", {
          name: deleting?.name ?? "",
        })}
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={() =>
          deleting ? onDelete(deleting) : Promise.resolve(false)
        }
      />

      <FormSheet
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        size="sm"
        title={
          dialog?.category
            ? t("finance.categories.editTitle")
            : t("finance.categories.createTitle")
        }
        description={
          dialog ? t(`finance.categories.${dialog.kind}`) : undefined
        }
        onSubmit={() => void submit()}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialog(null)}
              disabled={isSubmitting}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={isSubmitting || name.trim() === ""}>
              {isSubmitting ? <Spinner size="sm" /> : t("common.save")}
            </Button>
          </>
        }
      >
        <Input
          label={t("common.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={isSubmitting}
          maxLength={60}
          autoFocus
        />
      </FormSheet>
    </div>
  );
}
