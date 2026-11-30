import { BookOpenCheck, CheckCircle2 } from 'lucide-react';
import type { HelpStep } from './ModuleHelpModal';

interface ModuleGuideTabPaneProps {
  title: string;
  sopItems: HelpStep[];
  notes?: string[];
}

export function ModuleGuideTabPane({ title, sopItems, notes = [] }: ModuleGuideTabPaneProps) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
      <div className="flex items-center gap-2">
        <BookOpenCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">SOP &amp; Panduan: {title}</h3>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {sopItems.map((item, idx) => (
          <div
            key={item.title}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
              <span className="h-5 w-5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center text-[11px]">
                {idx + 1}
              </span>
              {item.title}
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{item.description}</p>
          </div>
        ))}
      </div>

      {notes.length > 0 && (
        <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3.5 space-y-1.5">
          {notes.map((n) => (
            <div key={n} className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>{n}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
