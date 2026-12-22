/**
 * Actions at the end of a row in Finance lists, always in the same order and
 * slots: active switch · Edit · Delete. A missing action leaves its slot
 * empty so switches and buttons line up from row to row.
 */

import { IconTrash } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/useI18n";

interface RowActionsProps {
  /** Name of the row, for screen readers. */
  name: string;
  active?: boolean;
  onToggle?: (active: boolean) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  disabled?: boolean;
}

export function RowActions({
  name,
  active,
  onToggle,
  onEdit,
  onDelete,
  disabled,
}: RowActionsProps) {
  const { t } = useI18n();
  return (
    <div className="flex shrink-0 items-center justify-end gap-1">
      <span className="flex w-11 justify-center">
        {onToggle && (
          <Switch
            checked={active ?? false}
            onCheckedChange={onToggle}
            disabled={disabled}
            aria-label={`${name}: ${t("common.active")}`}
          />
        )}
      </span>
      <span className="flex w-16 justify-center">
        {onEdit && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onEdit}
            aria-label={`${t("common.edit")}: ${name}`}
          >
            {t("common.edit")}
          </Button>
        )}
      </span>
      <span className="flex size-8 justify-center">
        {onDelete && (
          <Button
            size="icon"
            variant="ghost"
            className="size-8 text-destructive hover:text-destructive"
            onClick={onDelete}
            disabled={disabled}
            aria-label={`${t("common.delete")}: ${name}`}
            title={t("common.delete")}
          >
            <IconTrash className="size-4" />
          </Button>
        )}
      </span>
    </div>
  );
}
