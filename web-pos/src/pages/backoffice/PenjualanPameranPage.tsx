import { AppDateInput } from '../../components/ui/AppDateInput';
import { getAppTodayIso } from '../../lib/regional';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ban, BookOpen, FileText, Printer, Receipt } from 'lucide-react';
import { backofficeApi, type PenjualanPameranRow } from '../../lib/backofficeApi';
import { APIError, posApi } from '../../lib/api';
import { formatCurrency, formatDateTime } from '../../lib/format';
import { exportToExcel } from '../../lib/exportUtils';
import { printReceipt } from '../../lib/printBridge';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';
import { resolveDocumentLetterhead } from '../../lib/documentPrintStandard';
import { useExternalFilter } from '../../hooks/useExternalFilter';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { SupervisorPinModal } from '../../components/SupervisorPinModal';
import { FormTemplateMasterDetail } from '../../components/templates/FormTemplateMasterDetail';
import { ModuleGuideTabPane } from '../../components/common/ModuleGuideTabPane';
import { PrintDocumentViewer, type PrintableDocument } from '../../components/common/PrintDocumentViewer';
import { FormBalanceBadge } from '../../components/common/FormBalanceBadge';

const todayStr = () => getAppTodayIso();

/**
 * Porting frmPenjualanPameran.vb standardized on FormTemplateMasterDetail (README §7):
 * - Filter NullMeansAll (useExternalFilter) + Inline Column Filter Row
 * - Multi-SubTab Detail (Rincian Barang, Pembayaran & Keseimbangan, Panduan SOP)
 * - PrintDocumentViewer (A4 Portrait / A5 Landscape / A5 Rotated + Export PDF)
 * - Cetak ulang struk thermal + Void atomik dengan otorisasi PIN Supervisor
 */
export function PenjualanPameranPage() {
  const navigate = useNavigate();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const actorName = useAuthStore((s) => s.user?.user_name || '');
  const branding = useBrandingStore((s) => s.branding);

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const ext = useExternalFilter({
    startDate: todayStr(),
    endDate: todayStr(),
    status: '',
    extra: { kode_pameran: '' },
  });

  const [selectedTx, setSelectedTx] = useState<PenjualanPameranRow | null>(null);
  const [activeSubTab, setActiveSubTab] = useState('items');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [voidTarget, setVoidTarget] = useState<PenjualanPameranRow | null>(null);
  const [reprintPinTarget, setReprintPinTarget] = useState<PenjualanPameranRow | null>(null);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const kodePameran = ext.filter.extra.kode_pameran ?? '';

  const { data: pameranData } = useQuery({
    queryKey: ['bo-pameran'],
    queryFn: backofficeApi.listPameran,
  });

  const {
    data: masterData,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['bo-penjualan-pameran', ext.filter.startDate, ext.filter.endDate, kodePameran, ext.filter.status, ext.debouncedQuery],
    queryFn: () =>
      backofficeApi.listPenjualanPameran({
        tgl_awal: ext.filter.startDate,
        tgl_akhir: ext.filter.endDate,
        kode_pameran: kodePameran,
        status: ext.filter.status,
        q: ext.debouncedQuery,
        limit: 100,
      }),
  });

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ['bo-penjualan-detail', selectedTx?.kode_penjualan],
    queryFn: () => backofficeApi.getPenjualanDetails(selectedTx!.kode_penjualan),
    enabled: Boolean(selectedTx?.kode_penjualan),
  });

  const executeReprintThermal = async (row: PenjualanPameranRow, supervisorPin?: string) => {
    setFeedback(null);
    try {
      const rep = await posApi.reprintReceipt(row.kode_penjualan, {
        kodeCabang: row.kode_pameran ?? '',
        source: 'Backoffice',
        supervisorPin,
      });
      const res = await printReceipt(rep.receipt, { openDrawer: false });
      setFeedback({ type: 'ok', text: `Copy #${rep.reprint_count} ${row.kode_penjualan}: ${res.message}` });
    } catch (err) {
      if (err instanceof APIError && err.status === 403 && !supervisorPin) {
        setReprintPinTarget(row);
        return;
      }
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memuat data struk.' });
    }
  };

  const handleReprintThermal = async (row: PenjualanPameranRow) => {
    await executeReprintThermal(row);
  };

  const handleOpenDocumentPreview = () => {
    if (selectedTx && detailData?.items) {
      setPrintDocs([
        {
          id: selectedTx.kode_penjualan,
          templateKey: 'POS_SALES_INVOICE',
          title: 'FAKTUR PENJUALAN RESMI',
          subtitle: selectedTx.nama_pameran || 'SYSPro Point of Sales',
          docNumber: selectedTx.kode_penjualan,
          docDate: formatDateTime(selectedTx.waktu),
          statusBadge: selectedTx.status === 'C' ? 'VOID / BATAL' : 'LUNAS / SAH',
          pdfFileName: `${selectedTx.kode_penjualan}_FakturPenjualan`,
          qrCode: { value: selectedTx.kode_penjualan, label: selectedTx.kode_penjualan, caption: 'Faktur POS Resmi' },
          letterhead: resolveDocumentLetterhead(org, branding, { outletCode: selectedTx.kode_pameran }),
          meta: [
            { label: 'Pelanggan', value: selectedTx.cust_name || 'Umum' },
            { label: 'Event', value: selectedTx.nama_event || '-' },
            { label: 'Kasir', value: selectedTx.user_entry },
            { label: 'Pembayaran', value: selectedTx.kode_payment_name.toUpperCase() },
            { label: 'Status', value: selectedTx.status },
          ],
          columns: [
            { key: 'seq', label: '#', align: 'center' },
            { key: 'kode_produk', label: 'Kode' },
            { key: 'nama_produk', label: 'Nama Barang' },
            { key: 'jumlah', label: 'Qty', align: 'right' },
            { key: 'harga', label: 'Harga', align: 'right' },
            { key: 'diskon', label: 'Diskon', align: 'right' },
            { key: 'total', label: 'Total', align: 'right' },
          ],
          rows: detailData.items.map((it, i) => ({
            seq: it.seq || i + 1,
            kode_produk: it.kode_produk,
            nama_produk: it.nama_produk ?? it.kode_produk,
            jumlah: it.jumlah,
            harga: formatCurrency(it.harga),
            diskon: `${it.diskon_persen}%`,
            total: formatCurrency(it.total),
          })),
          totals: [
            { label: 'Subtotal', value: formatCurrency(selectedTx.total) },
            { label: 'Diskon', value: formatCurrency(selectedTx.diskon) },
            { label: 'Grand Total', value: formatCurrency(selectedTx.grand_total), bold: true },
            { label: 'Bayar', value: formatCurrency(selectedTx.uang) },
            { label: 'Kembalian', value: formatCurrency(selectedTx.kembalian) },
          ],
          signatures: [
            { role: 'Kasir / Penjual', subtitle: selectedTx.nama_pameran || 'Outlet', name: selectedTx.user_entry || undefined },
            { role: 'Pembeli / Pelanggan', subtitle: selectedTx.cust_name || 'Umum' },
            { role: 'Mengetahui', subtitle: 'Kepala Toko / SPV' },
          ],
          footerNote: 'Dicetak menggunakan PrintDocumentViewer standar SYSPro POS.',
        },
      ]);
      return;
    }

    const items = masterData?.items ?? [];
    if (items.length === 0) return;
    const docNo = `RPT-TRX-${ext.filter.startDate.replace(/-/g, '')}-${ext.filter.endDate.replace(/-/g, '')}`;
    setPrintDocs([
      {
        id: 'rekap-penjualan',
        title: 'REKAPITULASI TRANSAKSI PENJUALAN',
        subtitle: `Periode ${ext.filter.startDate} s/d ${ext.filter.endDate}`,
        docNumber: docNo,
        docDate: todayStr(),
        statusBadge: 'SALES RECAP',
        preferredPaper: 'A4_LANDSCAPE',
        pdfFileName: `${docNo}_RekapPenjualan`,
        qrCode: { value: docNo, label: docNo, caption: 'Audit Transaksi' },
        letterhead: resolveDocumentLetterhead(org, branding, { outletCode: ext.filter.extra.kode_pameran || undefined }),
        meta: [
          { label: 'Periode', value: `${ext.filter.startDate} s/d ${ext.filter.endDate}` },
          { label: 'Lokasi / Pameran', value: ext.filter.extra.kode_pameran || 'Semua Lokasi' },
          { label: 'Total Faktur', value: String(masterData?.total_count ?? items.length) },
          { label: 'Disiapkan Oleh', value: actorName || 'Admin Backoffice' },
        ],
        columns: [
          { key: 'kode', label: 'Faktur' },
          { key: 'waktu', label: 'Waktu' },
          { key: 'pameran', label: 'Pameran' },
          { key: 'cust', label: 'Pelanggan' },
          { key: 'status', label: 'Status', align: 'center' },
          { key: 'grand_total', label: 'Grand Total', align: 'right' },
        ],
        rows: items.map((r) => ({
          kode: r.kode_penjualan,
          waktu: formatDateTime(r.waktu),
          pameran: r.nama_pameran,
          cust: r.cust_name || 'Umum',
          status: r.status,
          grand_total: formatCurrency(r.grand_total),
        })),
        totals: [
          { label: 'Jumlah Faktur', value: String(masterData?.total_count ?? items.length) },
          { label: 'Total Diskon', value: formatCurrency(masterData?.sum_diskon ?? 0) },
          { label: 'Total Grand Total', value: formatCurrency(masterData?.sum_grand_total ?? 0), bold: true },
        ],
        signatures: [
          { role: 'Disiapkan Oleh', subtitle: 'Kasir / Admin', name: actorName || undefined },
          { role: 'Diperiksa Oleh', subtitle: 'SPV Operasional' },
          { role: 'Disetujui Oleh', subtitle: 'Finance / Manager' },
        ],
      },
    ]);
  };

  const executeVoid = async (row: PenjualanPameranRow, approvedBy?: string) => {
    const reason = window.prompt(`Alasan pembatalan (Void) faktur ${row.kode_penjualan}:`, 'Salah input kasir');
    if (!reason || !reason.trim()) return;
    setFeedback(null);
    try {
      await posApi.voidTransaction(row.kode_penjualan, {
        kode_cabang: row.kode_pameran ?? '',
        cancel_reason: reason.trim(),
        approved_by: approvedBy,
      });
      setFeedback({ type: 'ok', text: `Faktur ${row.kode_penjualan} berhasil di-VOID (status = 'C') dan stok dikembalikan.` });
      void refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membatalkan transaksi.' });
    }
  };

  const handleRequestVoid = (row: PenjualanPameranRow) => {
    if (row.status.toUpperCase() === 'C') return;
    if (hasPermission('can_cancel_transaction')) void executeVoid(row);
    else setVoidTarget(row);
  };

  const handleExportExcel = () => {
    const rows = masterData?.items ?? [];
    if (rows.length === 0) return;
    exportToExcel({
      title: 'Penjualan Pameran (frmPenjualanPameran)',
      subtitle: `Periode ${ext.filter.startDate} s/d ${ext.filter.endDate}`,
      fileName: `penjualan-pameran_${ext.filter.startDate}_${ext.filter.endDate}`,
      rows,
      columns: [
        { key: 'kode_penjualan', header: 'Nomor Transaksi' },
        { key: 'tanggal', header: 'Tanggal', accessor: (r) => r.tanggal.slice(0, 10) },
        { key: 'kode_pameran', header: 'Kode Toko', accessor: (r) => r.kode_pameran ?? '' },
        { key: 'nama_pameran', header: 'Nama Toko', accessor: (r) => r.nama_pameran ?? '' },
        { key: 'nama_event', header: 'Event', accessor: (r) => r.nama_event ?? '' },
        { key: 'cust_name', header: 'Pelanggan / Mitra', accessor: (r) => r.cust_name ?? 'Umum' },
        { key: 'status', header: 'Status' },
        { key: 'total', header: 'Total', isMoney: true, align: 'right' },
        { key: 'diskon', header: 'Diskon', isMoney: true, align: 'right' },
        { key: 'grand_total', header: 'Grand Total', isMoney: true, align: 'right' },
        { key: 'kode_payment_name', header: 'Pembayaran' },
        { key: 'user_entry', header: 'Kasir' },
      ],
    });
  };

  const masterColumns: DataGridColumn<PenjualanPameranRow>[] = [
    {
      key: 'kode_penjualan',
      header: 'Nomor Faktur',
      render: (r) => <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{r.kode_penjualan}</span>,
    },
    {
      key: 'waktu',
      header: 'Waktu',
      render: (r) => formatDateTime(r.waktu),
    },
    {
      key: 'nama_pameran',
      header: 'Toko / Pameran',
      render: (r) => (
        <div>
          <div className="font-medium text-slate-800 dark:text-slate-100">{r.nama_pameran}</div>
          <div className="text-[10px] font-mono text-slate-400">{r.kode_pameran ?? '-'}</div>
        </div>
      ),
    },
    {
      key: 'cust_name',
      header: 'Pelanggan',
      accessor: (r) => r.cust_name ?? 'Umum',
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      render: (r) => {
        const st = r.status.toUpperCase();
        const cls =
          st === 'N'
            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
            : st === 'H'
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300';
        return <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${cls}`}>{st === 'N' ? 'Normal' : st === 'H' ? 'Hold' : 'Void'}</span>;
      },
    },
    { key: 'kode_payment_name', header: 'Bayar', render: (r) => <span className="uppercase font-semibold">{r.kode_payment_name}</span> },
    { key: 'diskon', header: 'Diskon', isMoney: true, align: 'right' },
    { key: 'grand_total', header: 'Grand Total', isMoney: true, align: 'right' },
    { key: 'user_entry', header: 'Kasir' },
  ];

  return (
    <>
      <FormTemplateMasterDetail
        title="Penjualan Pameran (frmPenjualanPameran)"
        subtitle="Monitoring Master-Detail faktur pameran, cetak ulang struk thermal, PrintDocumentViewer (A4/A5), dan Void atomik."
        masterRows={masterData?.items ?? []}
        masterColumns={masterColumns}
        getMasterRowId={(r) => r.kode_penjualan}
        loading={isLoading}
        selectedMaster={selectedTx}
        onSelectMaster={setSelectedTx}
        onAdd={() => navigate('/pos')}
        onRefresh={() => void refetch()}
        onExport={handleExportExcel}
        onPrint={handleOpenDocumentPreview}
        sidebarStatus={selectedTx ? `STATUS ${selectedTx.status.toUpperCase()}` : 'PILIH FAKTUR'}
        sidebarActions={[
          {
            label: 'Cetak Struk Thermal',
            icon: <Printer className="h-3.5 w-3.5" />,
            tone: 'primary',
            disabled: !selectedTx,
            onClick: () => selectedTx && void handleReprintThermal(selectedTx),
          },
          {
            label: 'Preview / Export PDF',
            icon: <FileText className="h-3.5 w-3.5" />,
            onClick: handleOpenDocumentPreview,
          },
          {
            label: 'Void / Batalkan Faktur',
            icon: <Ban className="h-3.5 w-3.5" />,
            tone: 'danger',
            disabled: !selectedTx || selectedTx.status.toUpperCase() === 'C',
            onClick: () => selectedTx && handleRequestVoid(selectedTx),
          },
        ]}
        sidebarHistory={
          selectedTx
            ? [
              { label: 'No. Faktur', value: selectedTx.kode_penjualan },
              { label: 'Kasir', value: selectedTx.user_entry },
              { label: 'Pembayaran', value: selectedTx.kode_payment_name.toUpperCase() },
              { label: 'Grand Total', value: formatCurrency(selectedTx.grand_total) },
            ]
            : [{ label: 'Total Faktur', value: String(masterData?.total_count ?? 0) }]
        }
        headerFilterSlot={
          <div className="space-y-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Tanggal Awal</label>
                <AppDateInput
                  value={ext.filter.startDate}
                  onChange={(val) => ext.setField('startDate', val)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Tanggal Akhir</label>
                <AppDateInput
                  value={ext.filter.endDate}
                  onChange={(val) => ext.setField('endDate', val)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Toko / Pameran</label>
                <select
                  value={kodePameran}
                  onChange={(e) => ext.setExtra('kode_pameran', e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs min-w-[200px]"
                >
                  <option value="">Semua Pameran (NullMeansAll)</option>
                  {(pameranData?.items ?? []).map((p) => (
                    <option key={p.kode_pameran} value={p.kode_pameran}>
                      {p.kode_pameran} — {p.nama_pameran}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Status</label>
                <select
                  value={ext.filter.status}
                  onChange={(e) => ext.setField('status', e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                >
                  <option value="">Semua Status</option>
                  <option value="N">Normal (N)</option>
                  <option value="H">Hold (H)</option>
                  <option value="C">Void / Batal (C)</option>
                </select>
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${feedback.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
        }
        summarySlot={
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total Transaksi</div>
              <div className="text-lg font-extrabold tabular-nums">{masterData?.total_count ?? 0}</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Bruto</div>
              <div className="text-lg font-extrabold tabular-nums">{formatCurrency(masterData?.sum_total ?? 0)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total Diskon</div>
              <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatCurrency(masterData?.sum_diskon ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Grand Total</div>
              <div className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {formatCurrency(masterData?.sum_grand_total ?? 0)}
              </div>
            </div>
          </div>
        }
        subTabs={[
          { id: 'items', label: 'Rincian Barang', badge: detailData?.items.length ?? 0, icon: <Receipt className="h-3.5 w-3.5" /> },
          { id: 'payment', label: 'Pembayaran & Balance', icon: <FileText className="h-3.5 w-3.5" /> },
          { id: 'guide', label: 'Panduan SOP', icon: <BookOpen className="h-3.5 w-3.5" /> },
        ]}
        activeSubTab={activeSubTab}
        onChangeSubTab={setActiveSubTab}
        renderSubTabContent={(tabId) => {
          if (tabId === 'guide') {
            return (
              <ModuleGuideTabPane
                title="Penjualan Pameran"
                sopItems={[
                  { title: 'Filter NullMeansAll', description: 'Kosongkan pilihan Toko/Pameran untuk menampilkan seluruh pameran pada periode tanggal terpilih.' },
                  { title: 'Cetak Dokumen A4/A5', description: 'Pilih baris faktur lalu klik Cetak pada toolbar atau sidebar untuk membuka PrintDocumentViewer.' },
                  { title: 'Pembatalan (Void) Atomik', description: 'Void mengubah status faktur menjadi C (dikecualikan dari kuota karyawan) dan otomatis mengembalikan stok.' },
                ]}
              />
            );
          }

          if (tabId === 'payment') {
            if (!selectedTx) {
              return <div className="py-6 text-center text-xs text-slate-400">Pilih faktur di tabel master untuk melihat rincian pembayaran.</div>;
            }
            return (
              <div className="space-y-3 text-xs">
                <FormBalanceBadge
                  debit={selectedTx.uang - selectedTx.kembalian}
                  credit={selectedTx.grand_total}
                  labelDebit="Netto Diterima"
                  labelCredit="Grand Total Faktur"
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
                    <div className="text-slate-500">Metode Bayar</div>
                    <div className="font-bold uppercase mt-1">{selectedTx.kode_payment_name}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
                    <div className="text-slate-500">Uang Diterima</div>
                    <div className="font-bold tabular-nums mt-1">{formatCurrency(selectedTx.uang)}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
                    <div className="text-slate-500">Kembalian</div>
                    <div className="font-bold tabular-nums mt-1">{formatCurrency(selectedTx.kembalian)}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
                    <div className="text-slate-500">Grand Total</div>
                    <div className="font-bold text-indigo-600 dark:text-indigo-400 tabular-nums mt-1">
                      {formatCurrency(selectedTx.grand_total)}
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 pl-3 text-left w-10">#</th>
                    <th className="py-2 text-left">Kode Barang</th>
                    <th className="py-2 text-left">Nama Barang</th>
                    <th className="py-2 text-right">Jumlah</th>
                    <th className="py-2 text-right">Harga</th>
                    <th className="py-2 text-right">Diskon %</th>
                    <th className="py-2 text-right">Diskon Rp</th>
                    <th className="py-2 text-right">Harga Net</th>
                    <th className="py-2 pr-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {!selectedTx ? (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-slate-400">
                        Klik salah satu baris faktur di atas untuk melihat rincian barang.
                      </td>
                    </tr>
                  ) : detailLoading ? (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-slate-400">
                        Memuat detail barang...
                      </td>
                    </tr>
                  ) : (detailData?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-slate-400">
                        Tidak ada baris detail.
                      </td>
                    </tr>
                  ) : (
                    detailData?.items.map((item, idx) => (
                      <tr key={`${item.kode_produk}-${idx}`}>
                        <td className="py-2 pl-3 font-mono text-slate-400">{item.seq || idx + 1}</td>
                        <td className="py-2 font-mono">{item.kode_produk}</td>
                        <td className="py-2 font-medium">{item.nama_produk ?? item.kode_produk}</td>
                        <td className="py-2 text-right font-semibold">{item.jumlah}</td>
                        <td className="py-2 text-right">{formatCurrency(item.harga)}</td>
                        <td className="py-2 text-right text-emerald-600 dark:text-emerald-400">{item.diskon_persen}%</td>
                        <td className="py-2 text-right text-emerald-600 dark:text-emerald-400">{formatCurrency(item.diskon_angka)}</td>
                        <td className="py-2 text-right">{formatCurrency(item.harga_net)}</td>
                        <td className="py-2 pr-3 text-right font-bold">{formatCurrency(item.total)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          );
        }}
        helpSummary="Modul Penjualan Pameran memantau transaksi Master-Detail secara real-time dengan dukungan PrintDocumentViewer (A4/A5) dan Void atomik."
      />

      {reprintPinTarget && (
        <SupervisorPinModal
          title={`Otorisasi Cetak Ulang Copy - ${reprintPinTarget.kode_penjualan}`}
          requiredPermission="can_cancel_transaction"
          onClose={() => setReprintPinTarget(null)}
          onAuthorized={(_spvName, pinCode) => {
            const target = reprintPinTarget;
            setReprintPinTarget(null);
            void executeReprintThermal(target, pinCode);
          }}
        />
      )}

      {voidTarget && (
        <SupervisorPinModal
          title={`Otorisasi Void ${voidTarget.kode_penjualan}`}
          requiredPermission="can_cancel_transaction"
          onAuthorized={(spv) => {
            const target = voidTarget;
            setVoidTarget(null);
            void executeVoid(target, spv);
          }}
          onClose={() => setVoidTarget(null)}
        />
      )}

      <PrintDocumentViewer
        open={Boolean(printDocs)}
        documents={printDocs ?? []}
        onClose={() => setPrintDocs(null)}
      />
    </>
  );
}