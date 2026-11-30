import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Package,
  Percent,
  Receipt,
  Search,
  ShieldAlert,
  ShoppingBag,
  TrendingUp,
  X,
} from 'lucide-react';
import { backofficeApi, type EventCommissionRow } from '../../lib/backofficeApi';
import { APIError, posApi } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { useAuthStore } from '../../store/authStore';
import { resolveSessionRoleId } from '../../lib/roleAccess';
import { ExportButtons } from '../../components/common/ExportButtons';
import { ProductImage } from '../../components/common/ProductImage';
import { FraudAlertsPanel } from '../../components/backoffice/FraudAlertsPanel';

type TxRow = Awaited<ReturnType<typeof backofficeApi.listPenjualanPameran>>['items'][number];
type DetailRow = Awaited<ReturnType<typeof backofficeApi.getPenjualanDetails>>['items'][number];

type ReportTab = 'sales' | 'deduksi' | 'commissions' | 'fraud';

type DrilldownState =
  | { kind: 'grand_total'; title: string; subtitle: string }
  | { kind: 'gross_profit'; title: string; subtitle: string }
  | { kind: 'discount'; title: string; subtitle: string }
  | { kind: 'transactions'; title: string; subtitle: string }
  | { kind: 'avg_basket'; title: string; subtitle: string }
  | {
    kind: 'payment';
    title: string;
    subtitle: string;
    paymentMethod: string;
    expectedTotal: number;
    expectedCount: number;
  }
  | { kind: 'daily'; title: string; subtitle: string; tanggal: string }
  | {
    kind: 'event';
    title: string;
    subtitle: string;
    kodeEvent: string;
    namaPic: string;
    expectedOmzet: number;
  }
  | {
    kind: 'product';
    title: string;
    subtitle: string;
    kodeProduk: string;
    namaProduk: string;
    imageUrl?: string | null;
    totalQty: number;
    totalSales: number;
  }
  | { kind: 'invoice_direct'; title: string; subtitle: string; kodePenjualan: string };

const localDateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const todayStr = () => localDateStr(new Date());
const monthStartStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

function readStr(obj: unknown, key: string, fallback = ''): string {
  if (!obj || typeof obj !== 'object') return fallback;
  const val = (obj as Record<string, unknown>)[key];
  if (val === null || val === undefined) return fallback;
  return String(val);
}

function readNum(obj: unknown, key: string, fallback = 0): number {
  if (!obj || typeof obj !== 'object') return fallback;
  const val = (obj as Record<string, unknown>)[key];
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function matchesPaymentMethod(rowPaymentRaw: string, targetMethodRaw: string): boolean {
  const rowVal = rowPaymentRaw.trim().toLowerCase();
  const target = targetMethodRaw.trim().toLowerCase();
  if (!target) return true;
  if (rowVal === target || rowVal.includes(target) || target.includes(rowVal)) return true;

  const aliases: Record<string, string[]> = {
    cash: ['cash', 'tunai', 'kas'],
    qris: ['qris', 'qr'],
    transfer: ['transfer', 'bank', 'tf', 'va'],
    edc: ['edc', 'debit', 'kredit', 'credit', 'kartu', 'card'],
    debit: ['debit', 'edc', 'kartu'],
    deduksi: ['deduksi', 'potong gaji', 'payroll', 'karyawan'],
  };
  for (const group of Object.values(aliases)) {
    if (group.some((a) => target.includes(a)) && group.some((a) => rowVal.includes(a))) {
      return true;
    }
  }
  return false;
}

export function SalesReportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, role, scopes } = useAuthStore();
  const sessionRoleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const canViewFraud = sessionRoleId === 1 || sessionRoleId === 99;

  const [activeTab, setActiveTab] = useState<ReportTab>(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'fraud' && canViewFraud) return 'fraud';
    if (paramTab === 'deduksi' || paramTab === 'commissions') return paramTab;
    return 'sales';
  });
  const [tglAwal, setTglAwal] = useState(monthStartStr());
  const [tglAkhir, setTglAkhir] = useState(todayStr());
  const [kodePameran, setKodePameran] = useState('');
  const [commFeedback, setCommFeedback] = useState<string | null>(null);
  const [commEventFilter, setCommEventFilter] = useState('');
  const [commSalesId, setCommSalesId] = useState<number>(0);

  // Sync jika user berpindah dari widget Dashboard (/backoffice/reports?tab=fraud)
  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'fraud' && canViewFraud) {
      setActiveTab('fraud');
    } else if (paramTab === 'deduksi' || paramTab === 'commissions' || paramTab === 'sales') {
      setActiveTab(paramTab);
    }
  }, [searchParams, canViewFraud]);

  const handleSelectTab = (tab: ReportTab) => {
    setActiveTab(tab);
    if (searchParams.has('tab')) {
      const next = new URLSearchParams(searchParams);
      if (tab === 'sales') {
        next.delete('tab');
      } else {
        next.set('tab', tab);
      }
      setSearchParams(next, { replace: true });
    }
  };

  // Interactive Drilldown State (Level 1 Drawer + Level 2 Invoice Detail)
  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);
  const [drillSearch, setDrillSearch] = useState('');
  const [drillShowAllPaymentFallback, setDrillShowAllPaymentFallback] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<{
    kode_penjualan: string;
    subtitle?: string;
    row?: TxRow;
  } | null>(null);

  useEffect(() => {
    if (!drilldown) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedInvoice && drilldown.kind !== 'invoice_direct') {
          setSelectedInvoice(null);
        } else {
          setDrilldown(null);
          setSelectedInvoice(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drilldown, selectedInvoice]);

  const openDrilldown = (next: DrilldownState) => {
    setDrillSearch('');
    setDrillShowAllPaymentFallback(false);
    setDrilldown(next);
    if (next.kind === 'invoice_direct') {
      setSelectedInvoice({ kode_penjualan: next.kodePenjualan, subtitle: next.subtitle });
    } else {
      setSelectedInvoice(null);
    }
  };

  const closeDrilldown = () => {
    setDrilldown(null);
    setSelectedInvoice(null);
    setDrillSearch('');
  };

  const { data: pameranData } = useQuery({
    queryKey: ['bo-pameran'],
    queryFn: backofficeApi.listPameran,
  });

  const { data: report, isLoading } = useQuery({
    queryKey: ['bo-sales-report', tglAwal, tglAkhir, kodePameran],
    queryFn: () => backofficeApi.salesReport({ tgl_awal: tglAwal, tgl_akhir: tglAkhir, kode_pameran: kodePameran }),
    enabled: activeTab === 'sales',
  });

  const { data: deduksiData, isFetching: deduksiLoading } = useQuery({
    queryKey: ['bo-deduksi-report', tglAwal, tglAkhir],
    queryFn: () => backofficeApi.listDeduksiReport({ tgl_awal: tglAwal, tgl_akhir: tglAkhir }),
    enabled: activeTab === 'deduksi',
  });

  const { data: commEventsOptions } = useQuery({
    queryKey: ['bo-events-comm-filter'],
    queryFn: () => backofficeApi.listEvents(),
    enabled: activeTab === 'commissions',
    staleTime: 60_000,
  });

  const { data: commPicsContext } = useQuery({
    queryKey: ['bo-pics-comm-filter'],
    queryFn: posApi.getSalesContext,
    enabled: activeTab === 'commissions',
    staleTime: 60_000,
  });

  const { data: commData, isFetching: commLoading, refetch: refetchComm } = useQuery({
    queryKey: ['bo-event-commissions', tglAwal, tglAkhir, commEventFilter, commSalesId],
    queryFn: () =>
      backofficeApi.listEventCommissions({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        kode_event: commEventFilter || undefined,
        sales_id: commSalesId > 0 ? commSalesId : undefined,
      }),
    enabled: activeTab === 'commissions',
  });

  // Drilldown Level 1 Query: Fetch transactions when drawer is open (termasuk filter per kode_produk)
  const needsTxQuery = drilldown !== null && drilldown.kind !== 'invoice_direct';
  const drillStartDate = drilldown?.kind === 'daily' ? drilldown.tanggal : tglAwal;
  const drillEndDate = drilldown?.kind === 'daily' ? drilldown.tanggal : tglAkhir;
  const drillLokasi = drilldown?.kind === 'event' ? '' : kodePameran;
  const drillKodeProduk = drilldown?.kind === 'product' ? drilldown.kodeProduk : '';

  const { data: drillTxData, isFetching: drillTxLoading } = useQuery({
    queryKey: ['bo-report-drilldown-tx', drillStartDate, drillEndDate, drillLokasi, drillKodeProduk],
    queryFn: () =>
      backofficeApi.listPenjualanPameran({
        tgl_awal: drillStartDate,
        tgl_akhir: drillEndDate,
        kode_pameran: drillLokasi,
        kode_produk: drillKodeProduk || undefined,
        status: 'N',
        limit: 200,
        offset: 0,
      }),
    enabled: needsTxQuery,
    staleTime: 30_000,
  });

  // Drilldown Level 2 Query: Fetch line items for clicked invoice
  const { data: invoiceDetailData, isFetching: invoiceDetailLoading } = useQuery({
    queryKey: ['bo-report-drilldown-detail', selectedInvoice?.kode_penjualan],
    queryFn: () => backofficeApi.getPenjualanDetails(selectedInvoice!.kode_penjualan),
    enabled: Boolean(selectedInvoice?.kode_penjualan),
    staleTime: 60_000,
  });

  const handleSettleCommission = async (row: EventCommissionRow) => {
    try {
      await backofficeApi.settleEventCommission({
        event_id: row.event_id,
        sales_id: row.sales_id,
        commission_percentage: row.commission_percentage,
        commission_amount: row.commission_amount,
        is_paid: !row.is_paid,
      });
      setCommFeedback(`Status komisi ${row.kode_event} (${row.nama_pic}) diperbarui.`);
      void refetchComm();
    } catch (err) {
      setCommFeedback(err instanceof APIError ? err.message : 'Gagal memperbarui status komisi.');
    }
  };

  // Filtered & sorted transactions for Level 1 Drilldown
  const drillFilteredRows = useMemo(() => {
    const raw: TxRow[] = drillTxData?.items ?? [];
    if (!drilldown) return [];

    let list = [...raw];
    if (drilldown.kind === 'discount') {
      list = list.filter((r) => readNum(r, 'diskon') > 0);
      list.sort((a, b) => readNum(b, 'diskon') - readNum(a, 'diskon'));
    } else if (drilldown.kind === 'avg_basket') {
      list.sort((a, b) => readNum(b, 'grand_total') - readNum(a, 'grand_total'));
    } else if (drilldown.kind === 'payment' && !drillShowAllPaymentFallback) {
      list = list.filter((r) => matchesPaymentMethod(readStr(r, 'kode_payment_name'), drilldown.paymentMethod));
    } else if (drilldown.kind === 'event') {
      const targetCode = drilldown.kodeEvent.trim().toLowerCase();
      list = list.filter((r) => readStr(r, 'event_code').trim().toLowerCase() === targetCode);
    }

    const q = drillSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => {
      return (
        readStr(r, 'kode_penjualan').toLowerCase().includes(q) ||
        readStr(r, 'cust_name').toLowerCase().includes(q) ||
        readStr(r, 'cust_kode').toLowerCase().includes(q) ||
        readStr(r, 'user_entry').toLowerCase().includes(q) ||
        readStr(r, 'kode_payment_name').toLowerCase().includes(q) ||
        readStr(r, 'nama_event').toLowerCase().includes(q) ||
        readStr(r, 'promotion_name').toLowerCase().includes(q)
      );
    });
  }, [drillTxData?.items, drilldown, drillSearch, drillShowAllPaymentFallback]);

  // Cashier breakdown for 'transactions' drilldown
  const cashierSummary = useMemo(() => {
    if (drilldown?.kind !== 'transactions') return [];
    const map = new Map<string, { kasir: string; count: number; total: number }>();
    for (const r of drillFilteredRows) {
      const kasir = readStr(r, 'user_entry', 'Unknown') || 'Unknown';
      const cur = map.get(kasir) ?? { kasir, count: 0, total: 0 };
      cur.count += 1;
      cur.total += readNum(r, 'grand_total');
      map.set(kasir, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [drilldown?.kind, drillFilteredRows]);

  // Basket distribution stats for 'avg_basket' drilldown
  const basketStats = useMemo(() => {
    if (drilldown?.kind !== 'avg_basket' || drillFilteredRows.length === 0) return null;
    const totals = drillFilteredRows.map((r) => readNum(r, 'grand_total')).sort((a, b) => a - b);
    const sum = totals.reduce((s, v) => s + v, 0);
    const mid = Math.floor(totals.length / 2);
    const median = totals.length % 2 === 0 ? (totals[mid - 1] + totals[mid]) / 2 : totals[mid];
    return {
      min: totals[0],
      max: totals[totals.length - 1],
      avg: sum / totals.length,
      median,
    };
  }, [drilldown?.kind, drillFilteredRows]);

  const handleExportDrilldownExcel = () => {
    if (!drilldown || drillFilteredRows.length === 0) return;
    const productSuffix = drilldown.kind === 'product' ? `_${drilldown.kodeProduk}` : '';
    exportToExcel({
      title: drilldown.title,
      subtitle: drilldown.subtitle,
      fileName: `drilldown-${drilldown.kind}${productSuffix}_${drillStartDate}_${drillEndDate}`,
      summaries: [
        ...(drilldown.kind === 'product'
          ? [
            { label: 'Produk', value: `${drilldown.kodeProduk} - ${drilldown.namaProduk}` },
            { label: 'Qty Terjual', value: `${drilldown.totalQty} pcs` },
            { label: 'Omzet Produk', value: formatCurrency(drilldown.totalSales) },
          ]
          : []),
        { label: 'Jumlah Faktur', value: drillFilteredRows.length },
        {
          label: 'Total Diskon',
          value: formatCurrency(drillFilteredRows.reduce((s, r) => s + readNum(r, 'diskon'), 0)),
        },
        {
          label: 'Grand Total Faktur',
          value: formatCurrency(drillFilteredRows.reduce((s, r) => s + readNum(r, 'grand_total'), 0)),
        },
      ],
      rows: drillFilteredRows.map((r) => ({
        kode_penjualan: readStr(r, 'kode_penjualan'),
        tanggal: readStr(r, 'tanggal').slice(0, 10),
        lokasi: readStr(r, 'nama_pameran') || readStr(r, 'kode_pameran') || '-',
        pelanggan: readStr(r, 'cust_name') || 'Umum',
        metode: readStr(r, 'kode_payment_name') || '-',
        kasir: readStr(r, 'user_entry') || '-',
        total: readNum(r, 'total'),
        diskon: readNum(r, 'diskon'),
        grand_total: readNum(r, 'grand_total'),
      })),
      columns: [
        { key: 'kode_penjualan', header: 'No. Faktur' },
        { key: 'tanggal', header: 'Tanggal' },
        { key: 'lokasi', header: 'Lokasi' },
        { key: 'pelanggan', header: 'Pelanggan' },
        { key: 'metode', header: 'Pembayaran' },
        { key: 'kasir', header: 'Kasir' },
        { key: 'total', header: 'Gross', isMoney: true, align: 'right' },
        { key: 'diskon', header: 'Diskon', isMoney: true, align: 'right' },
        { key: 'grand_total', header: 'Grand Total', isMoney: true, align: 'right' },
      ],
    });
  };

  const buildCurrentExport = () => {
    if (activeTab === 'sales') {
      const rows = report?.daily_trend ?? [];
      return {
        title: 'Laporan Penjualan & Profit Harian',
        subtitle: `Periode ${tglAwal} s/d ${tglAkhir}${kodePameran ? ` • Lokasi ${kodePameran}` : ''}`,
        fileName: `laporan-penjualan_${tglAwal}_${tglAkhir}`,
        summaries: report
          ? [
            { label: 'Total Transaksi', value: report.transaction_count ?? 0 },
            { label: 'Total Gross', value: formatCurrency(report.total_gross ?? 0) },
            { label: 'Total Diskon', value: formatCurrency(report.total_discount ?? 0) },
            { label: 'Grand Total', value: formatCurrency(report.grand_total ?? 0) },
            { label: 'Laba Kotor', value: formatCurrency(report.gross_profit ?? 0) },
          ]
          : undefined,
        rows,
        columns: [
          { key: 'tanggal', header: 'Tanggal' },
          { key: 'tx_count', header: 'Jumlah Transaksi', isNumber: true, align: 'right' as const },
          { key: 'total_gross', header: 'Total Gross', isMoney: true, align: 'right' as const },
          { key: 'total_discount', header: 'Total Diskon', isMoney: true, align: 'right' as const },
          { key: 'grand_total', header: 'Grand Total', isMoney: true, align: 'right' as const },
        ],
      };
    }
    if (activeTab === 'deduksi') {
      const rows = deduksiData?.items ?? [];
      return {
        title: 'Rekap Potong Gaji HRD (Deduksi Karyawan)',
        subtitle: `Periode ${tglAwal} s/d ${tglAkhir}`,
        fileName: `rekap-potong-gaji-hrd_${tglAwal}_${tglAkhir}`,
        summaries: [
          { label: 'Jumlah Transaksi', value: rows.length },
          { label: 'Total Potong Gaji', value: formatCurrency(rows.reduce((s, r) => s + r.amount, 0)) },
        ],
        rows,
        columns: [
          { key: 'kode_penjualan', header: 'No Faktur' },
          { key: 'tanggal', header: 'Tanggal' },
          { key: 'kode_pameran', header: 'Lokasi' },
          { key: 'cust_kode', header: 'NIK / Kode' },
          { key: 'cust_name', header: 'Nama Karyawan' },
          { key: 'cust_phone', header: 'No HP' },
          { key: 'amount', header: 'Nominal Potong Gaji', isMoney: true, align: 'right' as const },
          { key: 'grand_total', header: 'Grand Total', isMoney: true, align: 'right' as const },
          { key: 'keterangan', header: 'Keterangan Payroll' },
          { key: 'user_entry', header: 'Kasir' },
        ],
      };
    }

    const rows = (commData?.items ?? []).map((r) => ({
      ...r,
      tanggal_event:
        r.event_start_date && r.event_end_date && r.event_start_date !== r.event_end_date
          ? `${r.event_start_date} s/d ${r.event_end_date}`
          : r.event_start_date || '-',
      sesi_jam_label: r.sesi_jam || 'All Day',
      pic_type_label: r.pic_type || 'KARYAWAN',
    }));
    const picSelected = (commPicsContext?.pics ?? []).find((p) => p.sales_id === commSalesId);
    return {
      title: 'Laporan Komisi PIC Event',
      subtitle: `Periode ${tglAwal} s/d ${tglAkhir}${commEventFilter ? ` • Event: ${commEventFilter}` : ''}${picSelected ? ` • PIC: ${picSelected.nama_pic}` : ''}`,
      fileName: `komisi-pic-event_${tglAwal}_${tglAkhir}`,
      summaries: [
        { label: 'Jumlah Event/PIC', value: rows.length },
        { label: 'Total Omzet', value: formatCurrency(rows.reduce((s, r) => s + r.total_omzet, 0)) },
        { label: 'Total Komisi', value: formatCurrency(rows.reduce((s, r) => s + r.commission_amount, 0)) },
        {
          label: 'Belum Dibayar',
          value: formatCurrency(rows.filter((r) => !r.is_paid).reduce((s, r) => s + r.commission_amount, 0)),
        },
      ],
      rows,
      columns: [
        { key: 'kode_event', header: 'Kode Event' },
        { key: 'nama_event', header: 'Nama Event' },
        { key: 'tanggal_event', header: 'Tanggal Event' },
        { key: 'sesi_jam_label', header: 'Jam Sesi' },
        { key: 'nama_pic', header: 'PIC Event' },
        { key: 'pic_type_label', header: 'Tipe PIC' },
        { key: 'kode_customer', header: 'Kode PIC' },
        { key: 'tx_count', header: 'Jumlah Trx', isNumber: true, align: 'right' as const },
        { key: 'total_omzet', header: 'Total Omzet', isMoney: true, align: 'right' as const },
        { key: 'commission_percentage', header: 'Komisi %', isNumber: true, align: 'right' as const },
        { key: 'commission_amount', header: 'Nominal Komisi', isMoney: true, align: 'right' as const },
        {
          key: 'is_paid',
          header: 'Status Bayar',
          accessor: (r: EventCommissionRow) => (r.is_paid ? `LUNAS (${r.paid_date || '-'})` : 'BELUM BAYAR'),
        },
      ],
    };
  };

  const handleExportExcel = () => {
    const cfg = buildCurrentExport();
    if (cfg.rows.length === 0) return;
    exportToExcel(cfg as Parameters<typeof exportToExcel>[0]);
  };

  const handleExportPdf = () => {
    const cfg = buildCurrentExport();
    if (cfg.rows.length === 0) return;
    exportToPDF(cfg as Parameters<typeof exportToPDF>[0]);
  };

  const maxDaily = useMemo(
    () => Math.max(1, ...(report?.daily_trend ?? []).map((d) => d.grand_total)),
    [report?.daily_trend],
  );
  const totalPaymentSum = useMemo(
    () => Math.max(1, (report?.payment_breakdown ?? []).reduce((s, p) => s + p.total_amount, 0)),
    [report?.payment_breakdown],
  );

  const exportRowCount =
    activeTab === 'sales'
      ? report?.daily_trend?.length ?? 0
      : activeTab === 'deduksi'
        ? deduksiData?.items?.length ?? 0
        : activeTab === 'commissions'
          ? commData?.items?.length ?? 0
          : 0;

  const periodSubtitle = `Periode ${tglAwal} s/d ${tglAkhir}${kodePameran ? ` • Lokasi ${kodePameran}` : ' • Semua Lokasi'}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Laporan Penjualan &amp; Profit</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Klik kartu KPI, metode pembayaran, tanggal harian, atau produk untuk melakukan drilldown rincian transaksi.
          </p>
        </div>
        {activeTab !== 'fraud' && (
          <ExportButtons
            onExportExcel={handleExportExcel}
            onExportPdf={handleExportPdf}
            disabled={exportRowCount === 0}
            excelLabel="Export Excel (.xlsx)"
            pdfLabel="Export PDF"
          />
        )}
      </div>

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => handleSelectTab('sales')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${activeTab === 'sales'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
        >
          <BarChart3 className="h-3.5 w-3.5" /> Penjualan &amp; Profit
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab('deduksi')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${activeTab === 'deduksi'
              ? 'bg-violet-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
        >
          <Briefcase className="h-3.5 w-3.5" /> Rekap Potong Gaji HRD (Deduksi)
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab('commissions')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${activeTab === 'commissions'
              ? 'bg-amber-500 text-slate-950 shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
        >
          <Award className="h-3.5 w-3.5" /> Komisi PIC Event
        </button>
        {canViewFraud && (
          <button
            type="button"
            onClick={() => handleSelectTab('fraud')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${activeTab === 'fraud'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/70'
              }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" /> Anti-Fraud &amp; Anomali
          </button>
        )}
      </div>

      {/* Filters + Mobile WFA Quick Date Presets */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-wrap items-center gap-2.5 shadow-sm">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-0.5 text-[11px] font-bold">
          {[
            { label: 'Hari Ini', start: todayStr(), end: todayStr() },
            {
              label: '7 Hari',
              start: (() => {
                const d = new Date();
                d.setDate(d.getDate() - 6);
                return localDateStr(d);
              })(),
              end: todayStr(),
            },
            { label: 'Bulan Ini', start: monthStartStr(), end: todayStr() },
          ].map((preset) => {
            const active = tglAwal === preset.start && tglAkhir === preset.end;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setTglAwal(preset.start);
                  setTglAkhir(preset.end);
                }}
                className={`px-2.5 py-1.5 rounded-lg transition ${active ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
                  }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="date"
            value={tglAwal}
            onChange={(e) => setTglAwal(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
          />
          <span className="text-xs text-slate-400">s/d</span>
          <input
            type="date"
            value={tglAkhir}
            onChange={(e) => setTglAkhir(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
          />
        </div>
        <select
          value={kodePameran}
          onChange={(e) => setKodePameran(e.target.value)}
          className="w-full sm:w-auto rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
        >
          <option value="">Semua Pameran / Toko (NullMeansAll)</option>
          {(pameranData?.items ?? []).map((p) => (
            <option key={p.kode_pameran} value={p.kode_pameran}>
              {p.kode_pameran} — {p.nama_pameran}
            </option>
          ))}
        </select>
      </div>

      {activeTab === 'fraud' && canViewFraud ? (
        <FraudAlertsPanel
          tglAwal={tglAwal}
          tglAkhir={tglAkhir}
          kodePameran={kodePameran}
          onInspectInvoice={(kodePenjualan, title, subtitle) =>
            openDrilldown({
              kind: 'invoice_direct',
              kodePenjualan,
              title,
              subtitle,
            })
          }
        />
      ) : activeTab === 'deduksi' ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-violet-50/70 dark:bg-violet-950/30 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-violet-900 dark:text-violet-200">
            <span>Rekap Potong Gaji Karyawan (Deduksi) — Klik baris untuk lihat item belanja</span>
            <span className="tabular-nums">
              Total Potongan: {formatCurrency((deduksiData?.items ?? []).reduce((s, r) => s + r.amount, 0))}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pl-4 text-left">No. Faktur</th>
                  <th className="py-2.5 text-left">Tanggal</th>
                  <th className="py-2.5 text-left">NIK / Karyawan</th>
                  <th className="py-2.5 text-left">Detail Periode &amp; Tenor</th>
                  <th className="py-2.5 pr-4 text-right">Nominal Deduksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {deduksiLoading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      Memuat data deduksi...
                    </td>
                  </tr>
                ) : (deduksiData?.items ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      Belum ada transaksi Deduksi pada periode ini.
                    </td>
                  </tr>
                ) : (
                  deduksiData?.items.map((r) => (
                    <tr
                      key={r.kode_penjualan}
                      onClick={() =>
                        openDrilldown({
                          kind: 'invoice_direct',
                          kodePenjualan: r.kode_penjualan,
                          title: `Detail Faktur Deduksi ${r.kode_penjualan}`,
                          subtitle: `${r.cust_name} (${r.cust_kode}) • ${r.tanggal} • Potongan ${formatCurrency(r.amount)}`,
                        })
                      }
                      className="cursor-pointer hover:bg-violet-50/60 dark:hover:bg-violet-950/30 transition group"
                    >
                      <td className="py-2.5 pl-4 font-mono font-bold text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                        <span>{r.kode_penjualan}</span>
                        <ChevronRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                      </td>
                      <td className="py-2.5 font-mono">{r.tanggal}</td>
                      <td className="py-2.5">
                        <div className="font-bold">{r.cust_name}</div>
                        <div className="text-[10px] font-mono text-slate-400">{r.cust_kode}</div>
                      </td>
                      <td className="py-2.5 text-slate-600 dark:text-slate-300">{r.keterangan || '-'}</td>
                      <td className="py-2.5 pr-4 text-right font-extrabold">{formatCurrency(r.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'commissions' ? (
        <div className="space-y-3">
          {/* Filter Khusus Tab Komisi: Per Event & Per PIC */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm flex flex-wrap items-center gap-2.5">
            <select
              value={commEventFilter}
              onChange={(e) => setCommEventFilter(e.target.value)}
              className="flex-1 min-w-[210px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold"
            >
              <option value="">Semua Event</option>
              {(commEventsOptions?.items ?? []).map((ev) => {
                const start = (ev.event_start_date ?? '').slice(0, 10);
                const sTime = (ev.event_start_time ?? '').slice(0, 5);
                const eTime = (ev.event_end_time ?? '').slice(0, 5);
                const slot = ev.is_all_day === false && sTime && eTime ? ` · ${sTime}–${eTime}` : '';
                return (
                  <option key={ev.event_id} value={ev.kode_event}>
                    {ev.kode_event} — {ev.nama_event}
                    {start ? ` (${start}${slot})` : ''}
                  </option>
                );
              })}
            </select>

            <select
              value={commSalesId}
              onChange={(e) => setCommSalesId(Number(e.target.value) || 0)}
              className="flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold"
            >
              <option value={0}>Semua PIC Event</option>
              {(commPicsContext?.pics ?? []).map((pic) => (
                <option key={pic.sales_id} value={pic.sales_id}>
                  {pic.nama_pic} ({pic.kode_customer})
                </option>
              ))}
            </select>

            {(commEventFilter !== '' || commSalesId > 0) && (
              <button
                type="button"
                onClick={() => {
                  setCommEventFilter('');
                  setCommSalesId(0);
                }}
                className="rounded-xl border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                Reset Filter
              </button>
            )}
          </div>

          {commFeedback && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {commFeedback}
            </div>
          )}

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-amber-50/70 dark:bg-amber-950/30 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
              <span>Perhitungan Komisi PIC Event — Klik baris event untuk drilldown daftar faktur</span>
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                <span>
                  Total Omzet: {formatCurrency((commData?.items ?? []).reduce((s, r) => s + r.total_omzet, 0))}
                </span>
                <span>
                  Total Komisi: {formatCurrency((commData?.items ?? []).reduce((s, r) => s + r.commission_amount, 0))}
                </span>
                <span className="text-rose-700 dark:text-rose-300">
                  Belum Bayar:{' '}
                  {formatCurrency(
                    (commData?.items ?? []).filter((r) => !r.is_paid).reduce((s, r) => s + r.commission_amount, 0),
                  )}
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-xs tabular-nums">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pl-4 text-left">Event</th>
                    <th className="py-2.5 text-left">Tanggal &amp; Jam Sesi</th>
                    <th className="py-2.5 text-left">PIC Event</th>
                    <th className="py-2.5 text-right">Trx</th>
                    <th className="py-2.5 text-right">Omzet Event</th>
                    <th className="py-2.5 text-right">Komisi %</th>
                    <th className="py-2.5 text-right">Nominal Komisi</th>
                    <th className="py-2.5 pr-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {commLoading ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Menghitung komisi PIC...
                      </td>
                    </tr>
                  ) : (commData?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Tidak ada data komisi event yang cocok dengan filter ini.
                      </td>
                    </tr>
                  ) : (
                    commData?.items.map((r) => {
                      const tglRange =
                        r.event_start_date && r.event_end_date && r.event_start_date !== r.event_end_date
                          ? `${r.event_start_date} s/d ${r.event_end_date}`
                          : r.event_start_date || '-';
                      const sesiLabel = r.sesi_jam || 'All Day';
                      const isTimedSlot = r.is_all_day === false && sesiLabel !== 'All Day';

                      return (
                        <tr
                          key={`${r.event_id}-${r.sales_id}`}
                          onClick={() =>
                            openDrilldown({
                              kind: 'event',
                              kodeEvent: r.kode_event,
                              namaPic: r.nama_pic,
                              expectedOmzet: r.total_omzet,
                              title: `Transaksi Event: ${r.nama_event}`,
                              subtitle: `Kode ${r.kode_event} • ${sesiLabel} • PIC: ${r.nama_pic} • ${tglAwal} s/d ${tglAkhir}`,
                            })
                          }
                          className="cursor-pointer hover:bg-amber-50/50 dark:hover:bg-amber-950/25 transition group"
                        >
                          <td className="py-2.5 pl-4">
                            <div className="font-bold flex items-center gap-1.5 flex-wrap">
                              <span>{r.nama_event}</span>
                              {r.is_active === false && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[9px] font-extrabold">
                                  {r.event_status || 'BATAL'}
                                </span>
                              )}
                              <ChevronRight className="h-3.5 w-3.5 text-amber-500 opacity-0 group-hover:opacity-100 transition" />
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">{r.kode_event}</div>
                          </td>
                          <td className="py-2.5 whitespace-nowrap">
                            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">{tglRange}</div>
                            <span
                              className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${isTimedSlot
                                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                            >
                              <Clock className="h-2.5 w-2.5" />
                              {sesiLabel}
                            </span>
                          </td>
                          <td className="py-2.5">
                            <div className="font-semibold flex items-center gap-1.5 flex-wrap">
                              <span>{r.nama_pic}</span>
                              {r.pic_type && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold">
                                  {r.pic_type}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">{r.kode_customer || '-'}</div>
                          </td>
                          <td className="py-2.5 text-right">{r.tx_count}</td>
                          <td className="py-2.5 text-right font-semibold">{formatCurrency(r.total_omzet)}</td>
                          <td className="py-2.5 text-right">{r.commission_percentage}%</td>
                          <td className="py-2.5 text-right font-extrabold text-indigo-700 dark:text-indigo-400">
                            {formatCurrency(r.commission_amount)}
                          </td>
                          <td className="py-2.5 pr-4 text-right" onClick={(e) => e.stopPropagation()}>
                            {r.sales_id > 0 ? (
                              <button
                                type="button"
                                onClick={() => void handleSettleCommission(r)}
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${r.is_paid
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 hover:bg-emerald-100'
                                  }`}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                {r.is_paid ? 'Lunas' : 'Tandai Lunas'}
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Interactive Summary KPI Cards (Click to Drilldown) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 tabular-nums">
            <button
              type="button"
              onClick={() =>
                openDrilldown({
                  kind: 'grand_total',
                  title: 'Rincian Penjualan (Grand Total)',
                  subtitle: periodSubtitle,
                })
              }
              className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 p-4 shadow-sm hover:shadow-md transition relative overflow-hidden"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>GRAND TOTAL</span>
                <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                {isLoading ? '...' : formatCurrency(report?.grand_total ?? 0)}
              </div>
              <div className="mt-1.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 opacity-80 group-hover:opacity-100">
                Klik lihat rincian faktur →
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                openDrilldown({
                  kind: 'gross_profit',
                  title: 'Analisis Laba Kotor & HPP (COGS)',
                  subtitle: periodSubtitle,
                })
              }
              className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 p-4 shadow-sm hover:shadow-md transition"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <TrendingUp className="h-3.5 w-3.5 text-indigo-500" /> LABA KOTOR
                </span>
                <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-indigo-700 dark:text-indigo-400 mt-1">
                {isLoading ? '...' : formatCurrency(report?.gross_profit ?? 0)}
              </div>
              <div className="mt-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center justify-between">
                <span>Margin {(report?.profit_margin_pct ?? 0).toFixed(1)}%</span>
                <span className="text-slate-400 group-hover:text-indigo-400">Breakdown →</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                openDrilldown({
                  kind: 'discount',
                  title: 'Rincian Faktur Berdiskon & Promo',
                  subtitle: periodSubtitle,
                })
              }
              className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 p-4 shadow-sm hover:shadow-md transition"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <Percent className="h-3.5 w-3.5 text-emerald-500" /> TOTAL DISKON
                </span>
                <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-emerald-500 group-hover:translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                {isLoading ? '...' : formatCurrency(report?.total_discount ?? 0)}
              </div>
              <div className="mt-1.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 opacity-80 group-hover:opacity-100">
                Klik lihat faktur diskon →
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                openDrilldown({
                  kind: 'transactions',
                  title: 'Daftar Transaksi & Rekap per Kasir',
                  subtitle: periodSubtitle,
                })
              }
              className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 p-4 shadow-sm hover:shadow-md transition"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <Receipt className="h-3.5 w-3.5 text-slate-500" /> JUMLAH TRANSAKSI
                </span>
                <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                {isLoading ? '...' : (report?.transaction_count ?? 0)}
              </div>
              <div className="mt-1.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 group-hover:text-indigo-500">
                Klik rekap per kasir →
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                openDrilldown({
                  kind: 'avg_basket',
                  title: 'Analisis Nilai Transaksi (Basket Size)',
                  subtitle: periodSubtitle,
                })
              }
              className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-500 p-4 shadow-sm hover:shadow-md transition"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <ShoppingBag className="h-3.5 w-3.5 text-sky-500" /> RATA-RATA / FAKTUR
                </span>
                <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-sky-500 group-hover:translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-sky-700 dark:text-sky-400 mt-1">
                {isLoading ? '...' : formatCurrency(report?.avg_basket_size ?? 0)}
              </div>
              <div className="mt-1.5 text-[10px] font-semibold text-sky-600 dark:text-sky-400 opacity-80 group-hover:opacity-100">
                Klik urutan faktur terbesar →
              </div>
            </button>
          </div>

          {/* Interactive Payment Breakdown Cards */}
          {(report?.payment_breakdown ?? []).length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <CreditCard className="h-3.5 w-3.5 text-indigo-500" />
                  Rekap per Metode Pembayaran
                </div>
                <span className="text-[11px] text-slate-400">Klik kartu untuk lihat daftar faktur</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
                {report?.payment_breakdown.map((pb) => {
                  const pct = Math.round((pb.total_amount / totalPaymentSum) * 100);
                  return (
                    <button
                      key={pb.payment_method}
                      type="button"
                      onClick={() =>
                        openDrilldown({
                          kind: 'payment',
                          paymentMethod: pb.payment_method,
                          expectedTotal: pb.total_amount,
                          expectedCount: pb.tx_count,
                          title: `Transaksi Pembayaran: ${pb.payment_method.toUpperCase()}`,
                          subtitle: `${periodSubtitle} • ${pb.tx_count} trx (${pct}%)`,
                        })
                      }
                      className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 p-3 transition"
                    >
                      <div className="flex justify-between items-center text-xs font-bold uppercase text-slate-700 dark:text-slate-200">
                        <span>{pb.payment_method}</span>
                        <span className="inline-flex items-center gap-0.5 text-indigo-600 dark:text-indigo-400">
                          {pct}%
                          <ChevronRight className="h-3.5 w-3.5 opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition" />
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-1">
                        {formatCurrency(pb.total_amount)}
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(4, pct)}%` }} />
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">{pb.tx_count} transaksi</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Interactive Daily Trend Table */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <BarChart3 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> Tren Penjualan Harian
                </span>
                <span className="text-[10px] font-medium text-slate-400">Klik tanggal untuk drilldown</span>
              </div>
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-slate-50/70 dark:bg-slate-800/40 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pl-4 text-left">Tanggal</th>
                    <th className="py-2 text-right">Trx</th>
                    <th className="py-2 text-right">Diskon</th>
                    <th className="py-2 pr-4 text-right">Grand Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(report?.daily_trend ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        Belum ada data pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    report?.daily_trend.map((d) => {
                      const barW = Math.max(4, Math.round((d.grand_total / maxDaily) * 100));
                      return (
                        <tr
                          key={d.tanggal}
                          onClick={() =>
                            openDrilldown({
                              kind: 'daily',
                              tanggal: d.tanggal,
                              title: `Penjualan Tanggal ${d.tanggal}`,
                              subtitle: `${d.tx_count} transaksi • Grand Total ${formatCurrency(d.grand_total)}${kodePameran ? ` • Lokasi ${kodePameran}` : ''}`,
                            })
                          }
                          className="cursor-pointer hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 transition group"
                        >
                          <td className="py-2 pl-4 font-mono">
                            <div className="flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-100">
                              <span>{d.tanggal}</span>
                              <ChevronRight className="h-3 w-3 text-indigo-500 opacity-0 group-hover:opacity-100 transition" />
                            </div>
                            <div className="mt-1 h-1.5 w-24 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div className="h-full rounded-full bg-indigo-500" style={{ width: `${barW}%` }} />
                            </div>
                          </td>
                          <td className="py-2 text-right">{d.tx_count}</td>
                          <td className="py-2 text-right text-emerald-700 dark:text-emerald-400">
                            {formatCurrency(d.total_discount)}
                          </td>
                          <td className="py-2 pr-4 text-right font-bold">{formatCurrency(d.grand_total)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Interactive Top Products Table */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                <span>Top 20 Produk Terlaris</span>
                <span className="text-[10px] font-medium text-slate-400">Klik produk untuk lihat faktur pembeli</span>
              </div>
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-slate-50/70 dark:bg-slate-800/40 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pl-4 text-left">Produk</th>
                    <th className="py-2 text-right">Qty Terjual</th>
                    <th className="py-2 pr-4 text-right">Total Penjualan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(report?.top_products ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-6 text-center text-slate-400">
                        Belum ada data penjualan produk.
                      </td>
                    </tr>
                  ) : (
                    report?.top_products.map((tp) => (
                      <tr
                        key={tp.kode_produk}
                        onClick={() =>
                          openDrilldown({
                            kind: 'product',
                            kodeProduk: tp.kode_produk,
                            namaProduk: tp.nama_produk,
                            imageUrl: tp.image_url,
                            totalQty: tp.total_qty,
                            totalSales: tp.total_sales,
                            title: `Faktur Pembeli: ${tp.nama_produk}`,
                            subtitle: `${tp.kode_produk} • ${periodSubtitle}`,
                          })
                        }
                        className="cursor-pointer hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 transition group"
                      >
                        <td className="py-2 pl-4">
                          <div className="flex items-center gap-2.5">
                            <ProductImage
                              src={tp.image_url}
                              alt={tp.nama_produk}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-white truncate flex items-center gap-1">
                                <span className="truncate">{tp.nama_produk}</span>
                                <ChevronRight className="h-3 w-3 text-indigo-500 opacity-0 group-hover:opacity-100 shrink-0 transition" />
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">{tp.kode_produk}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 text-right font-semibold">{tp.total_qty}</td>
                        <td className="py-2 pr-4 text-right font-bold">{formatCurrency(tp.total_sales)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Interactive 2-Level Drilldown Slide-Over Drawer */}
      {drilldown && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex justify-end"
          onClick={closeDrilldown}
        >
          <div
            className="w-full max-w-3xl bg-white dark:bg-slate-900 h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 bg-slate-900 text-white flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {selectedInvoice && drilldown.kind !== 'invoice_direct' && (
                    <button
                      type="button"
                      onClick={() => setSelectedInvoice(null)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[11px] font-bold text-indigo-300"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Kembali
                    </button>
                  )}
                  <h2 className="text-sm sm:text-base font-extrabold truncate">
                    {selectedInvoice ? `Detail Faktur: ${selectedInvoice.kode_penjualan}` : drilldown.title}
                  </h2>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                  {selectedInvoice?.subtitle || drilldown.subtitle}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!selectedInvoice && needsTxQuery && drillFilteredRows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportDrilldownExcel}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white"
                  >
                    <Download className="h-3.5 w-3.5" /> Excel
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeDrilldown}
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white"
                  aria-label="Tutup Drilldown"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* LEVEL 2: Invoice Line-Item Detail View */}
              {selectedInvoice ? (
                <div className="space-y-4">
                  {selectedInvoice.row && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
                        <div className="text-[10px] text-slate-400">Pelanggan</div>
                        <div className="font-bold text-slate-900 dark:text-white truncate mt-0.5">
                          {readStr(selectedInvoice.row, 'cust_name') || 'Umum'}
                        </div>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
                        <div className="text-[10px] text-slate-400">Pembayaran / Kasir</div>
                        <div className="font-bold text-slate-900 dark:text-white truncate mt-0.5 uppercase">
                          {readStr(selectedInvoice.row, 'kode_payment_name') || '-'} ·{' '}
                          {readStr(selectedInvoice.row, 'user_entry') || '-'}
                        </div>
                      </div>
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3">
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-400">Diskon</div>
                        <div className="font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                          {formatCurrency(readNum(selectedInvoice.row, 'diskon'))}
                        </div>
                      </div>
                      <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-3">
                        <div className="text-[10px] text-indigo-700 dark:text-indigo-300">Grand Total</div>
                        <div className="font-extrabold text-indigo-700 dark:text-indigo-300 mt-0.5">
                          {formatCurrency(readNum(selectedInvoice.row, 'grand_total'))}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                      <span>Rincian Produk pada Faktur</span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {invoiceDetailData?.items?.length ?? 0} item
                      </span>
                    </div>
                    {invoiceDetailLoading ? (
                      <div className="py-10 text-center text-slate-400">Memuat rincian item faktur...</div>
                    ) : (invoiceDetailData?.items ?? []).length === 0 ? (
                      <div className="py-10 text-center text-slate-400">Detail item faktur tidak ditemukan.</div>
                    ) : (
                      <table className="w-full text-xs tabular-nums">
                        <thead className="bg-slate-50/70 dark:bg-slate-800/40 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-2 pl-4 text-left">Produk</th>
                            <th className="py-2 text-right">Qty</th>
                            <th className="py-2 text-right">Harga</th>
                            <th className="py-2 text-right">Diskon</th>
                            <th className="py-2 pr-4 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(invoiceDetailData?.items ?? []).map((it: DetailRow, idx: number) => {
                            const itemCode = readStr(it, 'kode_produk');
                            const qty = readNum(it, 'jumlah');
                            const harga = readNum(it, 'harga');
                            const discPct = readNum(it, 'diskon_persen') || readNum(it, 'diskon');
                            const total = readNum(it, 'total', qty * harga);
                            const isTargetProduct =
                              drilldown.kind === 'product' &&
                              itemCode.trim().toLowerCase() === drilldown.kodeProduk.trim().toLowerCase();

                            return (
                              <tr
                                key={`${itemCode}-${idx}`}
                                className={
                                  isTargetProduct ? 'bg-indigo-50/80 dark:bg-indigo-950/45' : ''
                                }
                              >
                                <td className="py-2.5 pl-4">
                                  <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                    <span>{readStr(it, 'nama_produk') || itemCode}</span>
                                    {isTargetProduct && (
                                      <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-indigo-600 text-white">
                                        PRODUK TARGET
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-400">{itemCode}</div>
                                </td>
                                <td className="py-2.5 text-right font-bold">{qty}</td>
                                <td className="py-2.5 text-right">{formatCurrency(harga)}</td>
                                <td className="py-2.5 text-right text-emerald-600 dark:text-emerald-400">
                                  {discPct > 0 ? `${discPct}%` : '-'}
                                </td>
                                <td className="py-2.5 pr-4 text-right font-extrabold">{formatCurrency(total)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              ) : (
                /* LEVEL 1: Transaction-based Drilldowns (termasuk Produk Terlaris) */
                <div className="space-y-4">
                  {/* Product Performance Summary when drilling down from Top 20 Products */}
                  {drilldown.kind === 'product' && (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/25 p-4 flex items-center gap-4">
                        <ProductImage
                          src={drilldown.imageUrl}
                          alt={drilldown.namaProduk}
                          className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {drilldown.namaProduk}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5 flex items-center gap-1.5">
                            <Package className="h-3.5 w-3.5 text-indigo-500" />
                            <span>{drilldown.kodeProduk}</span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                          <div className="text-[10px] text-slate-400">Qty Terjual</div>
                          <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                            {drilldown.totalQty} pcs
                          </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                          <div className="text-[10px] text-slate-400">Total Omzet Produk</div>
                          <div className="text-sm font-extrabold text-indigo-700 dark:text-indigo-400 mt-0.5">
                            {formatCurrency(drilldown.totalSales)}
                          </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                          <div className="text-[10px] text-slate-400">Harga Efektif / pcs</div>
                          <div className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                            {formatCurrency(drilldown.totalQty > 0 ? drilldown.totalSales / drilldown.totalQty : 0)}
                          </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                          <div className="text-[10px] text-slate-400">Kontribusi Omzet</div>
                          <div className="text-sm font-extrabold text-sky-700 dark:text-sky-400 mt-0.5">
                            {report && report.grand_total > 0
                              ? `${((drilldown.totalSales / report.grand_total) * 100).toFixed(1)}%`
                              : '0%'}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Context-specific Analytical Header per Card */}
                  {drilldown.kind === 'gross_profit' && report && (
                    <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/25 p-4 space-y-3 tabular-nums">
                      <div className="font-bold text-indigo-900 dark:text-indigo-200">
                        Struktur Profitabilitas Periode
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                          <div className="text-[10px] text-slate-400">Penjualan Gross</div>
                          <div className="font-extrabold">{formatCurrency(report.total_gross ?? 0)}</div>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                          <div className="text-[10px] text-slate-400">Total Diskon</div>
                          <div className="font-extrabold text-emerald-600">
                            -{formatCurrency(report.total_discount ?? 0)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                          <div className="text-[10px] text-slate-400">Total HPP (COGS)</div>
                          <div className="font-extrabold text-rose-600">
                            -{formatCurrency(report.total_cogs ?? 0)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-indigo-600 text-white p-2.5">
                          <div className="text-[10px] text-indigo-200">
                            Laba Kotor ({(report.profit_margin_pct ?? 0).toFixed(1)}%)
                          </div>
                          <div className="font-extrabold">{formatCurrency(report.gross_profit ?? 0)}</div>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-semibold text-slate-500">
                          <span>HPP ({(100 - (report.profit_margin_pct ?? 0)).toFixed(1)}%)</span>
                          <span>Laba Kotor ({(report.profit_margin_pct ?? 0).toFixed(1)}%)</span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-rose-400/70 overflow-hidden flex justify-end">
                          <div
                            className="h-full bg-emerald-500"
                            style={{ width: `${Math.max(0, Math.min(100, report.profit_margin_pct ?? 0))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {drilldown.kind === 'avg_basket' && basketStats && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                      <div className="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 p-3">
                        <div className="text-[10px] text-sky-600 dark:text-sky-400">Rata-rata</div>
                        <div className="text-sm font-extrabold">{formatCurrency(basketStats.avg)}</div>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
                        <div className="text-[10px] text-slate-400">Median</div>
                        <div className="text-sm font-extrabold">{formatCurrency(basketStats.median)}</div>
                      </div>
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3">
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">Faktur Tertinggi</div>
                        <div className="text-sm font-extrabold">{formatCurrency(basketStats.max)}</div>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
                        <div className="text-[10px] text-slate-400">Faktur Terendah</div>
                        <div className="text-sm font-extrabold">{formatCurrency(basketStats.min)}</div>
                      </div>
                    </div>
                  )}

                  {drilldown.kind === 'transactions' && cashierSummary.length > 0 && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
                      <div className="font-bold text-slate-700 dark:text-slate-200">Rekap Produktivitas per Kasir</div>
                      <div className="flex flex-wrap gap-2">
                        {cashierSummary.map((c) => (
                          <button
                            key={c.kasir}
                            type="button"
                            onClick={() => setDrillSearch(drillSearch === c.kasir ? '' : c.kasir)}
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition tabular-nums ${drillSearch === c.kasir
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                              }`}
                          >
                            <span className="font-bold">{c.kasir}</span>: {c.count} trx · {formatCurrency(c.total)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Summary Strip & Search */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={drillSearch}
                        onChange={(e) => setDrillSearch(e.target.value)}
                        placeholder="Filter no. faktur, pelanggan, kasir, promo..."
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
                      <span className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                        {drillFilteredRows.length} Faktur
                      </span>
                      <span className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                        Total: {formatCurrency(drillFilteredRows.reduce((s, r) => s + readNum(r, 'grand_total'), 0))}
                      </span>
                    </div>
                  </div>

                  {drilldown.kind === 'payment' &&
                    !drillTxLoading &&
                    drillFilteredRows.length === 0 &&
                    (drillTxData?.items?.length ?? 0) > 0 && (
                      <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-center justify-between gap-2 text-amber-800 dark:text-amber-300">
                        <span>
                          Label metode pembayaran di header faktur berbeda dari <b>{drilldown.paymentMethod}</b> (mis.
                          split payment).
                        </span>
                        <button
                          type="button"
                          onClick={() => setDrillShowAllPaymentFallback(true)}
                          className="rounded-lg bg-amber-500 text-slate-950 px-2.5 py-1 font-bold shrink-0"
                        >
                          Tampilkan Semua
                        </button>
                      </div>
                    )}

                  {/* Invoice List Table */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs tabular-nums">
                        <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-2.5 pl-4 text-left">No. Faktur</th>
                            <th className="py-2.5 text-left">Pelanggan / Kasir</th>
                            <th className="py-2.5 text-left">Bayar</th>
                            <th className="py-2.5 text-right">Diskon</th>
                            <th className="py-2.5 pr-4 text-right">Grand Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {drillTxLoading ? (
                            <tr>
                              <td colSpan={5} className="py-10 text-center text-slate-400">
                                Memuat daftar transaksi...
                              </td>
                            </tr>
                          ) : drillFilteredRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-10 text-center text-slate-400">
                                Tidak ada transaksi yang cocok dengan filter ini.
                              </td>
                            </tr>
                          ) : (
                            drillFilteredRows.map((r) => {
                              const kode = readStr(r, 'kode_penjualan');
                              const tgl = readStr(r, 'tanggal').slice(0, 10);
                              const cust = readStr(r, 'cust_name') || 'Umum';
                              const kasir = readStr(r, 'user_entry') || '-';
                              const pay = readStr(r, 'kode_payment_name') || '-';
                              const promo = readStr(r, 'promotion_name');
                              const disc = readNum(r, 'diskon');
                              const gt = readNum(r, 'grand_total');
                              const gross = readNum(r, 'total');
                              const discPct = gross > 0 && disc > 0 ? Math.round((disc / gross) * 100) : 0;

                              return (
                                <tr
                                  key={kode}
                                  onClick={() =>
                                    setSelectedInvoice({
                                      kode_penjualan: kode,
                                      subtitle: `${tgl} • ${cust} • Kasir: ${kasir}`,
                                      row: r,
                                    })
                                  }
                                  className="cursor-pointer hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 transition group"
                                >
                                  <td className="py-2.5 pl-4">
                                    <div className="font-mono font-bold text-indigo-700 dark:text-indigo-400 flex items-center gap-1">
                                      <span>{kode}</span>
                                      <ChevronRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                                    </div>
                                    <div className="text-[10px] text-slate-400 flex items-center gap-1">
                                      <Calendar className="h-2.5 w-2.5" /> {tgl}
                                    </div>
                                  </td>
                                  <td className="py-2.5">
                                    <div className="font-semibold text-slate-900 dark:text-white">{cust}</div>
                                    <div className="text-[10px] text-slate-400">
                                      Kasir: {kasir}
                                      {promo && promo !== '-' ? ` · ${promo}` : ''}
                                    </div>
                                  </td>
                                  <td className="py-2.5 uppercase font-semibold text-slate-600 dark:text-slate-300">
                                    {pay}
                                  </td>
                                  <td className="py-2.5 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                                    {disc > 0 ? (
                                      <>
                                        -{formatCurrency(disc)}
                                        {discPct > 0 && <div className="text-[9px] opacity-80">({discPct}%)</div>}
                                      </>
                                    ) : (
                                      <span className="text-slate-400">-</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 pr-4 text-right font-extrabold text-slate-900 dark:text-white">
                                    {formatCurrency(gt)}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {(drillTxData?.total_count ?? 0) > 200 && (
                    <div className="text-[11px] text-slate-400 text-center">
                      Menampilkan 200 transaksi terbaru dari total {drillTxData?.total_count} transaksi pada periode
                      ini. Persempit rentang tanggal untuk melihat detail lebih spesifik.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}