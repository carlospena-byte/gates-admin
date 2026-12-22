import { useCallback } from "react";
import { isMessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/useI18n";
import type { FinCategory } from "@/types/finance.types";

/** Display name of a category: seeded ones are translated from their key, custom ones show their own name. */
export function useCategoryLabel() {
  const { t } = useI18n();
  return useCallback(
    (category: Pick<FinCategory, "name" | "system_key">): string => {
      const key = category.system_key ? `finance.category.${category.system_key}` : "";
      return key && isMessageKey(key) ? t(key) : category.name;
    },
    [t],
  );
}
