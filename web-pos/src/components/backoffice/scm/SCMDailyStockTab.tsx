import { AppDateInput } from '../../ui/AppDateInput';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  backofficeApi,
  type DailyStockRow,
  type OrgEntityOption,
  type WarehouseItem,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useAuthStore } from '../../../store/authStore';
import { useBrandingStore } from '../../../store/brandingStore';
import { useDocumentPrintStudio } from '../../../hooks/useDocumentPrintStudio';
import { buildDailyStockCardPrintableDoc, buildDailyStockPrintableDoc } from './scmPrintDocs';
import {
  ActionIconButton,
  AppIcon,
  ConfirmDialog,
  CrudButton,
  DataGridTable,
  EmptyState,
  FeedbackAlert,
  FilterToolbar,
  LoadingSpinner,
  ModalDialog,
  StatCard,
  StatCardGrid,
  StatusBadge,
  useDataGrid,
  type DataGridColumn,
} from '../../ui';

interface SCMDailyStockTabProps {
  entities: OrgEntityOption[];
  warehouses: WarehouseItem[];
}

const FSN_OPTIONS = [
  { value: 'ALL', label: 'Semua Klasifikasi FSN' },
  { value: 'FAST_MOVING', label: 'Fast Moving' },
  { value: 'REGULAR', label: 'Regular' },
  { value: 'SLOW_MOVING', label: 'Slow Moving' },
  { value: 'DEAD_STOCK', label: 'Dead Stock' },
  { value: 'NEW_ARRIVAL', label: 'New Arrival' },
  { value: 'LIMITED_EDITION', label: 'Limited Edition' },
];

function getTodayWIB(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function shiftDate(isoDate: string, opts: { days?: number; months?: number; endOfPrevMonth?: boolean }): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  if (opts.endOfPrevMonth) {
    dt.setUTCDate(0);
  } else {
    if (opts.months) dt.setUTCMonth(dt.getUTCMonth() + opts.months);
    if (opts.days) dt.setUTCDate(dt.getUTCDate() + opts.days);
  }
  return dt.toISOString().slice(0, 10);
}

function fmtQty(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString('id-ID') : n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function SCMDailyStockTab({ entities, warehouses }: SCMDailyStockTabProps) {
  const qc = useQueryClient();
  const todayWIB = useMemo(() => getTodayWIB(), []);
  const branding = useBrandingStore((s) => s.branding);
  const actorName = useAuthStore((s) => s.user?.user_name || '');
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const [asOfDate, setAsOfDate] = useState<string>(todayWIB);
  const [entityId, setEntityId] = useState<number>(0);
  const [warehouseId, setWarehouseId] = useState<number>(0);
  const [kodeSuplier, setKodeSuplier] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [classification, setClassification] = useState<string>('ALL');
  const [onlyNonZero, setOnlyNonZero] = useState<boolean>(true);
  const [ledgerRow, setLedgerRow] = useState<DailyStockRow | null>(null);
  const [confirmFreeze, setConfirmFreeze] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const filteredWarehouses = useMemo(
    () => (entityId > 0 ? warehouses.filter((w) => w.entity_id === entityId) : warehouses),
    [warehouses, entityId],
  );

  const { data: supRes } = useQuery({
    queryKey: ['bo-suppliers-daily-stock'],
    queryFn: backofficeApi.listSuppliers,
    staleTime: 120_000,
  });
  const { data: catRes } = useQuery({
    queryKey: ['bo-categories-daily-stock'],
    queryFn: backofficeApi.listCategories,
    staleTime: 120_000,
  });

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      'bo-scm-daily-stock',
      asOfDate,
      entityId,
      warehouseId,
      kodeSuplier,
      category,
      classification,
      onlyNonZero,
    ],
    queryFn: () =>
      backofficeApi.getSCMDailyStock({
        as_of_date: asOfDate,
        entity_id: entityId > 0 ? entityId : undefined,
        warehouse_id: warehouseId > 0 ? warehouseId : undefined,
        kode_suplier: kodeSuplier || undefined,
        category: category || undefined,
        classification: classification !== 'ALL' ? classification : undefined,
        only_non_zero: onlyNonZero,
      }),
  });

  const { data: ledgerRes, isLoading: ledgerLoading } = useQuery({
    queryKey: ['bo-scm-daily-stock-ledger', ledgerRow?.kode_cabang, ledgerRow?.kode_produk, asOfDate],
    queryFn: () =>
      backofficeApi.getSCMDailyStockLedger({
        kode_cabang: ledgerRow?.kode_cabang,
        kode_produk: ledgerRow!.kode_produk,
        as_of_date: asOfDate,
        limit: 120,
      }),
    enabled: Boolean(ledgerRow),
  });

  const freezeMut = useMutation({
    mutationFn: () =>
      backofficeApi.freezeSCMDailyStockSnapshot({
        as_of_date: asOfDate,
        warehouse_id: warehouseId > 0 ? warehouseId : null,
      }),
    onSuccess: (res) => {
      setConfirmFreeze(false);
      setFeedback({
        tone: 'success',
        msg: `Snapshot posisi stok tanggal ${res.as_of_date} berhasil dikunci (${res.saved_rows.toLocaleString('id-ID')} baris SKU, total ${fmtQty(res.total_qty)} pcs, valuasi HPP ${formatCurrency(res.total_valuation_hpp)}).`,
      });
      void qc.invalidateQueries({ queryKey: ['bo-scm-daily-stock'] });
    },
    onError: (e: Error) => {
      setConfirmFreeze(false);
      setFeedback({ tone: 'error', msg: e.message || 'Gagal mengunci snapshot stok harian' });
    },
  });

  const rows = data?.items ?? [];
  const summary = data?.summary;
  const isHistorical = asOfDate < todayWIB;
  const totalDelta = (summary?.total_current_qty ?? 0) - (summary?.total_closing_qty ?? 0);

  const columns = useMemo<DataGridColumn<DailyStockRow>[]>(
    () => [
      {
        key: 'warehouse',
        header: 'Gudang / Cabang',
        sortable: true,
        filterable: true,
        accessor: (r) => `${r.warehouse_code} ${r.warehouse_name}`,
        exportAccessor: (r) => `${r.warehouse_code} - ${r.warehouse_name}`,
        render: (r) => (
          <div>
            <div className="font-bold text-slate-900 dark:text-white text-[11px]">{r.warehouse_code}</div>
            <div className="text-[10px] text-slate-500 truncate max-w-[130px]" title={r.warehouse_name}>
              {r.warehouse_name}
            </div>
          </div>
        ),
      },
      {
        key: 'kode_produk',
        header: 'SKU / Barcode',
        sortable: true,
        filterable: true,
        accessor: (r) => `${r.kode_produk} ${r.kode_barcode}`,
        exportAccessor: (r) => r.kode_produk,
        render: (r) => (
          <div>
            <div className="font-mono font-bold text-indigo-700 dark:text-indigo-300 text-[11px]">{r.kode_produk}</div>
            {r.kode_barcode && <div className="font-mono text-[10px] text-slate-400">{r.kode_barcode}</div>}
          </div>
        ),
      },
      {
        key: 'nama_produk',
        header: 'Produk & Supplier',
        sortable: true,
        filterable: true,
        accessor: (r) => `${r.nama_produk} ${r.category} ${r.nama_suplier} ${r.kode_suplier}`,
        exportAccessor: (r) => r.nama_produk,
        render: (r) => (
          <div className="min-w-[180px] max-w-[260px]">
            <div className="font-semibold text-slate-800 dark:text-slate-100 truncate" title={r.nama_produk}>
              {r.nama_produk}
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {r.category || 'Umum'} · {r.nama_suplier || r.kode_suplier || 'Tanpa Supplier'}
            </div>
          </div>
        ),
      },
      {
        key: 'stock_classification',
        header: 'FSN',
        sortable: true,
        filterable: true,
        accessor: (r) => r.stock_classification,
        exportAccessor: (r) => r.stock_classification,
        render: (r) => <StatusBadge status={r.stock_classification || 'REGULAR'} />,
      },
      {
        key: 'opening_qty',
        header: 'Awal',
        align: 'right',
        sortable: true,
        accessor: (r) => r.opening_qty,
        exportAccessor: (r) => r.opening_qty,
        render: (r) => <span className="tabular-nums text-slate-600 dark:text-slate-300">{fmtQty(r.opening_qty)}</span>,
      },
      {
        key: 'qty_in',
        header: 'Masuk (+)',
        align: 'right',
        sortable: true,
        accessor: (r) => r.qty_in,
        exportAccessor: (r) => r.qty_in,
        render: (r) => (
          <span className={`tabular-nums font-semibold ${r.qty_in > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
            {r.qty_in > 0 ? `+${fmtQty(r.qty_in)}` : '0'}
          </span>
        ),
      },
      {
        key: 'qty_out',
        header: 'Keluar (-)',
        align: 'right',
        sortable: true,
        accessor: (r) => r.qty_out,
        exportAccessor: (r) => r.qty_out,
        render: (r) => (
          <span className={`tabular-nums font-semibold ${r.qty_out > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'}`}>
            {r.qty_out > 0 ? `-${fmtQty(r.qty_out)}` : '0'}
          </span>
        ),
      },
      {
        key: 'closing_qty',
        header: `Stok (${asOfDate})`,
        align: 'right',
        sortable: true,
        accessor: (r) => r.closing_qty,
        exportAccessor: (r) => r.closing_qty,
        render: (r) => (
          <span
            className={`inline-flex items-center rounded-lg px-2 py-0.5 tabular-nums font-extrabold ${
              r.closing_qty < 0
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : r.closing_qty === 0
                  ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
            }`}
          >
            {fmtQty(r.closing_qty)}
          </span>
        ),
      },
      {
        key: 'current_qty',
        header: 'Stok Kini',
        align: 'right',
        sortable: true,
        accessor: (r) => r.current_qty,
        exportAccessor: (r) => r.current_qty,
        render: (r) => (
          <div className="text-right tabular-nums">
            <div className="font-semibold text-slate-700 dark:text-slate-200">{fmtQty(r.current_qty)}</div>
            {r.delta_since_date !== 0 && (
              <div
                className={`text-[10px] font-bold ${
                  r.delta_since_date > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {r.delta_since_date > 0 ? `+${fmtQty(r.delta_since_date)}` : fmtQty(r.delta_since_date)}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'valuation_hpp',
        header: 'Valuasi HPP',
        align: 'right',
        sortable: true,
        isMoney: true,
        accessor: (r) => r.valuation_hpp,
        exportAccessor: (r) => r.valuation_hpp,
        render: (r) => (
          <div className="text-right tabular-nums">
            <div className="font-bold text-slate-900 dark:text-white">{formatCurrency(r.valuation_hpp)}</div>
            <div className="text-[10px] text-slate-400">@ {formatCurrency(r.unit_hpp)}</div>
          </div>
        ),
      },
      {
        key: 'actions',
        header: 'Kartu Stok',
        align: 'center',
        excludeFromExport: true,
        render: (r) => (
          <ActionIconButton
            icon="view"
            tone="indigo"
            title="Lihat Kartu Stok (Histori Mutasi s/d Tanggal Ini)"
            onClick={() => setLedgerRow(r)}
          />
        ),
      },
    ],
    [asOfDate],
  );

  const grid = useDataGrid<DailyStockRow>({
    rows,
    columns,
    getRowId: (r) => `${r.warehouse_id}-${r.kode_produk}`,
    initialSortKey: 'valuation_hpp',
    initialSortDir: 'desc',
    pageSize: 50,
  });

  const hasActiveFilter =
    entityId > 0 ||
    warehouseId > 0 ||
    Boolean(kodeSuplier) ||
    Boolean(category) ||
    classification !== 'ALL' ||
    !onlyNonZero ||
    Boolean(grid.globalQuery);

  const resetFilters = () => {
    setEntityId(0);
    setWarehouseId(0);
    setKodeSuplier('');
    setCategory('');
    setClassification('ALL');
    setOnlyNonZero(true);
    grid.setGlobalQuery('');
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.msg}
        </FeedbackAlert>
      )}

      {/* Time-Travel Date Bar + Snapshot Control */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-50/90 via-white to-sky-50/80 dark:from-indigo-950/40 dark:via-slate-900 dark:to-sky-950/30 border border-indigo-200/80 dark:border-indigo-900/60 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
              <AppIcon name="event" size="md" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                Posisi Stok Per Tanggal (As-Of Date / Time-Travel)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Cek saldo persediaan &amp; valuasi historis pada tanggal mana pun (WIB) secara instan.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <AppDateInput
              value={asOfDate}
              max={todayWIB}
              onChange={(val) => {
                if (val) setAsOfDate(val);
              }}
              className="rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {[
              { label: 'Hari Ini', val: todayWIB },
              { label: 'Kemarin', val: shiftDate(todayWIB, { days: -1 }) },
              { label: '1 Bulan Lalu', val: shiftDate(todayWIB, { months: -1 }) },
              { label: 'Akhir Bulan Lalu', val: shiftDate(todayWIB, { endOfPrevMonth: true }) },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setAsOfDate(p.val)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition border ${
                  asOfDate === p.val
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-slate-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.has_locked_snapshot ? (
            <StatusBadge
              tone="emerald"
              icon="lock"
              label={`Snapshot Terkunci${data.snapshot_locked_by ? ` · ${data.snapshot_locked_by}` : ''}`}
              title={data.snapshot_locked_at ? `Dikunci pada ${data.snapshot_locked_at}` : undefined}
            />
          ) : (
            <StatusBadge
              tone="sky"
              icon="clock"
              label={isHistorical ? 'Kalkulasi Reverse-Ledger (Akurat)' : 'Posisi Live Hari Ini'}
            />
          )}
          <CrudButton
            variant="secondary"
            size="sm"
            icon="print"
            disabled={!data || grid.sortedRows.length === 0}
            onClick={() => {
              if (!data) return;
              const whObj = warehouses.find((w) => w.warehouse_id === warehouseId);
              const entObj = entities.find((e) => e.entity_id === entityId);
              const filterParts = [
                entObj ? `Entitas: ${entObj.entity_name}` : '',
                whObj ? `Gudang: ${whObj.warehouse_code} - ${whObj.warehouse_name}` : '',
                kodeSuplier ? `Supplier: ${kodeSuplier}` : '',
                category ? `Kategori: ${category}` : '',
                classification !== 'ALL' ? `FSN: ${classification}` : '',
              ].filter(Boolean);
              openPrintStudio(
                buildDailyStockPrintableDoc(
                  data,
                  grid.sortedRows,
                  {
                    entityId,
                    warehouseId,
                    filterLabel: filterParts.join(' · ') || 'Semua Entitas & Gudang',
                    actorName,
                  },
                  { org, branding, warehouses },
                ),
                { defaultPaper: 'A4_LANDSCAPE' },
              );
            }}
            title="Cetak Laporan Resmi Posisi Stok Harian (Kop Surat + Blok Tanda Tangan)"
          >
            Cetak Resmi (PDF)
          </CrudButton>
          <CrudButton
            variant="secondary"
            size="sm"
            icon="lock"
            onClick={() => setConfirmFreeze(true)}
            title="Bekukan posisi stok tanggal ini ke tabel snapshot untuk akses kilat & audit"
          >
            Kunci Snapshot
          </CrudButton>
          <CrudButton
            variant="ghost"
            size="sm"
            icon="refresh"
            loading={isFetching}
            onClick={() => void refetch()}
          >
            Muat Ulang
          </CrudButton>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <StatCardGrid cols={5}>
        <StatCard
          label="Total SKU Terpantau"
          value={(summary?.total_skus ?? 0).toLocaleString('id-ID')}
          subtitle={`${summary?.positive_stock_skus ?? 0} positif · ${summary?.zero_or_negative_skus ?? 0} nol/minus`}
          icon="product"
        />
        <StatCard
          label={`Stok Akhir (${asOfDate})`}
          value={`${fmtQty(summary?.total_closing_qty ?? 0)} pcs`}
          subtitle={`Awal ${fmtQty(summary?.total_opening_qty ?? 0)} · +${fmtQty(summary?.total_qty_in ?? 0)} / -${fmtQty(summary?.total_qty_out ?? 0)}`}
          tone="indigo"
          icon="inventory"
        />
        <StatCard
          label="Valuasi Persediaan (HPP)"
          value={formatCurrency(summary?.total_valuation_hpp ?? 0)}
          subtitle="Nilai aset stok per tanggal pilih"
          tone="emerald"
          icon="finance"
        />
        <StatCard
          label="Valuasi Harga Jual (Retail)"
          value={formatCurrency(summary?.total_valuation_retail ?? 0)}
          subtitle="Potensi omzet kotor persediaan"
          tone="violet"
          icon="report"
        />
        <StatCard
          label="Posisi Stok Kini (Live)"
          value={`${fmtQty(summary?.total_current_qty ?? 0)} pcs`}
          subtitle={`Delta sejak ${asOfDate}: ${totalDelta >= 0 ? '+' : ''}${fmtQty(totalDelta)} pcs`}
          tone="sky"
          icon="fsn"
        />
      </StatCardGrid>

      {/* Filters */}
      <FilterToolbar
        searchValue={grid.globalQuery}
        onSearchChange={grid.setGlobalQuery}
        searchPlaceholder="Cari SKU, barcode, nama produk, supplier..."
        hasActiveFilter={hasActiveFilter}
        onResetFilter={resetFilters}
      >
        <select
          value={entityId}
          onChange={(e) => {
            setEntityId(Number(e.target.value));
            setWarehouseId(0);
          }}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
        >
          <option value={0}>Semua Entitas (PT)</option>
          {entities.map((ent) => (
            <option key={ent.entity_id} value={ent.entity_id}>
              {ent.entity_code} — {ent.entity_name}
            </option>
          ))}
        </select>

        <select
          value={warehouseId}
          onChange={(e) => setWarehouseId(Number(e.target.value))}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
        >
          <option value={0}>Semua Gudang / Outlet</option>
          {filteredWarehouses.map((w) => (
            <option key={w.warehouse_id} value={w.warehouse_id}>
              {w.warehouse_code} — {w.warehouse_name}
            </option>
          ))}
        </select>

        <select
          value={kodeSuplier}
          onChange={(e) => setKodeSuplier(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 max-w-[175px]"
        >
          <option value="">Semua Supplier</option>
          {(supRes?.items ?? []).map((s) => (
            <option key={s.kode_suplier} value={s.kode_suplier}>
              {s.kode_suplier} — {s.nama_suplier}
            </option>
          ))}
        </select>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 max-w-[155px]"
        >
          <option value="">Semua Kategori</option>
          {(catRes?.items ?? []).map((c) => (
            <option key={c.id_kategori} value={c.nama_kategori}>
              {c.nama_kategori}
            </option>
          ))}
        </select>

        <select
          value={classification}
          onChange={(e) => setClassification(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
        >
          {FSN_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none px-1">
          <input
            type="checkbox"
            checked={onlyNonZero}
            onChange={(e) => setOnlyNonZero(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          Hanya stok ≠ 0
        </label>
      </FilterToolbar>

      {/* Main Grid */}
      <DataGridTable
        rows={grid.visibleRows}
        columns={columns}
        getRowId={(r) => `${r.warehouse_id}-${r.kode_produk}`}
        loading={isLoading}
        sortKey={grid.sortKey}
        sortDir={grid.sortDir}
        onSort={grid.toggleSort}
        columnFilters={grid.columnFilters}
        onColumnFilterChange={grid.setColumnFilter}
        hasMore={grid.hasMore}
        onLoadMore={grid.loadMore}
        exportRows={grid.sortedRows}
        density="compact"
        exportFileName={`Daily_Stock_${asOfDate}`}
        exportTitle={`Laporan Posisi Stok Harian per ${asOfDate}`}
        exportSubtitle={`Total ${summary?.total_skus ?? 0} SKU · Total Stok ${fmtQty(summary?.total_closing_qty ?? 0)} pcs · Valuasi HPP ${formatCurrency(summary?.total_valuation_hpp ?? 0)}`}
        emptyText={`Tidak ada data stok untuk tanggal ${asOfDate} dengan filter terpilih.`}
        onRowClick={(r) => setLedgerRow(r)}
      />

      {/* Freeze Snapshot Confirmation */}
      <ConfirmDialog
        open={confirmFreeze}
        onClose={() => setConfirmFreeze(false)}
        onConfirm={() => freezeMut.mutate()}
        title="Kunci Snapshot Posisi Stok Harian"
        tone="primary"
        confirmLabel="Ya, Kunci Snapshot"
        loading={freezeMut.isPending}
        message={
          <div className="space-y-2">
            <p>
              Sistem akan membekukan saldo stok akhir tanggal <strong>{asOfDate}</strong>{' '}
              {warehouseId > 0 ? 'untuk gudang terpilih' : 'untuk seluruh gudang aktif'} ke tabel{' '}
              <code className="text-[11px] bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">
                t_scm_daily_stock_snapshot
              </code>
              .
            </p>
            <p className="text-[11px] text-slate-500">
              Snapshot terkunci mempercepat pembacaan laporan historis berulang sekaligus menjadi jejak audit akuntansi
              persediaan akhir hari / akhir bulan.
            </p>
          </div>
        }
      />

      {/* Drilldown Kartu Stok (Ledger Modal) */}
      <ModalDialog
        open={Boolean(ledgerRow)}
        onClose={() => setLedgerRow(null)}
        title={ledgerRow ? `Kartu Stok: ${ledgerRow.nama_produk}` : 'Kartu Stok'}
        subtitle={
          ledgerRow
            ? `${ledgerRow.kode_produk} · Gudang ${ledgerRow.warehouse_code} (${ledgerRow.warehouse_name}) · Riwayat mutasi s/d ${asOfDate} WIB`
            : undefined
        }
        icon="inventory"
        size="xl"
        footer={
          <>
            {ledgerRow && (
              <CrudButton
                variant="primary"
                icon="print"
                disabled={ledgerLoading}
                onClick={() =>
                  openPrintStudio(
                    buildDailyStockCardPrintableDoc(
                      ledgerRow,
                      ledgerRes?.items ?? [],
                      asOfDate,
                      actorName,
                      { org, branding, warehouses },
                    ),
                    { defaultPaper: 'A4_PORTRAIT' },
                  )
                }
              >
                Cetak Kartu Stok (Kop + TTD)
              </CrudButton>
            )}
            <CrudButton variant="secondary" icon="close" onClick={() => setLedgerRow(null)}>
              Tutup
            </CrudButton>
          </>
        }
      >
        {ledgerRow && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 bg-slate-50 dark:bg-slate-800/60">
                <div className="text-[10px] text-slate-500">Stok Awal {asOfDate}</div>
                <div className="text-sm font-extrabold tabular-nums">{fmtQty(ledgerRow.opening_qty)} pcs</div>
              </div>
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 p-2.5 bg-indigo-50/70 dark:bg-indigo-950/40">
                <div className="text-[10px] text-indigo-700 dark:text-indigo-300">Stok Akhir {asOfDate}</div>
                <div className="text-sm font-extrabold tabular-nums text-indigo-700 dark:text-indigo-300">
                  {fmtQty(ledgerRow.closing_qty)} pcs
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 bg-slate-50 dark:bg-slate-800/60">
                <div className="text-[10px] text-slate-500">Stok Live Saat Ini</div>
                <div className="text-sm font-extrabold tabular-nums">{fmtQty(ledgerRow.current_qty)} pcs</div>
              </div>
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 p-2.5 bg-emerald-50/70 dark:bg-emerald-950/40">
                <div className="text-[10px] text-emerald-700 dark:text-emerald-300">Valuasi HPP ({asOfDate})</div>
                <div className="text-sm font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatCurrency(ledgerRow.valuation_hpp)}
                </div>
              </div>
            </div>

            {ledgerLoading ? (
              <div className="py-8 flex justify-center">
                <LoadingSpinner label="Memuat riwayat mutasi kartu stok..." />
              </div>
            ) : (ledgerRes?.items ?? []).length === 0 ? (
              <EmptyState
                compact
                icon="inventory"
                title="Belum ada histori mutasi stok hingga tanggal ini."
                description="Mutasi masuk (GRN/Transfer/Opname) dan keluar (POS/Transfer) akan tercatat otomatis di sini."
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Waktu (WIB)</th>
                      <th className="px-3 py-2 text-left">No. Transaksi / Dokumen</th>
                      <th className="px-3 py-2 text-right">Mutasi Qty</th>
                      <th className="px-3 py-2 text-left">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(ledgerRes?.items ?? []).map((row, idx) => (
                      <tr key={`${row.no_transaksi}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">{row.tanggal}</td>
                        <td className="px-3 py-2 font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                          {row.no_transaksi || '—'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          <StatusBadge
                            tone={row.jumlah >= 0 ? 'emerald' : 'rose'}
                            label={row.jumlah >= 0 ? `+${fmtQty(row.jumlah)}` : fmtQty(row.jumlah)}
                          />
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{row.keterangan || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
      {PrintStudioPortal}
    </div>
  );
}
