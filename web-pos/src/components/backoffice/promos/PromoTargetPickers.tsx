import { useMemo, useState } from 'react';
import { AlertTriangle, Building2, Layers, Package, Search, Tag, X } from 'lucide-react';
import type { DiscountRuleItem } from '../../../lib/backofficeApi';
import {
  STOCK_CLASSIFICATION_OPTIONS,
  normalizeStockClassification,
} from '../../../lib/stockClassification';

export interface SimpleProductOption {
  kode_produk: string;
  nama_produk: string;
  category?: string | null;
  harga?: number;
}

export interface SimpleOutletOption {
  outlet_code: string;
  outlet_name: string;
}

/**
 * Searchable Product Multi/Single Picker — replaces error-prone manual CSV code entry.
 */
export function ProductCodePicker({
  label,
  products,
  selectedCodes,
  onChange,
  single = false,
  placeholder = 'Cari kode atau nama produk...',
}: {
  label: string;
  products: SimpleProductOption[];
  selectedCodes: string[];
  onChange: (next: string[]) => void;
  single?: boolean;
  placeholder?: string;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const productMap = useMemo(() => {
    const m = new Map<string, SimpleProductOption>();
    for (const p of products) m.set(p.kode_produk, p);
    return m;
  }, [products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      if (!q) return true;
      return (
        p.kode_produk.toLowerCase().includes(q) ||
        p.nama_produk.toLowerCase().includes(q) ||
        (p.category ?? '').toLowerCase().includes(q)
      );
    });
    return list.slice(0, 25);
  }, [products, query]);

  const toggleCode = (code: string) => {
    if (single) {
      onChange([code]);
      setOpen(false);
      setQuery('');
      return;
    }
    if (selectedCodes.includes(code)) {
      onChange(selectedCodes.filter((c) => c !== code));
    } else {
      onChange([...selectedCodes, code]);
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
        <Package className="h-3 w-3 text-indigo-500" /> {label}
      </label>

      {selectedCodes.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selectedCodes.map((code) => {
            const prod = productMap.get(code);
            return (
              <span
                key={code}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 text-[10.5px] font-bold"
              >
                <span className="font-mono">{code}</span>
                {prod && <span className="truncate max-w-[140px] font-normal">· {prod.nama_produk}</span>}
                <button
                  type="button"
                  onClick={() => onChange(selectedCodes.filter((c) => c !== code))}
                  className="hover:text-rose-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="relative">
        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-8 py-1.5 text-xs"
        />
        {open && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            title="Tutup daftar"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {open && (
          <div className="absolute z-30 mt-1 w-full max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <div className="px-3 py-2 text-[11px] text-slate-400">Tidak ada produk cocok.</div>
            ) : (
              filtered.map((p) => {
                const picked = selectedCodes.includes(p.kode_produk);
                return (
                  <button
                    key={p.kode_produk}
                    type="button"
                    onClick={() => toggleCode(p.kode_produk)}
                    className={`w-full text-left px-3 py-1.5 text-[11px] flex items-center justify-between gap-2 transition ${
                      picked
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 font-bold'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mr-1.5">
                        {p.kode_produk}
                      </span>
                      <span>{p.nama_produk}</span>
                    </div>
                    {picked && <span className="text-[10px] font-extrabold text-indigo-600 shrink-0">✓</span>}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Searchable Category Multi/Single Picker derived from product master categories.
 */
export function CategoryPicker({
  label,
  categories,
  selected,
  onChange,
  single = false,
}: {
  label: string;
  categories: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  single?: boolean;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories.filter((c) => !q || c.toLowerCase().includes(q)).slice(0, 30);
  }, [categories, query]);

  const toggle = (cat: string) => {
    if (single) {
      onChange(selected[0] === cat ? [] : [cat]);
      return;
    }
    onChange(selected.includes(cat) ? selected.filter((x) => x !== cat) : [...selected, cat]);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
          <Tag className="h-3 w-3 text-emerald-500" /> {label}
        </label>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[10px] font-bold text-rose-600 hover:underline"
          >
            Hapus ({selected.length})
          </button>
        )}
      </div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter kategori produk..."
        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px]"
      />
      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
        {filtered.map((cat) => {
          const on = selected.includes(cat);
          return (
            <button
              key={cat}
              type="button"
              onClick={() => toggle(cat)}
              className={`rounded-lg px-2 py-0.5 text-[10.5px] font-bold border transition ${
                on
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400'
              }`}
            >
              {on ? '✓ ' : ''}
              {cat}
            </button>
          );
        })}
        {filtered.length === 0 && <span className="text-[10.5px] text-slate-400">Belum ada kategori produk.</span>}
      </div>
    </div>
  );
}

/**
 * Multi-Select Stock Movement Classification Picker (Fast Moving, Regular, Slow Moving, etc.).
 */
export function ClassificationPicker({
  label,
  selected,
  onChange,
}: {
  label: string;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const normalizedSelected = useMemo(
    () => selected.map((c) => normalizeStockClassification(c)),
    [selected],
  );

  const toggle = (code: string) => {
    if (normalizedSelected.includes(code as never)) {
      onChange(normalizedSelected.filter((c) => c !== code));
    } else {
      onChange([...normalizedSelected, code]);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
          <Layers className="h-3 w-3 text-indigo-500" /> {label}
        </label>
        {normalizedSelected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[10px] font-bold text-rose-600 hover:underline"
          >
            Hapus ({normalizedSelected.length})
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {STOCK_CLASSIFICATION_OPTIONS.map((opt) => {
          const on = normalizedSelected.includes(opt.code);
          return (
            <button
              key={opt.code}
              type="button"
              onClick={() => toggle(opt.code)}
              title={opt.description}
              className={`rounded-lg px-2.5 py-1 text-[10.5px] font-bold border transition ${
                on
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
              }`}
            >
              {on ? '✓ ' : ''}
              {opt.shortLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Multi-Outlet Scope Picker — empty selection means berlaku di semua outlet.
 */
export function OutletScopePicker({
  outlets,
  selectedCodes,
  onChange,
  label = 'Cakupan Outlet / Pameran (kosong = Semua Outlet)',
}: {
  outlets: SimpleOutletOption[];
  selectedCodes: string[];
  onChange: (next: string[]) => void;
  label?: string;
}) {
  if (outlets.length === 0) return null;
  const toggle = (code: string) => {
    onChange(selectedCodes.includes(code) ? selectedCodes.filter((c) => c !== code) : [...selectedCodes, code]);
  };
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[11px] text-slate-700 dark:text-slate-200 flex items-center gap-1">
          <Building2 className="h-3.5 w-3.5 text-sky-500" /> {label}
        </span>
        {selectedCodes.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Semua Outlet
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
        {outlets.map((o) => {
          const on = selectedCodes.includes(o.outlet_code);
          return (
            <button
              key={o.outlet_code}
              type="button"
              onClick={() => toggle(o.outlet_code)}
              className={`rounded-lg px-2 py-1 text-[10.5px] font-bold border transition ${
                on
                  ? 'bg-sky-600 border-sky-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400'
              }`}
            >
              {on ? '✓ ' : ''}
              {o.outlet_code} — {o.outlet_name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Live Stacking Conflict & Margin Risk Inspector for Discount Rules.
 */
export function StackingConflictInspector({
  currentId,
  discountType,
  discountValue,
  appliesTo,
  targetId,
  customerGroup,
  isStackable,
  isActive,
  existingRules,
}: {
  currentId: number;
  discountType: string;
  discountValue: number;
  appliesTo: string;
  targetId: string;
  customerGroup: string;
  isStackable: boolean;
  isActive: boolean;
  existingRules: DiscountRuleItem[];
}) {
  const analysis = useMemo(() => {
    if (!isActive || discountValue <= 0 || discountType === 'buy_x_get_y') return null;

    const overlapping = existingRules.filter((r) => {
      if (r.discount_id === currentId) return false;
      if (r.is_active === false) return false;
      if (r.discount_code && r.discount_code.trim() !== '') return false; // manual voucher code doesn't auto-stack
      const rGroup = (r.customer_group || 'all').toLowerCase();
      const cGroup = (customerGroup || 'all').toLowerCase();
      const groupOverlap = rGroup === 'all' || cGroup === 'all' || rGroup === cGroup;
      if (!groupOverlap) return false;

      // Cross-stage compounding (item + invoice) ALWAYS compounds when both active
      const cIsInv = appliesTo === 'invoice';
      const rIsInv = r.applies_to === 'invoice';
      if (cIsInv !== rIsInv) return true;

      // Same stage overlap if either is 'all' or target overlaps
      if (!isStackable && r.is_stackable === false) return false;
      if (appliesTo === 'all' || r.applies_to === 'all') return true;
      if (appliesTo === r.applies_to && targetId && r.target_id && targetId.toLowerCase() === r.target_id.toLowerCase()) {
        return true;
      }
      return false;
    });

    if (overlapping.length === 0) return null;

    // Estimate worst-case compounded % discount
    let remaining = discountType === 'percentage' ? 1 - Math.min(100, discountValue) / 100 : 1;
    for (const r of overlapping) {
      if (r.discount_type === 'percentage' && r.discount_value > 0) {
        remaining *= 1 - Math.min(100, r.discount_value) / 100;
      }
    }
    const maxEffectivePct = Math.round((1 - remaining) * 1000) / 10;

    return { overlapping, maxEffectivePct };
  }, [currentId, discountType, discountValue, appliesTo, targetId, customerGroup, isStackable, isActive, existingRules]);

  if (!analysis) return null;

  const isHighRisk = analysis.maxEffectivePct >= 35;

  return (
    <div
      className={`rounded-xl border px-3 py-2.5 text-[11px] space-y-1 ${
        isHighRisk
          ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35 text-rose-800 dark:text-rose-200'
          : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
      }`}
    >
      <div className="font-extrabold flex items-center gap-1.5">
        <AlertTriangle className={`h-3.5 w-3.5 shrink-0 ${isHighRisk ? 'text-rose-600' : 'text-amber-600'}`} />
        Deteksi Potensi Stacking ({analysis.overlapping.length} aturan aktif beririsan)
        {analysis.maxEffectivePct > 0 && (
          <span
            className={`ml-auto px-2 py-0.5 rounded-full text-[10px] font-black ${
              isHighRisk ? 'bg-rose-600 text-white' : 'bg-amber-500 text-slate-950'
            }`}
          >
            Maks. Efektif ≈ {analysis.maxEffectivePct}%
          </span>
        )}
      </div>
      <div className="text-[10.5px] opacity-90">
        Beririsan dengan:{' '}
        <b>
          {analysis.overlapping
            .slice(0, 3)
            .map((r) => `${r.discount_name} (${r.discount_type === 'percentage' ? `${r.discount_value}%` : `Rp ${r.discount_value.toLocaleString('id-ID')}`})`)
            .join(', ')}
          {analysis.overlapping.length > 3 ? ` +${analysis.overlapping.length - 3} lainnya` : ''}
        </b>
        . {isHighRisk ? 'Disarankan isi Batas Margin HPP (%) agar tidak menjual di bawah modal!' : 'Gunakan tab Simulator untuk uji hasil akhir.'}
      </div>
    </div>
  );
}
