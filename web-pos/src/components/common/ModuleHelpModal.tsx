import { HelpCircle, Keyboard, X } from 'lucide-react';

export interface HelpStep {
  title: string;
  description: string;
}

interface ModuleHelpModalProps {
  open: boolean;
  moduleTitle: string;
  summary: string;
  steps?: HelpStep[];
  shortcuts?: { key: string; action: string }[];
  onClose: () => void;
}

export function ModuleHelpModal({
  open,
  moduleTitle,
  summary,
  steps = [],
  shortcuts = [
    { key: 'F2', action: 'Tambah data baru' },
    { key: 'F3', action: 'Edit data terpilih' },
    { key: 'F4', action: 'Hapus data terpilih' },
    { key: 'Ctrl+S', action: 'Simpan perubahan form' },
    { key: 'Alt+P', action: 'Pindah cepat Backoffice ↔ Kasir POS' },
    { key: 'Esc', action: 'Batal / tutup dialog' },
  ],
  onClose,
}: ModuleHelpModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100 text-sm">
            <HelpCircle className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Panduan Modul: {moduleTitle}
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4 text-slate-500" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs text-slate-700 dark:text-slate-300">
          <p className="leading-relaxed">{summary}</p>

          {steps.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-bold uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400">
                Alur Operasional
              </h4>
              <ol className="space-y-2">
                {steps.map((s, idx) => (
                  <li key={s.title} className="flex gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3">
                    <span className="h-5 w-5 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                      {idx + 1}
                    </span>
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">{s.title}</div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">{s.description}</div>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="space-y-2">
            <h4 className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400">
              <Keyboard className="h-3.5 w-3.5" />
              Keyboard Shortcut
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {shortcuts.map((sc) => (
                <div
                  key={sc.key}
                  className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5"
                >
                  <span className="text-slate-600 dark:text-slate-300">{sc.action}</span>
                  <kbd className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                    {sc.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
