import { Moon, Palette, Sun } from 'lucide-react';
import { type ThemeAccent, useThemeStore } from '../../store/themeStore';

const ACCENTS: { id: ThemeAccent; label: string; dot: string }[] = [
  { id: 'indigo', label: 'Indigo', dot: 'bg-indigo-600' },
  { id: 'emerald', label: 'Emerald', dot: 'bg-emerald-600' },
  { id: 'amber', label: 'Amber', dot: 'bg-amber-500' },
  { id: 'slate', label: 'Slate', dot: 'bg-slate-600' },
];

export function ThemeSelector() {
  const { mode, accent, setMode, setAccent } = useThemeStore();

  return (
    <div className="space-y-3 p-3 text-xs">
      <div>
        <div className="font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] mb-1.5">
          Mode Tampilan
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setMode('light')}
            className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold transition ${
              mode === 'light'
                ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            Light
          </button>
          <button
            type="button"
            onClick={() => setMode('dark')}
            className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold transition ${
              mode === 'dark'
                ? 'border-indigo-400 bg-indigo-950 text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            Dark
          </button>
        </div>
      </div>

      <div>
        <div className="flex items-center gap-1 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] mb-1.5">
          <Palette className="h-3 w-3" />
          Aksen Enterprise
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAccent(a.id)}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 font-semibold transition ${
                accent === a.id
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${a.dot}`} />
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
