import { Clock, ShieldCheck } from 'lucide-react';

export interface SidebarActionItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  tone?: 'default' | 'primary' | 'danger';
  disabled?: boolean;
}

export interface SidebarAuditItem {
  label: string;
  value: string;
}

interface FormActionSidebarProps {
  status?: string;
  actions?: SidebarActionItem[];
  history?: SidebarAuditItem[];
  footer?: React.ReactNode;
}

export function FormActionSidebar({
  status = 'DRAFT',
  actions = [],
  history = [],
  footer,
}: FormActionSidebarProps) {
  return (
    <aside className="w-full lg:w-64 shrink-0 space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Status Dokumen
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
            <ShieldCheck className="h-3 w-3" />
            {status}
          </span>
        </div>

        {actions.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Aksi Cepat
            </div>
            {actions.map((act) => {
              const toneCls =
                act.tone === 'primary'
                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  : act.tone === 'danger'
                    ? 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700';
              return (
                <button
                  key={act.label}
                  type="button"
                  disabled={act.disabled}
                  onClick={act.onClick}
                  className={`w-full rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2 transition disabled:opacity-50 ${toneCls}`}
                >
                  {act.icon}
                  <span>{act.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            Riwayat Singkat
          </div>
          <dl className="space-y-2 text-xs">
            {history.map((h) => (
              <div key={h.label} className="flex justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-1.5 last:border-0 last:pb-0">
                <dt className="text-slate-500 dark:text-slate-400">{h.label}</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200 text-right">{h.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {footer}
    </aside>
  );
}
