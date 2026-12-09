import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, Search, X } from 'lucide-react';

export interface BankCodeOption {
  bank_code: string;
  bank_name: string;
  category?: string | null;
  is_active?: boolean;
}

export interface BankCodeSelectProps {
  bankCodes: BankCodeOption[];
  value: string;
  onChange: (bankCode: string, picked?: BankCodeOption | null) => void;
  placeholder?: string;
  emptyOptionLabel?: string;
  selectedCodes?: string[];
  disabled?: boolean;
  clearable?: boolean;
}

export function findBankCodeOption(
  bankCodes: BankCodeOption[],
  rawValue?: string | null,
): BankCodeOption | null {
  const norm = (rawValue ?? '').trim().toUpperCase();
  if (!norm) return null;
  const exact = bankCodes.find((b) => b.bank_code.trim().toUpperCase() === norm);
  if (exact) return exact;
  return (
    bankCodes.find((b) => {
      const name = b.bank_name.trim().toUpperCase();
      return name === norm || name.includes(norm);
    }) ?? null
  );
}

export function formatBankCodeLabel(
  bankCodes: BankCodeOption[],
  rawValue?: string | null,
): string {
  const norm = (rawValue ?? '').trim();
  if (!norm) return '';
  const match = findBankCodeOption(bankCodes, norm);
  return match ? `[${match.bank_code}] ${match.bank_name}` : norm;
}

export function BankCodeSelect({
  bankCodes,
  value,
  onChange,
  placeholder = 'Pilih bank dari master kode bank...',
  emptyOptionLabel = '-- Semua Bank --',
  selectedCodes = [],
  disabled = false,
  clearable = true,
}: BankCodeSelectProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedOption = useMemo(
    () => findBankCodeOption(bankCodes, value),
    [bankCodes, value],
  );

  const selectedSet = useMemo(
    () => new Set(selectedCodes.map((c) => c.trim().toUpperCase())),
    [selectedCodes],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return bankCodes;
    return bankCodes.filter(
      (b) =>
        b.bank_code.toLowerCase().includes(q) ||
        b.bank_name.toLowerCase().includes(q) ||
        (b.category ?? '').toLowerCase().includes(q),
    );
  }, [bankCodes, query]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    } else {
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    const onOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  const handleSelect = (opt: BankCodeOption | null) => {
    onChange(opt ? opt.bank_code : '', opt);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-left text-xs text-slate-900 dark:text-slate-100 hover:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Building2 className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
          {selectedOption ? (
            <span className="truncate font-semibold">
              <span className="font-mono text-indigo-600 dark:text-indigo-400 mr-1">
                [{selectedOption.bank_code}]
              </span>
              {selectedOption.bank_name}
            </span>
          ) : value ? (
            <span className="truncate font-semibold">{value}</span>
          ) : (
            <span className="truncate text-slate-400">{placeholder}</span>
          )}
        </span>

        <span className="flex items-center gap-1 shrink-0">
          {clearable && Boolean(value) && !disabled && (
            <span
              role="button"
              tabIndex={0}
              title="Kosongkan pilihan bank"
              onClick={(e) => {
                e.stopPropagation();
                handleSelect(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleSelect(null);
                }
              }}
              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && !disabled && (
        <div className="absolute z-50 left-0 right-0 mt-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filteredOptions.length === 1) handleSelect(filteredOptions[0]);
                  }
                }}
                placeholder="Cari kode / nama bank (mis. 014, BCA, CIMB, Mandiri, BSI)..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {emptyOptionLabel && !query && (
              <button
                type="button"
                onClick={() => handleSelect(null)}
                className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition ${
                  !value
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 font-bold'
                    : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span>{emptyOptionLabel}</span>
                {!value && <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />}
              </button>
            )}

            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                {bankCodes.length === 0
                  ? 'Master kode bank (t_bank_kode) belum dimuat atau masih kosong.'
                  : `Tidak ada bank yang cocok dengan "${query}".`}
              </div>
            ) : (
              filteredOptions.map((bc) => {
                const isPicked =
                  selectedOption?.bank_code === bc.bank_code ||
                  selectedSet.has(bc.bank_code.trim().toUpperCase());
                return (
                  <button
                    key={bc.bank_code}
                    type="button"
                    onClick={() => handleSelect(bc)}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition ${
                      isPicked
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                        [{bc.bank_code}]
                      </span>
                      <span className="truncate font-medium">{bc.bank_name}</span>
                      {bc.category && (
                        <span className="hidden sm:inline rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                          {bc.category}
                        </span>
                      )}
                    </div>
                    {isPicked && (
                      <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-500">
            <span>
              Menampilkan {filteredOptions.length} dari {bankCodes.length} bank (public.t_bank_kode)
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}