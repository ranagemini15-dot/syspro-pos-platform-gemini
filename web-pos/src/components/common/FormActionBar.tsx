import { CrudButton } from '../ui/CrudActions';
import { StatusBadge, type BadgeTone } from '../ui/StatusBadge';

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

const STATUS_TONE_TO_BADGE: Record<NonNullable<FormActionBarProps['statusTone']>, BadgeTone> = {
  neutral: 'neutral',
  success: 'emerald',
  warning: 'amber',
  danger: 'rose',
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
          <CrudButton variant="secondary" icon="back" onClick={onBack}>
            Kembali
          </CrudButton>
        )}
        {title && <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{title}</h2>}
        {statusLabel && <StatusBadge label={statusLabel} tone={STATUS_TONE_TO_BADGE[statusTone]} />}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {extra}
        {onPrint && (
          <CrudButton variant="secondary" icon="print" onClick={onPrint}>
            Cetak
          </CrudButton>
        )}
        {onEdit && (
          <CrudButton variant="warning" icon="edit" shortcut="F3" onClick={onEdit}>
            Edit
          </CrudButton>
        )}
        {onCancel && (
          <CrudButton variant="secondary" icon="cancel" shortcut="Esc" onClick={onCancel}>
            Batal
          </CrudButton>
        )}
        {onSave && (
          <CrudButton
            variant="primary"
            icon="save"
            loading={saving}
            loadingText="Menyimpan..."
            onClick={onSave}
          >
            {saveLabel}
          </CrudButton>
        )}
      </div>
    </div>
  );
}
