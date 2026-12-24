import React from 'react';
import { MdButton } from './md3';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  danger = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="paper-sheet-lg w-full max-w-md rounded-[28px] p-6">
        <h3
          id="confirm-dialog-title"
          className="text-xl font-bold text-[var(--md-sys-color-on-surface)]"
        >
          {title}
        </h3>
        <p className="mt-2.5 text-sm text-[var(--md-sys-color-on-surface-variant)] leading-relaxed whitespace-pre-line">
          {message}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <MdButton variant="text" onClick={onCancel}>
            {cancelLabel}
          </MdButton>
          <MdButton
            variant="filled"
            onClick={onConfirm}
            style={
              danger
                ? ({
                    '--md-filled-button-container-color': 'var(--md-sys-color-error)',
                    '--md-filled-button-label-text-color': 'var(--md-sys-color-on-error)',
                  } as React.CSSProperties)
                : undefined
            }
          >
            {confirmLabel}
          </MdButton>
        </div>
      </div>
    </div>
  );
};
