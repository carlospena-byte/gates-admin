import { toast } from "sonner";
import { translate } from "@/i18n/translate";

/**
 * Generic "Are you sure?" toast with a custom confirm label. Same pattern as
 * `confirmDeleteToast`, for non-destructive confirmations. `onConfirm` runs
 * only if the user picks the action button.
 */
export function confirmActionToast(
  title: string,
  description: string,
  confirmLabel: string,
  onConfirm: () => void | Promise<void>,
) {
  const toastId = toast(title, {
    description,
    duration: Infinity,
    action: {
      label: confirmLabel,
      onClick: async () => {
        toast.dismiss(toastId);
        await onConfirm();
      },
    },
    cancel: {
      label: translate("common.cancel"),
      onClick: () => {
        toast.dismiss(toastId);
      },
    },
  });
}
