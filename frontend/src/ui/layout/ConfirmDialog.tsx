import { Button } from "../Button";
import { Modal } from "./Modal";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Shared destructive-action confirmation modal used when "Ask before deleting" is active. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  loading = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onClose} aria-label={title} className="w-[min(26rem,100%)] p-5">
      <div className="flex flex-col gap-3">
        <h2 className="m-0 font-serif text-xl font-normal text-fg">{title}</h2>
        <p className="m-0 text-xs text-fg-2 leading-relaxed">{description}</p>
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button size="sm" variant="ghost" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button size="sm" variant="warn" loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
