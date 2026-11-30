import { ArrowLeft, Edit3, Printer, Save, X } from 'lucide-react';

interface FormActionBarProps {
  title?: string;
  statusLabel?: string;
  statusTone?: 'neutral' | 'success' | 'warning' | 'danger';
  saving?: boolean;
  onSave?: () => void;
  onEdit?: () => void;
  onCancel?: () => void;
  onBack?: () => void;
  onPrint?: () => void;
  saveLabel?: string;
  extra?: React.ReactNode;
}

const TONE_MAP = {
  neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  success: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  warning: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  danger: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
};

export function FormActionBar({
  title,
  statusLabel,
  statusTone = 'neutral',
  saving = false,
  onSave,
  onEdit,
  onCancel,
  onBack,
  onPrint,
  saveLabel = 'Simpan (Ctrl+S)',
  extra,
}: FormActionBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-sm">
      <div className="flex items-center gap-3 min-w-0">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali
          </button>
        )}
        {title && <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{title}</h2>}
        {statusLabel && (
          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${TONE_MAP[statusTone]}`}>
            {statusLabel}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {extra}
        {onPrint && (
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak
          </button>
        )}
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-1.5 text-xs font-bold"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit (F3)
          </button>
        )}
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <X className="h-3.5 w-3.5" />
            Batal (Esc)
          </button>
        )}
        {onSave && (
          <button
            type="button"
            disabled={saving}
            onClick={onSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white px-4 py-1.5 text-xs font-bold shadow-sm"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Menyimpan...' : saveLabel}
          </button>
        )}
      </div>
    </div>
  );
}
