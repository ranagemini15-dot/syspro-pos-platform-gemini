import type { ReactNode } from 'react';
import { AppIcon, type AppIconName } from './AppIcon';

export type StatCardTone = 'neutral' | 'indigo' | 'emerald' | 'sky' | 'amber' | 'rose' | 'violet';

const CARD_TONE: Record<
  StatCardTone,
  { container: string; label: string; value: string; sub: string; iconBg: string }
> = {
  neutral: {
    container: 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800',
    label: 'text-slate-500 dark:text-slate-400',
    value: 'text-slate-900 dark:text-white',
    sub: 'text-slate-400 dark:text-slate-500',
    iconBg: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  },
  indigo: {
    container: 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200/80 dark:border-indigo-900/60',
    label: 'text-indigo-800 dark:text-indigo-300',
    value: 'text-indigo-700 dark:text-indigo-300',
    sub: 'text-indigo-700/80 dark:text-indigo-400/80',
    iconBg: 'bg-indigo-100 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300',
  },
  emerald: {
    container: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-900/60',
    label: 'text-emerald-800 dark:text-emerald-300',
    value: 'text-emerald-700 dark:text-emerald-300',
    sub: 'text-emerald-700/80 dark:text-emerald-400/80',
    iconBg: 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-700 dark:text-emerald-300',
  },
  sky: {
    container: 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-900/60',
    label: 'text-sky-800 dark:text-sky-300',
    value: 'text-sky-700 dark:text-sky-300',
    sub: 'text-sky-700/80 dark:text-sky-400/80',
    iconBg: 'bg-sky-100 dark:bg-sky-900/70 text-sky-700 dark:text-sky-300',
  },
  amber: {
    container: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-900/60',
    label: 'text-amber-800 dark:text-amber-300',
    value: 'text-amber-700 dark:text-amber-300',
    sub: 'text-amber-700/80 dark:text-amber-400/80',
    iconBg: 'bg-amber-100 dark:bg-amber-900/70 text-amber-700 dark:text-amber-300',
  },
  rose: {
    container: 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-900/60',
    label: 'text-rose-800 dark:text-rose-300',
    value: 'text-rose-700 dark:text-rose-300',
    sub: 'text-rose-700/80 dark:text-rose-400/80',
    iconBg: 'bg-rose-100 dark:bg-rose-900/70 text-rose-700 dark:text-rose-300',
  },
  violet: {
    container: 'bg-purple-50/70 dark:bg-purple-950/30 border-purple-200/80 dark:border-purple-900/60',
    label: 'text-purple-800 dark:text-purple-300',
    value: 'text-purple-700 dark:text-purple-300',
    sub: 'text-purple-700/80 dark:text-purple-400/80',
    iconBg: 'bg-purple-100 dark:bg-purple-900/70 text-purple-700 dark:text-purple-300',
  },
};

export interface StatCardProps {
  label: string;
  value: ReactNode;
  subtitle?: ReactNode;
  tone?: StatCardTone;
  icon?: AppIconName;
  onClick?: () => void;
  className?: string;
}

/**
 * Kartu ringkasan KPI seragam dengan dukungan tabular-nums dan drilldown opsional.
 */
export function StatCard({
  label,
  value,
  subtitle,
  tone = 'neutral',
  icon,
  onClick,
  className = '',
}: StatCardProps) {
  const t = CARD_TONE[tone];
  const interactive = onClick
    ? 'cursor-pointer hover:shadow-md hover:border-indigo-300 dark:hover:border-indigo-700 transition text-left w-full'
    : '';

  const inner = (
    <div className="flex items-start justify-between gap-2.5">
      <div className="min-w-0 flex-1">
        <div className={`text-[11px] font-semibold truncate ${t.label}`}>{label}</div>
        <div className={`mt-1 text-lg font-extrabold tabular-nums truncate ${t.value}`}>{value}</div>
        {subtitle && <div className={`text-[10.5px] mt-0.5 tabular-nums ${t.sub}`}>{subtitle}</div>}
      </div>
      {icon && (
        <div className={`p-2 rounded-xl shrink-0 ${t.iconBg}`}>
          <AppIcon name={icon} size="md" />
        </div>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`rounded-2xl border p-3.5 shadow-xs ${t.container} ${interactive} ${className}`.trim()}
      >
        {inner}
      </button>
    );
  }

  return (
    <div className={`rounded-2xl border p-3.5 shadow-xs ${t.container} ${className}`.trim()}>
      {inner}
    </div>
  );
}

export function StatCardGrid({
  cols = 4,
  children,
  className = '',
}: {
  cols?: 2 | 3 | 4 | 5;
  children: ReactNode;
  className?: string;
}) {
  const colCls: Record<2 | 3 | 4 | 5, string> = {
    2: 'grid-cols-1 sm:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-3',
    4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
    5: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5',
  };
  return <div className={`grid ${colCls[cols]} gap-3 ${className}`.trim()}>{children}</div>;
}
