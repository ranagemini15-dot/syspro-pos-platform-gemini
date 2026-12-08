import type { ReactNode } from 'react';
import { AppIcon, type AppIconName } from './AppIcon';

export type FeedbackTone = 'success' | 'error' | 'warning' | 'info';

const STYLE_MAP: Record<FeedbackTone, { box: string; icon: AppIconName }> = {
  success: {
    box: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    icon: 'success',
  },
  error: {
    box: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
    icon: 'error',
  },
  warning: {
    box: 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/80',
    icon: 'warning',
  },
  info: {
    box: 'bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800',
    icon: 'info',
  },
};

export interface FeedbackAlertProps {
  tone?: FeedbackTone;
  title?: string;
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

/**
 * Banner notifikasi & umpan balik seragam pengganti div alert inline di seluruh halaman Backoffice.
 */
export function FeedbackAlert({
  tone = 'info',
  title,
  children,
  onDismiss,
  className = '',
}: FeedbackAlertProps) {
  const cfg = STYLE_MAP[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start justify-between gap-2.5 ${cfg.box} ${className}`.trim()}
    >
      <div className="flex items-start gap-2 min-w-0">
        <AppIcon name={cfg.icon} size="sm" className="mt-0.5" />
        <div className="min-w-0 leading-relaxed">
          {title && <span className="font-extrabold mr-1">{title}:</span>}
          <span className="font-semibold">{children}</span>
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup pesan"
          className="p-0.5 rounded-md opacity-70 hover:opacity-100 transition shrink-0"
        >
          <AppIcon name="close" size="sm" />
        </button>
      )}
    </div>
  );
}
