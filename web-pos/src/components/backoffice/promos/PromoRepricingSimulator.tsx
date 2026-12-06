import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  FlaskConical,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  backofficeApi,
  type EventItem,
  type PromoSimulateResult,
} from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { formatCurrency } from '../../../lib/format';
import type { SimpleOutletOption, SimpleProductOption } from './PromoTargetPickers';

interface SimCartRow {
  kode_produk: string;
  qty: number;
}

interface PromoRepricingSimulatorProps {
  products: SimpleProductOption[];
  outlets: SimpleOutletOption[];
  events: EventItem[];
}

export function PromoRepricingSimulator({
  products,
  outlets,
  events,
}: PromoRepricingSimulatorProps) {
  const [customerMode, setCustomerMode] = useState<'WALKIN' | 'MEMBER' | 'EMPLOYEE'>('WALKIN');
  const [custKode, setCustKode] = useState('');
  const [outletCode, setOutletCode] = useState(outlets[0]?.outlet_code ?? '');
  const [eventCode, setEventCode] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [rows, setRows] = useState<SimCartRow[]>(() =>
    products.length > 0 ? [{ kode_produk: products[0].kode_produk, qty: 2 }] : [],
  );
  const [prodSearch, setProdSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PromoSimulateResult | null>(null);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products
      .filter(
        (p) =>
          !q ||
          p.kode_produk.toLowerCase().includes(q) ||
          p.nama_produk.toLowerCase().includes(q),
      )
      .slice(0, 60);
  }, [products, prodSearch]);

  const activeEvents = useMemo(
    () => events.filter((e) => e.is_active !== false && !e.event_closed_at).slice(0, 50),
    [events],
  );

  const addItem = (kode?: string) => {
    const pick = kode || filteredProducts[0]?.kode_produk || products[0]?.kode_produk;
    if (!pick) return;
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.kode_produk === pick);
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, qty: r.qty + 1 } : r));
      }
      return [...prev, { kode_produk: pick, qty: 1 }];
    });
  };

  const runSimulation = async () => {
    const valid = rows.filter((r) => r.kode_produk && r.qty > 0);
    if (valid.length === 0) {
      setError('Tambahkan minimal 1 produk untuk disimulasikan.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await backofficeApi.simulatePromoCart({
        kode_pameran: outletCode || undefined,
        kode_cabang: outletCode || undefined,
        cust_kode: customerMode === 'WALKIN' ? '' : custKode.trim(),
        is_employee: customerMode === 'EMPLOYEE',
        event_code: eventCode || undefined,
        promo_code: promoCode.trim() || undefined,
        items: valid,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal menjalankan simulasi repricing.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 text-xs">
      {/* Left: Scenario Builder */}
      <div className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm h-fit">
        <div>
          <h2 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-indigo-600" />
            Simulator Repricing &amp; Audit Margin HPP
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Uji aturan diskon Tahap 1 + Tahap 2, Tier 2, BOGO, Voucher Batch, dan batas margin HPP menggunakan mesin
            repricing produksi tanpa mempengaruhi layar kasir / CFD.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          {(
            [
              { id: 'WALKIN', label: 'Umum / Walk-in' },
              { id: 'MEMBER', label: 'Member / Kode' },
              { id: 'EMPLOYEE', label: 'Karyawan (40/30%)' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setCustomerMode(m.id)}
              className={`rounded-lg py-1.5 font-bold transition ${
                customerMode === m.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {customerMode !== 'WALKIN' && (
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">
              Kode Customer / NIK (Opsional untuk uji riwayat kuota)
            </label>
            <input
              value={custKode}
              onChange={(e) => setCustKode(e.target.value)}
              placeholder="Contoh: 1.01.0001 atau NIK karyawan"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Outlet / Pameran</label>
            <select
              value={outletCode}
              onChange={(e) => setOutletCode(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-semibold"
            >
              <option value="">-- Default / Semua --</option>
              {outlets.map((o) => (
                <option key={o.outlet_code} value={o.outlet_code}>
                  {o.outlet_code} — {o.outlet_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Kode Voucher / Promo</label>
            <input
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="Mis. WQ-VIP-XXXX"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono uppercase"
            />
          </div>
        </div>

        <div>
          <label className="font-semibold text-slate-600 dark:text-slate-300">Simulasikan di Event Aktif (Opsional)</label>
          <select
            value={eventCode}
            onChange={(e) => setEventCode(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
          >
            <option value="">-- Tanpa Event --</option>
            {activeEvents.map((ev) => (
              <option key={ev.event_id} value={ev.kode_event}>
                [{ev.kode_event}] {ev.nama_event}
              </option>
            ))}
          </select>
        </div>

        {/* Cart Items */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-700 dark:text-slate-200">Keranjang Uji ({rows.length} baris)</span>
            <button
              type="button"
              onClick={() => addItem()}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-[10.5px] font-bold"
            >
              <Plus className="h-3 w-3" /> Tambah Item
            </button>
          </div>

          <input
            value={prodSearch}
            onChange={(e) => setProdSearch(e.target.value)}
            placeholder="Filter daftar produk di dropdown..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-[11px]"
          />

          <div className="space-y-2">
            {rows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                <select
                  value={row.kode_produk}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, kode_produk: e.target.value } : r)),
                    )
                  }
                  className="col-span-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 font-semibold"
                >
                  {filteredProducts.map((p) => (
                    <option key={p.kode_produk} value={p.kode_produk}>
                      {p.kode_produk} — {p.nama_produk}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={row.qty}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, qty: Math.max(1, Math.floor(Number(e.target.value) || 1)) } : r,
                      ),
                    )
                  }
                  className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-right font-bold"
                />
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg flex justify-center"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-rose-700 dark:text-rose-300 font-bold">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={() => void runSimulation()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white py-2.5 font-extrabold shadow-sm transition"
        >
          <Calculator className="h-4 w-4" />
          {loading ? 'Menghitung Repricing...' : 'Uji Simulasi Repricing Sekarang'}
        </button>
      </div>

      {/* Right: Simulation Breakdown & HPP Margin Audit */}
      <div className="xl:col-span-7 space-y-4">
        {!result ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center space-y-2">
            <Sparkles className="h-8 w-8 text-indigo-400 mx-auto" />
            <div className="font-extrabold text-sm text-slate-700 dark:text-slate-200">
              Siap Menguji Skenario Diskon &amp; Margin
            </div>
            <p className="text-slate-500 max-w-md mx-auto">
              Pilih produk, tipe pelanggan, event, atau kode voucher di sebelah kiri lalu klik{' '}
              <b>Uji Simulasi Repricing Sekarang</b> untuk melihat harga akhir, log compounding Tahap 1 + Tahap 2,
              serta status keamanan margin terhadap HPP.
            </p>
          </div>
        ) : (
          <>
            {/* Margin & Fiscal KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <div className="text-[10.5px] font-bold text-slate-500">Subtotal Bruto</div>
                <div className="text-base font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {formatCurrency(result.reprice.subtotal)}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-3">
                <div className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">Total Diskon</div>
                <div className="text-base font-black text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                  -{formatCurrency(result.reprice.total_discount)}
                </div>
              </div>
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/30 p-3">
                <div className="text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300">Grand Total Bayar</div>
                <div className="text-base font-black text-indigo-700 dark:text-indigo-300 mt-0.5 tabular-nums">
                  {formatCurrency(result.reprice.grand_total)}
                </div>
              </div>
              <div
                className={`rounded-xl border p-3 ${
                  result.has_below_hpp_line
                    ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40'
                    : 'border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="text-[10.5px] font-bold text-slate-500 flex items-center gap-1">
                  {result.has_below_hpp_line ? (
                    <AlertTriangle className="h-3 w-3 text-rose-600" />
                  ) : (
                    <ShieldCheck className="h-3 w-3 text-emerald-600" />
                  )}
                  Margin Netto (vs HPP)
                </div>
                <div
                  className={`text-base font-black mt-0.5 tabular-nums ${
                    result.has_below_hpp_line ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-600'
                  }`}
                >
                  {result.total_hpp > 0 ? `${result.overall_margin_pct}%` : 'HPP 0'}
                </div>
                {result.total_hpp > 0 && (
                  <div className="text-[10px] text-slate-500 tabular-nums">
                    Laba: {formatCurrency(result.total_margin)}
                  </div>
                )}
              </div>
            </div>

            {result.has_below_hpp_line && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-rose-800 dark:text-rose-200 font-bold flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>
                  PERINGATAN JUAL RUGI: Terdapat item yang harga jual netonya turun di bawah HPP! Pertimbangkan
                  mengaktifkan <b>Batas Margin HPP (%)</b> pada Aturan Diskon Level 1.
                </span>
              </div>
            )}

            {/* Item Breakdown Table */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-sm">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 font-extrabold text-slate-800 dark:text-white">
                Hasil Repricing &amp; Audit Margin per Item
              </div>
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-3 py-2">Produk</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Bruto</th>
                    <th className="px-3 py-2 text-right">Diskon</th>
                    <th className="px-3 py-2 text-right">Net/Unit</th>
                    <th className="px-3 py-2 text-right">HPP/Unit</th>
                    <th className="px-3 py-2 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {result.reprice.items.map((it, idx) => {
                    const ml = result.margin_lines[idx];
                    return (
                      <tr key={idx} className={ml?.below_hpp ? 'bg-rose-50/70 dark:bg-rose-950/25' : ''}>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                            <span>{it.nama_produk}</span>
                            {it.is_promo_bonus && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black">
                                {it.promo_label || 'BONUS'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {it.kode_produk}
                            {it.discount_source ? ` · ${it.discount_source}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">{it.qty}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(it.harga)}</td>
                        <td className="px-3 py-2 text-right font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {it.diskon_persen > 0 ? `${it.diskon_persen}%` : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-extrabold tabular-nums">
                          {formatCurrency(ml?.net_unit_price ?? it.harga_net)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-500 tabular-nums">
                          {ml && ml.unit_hpp > 0 ? formatCurrency(ml.unit_hpp) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-extrabold tabular-nums">
                          {ml && ml.unit_hpp > 0 ? (
                            <span className={ml.below_hpp ? 'text-rose-600' : 'text-emerald-600'}>
                              {ml.margin_pct}%
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Applied Discounts Trace & Alerts */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                <div className="font-extrabold text-slate-800 dark:text-white">
                  Jejak Diskon Terpakai ({result.reprice.applied_discounts?.length ?? 0})
                </div>
                {(result.reprice.applied_discounts ?? []).length === 0 ? (
                  <div className="text-slate-400">Tidak ada aturan diskon/promo yang terpicu pada skenario ini.</div>
                ) : (
                  <div className="space-y-1.5">
                    {result.reprice.applied_discounts?.map((lg, i) => (
                      <div
                        key={i}
                        className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9.5px] font-extrabold mr-1.5">
                            {lg.apply_stage} P{lg.priority}
                          </span>
                          <span className="font-bold">{lg.discount_name}</span>
                        </div>
                        <span className="font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                          -{formatCurrency(lg.discount_amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                <div className="font-extrabold text-slate-800 dark:text-white">
                  Peringatan &amp; Notifikasi Mesin ({result.reprice.alerts?.length ?? 0})
                </div>
                {(result.reprice.alerts ?? []).length === 0 ? (
                  <div className="text-emerald-600 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Tidak ada konflik atau peringatan margin.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {result.reprice.alerts?.map((al, i) => (
                      <div
                        key={i}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                          al.type === 'WARNING'
                            ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="font-extrabold">{al.title}</div>
                        <div className="opacity-90">{al.message}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
