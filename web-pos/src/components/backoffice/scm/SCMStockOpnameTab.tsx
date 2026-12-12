import { AppDateInput } from '../../ui/AppDateInput';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  backofficeApi,
  type SCMOpname,
  type SCMOpnameScope,
  type WarehouseItem,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../common/PrintDocumentViewer';
import { useBrandingStore } from '../../../store/brandingStore';
import {
  CrudButton,
  DataGridTable,
  FeedbackAlert,
  FilterToolbar,
  LoadingSpinner,
  ModalDialog,
  RowActionGroup,
  StatCard,
  StatCardGrid,
  StatusBadge,
  useDataGrid,
  type DataGridColumn,
} from '../../ui';
import { buildStockOpnamePrintableDoc } from './scmPrintDocs';
import { SCMOpnameWorkspace } from './SCMOpnameWorkspace';

const PrintDocumentViewer = lazy(() =>
  import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

interface SCMStockOpnameTabProps {
  warehouses: WarehouseItem[];
}

const SCOPE_OPTIONS: Array<{ value: SCMOpnameScope; label: string; desc: string }> = [
  { value: 'FULL', label: 'Full Stock Opname', desc: 'Seluruh SKU aktif di gudang terpilih' },
  { value: 'CYCLE_FSN', label: 'Cycle Count per Klasifikasi FSN', desc: 'Fokus Fast Moving / Slow Moving / Dead Stock' },
  { value: 'CYCLE_CATEGORY', label: 'Cycle Count per Kategori Produk', desc: 'Opname bertahap per kategori barang' },
  { value: 'CYCLE_SUPPLIER', label: 'Cycle Count per Supplier', desc: 'Cocok untuk rekonsiliasi stok konsinyasi/supplier' },
  { value: 'CUSTOM', label: 'Opname Terpilih (Custom SKU)', desc: 'Masukkan daftar kode SKU tertentu (dipisah koma/baris)' },
];

const FSN_VALUES = [
  'FAST_MOVING',
  'REGULAR',
  'SLOW_MOVING',
  'DEAD_STOCK',
  'NEW_ARRIVAL',
  'LIMITED_EDITION',
];

function getTodayWIB(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === 'year')?.value ?? '2026'}-${parts.find((p) => p.type === 'month')?.value ?? '01'}-${parts.find((p) => p.type === 'day')?.value ?? '01'}`;
}

export function SCMStockOpnameTab({ warehouses }: SCMStockOpnameTabProps) {
  const qc = useQueryClient();
  const branding = useBrandingStore((s) => s.branding);

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [whFilter, setWhFilter] = useState<number>(0);
  const [activeOpnameId, setActiveOpnameId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  // Create form state
  const [formWhId, setFormWhId] = useState<number>(warehouses[0]?.warehouse_id ?? 0);
  const [formDate, setFormDate] = useState<string>(() => getTodayWIB());
  const [formScope, setFormScope] = useState<SCMOpnameScope>('FULL');
  const [formBlind, setFormBlind] = useState<boolean>(true);
  const [formIncludeZero, setFormIncludeZero] = useState<boolean>(false);
  const [formClassification, setFormClassification] = useState<string>('FAST_MOVING');
  const [formCategory, setFormCategory] = useState<string>('');
  const [formSupplier, setFormSupplier] = useState<string>('');
  const [formCustomCodes, setFormCustomCodes] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });
  const { data: supRes } = useQuery({
    queryKey: ['bo-suppliers-opname'],
    queryFn: backofficeApi.listSuppliers,
    staleTime: 120_000,
  });
  const { data: catRes } = useQuery({
    queryKey: ['bo-categories-opname'],
    queryFn: backofficeApi.listCategories,
    staleTime: 120_000,
  });

  const { data: listRes, isLoading, refetch } = useQuery({
    queryKey: ['bo-scm-opnames', statusFilter, whFilter],
    queryFn: () =>
      backofficeApi.listSCMOpnames({
        status: statusFilter,
        warehouse_id: whFilter > 0 ? whFilter : undefined,
      }),
  });

  const { data: activeOpname, isLoading: detailLoading } = useQuery({
    queryKey: ['bo-scm-opname-detail', activeOpnameId],
    queryFn: () => backofficeApi.getSCMOpname(activeOpnameId!),
    enabled: Boolean(activeOpnameId),
  });

  const createMut = useMutation({
    mutationFn: backofficeApi.createSCMOpname,
    onSuccess: (created) => {
      setCreateOpen(false);
      setFormNotes('');
      setFormCustomCodes('');
      setFeedback({
        tone: 'success',
        msg: `Sesi opname ${created.opname_no} berhasil dibuat dengan ${created.total_items} SKU terkunci dari saldo sistem.`,
      });
      qc.setQueryData(['bo-scm-opname-detail', created.opname_id], created);
      setActiveOpnameId(created.opname_id);
      void qc.invalidateQueries({ queryKey: ['bo-scm-opnames'] });
    },
    onError: (e: Error) => setFeedback({ tone: 'error', msg: e.message || 'Gagal membuat sesi stock opname' }),
  });

  const handlePrintOpname = async (op: SCMOpname, onlyVariance = false) => {
    try {
      const full = op.items ? op : await backofficeApi.getSCMOpname(op.opname_id);
      setPrintDocs([buildStockOpnamePrintableDoc(full, { org, branding, warehouses }, { onlyVariance })]);
    } catch (e) {
      setFeedback({ tone: 'error', msg: e instanceof Error ? e.message : 'Gagal memuat Berita Acara Opname' });
    }
  };

  const handleCreateSubmit = () => {
    const targetWh = formWhId || warehouses[0]?.warehouse_id || 0;
    if (!targetWh) {
      setFeedback({ tone: 'error', msg: 'Pilih gudang tujuan opname terlebih dahulu.' });
      return;
    }
    const customCodes = formCustomCodes
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (formScope === 'CUSTOM' && customCodes.length === 0) {
      setFeedback({ tone: 'error', msg: 'Masukkan minimal 1 kode SKU untuk mode Opname Custom.' });
      return;
    }
    createMut.mutate({
      warehouse_id: targetWh,
      opname_date: formDate,
      opname_scope: formScope,
      blind_count: formBlind,
      include_zero_stock: formIncludeZero,
      filter_classification: formScope === 'CYCLE_FSN' ? formClassification : undefined,
      filter_category: formScope === 'CYCLE_CATEGORY' ? formCategory : undefined,
      filter_supplier: formScope === 'CYCLE_SUPPLIER' ? formSupplier : undefined,
      custom_product_codes: formScope === 'CUSTOM' ? customCodes : undefined,
      notes: formNotes.trim() || undefined,
    });
  };

  const rows = listRes?.items ?? [];

  const kpi = useMemo(() => {
    const active = rows.filter((r) => r.status === 'COUNTING' || r.status === 'SUBMITTED').length;
    const posted = rows.filter((r) => r.status === 'POSTED').length;
    const totalVar = rows
      .filter((r) => r.status === 'POSTED')
      .reduce((acc, r) => acc + (r.variance_value || 0), 0);
    return { total: rows.length, active, posted, totalVar };
  }, [rows]);

  const columns = useMemo<DataGridColumn<SCMOpname>[]>(
    () => [
      {
        key: 'opname_no',
        header: 'No. Opname & Tgl',
        sortable: true,
        filterable: true,
        accessor: (r) => `${r.opname_no} ${r.opname_date}`,
        exportAccessor: (r) => r.opname_no,
        render: (r) => (
          <div>
            <div className="font-mono font-extrabold text-indigo-700 dark:text-indigo-300">{r.opname_no}</div>
            <div className="text-[10.5px] text-slate-500">{r.opname_date}</div>
          </div>
        ),
      },
      {
        key: 'warehouse_name',
        header: 'Gudang / Entitas',
        sortable: true,
        filterable: true,
        accessor: (r) => `${r.warehouse_code} ${r.warehouse_name} ${r.entity_name}`,
        exportAccessor: (r) => `${r.warehouse_code} - ${r.warehouse_name}`,
        render: (r) => (
          <div>
            <div className="font-bold text-slate-800 dark:text-slate-100">
              {r.warehouse_code} — {r.warehouse_name}
            </div>
            <div className="text-[10.5px] text-slate-500">{r.entity_name}</div>
          </div>
        ),
      },
      {
        key: 'opname_scope',
        header: 'Metode / Cakupan',
        sortable: true,
        filterable: true,
        accessor: (r) => r.opname_scope,
        exportAccessor: (r) => r.opname_scope,
        render: (r) => (
          <div className="space-y-0.5">
            <div className="font-semibold text-slate-700 dark:text-slate-200 text-[11px]">{r.opname_scope}</div>
            <div className="flex flex-wrap gap-1">
              {r.blind_count && <StatusBadge tone="violet" label="Blind Count" />}
              {r.filter_classification && <StatusBadge status={r.filter_classification} />}
              {r.filter_category && <StatusBadge tone="neutral" label={r.filter_category} />}
              {r.filter_supplier && <StatusBadge tone="neutral" label={r.filter_supplier} />}
            </div>
          </div>
        ),
      },
      {
        key: 'progress',
        header: 'Progres Hitung',
        sortable: true,
        accessor: (r) => (r.total_items > 0 ? r.total_counted / r.total_items : 0),
        exportAccessor: (r) => `${r.total_counted}/${r.total_items}`,
        render: (r) => {
          const pct = r.total_items > 0 ? Math.round((r.total_counted / r.total_items) * 100) : 0;
          return (
            <div className="min-w-[110px]">
              <div className="text-[11px] font-bold tabular-nums text-slate-800 dark:text-slate-100">
                {r.total_counted} / {r.total_items} SKU ({pct}%)
              </div>
              <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.min(100, pct)}%` }} />
              </div>
            </div>
          );
        },
      },
      {
        key: 'variance_value',
        header: 'Selisih Bersih (HPP)',
        align: 'right',
        sortable: true,
        isMoney: true,
        accessor: (r) => r.variance_value,
        exportAccessor: (r) => r.variance_value,
        render: (r) =>
          r.blind_count && r.status === 'COUNTING' ? (
            <StatusBadge tone="violet" icon="lock" label="Blind" />
          ) : (
            <div className="text-right tabular-nums">
              <div
                className={`font-extrabold ${
                  r.variance_value > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : r.variance_value < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {r.variance_value > 0 ? '+' : ''}
                {formatCurrency(r.variance_value)}
              </div>
              <div className="text-[10px] text-slate-400">
                +{r.total_surplus_qty} / -{r.total_shortage_qty} pcs
              </div>
            </div>
          ),
      },
      {
        key: 'status',
        header: 'Status',
        align: 'center',
        sortable: true,
        filterable: true,
        accessor: (r) => r.status,
        exportAccessor: (r) => r.status,
        render: (r) => <StatusBadge status={r.status} dot />,
      },
      {
        key: 'actions',
        header: 'Aksi',
        align: 'center',
        excludeFromExport: true,
        render: (r) => (
          <RowActionGroup
            onEdit={
              r.status === 'COUNTING' || r.status === 'SUBMITTED'
                ? () => setActiveOpnameId(r.opname_id)
                : undefined
            }
            editTitle="Lanjutkan Hitung / Review Opname"
            onView={
              r.status !== 'COUNTING' && r.status !== 'SUBMITTED'
                ? () => setActiveOpnameId(r.opname_id)
                : undefined
            }
            viewTitle="Lihat Detail Audit Opname"
            onPrint={() => void handlePrintOpname(r, false)}
            printTitle="Cetak Berita Acara Stock Opname (PDF)"
          />
        ),
      },
    ],
    [],
  );

  const grid = useDataGrid<SCMOpname>({
    rows,
    columns,
    getRowId: (r) => r.opname_id,
    initialSortKey: 'opname_no',
    initialSortDir: 'desc',
    pageSize: 25,
  });

  if (activeOpnameId !== null) {
    if (detailLoading || !activeOpname) {
      return (
        <div className="py-16 flex justify-center">
          <LoadingSpinner label="Membuka lembar kerja Stock Opname..." />
        </div>
      );
    }
    return (
      <>
        <SCMOpnameWorkspace
          opname={activeOpname}
          onBack={() => setActiveOpnameId(null)}
          onUpdated={(updated) => qc.setQueryData(['bo-scm-opname-detail', updated.opname_id], updated)}
          onPrint={(op, onlyVar) => void handlePrintOpname(op, onlyVar)}
        />
        {printDocs && (
          <Suspense fallback={null}>
            <PrintDocumentViewer
              open={Boolean(printDocs)}
              documents={printDocs}
              defaultPaper="A4_LANDSCAPE"
              onClose={() => setPrintDocs(null)}
            />
          </Suspense>
        )}
      </>
    );
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.msg}
        </FeedbackAlert>
      )}

      {/* KPI Cards */}
      <StatCardGrid cols={4}>
        <StatCard label="Total Sesi Opname" value={kpi.total} subtitle="Riwayat full & cycle count" icon="inventory" />
        <StatCard
          label="Sedang Berjalan / Review"
          value={kpi.active}
          subtitle="Status COUNTING / SUBMITTED"
          tone="sky"
          icon="clock"
        />
        <StatCard
          label="Opname Selesai (POSTED)"
          value={kpi.posted}
          subtitle="Saldo gudang sudah disesuaikan"
          tone="emerald"
          icon="success"
        />
        <StatCard
          label="Akumulasi Selisih Posted (HPP)"
          value={`${kpi.totalVar > 0 ? '+' : ''}${formatCurrency(kpi.totalVar)}`}
          subtitle="Surplus (+) / Shortage (-) netto"
          tone={kpi.totalVar < 0 ? 'rose' : 'indigo'}
          icon="finance"
        />
      </StatCardGrid>

      {/* Filter Toolbar */}
      <FilterToolbar
        searchValue={grid.globalQuery}
        onSearchChange={grid.setGlobalQuery}
        searchPlaceholder="Cari nomor opname, gudang, cakupan..."
        hasActiveFilter={statusFilter !== 'ALL' || whFilter > 0 || Boolean(grid.globalQuery)}
        onResetFilter={() => {
          setStatusFilter('ALL');
          setWhFilter(0);
          grid.setGlobalQuery('');
        }}
        actions={
          <>
            <CrudButton variant="ghost" size="sm" icon="refresh" onClick={() => void refetch()}>
              Muat Ulang
            </CrudButton>
            <CrudButton
              variant="primary"
              size="sm"
              icon="add"
              onClick={() => {
                if (!formWhId && warehouses[0]) setFormWhId(warehouses[0].warehouse_id);
                setCreateOpen(true);
              }}
            >
              Buat Sesi Opname Baru
            </CrudButton>
          </>
        }
      >
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
        >
          <option value="ALL">Semua Status</option>
          <option value="COUNTING">Sedang Dihitung (COUNTING)</option>
          <option value="SUBMITTED">Menunggu Approval (SUBMITTED)</option>
          <option value="POSTED">Selesai Posted (POSTED)</option>
          <option value="CANCELLED">Dibatalkan (CANCELLED)</option>
        </select>

        <select
          value={whFilter}
          onChange={(e) => setWhFilter(Number(e.target.value))}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
        >
          <option value={0}>Semua Gudang</option>
          {warehouses.map((w) => (
            <option key={w.warehouse_id} value={w.warehouse_id}>
              {w.warehouse_code} — {w.warehouse_name}
            </option>
          ))}
        </select>
      </FilterToolbar>

      {/* Main List Grid */}
      <DataGridTable
        rows={grid.visibleRows}
        columns={columns}
        getRowId={(r) => r.opname_id}
        loading={isLoading}
        sortKey={grid.sortKey}
        sortDir={grid.sortDir}
        onSort={grid.toggleSort}
        columnFilters={grid.columnFilters}
        onColumnFilterChange={grid.setColumnFilter}
        hasMore={grid.hasMore}
        onLoadMore={grid.loadMore}
        exportRows={grid.sortedRows}
        exportFileName="Daftar_Stock_Opname_SCM"
        exportTitle="Daftar Sesi Stock Opname SCM"
        emptyText="Belum ada sesi Stock Opname. Klik 'Buat Sesi Opname Baru' untuk memulai penghitungan fisik."
        onRowClick={(r) => setActiveOpnameId(r.opname_id)}
      />

      {/* Create Opname Session Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Sesi Stock Opname SCM Baru"
        subtitle="Sistem akan membekukan saldo stok sistem (snapshot baseline) sebagai pembanding penghitungan fisik."
        icon="inventory"
        size="lg"
        footer={
          <>
            <CrudButton variant="secondary" icon="cancel" onClick={() => setCreateOpen(false)}>
              Batal
            </CrudButton>
            <CrudButton
              variant="primary"
              icon="add"
              loading={createMut.isPending}
              onClick={handleCreateSubmit}
            >
              Mulai Sesi Opname
            </CrudButton>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Gudang / Lokasi Opname *
              </label>
              <select
                value={formWhId}
                onChange={(e) => setFormWhId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
              >
                {warehouses.map((w) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tanggal Opname (WIB)
              </label>
              <AppDateInput
                value={formDate}
                onChange={(val) => setFormDate(val)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              Metode &amp; Cakupan Opname
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SCOPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFormScope(opt.value)}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    formScope === opt.value
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 ring-1 ring-indigo-500'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">{opt.label}</div>
                  <div className="text-[10.5px] text-slate-500 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {formScope === 'CYCLE_FSN' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Pilih Klasifikasi FSN Target
              </label>
              <select
                value={formClassification}
                onChange={(e) => setFormClassification(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
              >
                {FSN_VALUES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}

          {formScope === 'CYCLE_CATEGORY' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Pilih Kategori Produk Target
              </label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
              >
                <option value="">-- Pilih Kategori --</option>
                {(catRes?.items ?? []).map((c) => (
                  <option key={c.id_kategori} value={c.nama_kategori}>
                    {c.nama_kategori}
                  </option>
                ))}
              </select>
            </div>
          )}

          {formScope === 'CYCLE_SUPPLIER' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Pilih Supplier Target
              </label>
              <select
                value={formSupplier}
                onChange={(e) => setFormSupplier(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
              >
                <option value="">-- Pilih Supplier --</option>
                {(supRes?.items ?? []).map((s) => (
                  <option key={s.kode_suplier} value={s.kode_suplier}>
                    {s.kode_suplier} — {s.nama_suplier}
                  </option>
                ))}
              </select>
            </div>
          )}

          {formScope === 'CUSTOM' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Daftar Kode SKU (pisahkan dengan koma atau baris baru)
              </label>
              <textarea
                rows={3}
                value={formCustomCodes}
                onChange={(e) => setFormCustomCodes(e.target.value)}
                placeholder="Contoh: BUK-001, BUK-002, QRN-010"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-mono"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-start gap-2.5 rounded-xl border border-violet-200 dark:border-violet-800 bg-violet-50/50 dark:bg-violet-950/30 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formBlind}
                onChange={(e) => setFormBlind(e.target.checked)}
                className="mt-0.5 rounded border-violet-300 text-violet-600 focus:ring-violet-500"
              />
              <div>
                <div className="text-xs font-extrabold text-violet-900 dark:text-violet-200">
                  Aktifkan Mode Blind Count (Disarankan)
                </div>
                <div className="text-[10.5px] text-violet-700/80 dark:text-violet-300/80 mt-0.5">
                  Sembunyikan stok sistem selama penghitungan agar tim menghitung fisik secara objektif. Selisih terbuka
                  saat Ajukan Review.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formIncludeZero}
                onChange={(e) => setFormIncludeZero(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <div>
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  Sertakan SKU Berstok 0
                </div>
                <div className="text-[10.5px] text-slate-500 mt-0.5">
                  Centang jika ingin mengaudit juga produk aktif yang saldo sistemnya 0 (deteksi temuan surplus).
                </div>
              </div>
            </label>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Catatan Sesi Opname (Opsional)
            </label>
            <input
              type="text"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Misal: Opname Bulanan Gudang Utama Periode Oktober 2026"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </ModalDialog>

      {printDocs && (
        <Suspense fallback={null}>
          <PrintDocumentViewer
            open={Boolean(printDocs)}
            documents={printDocs}
            defaultPaper="A4_LANDSCAPE"
            onClose={() => setPrintDocs(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
