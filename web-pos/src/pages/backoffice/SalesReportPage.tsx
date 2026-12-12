import { AppDateInput } from '../../components/ui/AppDateInput';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Award, BarChart3, Briefcase, Printer, ShieldAlert, Table2 } from 'lucide-react';
import { backofficeApi, type EventCommissionRow, type SalesDetailGridRow } from '../../lib/backofficeApi';
import { APIError, posApi } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';
import { useDocumentPrintStudio } from '../../hooks/useDocumentPrintStudio';
import {
  buildDeduksiPayrollPrintableDoc,
  buildPICCommissionPrintableDoc,
  buildSalesDetailGridPrintableDoc,
  buildSalesReportPrintableDoc,
} from '../../lib/qaPrintDocs';
import { resolveSessionRoleId } from '../../lib/roleAccess';
import { ExportButtons } from '../../components/common/ExportButtons';
import { FraudAlertsPanel } from '../../components/backoffice/FraudAlertsPanel';
import {
  localDateStr,
  monthStartStr,
  todayStr,
  type DrilldownState,
  type ReportTab,
} from '../../components/backoffice/reports/salesReportHelpers';
import { SalesProfitTab } from '../../components/backoffice/reports/SalesProfitTab';
import { SalesDetailGridTab } from '../../components/backoffice/reports/SalesDetailGridTab';
import { DeduksiReportTab } from '../../components/backoffice/reports/DeduksiReportTab';
import { EventCommissionsTab } from '../../components/backoffice/reports/EventCommissionsTab';
import { SalesReportDrilldownDrawer } from '../../components/backoffice/reports/SalesReportDrilldownDrawer';

export function SalesReportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, role, scopes } = useAuthStore();
  const branding = useBrandingStore((s) => s.branding);
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();
  const sessionRoleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const canViewFraud = sessionRoleId === 1 || sessionRoleId === 99;
  const actorName = user?.user_name || '';

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const [activeTab, setActiveTab] = useState<ReportTab>(() => {
    const paramTab = searchParams.get('tab');
    const paramView = searchParams.get('view');
    if (paramTab === 'fraud' && canViewFraud) return 'fraud';
    if (paramTab === 'detail' || paramView === 'detail') return 'detail';
    if (paramTab === 'deduksi' || paramTab === 'commissions') return paramTab;
    return 'sales';
  });
  const [tglAwal, setTglAwal] = useState(monthStartStr());
  const [tglAkhir, setTglAkhir] = useState(todayStr());
  const [kodePameran, setKodePameran] = useState('');
  const [detailSupplier, setDetailSupplier] = useState('');
  const [detailEvent, setDetailEvent] = useState('');
  const [detailPayment, setDetailPayment] = useState('');
  const [detailIncludeReturns, setDetailIncludeReturns] = useState(true);
  const [commFeedback, setCommFeedback] = useState<string | null>(null);
  const [deduksiFeedback, setDeduksiFeedback] = useState<string | null>(null);
  const [lockingDeduksi, setLockingDeduksi] = useState(false);
  const [onlyUnreportedDeduksi, setOnlyUnreportedDeduksi] = useState(true);
  const [onlyUnpaidComm, setOnlyUnpaidComm] = useState(true);
  const [commEventFilter, setCommEventFilter] = useState('');
  const [commSalesId, setCommSalesId] = useState<number>(0);
  const [commPicType, setCommPicType] = useState('');
  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);

  // Sync jika user berpindah dari widget Dashboard (/backoffice/reports?tab=fraud) atau Sidebar (/backoffice/reports?view=detail)
  useEffect(() => {
    const paramTab = searchParams.get('tab');
    const paramView = searchParams.get('view');
    if (paramTab === 'fraud' && canViewFraud) {
      setActiveTab('fraud');
    } else if (paramTab === 'detail' || paramView === 'detail') {
      setActiveTab('detail');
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

  const { data: pameranData } = useQuery({
    queryKey: ['bo-pameran'],
    queryFn: backofficeApi.listPameran,
  });

  const { data: report, isLoading } = useQuery({
    queryKey: ['bo-sales-report', tglAwal, tglAkhir, kodePameran],
    queryFn: () => backofficeApi.salesReport({ tgl_awal: tglAwal, tgl_akhir: tglAkhir, kode_pameran: kodePameran }),
    enabled: activeTab === 'sales',
  });

  const { data: detailGridData, isLoading: detailGridLoading } = useQuery({
    queryKey: [
      'bo-sales-detail-grid',
      tglAwal,
      tglAkhir,
      kodePameran,
      detailSupplier,
      detailEvent,
      detailPayment,
      detailIncludeReturns,
    ],
    queryFn: () =>
      backofficeApi.salesDetailGridReport({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        kode_pameran: kodePameran || undefined,
        kode_suplier: detailSupplier || undefined,
        kode_event: detailEvent || undefined,
        payment_method: detailPayment || undefined,
        include_returns: detailIncludeReturns,
      }),
    enabled: activeTab === 'detail',
  });

  const { data: deduksiData, isFetching: deduksiLoading, refetch: refetchDeduksi } = useQuery({
    queryKey: ['bo-deduksi-report', tglAwal, tglAkhir, onlyUnreportedDeduksi],
    queryFn: () =>
      backofficeApi.listDeduksiReport({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        only_unreported: onlyUnreportedDeduksi,
      }),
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
    queryKey: ['bo-event-commissions', tglAwal, tglAkhir, commEventFilter, commSalesId, commPicType, onlyUnpaidComm],
    queryFn: () =>
      backofficeApi.listEventCommissions({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        kode_event: commEventFilter || undefined,
        sales_id: commSalesId > 0 ? commSalesId : undefined,
        pic_type: commPicType || undefined,
        only_unpaid: onlyUnpaidComm,
      }),
    enabled: activeTab === 'commissions',
  });

  const handleSettleCommission = async (row: EventCommissionRow) => {
    try {
      await backofficeApi.settleEventCommission({
        event_id: row.event_id,
        sales_id: row.sales_id,
        commission_percentage: row.commission_percentage,
        commission_amount: row.commission_amount,
        is_paid: !row.is_paid,
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
      });
      setCommFeedback(
        !row.is_paid
          ? `Komisi ${row.kode_event} (${row.nama_pic}) berhasil dicairkan & dikunci permanen (anti-double payout).`
          : `Pencairan komisi terakhir ${row.kode_event} (${row.nama_pic}) dibatalkan (VOID).`,
      );
      void refetchComm();
    } catch (err) {
      setCommFeedback(err instanceof APIError ? err.message : 'Gagal memperbarui status komisi.');
    }
  };

  const handleLockDeduksiBatch = async () => {
    setLockingDeduksi(true);
    setDeduksiFeedback(null);
    try {
      const res = await backofficeApi.lockDeduksiPayrollBatch({ tgl_awal: tglAwal, tgl_akhir: tglAkhir });
      setDeduksiFeedback(
        `Batch HRD ${res.batch_no} terkunci (${res.locked_count} faktur · ${formatCurrency(res.total_amount)}) — anti potong gaji ganda aktif.`,
      );
      void refetchDeduksi();
    } catch (err) {
      setDeduksiFeedback(err instanceof APIError ? err.message : 'Gagal mengunci batch deduksi HRD.');
    } finally {
      setLockingDeduksi(false);
    }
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
            { label: 'Qty Hadiah & Non-Penjualan', value: (report.complimentary_qty ?? 0) + (report.goods_issue_qty ?? 0) },
            { label: 'Beban HPP Hadiah (INTERNAL)', value: formatCurrency(report.promo_gift_cost ?? 0) },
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
    if (activeTab === 'detail') {
      const rows = detailGridData?.items ?? [];
      return {
        title: 'LAPORAN PENJUALAN TOKO',
        subtitle: `Periode ${tglAwal} s/d ${tglAkhir}${kodePameran ? ` • Lokasi ${kodePameran}` : ''}${detailSupplier ? ` • Supplier ${detailSupplier}` : ''}`,
        fileName: `laporan-penjualan-toko_${tglAwal}_${tglAkhir}`,
        summaries: detailGridData
          ? [
              { label: 'Total Faktur', value: detailGridData.summary.sale_tx_count },
              { label: 'Total Qty Terjual', value: detailGridData.summary.total_sale_qty },
              { label: 'Total Bruto', value: formatCurrency(detailGridData.summary.total_gross) },
              { label: 'Total Diskon', value: formatCurrency(detailGridData.summary.total_discount) },
              { label: 'Total Net', value: formatCurrency(detailGridData.summary.total_net) },
            ]
          : [],
        rows,
        columns: [
          { key: 'nomor_transaksi', header: 'Nomor Transaksi', accessor: (r: SalesDetailGridRow) => (r.row_type === 'RETURN' ? '' : r.nomor_transaksi) },
          { key: 'tanggal_id', header: 'Tanggal' },
          { key: 'kode_event', header: 'Kode Event' },
          { key: 'nama_sales', header: 'Nama Sales' },
          { key: 'kategori_customer', header: 'Kategori Customer' },
          { key: 'nama_customer', header: 'Nama Customer' },
          { key: 'kode_barang', header: 'Kode Barang' },
          { key: 'nama_barang', header: 'Nama Barang' },
          { key: 'qty', header: 'Qty', isNumber: true, align: 'right' as const },
          { key: 'harga', header: 'Harga', isMoney: true, align: 'right' as const },
          { key: 'diskon_persen', header: 'Diskon %', isNumber: true, align: 'right' as const },
          { key: 'total', header: 'Total', isMoney: true, align: 'right' as const },
          { key: 'nama_suplier', header: 'Nama Suplier' },
          { key: 'payment_type', header: 'Payment Type' },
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
        {
          label: 'Omzet Sendiri (Non-Komisi)',
          value: formatCurrency(rows.reduce((s, r) => s + (r.own_supplier_omzet ?? 0), 0)),
        },
        {
          label: 'Omzet Lintas (Dasar Komisi)',
          value: formatCurrency(rows.reduce((s, r) => s + (r.commissionable_omzet ?? 0), 0)),
        },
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
        { key: 'origin_supplier_code', header: 'Asal Supplier', accessor: (r: EventCommissionRow) => r.origin_supplier_code || '-' },
        { key: 'kode_customer', header: 'Kode PIC' },
        { key: 'tx_count', header: 'Jumlah Trx', isNumber: true, align: 'right' as const },
        { key: 'total_omzet', header: 'Total Omzet', isMoney: true, align: 'right' as const },
        { key: 'own_supplier_omzet', header: 'Omzet Sendiri (Non-Komisi)', isMoney: true, align: 'right' as const },
        { key: 'commissionable_omzet', header: 'Omzet Lintas (Kena Komisi)', isMoney: true, align: 'right' as const },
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

  const openDetailGridPrint = (rowsToPrint: SalesDetailGridRow[]) => {
    const qaCtx = {
      org,
      branding,
      outletCode: kodePameran || undefined,
      actorName,
    };
    const pameranObj = pameranData?.items?.find((p) => p.kode_pameran === kodePameran);
    const filterParts = [
      detailSupplier ? `Supplier: ${detailSupplier}` : '',
      detailEvent ? `Event: ${detailEvent}` : '',
      detailPayment ? `Payment: ${detailPayment}` : '',
      !detailIncludeReturns ? 'Tanpa Retur' : '',
    ].filter(Boolean);
    openPrintStudio(
      buildSalesDetailGridPrintableDoc(
        rowsToPrint,
        {
          tglAwal,
          tglAkhir,
          lokasiLabel: pameranObj
            ? `${pameranObj.kode_pameran} — ${pameranObj.nama_pameran}`
            : kodePameran || 'Semua Lokasi / Outlet',
          filterLabel: filterParts.join(' · ') || 'Semua Supplier, Event & Payment',
        },
        qaCtx,
      ),
      { defaultPaper: 'A4_LANDSCAPE' },
    );
  };

  const handleOpenOfficialPrint = () => {
    const qaCtx = {
      org,
      branding,
      outletCode: kodePameran || undefined,
      actorName,
    };
    if (activeTab === 'detail' && (detailGridData?.items?.length ?? 0) > 0) {
      openDetailGridPrint(detailGridData!.items);
      return;
    }
    if (activeTab === 'sales' && report) {
      const pameranObj = pameranData?.items?.find((p) => p.kode_pameran === kodePameran);
      openPrintStudio(
        buildSalesReportPrintableDoc(
          report,
          {
            tglAwal,
            tglAkhir,
            lokasiLabel: pameranObj
              ? `${pameranObj.kode_pameran} — ${pameranObj.nama_pameran}`
              : kodePameran || 'Semua Lokasi / Outlet',
          },
          qaCtx,
        ),
        { defaultPaper: 'A4_PORTRAIT' },
      );
      return;
    }
    if (activeTab === 'deduksi' && (deduksiData?.items?.length ?? 0) > 0) {
      openPrintStudio(
        buildDeduksiPayrollPrintableDoc(deduksiData!.items, { tglAwal, tglAkhir }, qaCtx),
        { defaultPaper: 'A4_PORTRAIT' },
      );
      return;
    }
    if (activeTab === 'commissions' && (commData?.items?.length ?? 0) > 0) {
      const filterParts = [
        commEventFilter ? `Event: ${commEventFilter}` : '',
        commPicType ? `Tipe PIC: ${commPicType}` : '',
      ].filter(Boolean);
      openPrintStudio(
        buildPICCommissionPrintableDoc(
          commData!.items,
          { tglAwal, tglAkhir, filterSummary: filterParts.join(' · ') || 'Semua Event & PIC' },
          qaCtx,
        ),
        { defaultPaper: 'A4_LANDSCAPE' },
      );
    }
  };

  const exportRowCount =
    activeTab === 'sales'
      ? (report?.daily_trend?.length ?? 0)
      : activeTab === 'detail'
        ? (detailGridData?.items?.length ?? 0)
        : activeTab === 'deduksi'
          ? (deduksiData?.items?.length ?? 0)
          : activeTab === 'commissions'
            ? (commData?.items?.length ?? 0)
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
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportRowCount === 0}
              onClick={handleOpenOfficialPrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white px-3.5 py-2 text-xs font-bold shadow-xs transition cursor-pointer"
              title="Terbitkan Dokumen Resmi dengan Kop Surat Organisasi, QR Audit & Blok Tanda Tangan"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak Resmi (Kop + TTD)
            </button>
            <ExportButtons
              onExportExcel={handleExportExcel}
              onExportPdf={handleExportPdf}
              disabled={exportRowCount === 0}
              excelLabel="Export Excel (.xlsx)"
              pdfLabel="Export PDF"
            />
          </div>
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
          onClick={() => handleSelectTab('detail')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${activeTab === 'detail'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
        >
          <Table2 className="h-3.5 w-3.5" /> Laporan Penjualan Toko (Grid)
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
          <AppDateInput
            value={tglAwal}
            onChange={(val) => setTglAwal(val)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
          />
          <span className="text-xs text-slate-400">s/d</span>
          <AppDateInput
            value={tglAkhir}
            onChange={(val) => setTglAkhir(val)}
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
            setDrilldown({
              kind: 'invoice_direct',
              kodePenjualan,
              title,
              subtitle,
            })
          }
        />
      ) : activeTab === 'detail' ? (
        <SalesDetailGridTab
          tglAwal={tglAwal}
          tglAkhir={tglAkhir}
          kodePameran={kodePameran}
          supplierFilter={detailSupplier}
          eventFilter={detailEvent}
          paymentFilter={detailPayment}
          includeReturns={detailIncludeReturns}
          onChangeSupplierFilter={setDetailSupplier}
          onChangeEventFilter={setDetailEvent}
          onChangePaymentFilter={setDetailPayment}
          onChangeIncludeReturns={setDetailIncludeReturns}
          items={detailGridData?.items ?? []}
          isLoading={detailGridLoading}
          onOpenPrint={openDetailGridPrint}
          onOpenDrilldown={setDrilldown}
        />
      ) : activeTab === 'deduksi' ? (
        <DeduksiReportTab
          items={deduksiData?.items ?? []}
          isFetching={deduksiLoading}
          tglAwal={tglAwal}
          tglAkhir={tglAkhir}
          onlyUnreported={onlyUnreportedDeduksi}
          onChangeOnlyUnreported={setOnlyUnreportedDeduksi}
          onLockBatch={handleLockDeduksiBatch}
          lockingBatch={lockingDeduksi}
          lockFeedback={deduksiFeedback}
          onOpenDrilldown={setDrilldown}
        />
      ) : activeTab === 'commissions' ? (
        <EventCommissionsTab
          items={commData?.items ?? []}
          isFetching={commLoading}
          eventsOptions={commEventsOptions?.items ?? []}
          picsOptions={commPicsContext?.pics ?? []}
          tglAwal={tglAwal}
          tglAkhir={tglAkhir}
          commEventFilter={commEventFilter}
          commSalesId={commSalesId}
          commPicType={commPicType}
          onlyUnpaid={onlyUnpaidComm}
          commFeedback={commFeedback}
          onChangeEventFilter={setCommEventFilter}
          onChangeSalesId={setCommSalesId}
          onChangePicType={setCommPicType}
          onChangeOnlyUnpaid={setOnlyUnpaidComm}
          onSettleCommission={(r) => void handleSettleCommission(r)}
          onOpenDrilldown={setDrilldown}
        />
      ) : (
        <SalesProfitTab
          report={report}
          isLoading={isLoading}
          kodePameran={kodePameran}
          periodSubtitle={periodSubtitle}
          onOpenDrilldown={setDrilldown}
        />
      )}

      {drilldown && (
        <SalesReportDrilldownDrawer
          drilldown={drilldown}
          tglAwal={tglAwal}
          tglAkhir={tglAkhir}
          kodePameran={kodePameran}
          report={report}
          onClose={() => setDrilldown(null)}
        />
      )}
      {PrintStudioPortal}
    </div>
  );
}