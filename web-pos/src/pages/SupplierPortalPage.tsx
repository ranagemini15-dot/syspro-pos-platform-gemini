import { AppDateInput } from '../components/ui/AppDateInput';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Building2,
  ClipboardList,
  FileCheck2,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { backofficeApi, type SettlementFilterMode } from '../lib/backofficeApi';
import { useAuthStore } from '../store/authStore';
import { formatCurrency } from '../lib/format';
import { exportToExcel } from '../lib/exportUtils';
import { buildTablePrintableDoc } from '../lib/documentPrintStandard';
import { useDocumentPrintStudio } from '../hooks/useDocumentPrintStudio';
import { ExportButtons } from '../components/common/ExportButtons';
import { SupplierOrderWorkspace } from '../components/supplier/SupplierOrderWorkspace';
import { SupplierSettlementTab } from '../components/supplier/SupplierSettlementTab';

type PortalTab = 'overview' | 'stock' | 'sales' | 'orders' | 'settlements';

function defaultDateRange(): { start: string; end: string } {
  const now = new Date();
  const end = now.toISOString().slice(0, 10);
  const startD = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
  return { start: startD.toISOString().slice(0, 10), end };
}

function businessModelLabel(model?: string): string {
  switch ((model || '').toUpperCase()) {
    case 'CONSIGNMENT':
      return 'Konsinyasi';
    case 'HYBRID':
      return 'Hybrid (Beli Putus + Konsinyasi)';
    default:
      return 'Beli Putus (Outright)';
  }
}

export function SupplierPortalPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const initRange = useMemo(defaultDateRange, []);

  const [tab, setTab] = useState<PortalTab>('overview');
  const [startDate, setStartDate] = useState(initRange.start);
  const [endDate, setEndDate] = useState(initRange.end);
  const [stockSearch, setStockSearch] = useState('');
  const [stockStatus, setStockStatus] = useState('ALL');
  const [salesMode, setSalesMode] = useState<'sku' | 'detail'>('sku');
  const [settlementFilter, setSettlementFilter] = useState<SettlementFilterMode>('UNSETTLED');
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();

  const overviewQ = useQuery({
    queryKey: ['supplier-portal-overview', startDate, endDate],
    queryFn: () => backofficeApi.getSupplierPortalOverview({ start_date: startDate, end_date: endDate }),
  });

  const stockQ = useQuery({
    queryKey: ['supplier-portal-stock', stockSearch, stockStatus],
    queryFn: () => backofficeApi.listSupplierPortalStock({ search: stockSearch, status: stockStatus }),
  });

  const salesQ = useQuery({
    queryKey: ['supplier-portal-sales', startDate, endDate, salesMode, settlementFilter],
    queryFn: () =>
      backofficeApi.listSupplierPortalSales({
        start_date: startDate,
        end_date: endDate,
        mode: salesMode,
        settlement_filter: settlementFilter,
      }),
    enabled: tab === 'sales' || tab === 'overview',
  });

  const ordersQ = useQuery({
    queryKey: ['supplier-portal-orders'],
    queryFn: () => backofficeApi.listSupplierPortalOrders(),
    enabled: tab === 'orders' || tab === 'overview',
  });

  const overview = overviewQ.data;
  const profile = overview?.profile;
  const stockItems = stockQ.data?.items ?? [];
  const salesData = salesQ.data;
  const salesItems = salesData?.items ?? [];
  const posList = ordersQ.data?.purchase_orders ?? [];
  const grnList = ordersQ.data?.goods_receipts ?? [];

  const handleLogout = () => {
    logout();
    navigate('/supplier/login', { replace: true });
  };

  const handleRefreshAll = () => {
    void overviewQ.refetch();
    void stockQ.refetch();
    void salesQ.refetch();
    void ordersQ.refetch();
  };

  const buildStockExport = () => ({
    title: `Posisi Stok Supplier — ${profile?.nama_suplier || user?.supplier_code || ''}`,
    fileName: `stok-supplier-${profile?.kode_suplier || 'b2b'}`,
    rows: stockItems.map((r) => ({
      kode_produk: r.kode_produk,
      nama_produk: r.nama_produk,
      category: r.category || '-',
      qty_stock: r.qty_stock,
      hpp: r.hpp,
      stock_value_hpp: r.stock_value_hpp,
      qty_sold_30d: r.qty_sold_30d,
      doi_days: r.doi_days != null ? `${r.doi_days} hr` : '-',
      stock_status: r.stock_status,
      suggested_restock_qty: r.suggested_restock_qty,
    })),
    columns: [
      { key: 'kode_produk', header: 'SKU' },
      { key: 'nama_produk', header: 'Nama Produk' },
      { key: 'category', header: 'Kategori' },
      { key: 'qty_stock', header: 'Stok', isNumber: true, align: 'right' as const },
      { key: 'hpp', header: 'Harga Beli/HPP', isNumber: true, align: 'right' as const },
      { key: 'stock_value_hpp', header: 'Nilai Stok (HPP)', isNumber: true, align: 'right' as const },
      { key: 'qty_sold_30d', header: 'Terjual 30 Hr', isNumber: true, align: 'right' as const },
      { key: 'doi_days', header: 'DOI' },
      { key: 'stock_status', header: 'Status' },
      { key: 'suggested_restock_qty', header: 'Saran Restock', isNumber: true, align: 'right' as const },
    ],
  });

  const buildSalesExport = () => {
    const showRetail = Boolean(salesData?.show_retail_price);
    const baseCols =
      salesMode === 'detail'
        ? [
            { key: 'tanggal', header: 'Tanggal' },
            { key: 'invoice_no', header: 'No. Transaksi' },
            { key: 'outlet_name', header: 'Outlet' },
            { key: 'kode_produk', header: 'SKU' },
            { key: 'nama_produk', header: 'Nama Produk' },
          ]
        : [
            { key: 'kode_produk', header: 'SKU' },
            { key: 'nama_produk', header: 'Nama Produk' },
          ];

    const metricCols = [
      { key: 'qty_sold', header: 'Qty Terjual', isNumber: true, align: 'right' as const },
      { key: 'unit_hpp', header: 'HPP/Unit', isNumber: true, align: 'right' as const },
      { key: 'total_hpp', header: 'Total HPP', isNumber: true, align: 'right' as const },
      ...(showRetail
        ? [{ key: 'omzet_bersih', header: 'Omzet Retail Bersih', isNumber: true, align: 'right' as const }]
        : []),
    ];

    return {
      title: `Laporan Penjualan Supplier (${startDate} s/d ${endDate}) — ${profile?.nama_suplier || ''}`,
      fileName: `penjualan-supplier-${profile?.kode_suplier || 'b2b'}-${startDate}_${endDate}`,
      rows: salesItems as unknown as Record<string, unknown>[],
      columns: [...baseCols, ...metricCols],
    };
  };

  const criticalStockItems = useMemo(
    () => stockItems.filter((s) => s.stock_status === 'OUT_OF_STOCK' || s.stock_status === 'LOW_STOCK').slice(0, 6),
    [stockItems],
  );

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Portal Header */}
      <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-600 to-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-sm sm:text-base truncate">
                  {profile?.nama_suplier || 'B2B Supplier Portal'}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                  {businessModelLabel(profile?.business_model)}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Kode: <span className="font-mono font-bold">{profile?.kode_suplier || user?.supplier_code}</span> • Login:{' '}
                <b>{user?.user_name}</b> ({profile?.supplier_sub_role || user?.supplier_sub_role || 'OWNER'})
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefreshAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${overviewQ.isFetching ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Segarkan</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white px-3 py-1.5 text-xs font-bold transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {overviewQ.isError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
            Gagal memuat data Portal Supplier. Pastikan status Portal B2B Anda aktif atau hubungi Administrator.
          </div>
        )}

        {/* Filter Periode + Tabs Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1.5 text-xs shadow-2xs">
            {[
              { key: 'overview' as const, label: 'Ringkasan & VMI', icon: BarChart3 },
              { key: 'stock' as const, label: `Posisi Stok (${overview?.total_sku ?? stockItems.length})`, icon: Boxes },
              { key: 'sales' as const, label: 'Laporan Penjualan', icon: TrendingUp },
              {
                key: 'orders' as const,
                label: `PO, ASN & GRN (${(overview?.open_po_count ?? 0) + (overview?.posted_grn_count ?? 0)})`,
                icon: ClipboardList,
              },
              { key: 'settlements' as const, label: 'Closing & Pembayaran', icon: FileCheck2 },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-bold transition ${
                    tab === t.key
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5">
            <span className="font-semibold text-slate-500">Periode:</span>
            <AppDateInput
              value={startDate}
              onChange={(val) => setStartDate(val)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs font-mono"
            />
            <span className="text-slate-400">s/d</span>
            <AppDateInput
              value={endDate}
              onChange={(val) => setEndDate(val)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs font-mono"
            />
          </div>
        </div>

        {/* TAB 1: OVERVIEW & VMI ANALYTICS */}
        {tab === 'overview' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                <div className="text-slate-500 font-semibold">Total Stok Saat Ini ({overview?.total_sku ?? 0} SKU)</div>
                <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {(overview?.total_stock_qty ?? 0).toLocaleString('id-ID')} pcs
                </div>
                <div className="text-[11px] text-slate-500">
                  Nilai HPP: <b>{formatCurrency(overview?.total_stock_value_hpp ?? 0)}</b>
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                <div className="text-slate-500 font-semibold">Penjualan Periode Terpilih</div>
                <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {(overview?.qty_sold_period ?? 0).toLocaleString('id-ID')} pcs
                </div>
                <div className="text-[11px] text-slate-500">
                  Total HPP: <b>{formatCurrency(overview?.total_hpp_period ?? 0)}</b>
                  {profile?.portal_show_retail_price && (
                    <span className="block text-emerald-700 dark:text-emerald-400">
                      Omzet Retail: <b>{formatCurrency(overview?.omzet_bersih_period ?? 0)}</b>
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                <div className="text-slate-500 font-semibold">Sell-Through Rate (STR)</div>
                <div className="text-2xl font-black text-amber-600 dark:text-amber-400 tabular-nums">
                  {(overview?.sell_through_pct ?? 0).toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500">
                  GRN Masuk: <b>{(overview?.qty_grn_period ?? 0).toLocaleString('id-ID')} pcs</b> • PO Aktif:{' '}
                  <b>{overview?.open_po_count ?? 0}</b>
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                <div className="text-slate-500 font-semibold">Radar Kesehatan Stok (VMI)</div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold text-[11px]">
                    Habis: {overview?.out_of_stock_count ?? 0}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold text-[11px]">
                    Menipis: {overview?.low_stock_count ?? 0}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[11px]">
                    Dead Stock: {overview?.dead_stock_count ?? 0}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 pt-0.5">
                  Lead time: {profile?.lead_time_days ?? 7} hr • TOP: {profile?.payment_terms_days ?? 30} hr
                </div>
              </div>
            </div>

            {/* Actionable VMI Stockout Radar */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-extrabold text-sm flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Prioritas Restock (Stok Habis &amp; DOI Mendekati Lead Time)
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setStockStatus('LOW_STOCK');
                    setTab('stock');
                  }}
                  className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                >
                  Lihat Semua Stok →
                </button>
              </div>
              {criticalStockItems.length === 0 ? (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-4 text-emerald-800 dark:text-emerald-300 font-semibold">
                  Seluruh SKU Anda dalam posisi stok aman untuk periode lead time saat ini.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {criticalStockItems.map((it) => (
                    <div
                      key={it.kode_produk}
                      className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[11px] text-slate-600 dark:text-slate-300">
                          {it.kode_produk}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            it.stock_status === 'OUT_OF_STOCK'
                              ? 'bg-rose-600 text-white'
                              : 'bg-amber-500 text-slate-950'
                          }`}
                        >
                          {it.stock_status === 'OUT_OF_STOCK' ? 'HABIS' : `DOI ${it.doi_days ?? 0} hr`}
                        </span>
                      </div>
                      <div className="font-bold text-slate-900 dark:text-white truncate">{it.nama_produk}</div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between">
                        <span>Stok: <b>{it.qty_stock}</b> • 30hr: <b>{it.qty_sold_30d}</b></span>
                        <span className="text-indigo-700 dark:text-indigo-400 font-bold">
                          Saran: +{it.suggested_restock_qty} pcs
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: REAL-TIME STOCK POSITION */}
        {tab === 'stock' && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1 max-w-sm">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Cari SKU, barcode, atau nama produk..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5"
                  />
                </div>
                <select
                  value={stockStatus}
                  onChange={(e) => setStockStatus(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-semibold"
                >
                  <option value="ALL">Semua Status Stok</option>
                  <option value="OUT_OF_STOCK">Habis (0 pcs)</option>
                  <option value="LOW_STOCK">Menipis (DOI ≤ Lead Time)</option>
                  <option value="DEAD_STOCK">Dead Stock (0 penjualan 30 hr)</option>
                  <option value="HEALTHY">Sehat</option>
                </select>
              </div>
              <ExportButtons
                onExportExcel={() => exportToExcel(buildStockExport() as Parameters<typeof exportToExcel>[0])}
                onExportPdf={() => {
                  openPrintStudio(
                    buildTablePrintableDoc({
                      id: `sup-stock-${profile?.kode_suplier || 'b2b'}`,
                      title: 'LAPORAN POSISI STOK REAL-TIME SUPPLIER',
                      subtitle: `${profile?.nama_suplier || user?.supplier_code || ''} (${businessModelLabel(profile?.business_model)})`,
                      docNumber: `STK-${profile?.kode_suplier || 'SUP'}`,
                      statusBadge: stockStatus === 'ALL' ? 'REAL-TIME' : stockStatus,
                      pdfFileName: `Stok_Supplier_${profile?.kode_suplier || 'b2b'}`,
                      preferredPaper: 'A4_LANDSCAPE',
                      meta: [
                        { label: 'Kode Supplier', value: profile?.kode_suplier || user?.supplier_code || '—' },
                        { label: 'Nama Supplier', value: profile?.nama_suplier || '—' },
                        { label: 'Total SKU / Qty', value: `${stockItems.length} SKU · ${stockItems.reduce((a, r) => a + r.qty_stock, 0).toLocaleString('id-ID')} pcs` },
                      ],
                      columns: [
                        { key: 'kode_produk', label: 'SKU', width: '96px' },
                        { key: 'nama_produk', label: 'Nama Produk' },
                        { key: 'qty_stock', label: 'Stok', isNumber: true, width: '60px' },
                        { key: 'hpp', label: 'HPP / Unit', isMoney: true, width: '92px' },
                        { key: 'stock_value_hpp', label: 'Valuasi Stok', isMoney: true, width: '104px' },
                        { key: 'qty_sold_30d', label: 'Terjual 30 Hr', isNumber: true, width: '74px' },
                        { key: 'doi_days', label: 'DOI', align: 'right', width: '58px', accessor: (r) => (r.doi_days != null ? `${r.doi_days} hr` : '—') },
                        { key: 'stock_status', label: 'Status', align: 'center', width: '82px' },
                        { key: 'suggested_restock_qty', label: 'Saran Restock', isNumber: true, width: '78px' },
                      ],
                      rows: stockItems as unknown as Record<string, unknown>[],
                      totals: [
                        { label: 'Total Stok Tersedia', value: `${stockItems.reduce((a, r) => a + r.qty_stock, 0).toLocaleString('id-ID')} pcs` },
                        { label: 'Total Valuasi Stok (HPP)', value: formatCurrency(stockItems.reduce((a, r) => a + r.stock_value_hpp, 0)), bold: true },
                      ],
                    }),
                    { defaultPaper: 'A4_LANDSCAPE' },
                  );
                }}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                    <th className="py-2.5 px-2">SKU / Produk</th>
                    <th className="py-2.5 px-2">Sebaran Gudang</th>
                    <th className="py-2.5 px-2 text-right">Stok</th>
                    <th className="py-2.5 px-2 text-right">Nilai HPP</th>
                    <th className="py-2.5 px-2 text-right">Terjual 30 Hr</th>
                    <th className="py-2.5 px-2 text-right">DOI</th>
                    <th className="py-2.5 px-2 text-center">Status</th>
                    <th className="py-2.5 px-2 text-right">Saran Restock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {stockItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        Tidak ada produk ditemukan untuk filter ini.
                      </td>
                    </tr>
                  ) : (
                    stockItems.map((row) => (
                      <tr key={row.kode_produk} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-2">
                          <div className="font-bold text-slate-900 dark:text-white">{row.nama_produk}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {row.kode_produk}
                            {row.kode_barcode ? ` • ${row.kode_barcode}` : ''}
                            {row.category ? ` • ${row.category}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          {row.warehouses && row.warehouses.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {row.warehouses.map((w, idx) => (
                                <span
                                  key={idx}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold"
                                >
                                  {w.warehouse_name}: <b>{w.qty}</b>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-extrabold tabular-nums">
                          {row.qty_stock.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-slate-600 dark:text-slate-300">
                          {formatCurrency(row.stock_value_hpp)}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums font-semibold">
                          {row.qty_sold_30d.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-[11px]">
                          {row.doi_days != null ? `${row.doi_days} hr` : '∞'}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              row.stock_status === 'OUT_OF_STOCK'
                                ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                                : row.stock_status === 'LOW_STOCK'
                                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                  : row.stock_status === 'DEAD_STOCK'
                                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                    : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {row.stock_status === 'OUT_OF_STOCK'
                              ? 'Habis'
                              : row.stock_status === 'LOW_STOCK'
                                ? 'Menipis'
                                : row.stock_status === 'DEAD_STOCK'
                                  ? 'Dead Stock'
                                  : 'Sehat'}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                          {row.suggested_restock_qty > 0 ? `+${row.suggested_restock_qty}` : '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: SALES REPORT */}
        {tab === 'sales' && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setSalesMode('sku')}
                    className={`rounded-lg px-3 py-1.5 font-bold ${
                      salesMode === 'sku'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Rekap per SKU
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalesMode('detail')}
                    className={`rounded-lg px-3 py-1.5 font-bold ${
                      salesMode === 'detail'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Detail per Transaksi
                  </button>
                </div>

                <select
                  value={settlementFilter}
                  onChange={(e) => setSettlementFilter(e.target.value as SettlementFilterMode)}
                  className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-3 py-1.5 font-bold text-indigo-800 dark:text-indigo-200"
                >
                  <option value="UNSETTLED">Belum Di-Closing (Anti-Double)</option>
                  <option value="SETTLED">Sudah Di-Closing / Dibayar</option>
                  <option value="ALL">Semua Transaksi</option>
                </select>
              </div>
              <ExportButtons
                onExportExcel={() => exportToExcel(buildSalesExport() as Parameters<typeof exportToExcel>[0])}
                onExportPdf={() => {
                  const showRetail = Boolean(salesData?.show_retail_price);
                  const filterLabel =
                    settlementFilter === 'UNSETTLED'
                      ? 'BELUM DI-CLOSING (ANTI-DOUBLE)'
                      : settlementFilter === 'SETTLED'
                        ? 'SUDAH DI-CLOSING / DIBAYAR'
                        : 'SEMUA TRANSAKSI';
                  openPrintStudio(
                    buildTablePrintableDoc({
                      id: `sup-sales-${profile?.kode_suplier || 'b2b'}-${startDate}`,
                      title: 'LAPORAN PENJUALAN PRODUK SUPPLIER',
                      subtitle: `${profile?.nama_suplier || ''} · Periode ${startDate} s/d ${endDate}`,
                      docNumber: `SLS-${profile?.kode_suplier || 'SUP'}`,
                      statusBadge: filterLabel,
                      pdfFileName: `Penjualan_Supplier_${profile?.kode_suplier || 'b2b'}_${startDate}_${endDate}`,
                      preferredPaper: salesMode === 'detail' ? 'A4_LANDSCAPE' : 'A4_PORTRAIT',
                      callout:
                        (salesData?.already_settled_qty ?? 0) > 0 && settlementFilter === 'UNSETTLED'
                          ? {
                              tone: 'success',
                              title: 'Proteksi Anti-Double Reporting Aktif',
                              message: `${salesData?.already_settled_qty.toLocaleString('id-ID')} pcs (${formatCurrency(salesData?.already_settled_hpp ?? 0)}) pada periode ini sudah dikunci dalam Berita Acara Closing sebelumnya dan tidak dihitung ulang.`,
                            }
                          : undefined,
                      meta: [
                        { label: 'Supplier', value: `${profile?.kode_suplier || ''} — ${profile?.nama_suplier || ''}` },
                        { label: 'Periode', value: `${startDate} s/d ${endDate}` },
                        { label: 'Filter Closing', value: filterLabel },
                      ],
                      columns: [
                        ...(salesMode === 'detail'
                          ? [
                              { key: 'tanggal', label: 'Tanggal', width: '76px' },
                              { key: 'invoice_no', label: 'No. Faktur', width: '105px' },
                              { key: 'outlet_name', label: 'Outlet', width: '90px' },
                              { key: 'settlement_no', label: 'Closing', width: '88px', accessor: (r: Record<string, unknown>) => String(r.settlement_no || 'Belum Closing') },
                            ]
                          : []),
                        { key: 'kode_produk', label: 'SKU', width: '92px' },
                        { key: 'nama_produk', label: 'Nama Produk' },
                        { key: 'qty_sold', label: 'Qty', isNumber: true, width: '56px' },
                        { key: 'unit_hpp', label: 'HPP / Unit', isMoney: true, width: '88px' },
                        { key: 'total_hpp', label: 'Total HPP', isMoney: true, width: '98px' },
                        ...(showRetail ? [{ key: 'omzet_bersih', label: 'Omzet Retail', isMoney: true, width: '100px' }] : []),
                      ],
                      rows: salesItems as unknown as Record<string, unknown>[],
                      totals: [
                        { label: 'Total Kuantitas Terjual', value: `${(salesData?.total_qty ?? 0).toLocaleString('id-ID')} pcs` },
                        { label: 'Total Nilai Beli / Hak Supplier (HPP)', value: formatCurrency(salesData?.total_hpp ?? 0), bold: true },
                        ...(showRetail
                          ? [{ label: 'Total Omzet Retail Bersih', value: formatCurrency(salesData?.total_omzet_bersih ?? 0) }]
                          : []),
                      ],
                      signatures: [
                        { role: 'Dilaporkan Oleh', subtitle: 'Sistem POS / Admin' },
                        { role: 'Diverifikasi Supplier', subtitle: profile?.nama_suplier || 'Mitra Supplier' },
                      ],
                    }),
                  );
                }}
              />
            </div>

            {(salesData?.already_settled_qty ?? 0) > 0 && settlementFilter === 'UNSETTLED' && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-emerald-800 dark:text-emerald-300">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  Proteksi Anti-Double Reporting aktif: <b>{salesData?.already_settled_qty.toLocaleString('id-ID')} pcs</b>{' '}
                  ({formatCurrency(salesData?.already_settled_hpp ?? 0)}) pada periode ini sudah masuk Berita Acara Closing
                  dan otomatis tidak dihitung ganda.
                </span>
                <button
                  type="button"
                  onClick={() => setTab('settlements')}
                  className="font-extrabold underline whitespace-nowrap"
                >
                  Lihat Berita Acara Closing →
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Total Qty Terjual</div>
                <div className="text-lg font-black tabular-nums">
                  {(salesData?.total_qty ?? 0).toLocaleString('id-ID')} pcs
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Total Nilai Beli / HPP</div>
                <div className="text-lg font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {formatCurrency(salesData?.total_hpp ?? 0)}
                </div>
              </div>
              {salesData?.show_retail_price && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-emerald-700 dark:text-emerald-400">Total Omzet Retail Bersih</div>
                  <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {formatCurrency(salesData.total_omzet_bersih ?? 0)}
                  </div>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                    {salesMode === 'detail' && (
                      <>
                        <th className="py-2.5 px-2">Tanggal</th>
                        <th className="py-2.5 px-2">No. Faktur</th>
                        <th className="py-2.5 px-2">Outlet</th>
                        <th className="py-2.5 px-2">Status Closing</th>
                      </>
                    )}
                    <th className="py-2.5 px-2">SKU / Produk</th>
                    <th className="py-2.5 px-2 text-right">Qty</th>
                    <th className="py-2.5 px-2 text-right">HPP / Unit</th>
                    <th className="py-2.5 px-2 text-right">Total HPP</th>
                    {salesData?.show_retail_price && (
                      <th className="py-2.5 px-2 text-right">Omzet Retail Bersih</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {salesItems.length === 0 ? (
                    <tr>
                      <td colSpan={salesMode === 'detail' ? 8 : 5} className="py-10 text-center text-slate-400">
                        Belum ada transaksi penjualan pada periode {startDate} s/d {endDate}.
                      </td>
                    </tr>
                  ) : (
                    salesItems.map((r, idx) => (
                      <tr key={`${r.kode_produk}-${r.invoice_no || idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        {salesMode === 'detail' && (
                          <>
                            <td className="py-2.5 px-2 font-mono text-[11px] whitespace-nowrap">{r.tanggal}</td>
                            <td className="py-2.5 px-2 font-mono text-[11px]">{r.invoice_no}</td>
                            <td className="py-2.5 px-2 text-[11px]">{r.outlet_name}</td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              {r.settlement_no ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold font-mono">
                                  <Lock className="h-2.5 w-2.5" />
                                  {r.settlement_no} · {r.settlement_status}
                                </span>
                              ) : (
                                <span className="inline-flex rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold">
                                  Belum Closing
                                </span>
                              )}
                            </td>
                          </>
                        )}
                        <td className="py-2.5 px-2">
                          <div className="font-bold text-slate-900 dark:text-white">{r.nama_produk}</div>
                          <div className="font-mono text-[10px] text-slate-400">{r.kode_produk}</div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-extrabold tabular-nums">
                          {r.qty_sold.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums">{formatCurrency(r.unit_hpp)}</td>
                        <td className="py-2.5 px-2 text-right font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                          {formatCurrency(r.total_hpp)}
                        </td>
                        {salesData?.show_retail_price && (
                          <td className="py-2.5 px-2 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatCurrency(r.omzet_bersih ?? 0)}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: PAPERLESS PO ACKNOWLEDGE, e-SURAT JALAN (ASN QR) & GRN */}
        {tab === 'orders' && <SupplierOrderWorkspace posList={posList} grnList={grnList} />}

        {/* TAB 5: BERITA ACARA CLOSING & STATUS PEMBAYARAN */}
        {tab === 'settlements' && <SupplierSettlementTab />}

        <footer className="pt-2 flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Portal B2B Terisolasi — Data hanya menampilkan produk milik supplier Anda.
          </span>
          <span>SYSPro Paperless Supply Chain</span>
        </footer>
      </main>
      {PrintStudioPortal}
    </div>
  );
}
