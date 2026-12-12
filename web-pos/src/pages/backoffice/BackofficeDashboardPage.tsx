import { AppDateInput } from '../../components/ui/AppDateInput';
import { getAppTodayIso } from '../../lib/regional';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BarChart3,
  ClipboardCheck,
  Package,
  ReceiptText,
  RotateCcw,
  ShoppingCart,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import { ProductImage } from '../../components/common/ProductImage';
import { FraudAlertWidget } from '../../components/backoffice/FraudAlertWidget';

const todayStr = () => getAppTodayIso();
const daysAgoStr = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
};
const monthStartStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

const PAYMENT_COLORS = [
  'bg-indigo-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-violet-500',
  'bg-sky-500',
  'bg-rose-500',
];

export function BackofficeDashboardPage() {
  const [tglAwal, setTglAwal] = useState(monthStartStr());
  const [tglAkhir, setTglAkhir] = useState(todayStr());
  const [kodePameran, setKodePameran] = useState('');

  const { data: pameranData } = useQuery({
    queryKey: ['bo-pameran'],
    queryFn: backofficeApi.listPameran,
  });

  const { data: summary, isLoading } = useQuery({
    queryKey: ['bo-dashboard', tglAwal, tglAkhir, kodePameran],
    queryFn: () => backofficeApi.dashboard({ tgl_awal: tglAwal, tgl_akhir: tglAkhir, kode_pameran: kodePameran }),
  });

  const dailyTrend = summary?.daily_trend ?? [];
  const maxDailyRevenue = useMemo(
    () => Math.max(1, ...dailyTrend.map((d) => d.grand_total)),
    [dailyTrend],
  );
  const totalPaymentSum = useMemo(
    () => Math.max(1, (summary?.payment_breakdown ?? []).reduce((s, p) => s + p.total_amount, 0)),
    [summary?.payment_breakdown],
  );

  return (
    <div className="space-y-6">
      {/* Header & Quick Date Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Dashboard Eksekutif Backoffice</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Analitik omzet, margin laba kotor, tren penjualan harian, metode pembayaran, dan peringatan stok kritis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setTglAwal(todayStr());
                setTglAkhir(todayStr());
              }}
              className={`px-2.5 py-1.5 rounded-lg transition ${tglAwal === todayStr() && tglAkhir === todayStr()
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => {
                setTglAwal(daysAgoStr(6));
                setTglAkhir(todayStr());
              }}
              className={`px-2.5 py-1.5 rounded-lg transition ${tglAwal === daysAgoStr(6) && tglAkhir === todayStr()
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
            >
              7 Hari
            </button>
            <button
              type="button"
              onClick={() => {
                setTglAwal(monthStartStr());
                setTglAkhir(todayStr());
              }}
              className={`px-2.5 py-1.5 rounded-lg transition ${tglAwal === monthStartStr() && tglAkhir === todayStr()
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
            >
              Bulan Ini
            </button>
          </div>

          <AppDateInput
            value={tglAwal}
            onChange={(val) => setTglAwal(val)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
          />
          <span className="text-xs text-slate-400">s/d</span>
          <AppDateInput
            value={tglAkhir}
            onChange={(val) => setTglAkhir(val)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
          />
          <select
            value={kodePameran}
            onChange={(e) => setKodePameran(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
          >
            <option value="">Semua Pameran / Toko</option>
            {(pameranData?.items ?? []).map((p) => (
              <option key={p.kode_pameran} value={p.kode_pameran}>
                {p.kode_pameran} — {p.nama_pameran}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Radar Anti-Fraud & Anomali Kasir (Admin & Developer Only) */}
      <FraudAlertWidget
        tglAwal={tglAwal}
        tglAkhir={tglAkhir}
        kodePameran={kodePameran}
      />

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>OMZET BERSIH</span>
            <Banknote className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">
            {isLoading ? '...' : formatCurrency(summary?.total_revenue ?? 0)}
          </div>
          <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
            Diskon: {formatCurrency(summary?.total_discount ?? 0)}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>LABA KOTOR (GROSS PROFIT)</span>
            <TrendingUp className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="text-2xl font-extrabold text-indigo-700 dark:text-indigo-400 mt-2">
            {isLoading ? '...' : formatCurrency(summary?.gross_profit ?? 0)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Margin: <b className="text-emerald-600 dark:text-emerald-400">{(summary?.profit_margin_pct ?? 0).toFixed(1)}%</b> • HPP: {formatCurrency(summary?.total_cogs ?? 0)}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>TRANSAKSI SELESAI</span>
            <ReceiptText className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">
            {isLoading ? '...' : (summary?.transaction_count ?? 0)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Hold: {summary?.held_count ?? 0} • Void: {summary?.void_count ?? 0} • Shift Aktif: {summary?.open_cashier_sessions ?? 0}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>KATALOG &amp; STOK KRITIS</span>
            <AlertTriangle className={`h-4 w-4 ${(summary?.low_stock_count ?? 0) > 0 ? 'text-amber-500' : 'text-emerald-500'}`} />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">
            {isLoading ? '...' : (summary?.active_products ?? 0)}{' '}
            <span className="text-xs font-semibold text-slate-400">SKU Aktif</span>
          </div>
          <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold mt-1">
            Stok ≤ 5 pcs: {summary?.low_stock_count ?? 0} SKU • Member: {summary?.total_customers ?? 0}
          </div>
        </div>
      </div>

      {/* Revenue Bar Chart + Payment Method Visual Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Grafik Tren Omzet Harian
            </h2>
            <span className="text-[11px] text-slate-400 font-mono">
              {tglAwal} → {tglAkhir} ({dailyTrend.length} hari aktif)
            </span>
          </div>
          {dailyTrend.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-slate-400">
              Belum ada transaksi selesai pada periode ini.
            </div>
          ) : (
            <div className="h-52 flex items-end gap-2 pt-4 pb-1 overflow-x-auto">
              {dailyTrend.map((d) => {
                const heightPct = Math.max(8, Math.round((d.grand_total / maxDailyRevenue) * 100));
                return (
                  <div
                    key={d.tanggal}
                    className="flex-1 min-w-[38px] max-w-[72px] flex flex-col items-center gap-1.5 group"
                  >
                    <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300 opacity-0 group-hover:opacity-100 transition whitespace-nowrap tabular-nums">
                      {formatCurrency(d.grand_total)}
                    </div>
                    <div className="w-full h-36 flex items-end">
                      <div
                        style={{ height: `${heightPct}%` }}
                        title={`${d.tanggal}: ${formatCurrency(d.grand_total)} (${d.tx_count} trx)`}
                        className="w-full rounded-t-lg bg-gradient-to-t from-indigo-600 to-violet-500 hover:from-indigo-500 hover:to-violet-400 transition-all shadow-xs"
                      />
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {d.tanggal.slice(5)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white text-sm mb-3 flex items-center gap-2">
              <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Proporsi Metode Bayar
            </h2>
            {(summary?.payment_breakdown ?? []).length === 0 ? (
              <div className="text-sm text-slate-400 py-10 text-center">
                Belum ada pembayaran pada periode ini.
              </div>
            ) : (
              <div className="space-y-3 tabular-nums">
                {(summary?.payment_breakdown ?? []).map((pb, idx) => {
                  const pct = Math.round((pb.total_amount / totalPaymentSum) * 100);
                  const barColor = PAYMENT_COLORS[idx % PAYMENT_COLORS.length];
                  return (
                    <div key={pb.payment_method} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold uppercase text-slate-700 dark:text-slate-200">
                          {pb.payment_method}
                          <span className="text-[10px] font-normal text-slate-400 ml-1.5">({pb.tx_count} trx)</span>
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatCurrency(pb.total_amount)} <span className="text-[10px] text-slate-400">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.max(3, pct)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Top Products + Low Stock Alerts + Quick Operational Links */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Top 5 Products with Product Images */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">Top 5 Produk Terlaris</h2>
            <Link to="/backoffice/reports" className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
              Lihat Semua →
            </Link>
          </div>
          {(summary?.top_products ?? []).length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">Belum ada penjualan produk pada periode ini.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {(summary?.top_products ?? []).map((tp, idx) => (
                <div key={tp.kode_produk} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] font-mono font-bold text-slate-400 w-4">#{idx + 1}</span>
                    <ProductImage
                      src={tp.image_url}
                      alt={tp.nama_produk}
                      className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{tp.nama_produk}</div>
                      <div className="text-[10px] font-mono text-slate-400">{tp.kode_produk}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-bold text-indigo-700 dark:text-indigo-400">{formatCurrency(tp.total_sales)}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">{tp.total_qty} pcs</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Low Stock Alert Panel */}
        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Stok Menipis (≤ 5 pcs)
            </h2>
            <Link to="/backoffice/reports/stok" className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
              Smart Restock →
            </Link>
          </div>
          {(summary?.low_stock_items ?? []).length === 0 ? (
            <div className="text-xs text-emerald-600 dark:text-emerald-400 py-8 text-center font-semibold">
              Semua stok SKU aman (&gt; 5 pcs).
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums max-h-64 overflow-y-auto">
              {(summary?.low_stock_items ?? []).map((ls) => (
                <div key={`${ls.kode_cabang}-${ls.kode_produk}`} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">{ls.nama_produk}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {ls.kode_cabang} • {ls.kode_produk}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${ls.qty_available <= 0
                        ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                      }`}
                  >
                    {ls.qty_available} pcs
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Operational Modules */}
        <div className="lg:col-span-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-2">
          <h2 className="font-bold text-slate-900 dark:text-white text-sm mb-2">Akses Cepat Operasional</h2>
          {[
            { to: '/pos', label: 'Layar Kasir Web POS', icon: ShoppingCart },
            { to: '/backoffice/produk', label: 'Master Produk & Foto', icon: Package },
            { to: '/backoffice/transaksi/retur', label: 'Retur Penjualan', icon: RotateCcw },
            { to: '/backoffice/transaksi/stok-opname', label: 'Stok Opname & Audit', icon: ClipboardCheck },
            { to: '/backoffice/penjualan-pameran', label: 'Daftar Penjualan', icon: ReceiptText },
            { to: '/backoffice/users', label: 'User, PIN & Role RBAC', icon: Users },
          ].map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.to}
                to={link.to}
                className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  {link.label}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}