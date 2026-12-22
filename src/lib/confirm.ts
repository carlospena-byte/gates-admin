/**
 * Imperative confirmation dialogs. Every "are you sure?" in the admin goes
 * through here and renders as a modal (see ConfirmDialogHost, mounted once in
 * the app frame); toasts (sonner) are for notifications only.
 */

import { translate } from "@/i18n/translate";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel: string;
  /** Red styling for destructive actions (default false). */
  destructive?: boolean;
  /** Runs only if the user confirms; the dialog stays busy until it settles. */
  onConfirm: () => void | Promise<void>;
}

type Listener = (options: ConfirmOptions) => void;

let listener: Listener | null = null;

/** Used by ConfirmDialogHost to receive requests. Returns the unsubscribe. */
export function subscribeToConfirm(next: Listener): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

export function confirmDialog(options: ConfirmOptions) {
  if (!listener) {
    // No host mounted (should not happen in the app): never run a destructive
    // action without asking.
    console.error("confirmDialog called without a mounted ConfirmDialogHost");
    return;
  }
  listener(options);
}

/** "Delete X?" — `description` replaces the default irreversible-action warning. */
export function confirmDelete(label: string, onConfirm: () => void | Promise<void>, description?: string) {
  confirmDialog({
    title: translate("confirm.delete.title", { label }),
    description: description ?? translate("confirm.delete.description"),
    confirmLabel: translate("common.delete"),
    destructive: true,
    onConfirm,
  });
}

/** Non-destructive "Are you sure?" with a custom confirm label. */
export function confirmAction(
  title: string,
  description: string,
  confirmLabel: string,
  onConfirm: () => void | Promise<void>,
) {
  confirmDialog({ title, description, confirmLabel, onConfirm });
}
