import React from 'react';
import { AlertTriangle, RefreshCw, Trash2, X } from 'lucide-react';

export interface DriveConfirmState {
  action: 'overwrite' | 'delete';
  title: string;
  description: string;
  confirmLabel: string;
  affectedSummary?: string;
}

interface DriveConfirmModalProps {
  state: DriveConfirmState | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const DriveConfirmModal: React.FC<DriveConfirmModalProps> = ({
  state,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  if (!state) return null;

  const isDelete = state.action === 'delete';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={() => !busy && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="drive-confirm-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isDelete
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              {isDelete ? <Trash2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
            </div>
            <div>
              <h3 id="drive-confirm-title" className="text-base font-bold text-slate-900 dark:text-white">
                {state.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {state.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Cancelar"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {state.affectedSummary && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-xs font-mono text-slate-700 dark:text-slate-200">
            {state.affectedSummary}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold text-white inline-flex items-center gap-2 disabled:opacity-50 ${
              isDelete ? 'bg-rose-600 hover:bg-rose-700' : 'bg-sky-600 hover:bg-sky-700'
            }`}
          >
            {busy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
