import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { backofficeApi, type SalesDetailGridRow } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import {
  CrudButton,
  DataGridTable,
  FilterToolbar,
  StatCard,
  StatCardGrid,
  StatusBadge,
  useDataGrid,
  type DataGridColumn,
} from '../../ui';
import type { DrilldownState } from './salesReportHelpers';

interface SalesDetailGridTabProps {
  tglAwal: string;
  tglAkhir: string;
  kodePameran: string;
  supplierFilter: string;
  eventFilter: string;
  paymentFilter: string;
  includeReturns: boolean;
  onChangeSupplierFilter: (val: string) => void;
  onChangeEventFilter: (val: string) => void;
  onChangePaymentFilter: (val: string) => void;
  onChangeIncludeReturns: (val: boolean) => void;
  items: SalesDetailGridRow[];
  isLoading: boolean;
  onOpenPrint: (filteredRows: SalesDetailGridRow[]) => void;
  onOpenDrilldown: (next: DrilldownState) => void;
}

function fmtExcelNumber(n: number): string {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

const PAYMENT_OPTIONS = [
  { value: '', label: 'Semua Payment Type' },
  { value: 'cash', label: 'Cash Payment' },
  { value: 'qris', label: 'QRIS' },
  { value: 'transfer', label: 'Bank Transfer' },
  { value: 'debit', label: 'Debit Card' },
  { value: 'credit', label: 'Credit Card' },
  { value: 'deduksi', label: 'Deduksi' },
  { value: 'retur', label: 'Retur / Sponsor' },
];

export function SalesDetailGridTab({
  tglAwal,
  tglAkhir,
  supplierFilter,
  eventFilter,
  paymentFilter,
  includeReturns,
  onChangeSupplierFilter,
  onChangeEventFilter,
  onChangePaymentFilter,
  onChangeIncludeReturns,
  items,
  isLoading,
  onOpenPrint,
  onOpenDrilldown,
}: SalesDetailGridTabProps) {
  const { data: supRes } = useQuery({
    queryKey: ['bo-suppliers-sales-detail-grid'],
    queryFn: backofficeApi.listSuppliers,
    staleTime: 120_000,
  });

  const { data: evRes } = useQuery({
    queryKey: ['bo-events-sales-detail-grid'],
    queryFn: () => backofficeApi.listEvents(),
    staleTime: 120_000,
  });

  const columns = useMemo<DataGridColumn<SalesDetailGridRow>[]>(
    () => [
      {
        key: 'nomor_transaksi',
        header: 'Nomor Transaksi',
        sortable: true,
        filterable: true,
        minWidth: 130,
        accessor: (r) => (r.row_type === 'RETURN' ? '' : r.nomor_transaksi),
        exportAccessor: (r) => (r.row_type === 'RETURN' ? '' : r.nomor_transaksi),
        render: (r) =>
          r.row_type === 'RETURN' ? (
            <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400" title={`Dokumen Retur: ${r.nomor_transaksi}`}>
              {r.nomor_transaksi || '—'}
            </span>
          ) : (
            <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300 text-[11px]">
              {r.nomor_transaksi}
            </span>
          ),
      },
      {
        key: 'tanggal',
        header: 'Tanggal',
        sortable: true,
        filterable: true,
        minWidth: 88,
        accessor: (r) => r.tanggal_id || r.tanggal,
        exportAccessor: (r) => r.tanggal_id || r.tanggal,
        render: (r) => <span className="font-mono text-[11px] whitespace-nowrap">{r.tanggal_id || r.tanggal}</span>,
      },
      {
        key: 'kode_event',
        header: 'Kode Event',
        sortable: true,
        filterable: true,
        minWidth: 120,
        accessor: (r) => r.kode_event || '',
        exportAccessor: (r) => r.kode_event || '',
        render: (r) => (
          <span className="block max-w-[150px] truncate text-[11px]" title={r.kode_event}>
            {r.kode_event || ''}
          </span>
        ),
      },
      {
        key: 'nama_sales',
        header: 'Nama Sales',
        sortable: true,
        filterable: true,
        minWidth: 110,
        accessor: (r) => r.nama_sales || '',
        exportAccessor: (r) => r.nama_sales || '',
        render: (r) => (
          <span className="block max-w-[135px] truncate text-[11px]" title={r.nama_sales}>
            {r.nama_sales || ''}
          </span>
        ),
      },
      {
        key: 'kategori_customer',
        header: 'Kategori Customer',
        sortable: true,
        filterable: true,
        minWidth: 92,
        accessor: (r) => r.kategori_customer || '',
        exportAccessor: (r) => r.kategori_customer || '',
        render: (r) =>
          r.kategori_customer ? (
            <StatusBadge
              tone={
                r.kategori_customer === 'Pegawai'
                  ? 'violet'
                  : r.kategori_customer === 'Institusi'
                    ? 'sky'
                    : r.kategori_customer === 'Member'
                      ? 'emerald'
                      : 'neutral'
              }
              label={r.kategori_customer}
            />
          ) : null,
      },
      {
        key: 'nama_customer',
        header: 'Nama Customer',
        sortable: true,
        filterable: true,
        minWidth: 115,
        accessor: (r) => r.nama_customer || '',
        exportAccessor: (r) => r.nama_customer || '',
        render: (r) => (
          <span className="block max-w-[145px] truncate text-[11px]" title={r.nama_customer}>
            {r.nama_customer || ''}
          </span>
        ),
      },
      {
        key: 'kode_barang',
        header: 'Kode Barang',
        sortable: true,
        filterable: true,
        minWidth: 100,
        accessor: (r) => r.kode_barang,
        exportAccessor: (r) => r.kode_barang,
        render: (r) => <span className="font-mono font-semibold text-[11px]">{r.kode_barang}</span>,
      },
      {
        key: 'nama_barang',
        header: 'Nama Barang',
        sortable: true,
        filterable: true,
        minWidth: 210,
        accessor: (r) => r.nama_barang,
        exportAccessor: (r) => r.nama_barang,
        render: (r) => (
          <span className="block max-w-[260px] truncate font-medium text-slate-800 dark:text-slate-100 text-[11px]" title={r.nama_barang}>
            {r.nama_barang}
          </span>
        ),
      },
      {
        key: 'qty',
        header: 'Qty',
        align: 'right',
        sortable: true,
        minWidth: 52,
        accessor: (r) => r.qty,
        exportAccessor: (r) => r.qty,
        render: (r) => <span className="font-bold tabular-nums">{r.qty}</span>,
      },
      {
        key: 'harga',
        header: 'Harga',
        align: 'right',
        sortable: true,
        minWidth: 92,
        accessor: (r) => r.harga,
        exportAccessor: (r) => (r.row_type === 'RETURN' && r.harga === 0 ? '' : r.harga),
        render: (r) => (
          <span className="tabular-nums text-slate-700 dark:text-slate-200">
            {r.row_type === 'RETURN' && r.harga === 0 ? '' : fmtExcelNumber(r.harga)}
          </span>
        ),
      },
      {
        key: 'diskon_persen',
        header: 'Diskon %',
        align: 'right',
        sortable: true,
        minWidth: 66,
        accessor: (r) => r.diskon_persen,
        exportAccessor: (r) => (r.row_type === 'RETURN' && r.harga === 0 ? '' : r.diskon_persen),
        render: (r) => (
          <span className={`tabular-nums ${r.diskon_persen > 0 ? 'font-bold text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
            {r.row_type === 'RETURN' && r.harga === 0 ? '' : r.diskon_persen}
          </span>
        ),
      },
      {
        key: 'total',
        header: 'Total',
        align: 'right',
        sortable: true,
        minWidth: 102,
        accessor: (r) => r.total,
        exportAccessor: (r) => (r.row_type === 'RETURN' && r.total === 0 ? '' : r.total),
        render: (r) => (
          <span className="font-extrabold tabular-nums text-slate-900 dark:text-white">
            {r.row_type === 'RETURN' && r.total === 0 ? '' : fmtExcelNumber(r.total)}
          </span>
        ),
      },
      {
        key: 'nama_suplier',
        header: 'Nama Suplier',
        sortable: true,
        filterable: true,
        minWidth: 95,
        accessor: (r) => r.nama_suplier || '',
        exportAccessor: (r) => r.nama_suplier || '',
        render: (r) => (
          <span className="block max-w-[120px] truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300" title={r.nama_suplier}>
            {r.nama_suplier || ''}
          </span>
        ),
      },
      {
        key: 'payment_type',
        header: 'Payment Type',
        sortable: true,
        filterable: true,
        minWidth: 108,
        accessor: (r) => r.payment_type || '',
        exportAccessor: (r) => r.payment_type || '',
        render: (r) => (
          <StatusBadge
            tone={
              r.row_type === 'RETURN'
                ? 'amber'
                : r.payment_type.toLowerCase().includes('qris')
                  ? 'sky'
                  : r.payment_type.toLowerCase().includes('transfer')
                    ? 'indigo'
                    : r.payment_type.toLowerCase().includes('deduksi')
                      ? 'violet'
                      : 'emerald'
            }
            label={r.payment_type || 'Cash Payment'}
          />
        ),
      },
    ],
    [],
  );

  const grid = useDataGrid<SalesDetailGridRow>({
    rows: items,
    columns,
    getRowId: (r) => `${r.row_type}-${r.nomor_transaksi}-${r.kode_barang}-${r.seq}-${r.tanggal}`,
    pageSize: 100,
  });

  // Compute live KPI over currently visible/filtered rows (matches print & export 100%)
  const liveKpi = useMemo(() => {
    const src = grid.sortedRows;
    const saleRows = src.filter((r) => r.row_type === 'SALE');
    const retRows = src.filter((r) => r.row_type !== 'SALE');
    const txSet = new Set(saleRows.map((r) => r.nomor_transaksi).filter(Boolean));
    const qtySale = saleRows.reduce((s, r) => s + r.qty, 0);
    const qtyRet = retRows.reduce((s, r) => s + r.qty, 0);
    const gross = saleRows.reduce((s, r) => s + r.qty * r.harga, 0);
    const net = saleRows.reduce((s, r) => s + r.total, 0);
    return {
      totalRows: src.length,
      txCount: txSet.size,
      qtySale,
      qtyRet,
      gross,
      disc: Math.max(0, gross - net),
      net,
    };
  }, [grid.sortedRows]);

  const hasActiveFilter =
    Boolean(supplierFilter) ||
    Boolean(eventFilter) ||
    Boolean(paymentFilter) ||
    !includeReturns ||
    Boolean(grid.globalQuery);

  return (
    <div className="space-y-3.5">
      {/* KPI Cards */}
      <StatCardGrid cols={4}>
        <StatCard
          label="Total Baris / Faktur"
          value={`${liveKpi.totalRows.toLocaleString('id-ID')} baris`}
          subtitle={`${liveKpi.txCount.toLocaleString('id-ID')} faktur penjualan`}
          icon="report"
        />
        <StatCard
          label="Total Qty Terjual"
          value={`${liveKpi.qtySale.toLocaleString('id-ID')} pcs`}
          subtitle={liveKpi.qtyRet > 0 ? `+ ${liveKpi.qtyRet.toLocaleString('id-ID')} pcs Retur/Sponsor` : 'Tanpa baris retur'}
          tone="sky"
          icon="product"
        />
        <StatCard
          label="Total Bruto & Diskon"
          value={formatCurrency(liveKpi.gross)}
          subtitle={`Diskon: -${formatCurrency(liveKpi.disc)}`}
          tone="amber"
          icon="promo"
        />
        <StatCard
          label="Total Penjualan Toko (Net)"
          value={formatCurrency(liveKpi.net)}
          subtitle={`Periode ${tglAwal} s/d ${tglAkhir}`}
          tone="emerald"
          icon="finance"
        />
      </StatCardGrid>

      {/* Filter Bar khusus Grid Penjualan Toko */}
      <FilterToolbar
        searchValue={grid.globalQuery}
        onSearchChange={grid.setGlobalQuery}
        searchPlaceholder="Cari nomor transaksi, customer, sales, barang, supplier..."
        hasActiveFilter={hasActiveFilter}
        onResetFilter={() => {
          onChangeSupplierFilter('');
          onChangeEventFilter('');
          onChangePaymentFilter('');
          onChangeIncludeReturns(true);
          grid.setGlobalQuery('');
        }}
        actions={
          <CrudButton
            variant="primary"
            size="sm"
            icon="print"
            disabled={grid.sortedRows.length === 0}
            onClick={() => onOpenPrint(grid.sortedRows)}
            title="Cetak Laporan Penjualan Toko 14 Kolom dengan Kop Surat Organisasi & Blok Tanda Tangan (A4 Landscape)"
          >
            Cetak Resmi (Kop + TTD)
          </CrudButton>
        }
      >
        <select
          value={supplierFilter}
          onChange={(e) => onChangeSupplierFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 max-w-[190px]"
        >
          <option value="">Semua Supplier</option>
          {(supRes?.items ?? []).map((s) => (
            <option key={s.kode_suplier} value={s.kode_suplier}>
              {s.nama_suplier} ({s.kode_suplier})
            </option>
          ))}
        </select>

        <select
          value={eventFilter}
          onChange={(e) => onChangeEventFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 max-w-[195px]"
        >
          <option value="">Semua Event</option>
          {(evRes?.items ?? []).map((ev) => (
            <option key={ev.event_id} value={ev.kode_event}>
              {ev.nama_event} ({ev.kode_event})
            </option>
          ))}
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => onChangePaymentFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
        >
          {PAYMENT_OPTIONS.map((p) => (
            <option key={p.value || 'all'} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeReturns}
            onChange={(e) => onChangeIncludeReturns(e.target.checked)}
            className="rounded border-amber-300 text-amber-600 focus:ring-amber-500"
          />
          Sertakan Retur / Sponsor
        </label>
      </FilterToolbar>

      {/* Excel-Style 14-Column Data Grid */}
      <DataGridTable
        rows={grid.visibleRows}
        exportRows={grid.sortedRows}
        columns={columns}
        getRowId={(r) => `${r.row_type}-${r.nomor_transaksi}-${r.kode_barang}-${r.seq}-${r.tanggal}`}
        loading={isLoading}
        sortKey={grid.sortKey}
        sortDir={grid.sortDir}
        onSort={grid.toggleSort}
        showInlineFilter
        columnFilters={grid.columnFilters}
        onColumnFilterChange={grid.setColumnFilter}
        hasMore={grid.hasMore}
        onLoadMore={grid.loadMore}
        density="compact"
        exportTitle="LAPORAN PENJUALAN TOKO"
        exportSubtitle={`Periode ${tglAwal} s/d ${tglAkhir} · ${liveKpi.txCount} faktur · ${liveKpi.qtySale} pcs · Net ${formatCurrency(liveKpi.net)}`}
        exportFileName={`Laporan_Penjualan_Toko_${tglAwal}_sd_${tglAkhir}`}
        exportSummaries={[
          { label: 'Total Faktur', value: liveKpi.txCount },
          { label: 'Total Qty Terjual', value: liveKpi.qtySale },
          { label: 'Total Bruto', value: formatCurrency(liveKpi.gross) },
          { label: 'Total Diskon', value: formatCurrency(liveKpi.disc) },
          { label: 'Total Penjualan Net', value: formatCurrency(liveKpi.net) },
        ]}
        onRowClick={(r) => {
          if (r.row_type === 'SALE' && r.nomor_transaksi) {
            onOpenDrilldown({
              kind: 'invoice_direct',
              kodePenjualan: r.nomor_transaksi,
              title: `Detail Faktur ${r.nomor_transaksi}`,
              subtitle: `${r.tanggal_id} · ${r.nama_customer} · ${r.payment_type}`,
            });
          }
        }}
        emptyText={`Belum ada baris detail penjualan pada periode ${tglAwal} s/d ${tglAkhir} untuk filter terpilih.`}
      />
    </div>
  );
}
