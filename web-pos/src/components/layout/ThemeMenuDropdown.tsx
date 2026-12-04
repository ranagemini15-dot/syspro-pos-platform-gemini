import { useEffect, useRef, useState } from 'react';
import { Laptop, Moon, Sun } from 'lucide-react';
import { THEME_PRESETS, useThemeStore } from '../../store/themeStore';
import { ThemeSelector } from '../common/ThemeSelector';

export function ThemeMenuDropdown() {
  const { mode, accent } = useThemeStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  const activePreset = THEME_PRESETS.find((p) => p.id === accent) ?? THEME_PRESETS[0];

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={`Tema: ${activePreset.label} (${mode})`}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
      >
        <span
          className="h-3 w-3 rounded-full ring-1 ring-black/15 shrink-0"
          style={{ background: `linear-gradient(135deg, ${activePreset.swatch}, ${activePreset.secondarySwatch})` }}
        />
        {mode === 'dark' ? (
          <Moon className="h-3.5 w-3.5 text-indigo-400" />
        ) : mode === 'system' ? (
          <Laptop className="h-3.5 w-3.5 text-slate-500 dark:text-slate-300" />
        ) : (
          <Sun className="h-3.5 w-3.5 text-amber-500" />
        )}
        <span className="hidden sm:inline">{activePreset.label.split(' ')[0]}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl z-40">
          <ThemeSelector onClose={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
