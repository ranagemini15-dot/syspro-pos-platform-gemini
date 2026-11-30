import { BarChart2, Columns, Table } from 'lucide-react';

export type GridViewType = 'standard' | 'master-detail' | 'report';

interface GridTypeDropdownProps {
  value: GridViewType;
  onChange: (next: GridViewType) => void;
}

const OPTIONS: { value: GridViewType; label: string; icon: typeof Table }[] = [
  { value: 'standard', label: 'Standard Grid', icon: Table },
  { value: 'master-detail', label: 'Master-Detail', icon: Columns },
  { value: 'report', label: 'Report View', icon: BarChart2 },
];

export function GridTypeDropdown({ value, onChange }: GridTypeDropdownProps) {
  return (
    <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5">
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              active
                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
