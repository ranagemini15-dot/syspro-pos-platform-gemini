import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface LookupColumn<T> {
  key: string;
  label: string;
  render?: (item: T) => React.ReactNode;
}

interface LookupPickerProps<T> {
  label?: string;
  placeholder?: string;
  items: T[];
  valueLabel: string;
  columns: LookupColumn<T>[];
  getKey: (item: T) => string | number;
  getSearchText: (item: T) => string;
  onSelect: (item: T) => void;
  onClear?: () => void;
  disabled?: boolean;
}

/**
 * Smart relational LookupPicker per README §7:
 * autocomplete input + popup modal + keyboard Arrow/Enter navigation + multi-column display.
 */
export function LookupPicker<T>({
  label,
  placeholder = 'Pilih atau cari data...',
  items,
  valueLabel,
  columns,
  getKey,
  getSearchText,
  onSelect,
  onClear,
  disabled = false,
}: LookupPickerProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 80);
    return items.filter((it) => getSearchText(it).toLowerCase().includes(q)).slice(0, 80);
  }, [items, query, getSearchText]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && filtered[activeIdx]) {
      e.preventDefault();
      onSelect(filtered[activeIdx]);
      setOpen(false);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div>
      {label && <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{label}</label>}
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setQuery('');
            setActiveIdx(0);
            setOpen(true);
          }}
          className="flex-1 flex items-center justify-between gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-left text-sm text-slate-800 dark:text-slate-100 hover:border-indigo-400 disabled:opacity-60"
        >
          <span className={valueLabel ? '' : 'text-slate-400'}>{valueLabel || placeholder}</span>
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
        </button>
        {onClear && valueLabel && !disabled && (
          <button
            type="button"
            onClick={onClear}
            title="Hapus pilihan"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-slate-500 hover:text-rose-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{label || 'Pilih Data'}</h3>
              <button type="button" onClick={() => setOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="p-3 border-b border-slate-100 dark:border-slate-800">
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Ketik kata kunci lalu tekan Enter..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    {columns.map((c) => (
                      <th key={c.key} className="px-3 py-2 text-left font-bold uppercase tracking-wider">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-400">
                        Data tidak ditemukan.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((item, idx) => (
                      <tr
                        key={String(getKey(item))}
                        onClick={() => {
                          onSelect(item);
                          setOpen(false);
                        }}
                        className={`cursor-pointer ${
                          idx === activeIdx
                            ? 'bg-indigo-50 dark:bg-indigo-950/60'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {columns.map((c) => (
                          <td key={c.key} className="px-3 py-2 text-slate-800 dark:text-slate-200">
                            {c.render ? c.render(item) : String((item as Record<string, unknown>)[c.key] ?? '-')}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
