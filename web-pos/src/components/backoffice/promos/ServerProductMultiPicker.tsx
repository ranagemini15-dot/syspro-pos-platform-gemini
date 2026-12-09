import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Loader2, Package, Plus, Search, X } from 'lucide-react';
import { backofficeApi } from '../../../lib/backofficeApi';
import type { Product } from '../../../types/pos';

export interface ServerProductMultiPickerProps {
  selectedCodes: string[];
  onChange: (nextCodes: string[]) => void;
  initialLabels?: Record<string, string>;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  statusFilter?: string;
  allowCustomEntry?: boolean;
  customEntryHint?: string;
}

export interface ServerProductSinglePickerProps {
  value: string;
  onChange: (nextCode: string) => void;
  initialLabel?: string;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  statusFilter?: string;
}

export function parseProductCodeList(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((s) => String(s).trim()).filter(Boolean)));
  }
  return Array.from(
    new Set(
      String(raw)
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

const SEARCH_LIMIT = 60;

export function ServerProductMultiPicker({
  selectedCodes,
  onChange,
  initialLabels,
  label = 'Produk Target - Multi-Pilih (Bisa Pilih > 1 Barang)',
  placeholder = 'Ketik kode, barcode, ISBN, atau nama produk (live search database)...',
  disabled = false,
  statusFilter = 'Y',
  allowCustomEntry = false,
  customEntryHint = 'Tambah kode / kategori bebas',
}: ServerProductMultiPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [knownNames, setKnownNames] = useState<Record<string, string>>(() => ({
    ...(initialLabels ?? {}),
  }));

  useEffect(() => {
    if (!initialLabels) return;
    setKnownNames((prev) => ({ ...initialLabels, ...prev }));
  }, [initialLabels]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const onOutsideClick = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  const { data, isFetching } = useQuery({
    queryKey: ['bo-promo-live-product-search', debouncedQuery, statusFilter],
    queryFn: () =>
      backofficeApi.listProducts({
        q: debouncedQuery || undefined,
        status_aktif: statusFilter || undefined,
        limit: SEARCH_LIMIT,
      }),
    enabled: open || selectedCodes.length > 0,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const products: Product[] = data?.items ?? [];

  useEffect(() => {
    if (products.length === 0) return;
    setKnownNames((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const p of products) {
        if (p.kode_produk && p.nama_produk && next[p.kode_produk] !== p.nama_produk) {
          next[p.kode_produk] = p.nama_produk;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [products]);

  const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);

  const toggleProduct = (product: Product) => {
    const code = product.kode_produk.trim();
    if (!code) return;
    if (product.nama_produk) {
      setKnownNames((prev) => ({ ...prev, [code]: product.nama_produk }));
    }
    if (selectedSet.has(code)) {
      onChange(selectedCodes.filter((c) => c !== code));
    } else {
      onChange([...selectedCodes, code]);
    }
  };

  const addCustomToken = (raw: string) => {
    const tokens = parseProductCodeList(raw);
    if (tokens.length === 0) return;
    const next = [...selectedCodes];
    for (const tk of tokens) {
      if (!selectedSet.has(tk)) next.push(tk);
    }
    onChange(next);
    setQuery('');
    setDebouncedQuery('');
  };

  const trimmedQuery = query.trim();
  const canAddCustom = allowCustomEntry && trimmedQuery.length > 0 && !selectedSet.has(trimmedQuery);

  return (
    <div ref={containerRef} className="space-y-2 relative">
      {label && (
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
          <Package className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
          <span>{label}</span>
          {selectedCodes.length > 0 && (
            <span className="ml-1 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-extrabold">
              {selectedCodes.length} dipilih
            </span>
          )}
        </label>
      )}

      {selectedCodes.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedCodes.map((code) => (
            <span
              key={code}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/70 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 dark:text-indigo-200 max-w-full"
            >
              <span className="font-mono font-bold shrink-0">{code}</span>
              {knownNames[code] && (
                <span className="truncate max-w-[220px]">· {knownNames[code]}</span>
              )}
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onChange(selectedCodes.filter((c) => c !== code))}
                  title={`Hapus ${code}`}
                  className="ml-0.5 rounded hover:bg-indigo-200/70 dark:hover:bg-indigo-800 p-0.5 text-indigo-600 dark:text-indigo-300"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      <div className="relative">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          disabled={disabled}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (canAddCustom) addCustomToken(trimmedQuery);
            }
          }}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-9 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/60 disabled:opacity-50"
        />
        {isFetching ? (
          <Loader2 className="h-4 w-4 text-indigo-500 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setDebouncedQuery('');
            }}
            title="Bersihkan pencarian"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {open && !disabled && (
        <div className="absolute z-40 left-0 right-0 mt-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
          {canAddCustom && (
            <button
              type="button"
              onClick={() => addCustomToken(trimmedQuery)}
              className="w-full text-left px-3.5 py-2 text-xs font-bold bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 border-b border-amber-200 dark:border-amber-800 flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>
                {customEntryHint}: <code className="font-mono">{trimmedQuery}</code> (Enter)
              </span>
            </button>
          )}

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {isFetching && products.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Mencari produk di server...
              </div>
            ) : products.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-slate-400">
                {debouncedQuery
                  ? `Tidak ada produk aktif yang cocok dengan "${debouncedQuery}".`
                  : 'Ketik kode, barcode, atau nama produk untuk mencari seluruh database.'}
              </div>
            ) : (
              products.map((p) => {
                const isSelected = selectedSet.has(p.kode_produk);
                return (
                  <button
                    key={p.kode_produk}
                    type="button"
                    onClick={() => toggleProduct(p)}
                    className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between gap-2 transition ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        {p.kode_produk}
                      </span>
                      <span className="truncate font-medium">{p.nama_produk}</span>
                      {p.kode_barcode && p.kode_barcode !== p.kode_produk && (
                        <span className="hidden sm:inline font-mono text-[10px] text-slate-400 shrink-0">
                          ({p.kode_barcode})
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
            <span>
              {products.length >= SEARCH_LIMIT
                ? `Menampilkan ${products.length} teratas - ketik kata kunci lebih spesifik untuk barang lainnya.`
                : `Ditemukan ${products.length} produk dari server.`}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ServerProductSinglePicker({
  value,
  onChange,
  initialLabel,
  label = '',
  placeholder = 'Cari kode, barcode, atau nama produk hadiah (kosongkan = produk yang sama)...',
  disabled = false,
  statusFilter = 'Y',
}: ServerProductSinglePickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [selectedName, setSelectedName] = useState<string>(initialLabel ?? '');

  const cleanValue = (value ?? '').trim();

  useEffect(() => {
    if (initialLabel) setSelectedName(initialLabel);
  }, [initialLabel]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const onOutsideClick = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  const { data, isFetching } = useQuery({
    queryKey: ['bo-promo-live-product-single', debouncedQuery, statusFilter],
    queryFn: () =>
      backofficeApi.listProducts({
        q: debouncedQuery || undefined,
        status_aktif: statusFilter || undefined,
        limit: SEARCH_LIMIT,
      }),
    enabled: open,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const products: Product[] = data?.items ?? [];

  useEffect(() => {
    if (!cleanValue) {
      setSelectedName('');
      return;
    }
    const found = products.find((p) => p.kode_produk === cleanValue);
    if (found?.nama_produk) setSelectedName(found.nama_produk);
  }, [cleanValue, products]);

  const handleSelect = (p: Product) => {
    onChange(p.kode_produk.trim());
    setSelectedName(p.nama_produk || '');
    setQuery('');
    setDebouncedQuery('');
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="space-y-1.5 relative">
      {label && (
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
          <Package className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
          <span>{label}</span>
        </label>
      )}

      {cleanValue && (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 max-w-full">
          <span className="font-mono font-bold shrink-0">{cleanValue}</span>
          {selectedName && <span className="truncate max-w-[240px]">· {selectedName}</span>}
          {!disabled && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setSelectedName('');
              }}
              title="Kosongkan produk hadiah"
              className="ml-0.5 rounded hover:bg-emerald-200/70 dark:hover:bg-emerald-800 p-0.5 text-emerald-700 dark:text-emerald-300"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      <div className="relative">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          disabled={disabled}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          placeholder={cleanValue ? 'Cari untuk mengganti produk hadiah...' : placeholder}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-9 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/60 disabled:opacity-50"
        />
        {isFetching ? (
          <Loader2 className="h-4 w-4 text-emerald-500 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setDebouncedQuery('');
            }}
            title="Bersihkan pencarian"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {open && !disabled && (
        <div className="absolute z-40 left-0 right-0 mt-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {isFetching && products.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Mencari produk di server...
              </div>
            ) : products.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-slate-400">
                {debouncedQuery
                  ? `Tidak ada produk aktif yang cocok dengan "${debouncedQuery}".`
                  : 'Ketik kode, barcode, atau nama produk hadiah.'}
              </div>
            ) : (
              products.map((p) => {
                const isSelected = p.kode_produk === cleanValue;
                return (
                  <button
                    key={p.kode_produk}
                    type="button"
                    onClick={() => handleSelect(p)}
                    className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between gap-2 transition ${
                      isSelected
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-100'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        {p.kode_produk}
                      </span>
                      <span className="truncate font-medium">{p.nama_produk}</span>
                    </div>
                    {isSelected && (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>
          <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
            <span>Klik 1 produk untuk memilih hadiah BOGO.</span>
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