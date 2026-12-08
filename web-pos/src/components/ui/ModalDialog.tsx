import { useEffect, type ReactNode } from 'react';
import { AppIcon, type AppIconName } from './AppIcon';
import { CrudButton, type CrudButtonVariant } from './CrudActions';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';

const MODAL_SIZE_CLASS: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
  full: 'max-w-7xl',
};

export interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: AppIconName;
  iconTone?: 'indigo' | 'amber' | 'rose' | 'emerald';
  size?: ModalSize;
  footer?: ReactNode;
  children: ReactNode;
  closeOnBackdrop?: boolean;
}

const HEADER_ICON_TONE = {
  indigo: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300',
  amber: 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300',
  rose: 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300',
  emerald: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300',
};

/**
 * Kerangka Modal standar SYSPro POS (ESC-to-close, header + icon badge, scrollable body, sticky footer).
 */
export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  icon,
  iconTone = 'indigo',
  size = 'lg',
  footer,
  children,
  closeOnBackdrop = true,
}: ModalDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={() => {
        if (closeOnBackdrop) onClose();
      }}
    >
      <div
        className={`w-full ${MODAL_SIZE_CLASS[size]} max-h-[92vh] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && (
              <div className={`p-2 rounded-xl shrink-0 ${HEADER_ICON_TONE[iconTone]}`}>
                <AppIcon name={icon} size="md" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">{title}</h2>
              {subtitle && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">{subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 shrink-0 transition"
          >
            <AppIcon name="close" size="md" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 text-xs">{children}</div>

        {/* Footer */}
        {footer && (
          <div className="shrink-0 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-wrap items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  loading?: boolean;
}

/**
 * Pengganti resmi window.confirm() di seluruh aplikasi SYSPro POS.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Ya, Lanjutkan',
  cancelLabel = 'Batal',
  tone = 'danger',
  loading = false,
}: ConfirmDialogProps) {
  const btnVariant: CrudButtonVariant =
    tone === 'danger' ? 'danger' : tone === 'warning' ? 'warning' : 'primary';
  const iconTone = tone === 'danger' ? 'rose' : tone === 'warning' ? 'amber' : 'indigo';
  const icon: AppIconName = tone === 'primary' ? 'info' : 'warning';

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={title}
      icon={icon}
      iconTone={iconTone}
      size="sm"
      closeOnBackdrop={!loading}
      footer={
        <>
          <CrudButton variant="secondary" icon="cancel" disabled={loading} onClick={onClose}>
            {cancelLabel}
          </CrudButton>
          <CrudButton
            variant={btnVariant}
            icon={tone === 'danger' ? 'delete' : 'check'}
            loading={loading}
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </CrudButton>
        </>
      }
    >
      <div className="text-slate-700 dark:text-slate-200 leading-relaxed">{message}</div>
    </ModalDialog>
  );
}
