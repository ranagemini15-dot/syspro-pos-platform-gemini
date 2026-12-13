import { AppDateInput } from '../../ui/AppDateInput';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  backofficeApi,
  type InventoryRequest,
  type OrgEntityOption,
  type WarehouseItem,
} from '../../../lib/backofficeApi';
import type { PrintableDocument } from '../../common/PrintDocumentViewer';
import { useBrandingStore } from '../../../store/brandingStore';
import {
  ActionIconButton,
  ConfirmDialog,
  CrudButton,
  DataGridTable,
  FeedbackAlert,
  FilterToolbar,
  RowActionGroup,
  StatusBadge,
  useDataGrid,
  type DataGridColumn,
} from '../../ui';
import { buildInventoryRequestPrintableDoc } from './scmPrintDocs';

const PrintDocumentViewer = lazy(() =>
  import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

interface SCMInventoryRequestTabProps {
  entities: OrgEntityOption[];
  warehouses: WarehouseItem[];
  onStartGRNFromRequest: (requestId: number) => void;
}

interface IRDraftLine {
  kode_produk: string;
  qty_requested: number;
  est_unit_cost: number;
}

const REQ_TYPE_META: Record<string, { label: string; tone: 'indigo' | 'amber' | 'violet' | 'neutral' }> = {
  STORE_REPLENISHMENT: { label: 'Permintaan Stok Toko', tone: 'indigo' },
  EVENT_SUPPORT: { label: 'Support Pameran / Event', tone: 'amber' },
  INTERNAL_PROCUREMENT: { label: 'Permintaan Internal Group', tone: 'violet' },
};

export function SCMInventoryRequestTab({
  entities,
  warehouses,
  onStartGRNFromRequest,
}: SCMInventoryRequestTabProps) {
  const qc = useQueryClient();
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<InventoryRequest | null>(null);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const branding = useBrandingStore((s) => s.branding);
  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const handlePrintIR = async (id: number) => {
    try {
      const full = await backofficeApi.getInventoryRequest(id);
      setPrintDocs([buildInventoryRequestPrintableDoc(full, { org, branding, warehouses })]);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal memuat dokumen cetak Inventory Request');
    }
  };

  const [requestType, setRequestType] = useState('STORE_REPLENISHMENT');
  const [reqWhId, setReqWhId] = useState<number>(warehouses[0]?.warehouse_id ?? 0);
  const [sourceEntityId, setSourceEntityId] = useState<number | null>(null);
  const [eventId, setEventId] = useState<number | null>(null);
  const [neededDate, setNeededDate] = useState('');
  const [autoApprove, setAutoApprove] = useState(true);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<IRDraftLine[]>([{ kode_produk: '', qty_requested: 10, est_unit_cost: 0 }]);

  const { data: irRes, isLoading } = useQuery({
    queryKey: ['bo-scm-irs', typeFilter, statusFilter],
    queryFn: () => backofficeApi.listInventoryRequests({ request_type: typeFilter, status: statusFilter }),
  });
  const { data: productsRes } = useQuery({
    queryKey: ['bo-products-scm-pick'],
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 500 }),
    staleTime: 60_000,
  });
  const { data: eventsRes } = useQuery({
    queryKey: ['bo-events-scm-pick'],
    queryFn: () => backofficeApi.listEvents({ ongoing: true }),
    staleTime: 60_000,
  });
  const { data: irDetail } = useQuery({
    queryKey: ['bo-scm-ir-detail', selectedId],
    queryFn: () => backofficeApi.getInventoryRequest(selectedId!),
    enabled: Boolean(selectedId),
  });

  const createMut = useMutation({
    mutationFn: backofficeApi.createInventoryRequest,
    onSuccess: (created) => {
      setCreating(false);
      setErrMsg(null);
      setNotes('');
      setSelectedId(created.request_id);
      setLines([{ kode_produk: '', qty_requested: 10, est_unit_cost: 0 }]);
      void qc.invalidateQueries({ queryKey: ['bo-scm-irs'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal membuat Inventory Request'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, st }: { id: number; st: string }) => backofficeApi.updateInventoryRequestStatus(id, st),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['bo-scm-irs'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-ir-detail'] });
    },
  });

  const products = productsRes?.items ?? [];
  const events = eventsRes?.items ?? [];
  const rows = irRes?.items ?? [];

  const irColumns = useMemo<DataGridColumn<InventoryRequest>[]>(
    () => [
      {
        key: 'request_no',
        header: 'No. Request',
        accessor: (ir) => `${ir.request_no} ${ir.request_date}`,
        render: (ir) => (
          <div>
            <div className="font-mono font-bold text-slate-900 dark:text-white">{ir.request_no}</div>
            <div className="text-[10px] text-slate-400">{ir.request_date}</div>
          </div>
        ),
      },
      {
        key: 'request_type',
        header: 'Jenis',
        accessor: (ir) => REQ_TYPE_META[ir.request_type]?.label ?? ir.request_type,
        render: (ir) => {
          const tm = REQ_TYPE_META[ir.request_type] ?? { label: ir.request_type, tone: 'neutral' as const };
          return <StatusBadge label={tm.label} tone={tm.tone} />;
        },
      },
      {
        key: 'request_warehouse_name',
        header: 'Toko / Gudang Peminta',
        accessor: (ir) => `${ir.request_warehouse_name} ${ir.request_entity_name ?? ''}`,
        render: (ir) => (
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">{ir.request_warehouse_name}</div>
            <div className="text-[10px] text-slate-400">{ir.request_entity_name}</div>
          </div>
        ),
      },
      {
        key: 'source_entity_name',
        header: 'Sumber Group / Event',
        accessor: (ir) => `${ir.source_entity_name || 'Holding / Pusat'} ${ir.event_name ?? ''}`,
        render: (ir) => (
          <div>
            <div className="font-medium">{ir.source_entity_name || 'Holding / Pusat'}</div>
            {ir.event_name && <div className="text-[10px] text-amber-600 font-semibold">Event: {ir.event_name}</div>}
          </div>
        ),
      },
      {
        key: 'total_fulfilled',
        header: 'Progress Terima',
        align: 'right',
        accessor: (ir) => `${ir.total_fulfilled ?? 0} / ${ir.total_requested ?? 0}`,
        render: (ir) => (
          <span className="font-mono font-semibold tabular-nums">
            {ir.total_fulfilled ?? 0} / {ir.total_requested ?? 0}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        align: 'center',
        render: (ir) => <StatusBadge status={ir.status} dot />,
      },
      {
        key: '_actions',
        header: 'Aksi',
        align: 'right',
        sortable: false,
        filterable: false,
        render: (ir) => (
          <RowActionGroup
            onView={() => setSelectedId(ir.request_id)}
            viewTitle="Lihat Detail Permintaan"
            onPrint={() => void handlePrintIR(ir.request_id)}
            printTitle="Cetak / Export PDF Formulir Permintaan Barang"
            extra={
              <>
                {ir.status === 'DRAFT' && (
                  <ActionIconButton
                    icon="success"
                    tone="emerald"
                    title="Approve Inventory Request"
                    onClick={() => statusMut.mutate({ id: ir.request_id, st: 'APPROVED' })}
                  />
                )}
                {(ir.status === 'APPROVED' || ir.status === 'PARTIAL_FULFILLED') && (
                  <CrudButton
                    variant="success"
                    size="xs"
                    icon="inventory"
                    onClick={() => onStartGRNFromRequest(ir.request_id)}
                  >
                    Terima GRN
                  </CrudButton>
                )}
              </>
            }
            onDelete={ir.status === 'DRAFT' ? () => setCancelTarget(ir) : undefined}
            deleteTitle="Batalkan Inventory Request"
          />
        ),
      },
    ],
    [onStartGRNFromRequest, org, branding, warehouses],
  );

  const irGrid = useDataGrid({
    rows,
    columns: irColumns,
    getRowId: (ir) => ir.request_id,
    pageSize: 50,
  });

  const handleSubmit = () => {
    const wh = reqWhId || warehouses[0]?.warehouse_id || 0;
    const valid = lines.filter((l) => l.kode_produk.trim() && l.qty_requested > 0);
    if (!wh || valid.length === 0) {
      setErrMsg('Gudang/Toko peminta dan minimal 1 item wajib diisi.');
      return;
    }
    createMut.mutate({
      request_type: requestType,
      request_warehouse_id: wh,
      source_entity_id: sourceEntityId,
      event_id: requestType === 'EVENT_SUPPORT' ? eventId : null,
      needed_date: neededDate || undefined,
      auto_approve: autoApprove,
      notes,
      items: valid,
    });
  };

  return (
    <div className="space-y-4">
      <FilterToolbar
        searchValue={irGrid.globalQuery}
        onSearchChange={irGrid.setGlobalQuery}
        searchPlaceholder="Cari No. Request / Gudang / Event..."
        hasActiveFilter={typeFilter !== 'ALL' || statusFilter !== 'ALL' || irGrid.globalQuery !== ''}
        onResetFilter={() => {
          setTypeFilter('ALL');
          setStatusFilter('ALL');
          irGrid.setGlobalQuery('');
        }}
        actions={
          <CrudButton
            variant={creating ? 'secondary' : 'primary'}
            icon={creating ? 'cancel' : 'add'}
            onClick={() => {
              setErrMsg(null);
              setReqWhId((prev) => prev || warehouses[0]?.warehouse_id || 0);
              setCreating((v) => !v);
            }}
          >
            {creating ? 'Tutup Form' : 'Buat Inventory Request / Support Pameran'}
          </CrudButton>
        }
      >
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="ALL">Semua Jenis Permintaan</option>
          <option value="STORE_REPLENISHMENT">Permintaan Stok Toko</option>
          <option value="EVENT_SUPPORT">Support Pameran / Event</option>
          <option value="INTERNAL_PROCUREMENT">Permintaan Internal Group</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="ALL">Semua Status</option>
          <option value="DRAFT">Draft</option>
          <option value="APPROVED">Approved (Siap GRN)</option>
          <option value="PARTIAL_FULFILLED">Terpenuhi Sebagian</option>
          <option value="FULFILLED">Selesai Terpenuhi</option>
        </select>
      </FilterToolbar>

      {errMsg && (
        <FeedbackAlert tone="error" onDismiss={() => setErrMsg(null)}>
          {errMsg}
        </FeedbackAlert>
      )}

      {creating && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
          <div className="font-extrabold text-sm text-indigo-900 dark:text-indigo-200">
            Permintaan Barang (Inventory Request / Permintaan Support Pameran ke Group)
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Jenis Permintaan *</label>
              <select
                value={requestType}
                onChange={(e) => setRequestType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="STORE_REPLENISHMENT">Permintaan Stok Toko (Reguler)</option>
                <option value="EVENT_SUPPORT">Support Barang Pameran / Event</option>
                <option value="INTERNAL_PROCUREMENT">Permintaan ke Unit Internal Group</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Gudang / Toko Peminta *</label>
              <select
                value={reqWhId || warehouses[0]?.warehouse_id || ''}
                onChange={(e) => setReqWhId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                {warehouses.map((w) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">PT / Unit Group Pemberi Support</label>
              <select
                value={sourceEntityId ?? ''}
                onChange={(e) => setSourceEntityId(e.target.value ? Number(e.target.value) : null)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="">-- Opsional / Holding Pusat --</option>
                {entities.map((ent) => (
                  <option key={ent.entity_id} value={ent.entity_id}>
                    {ent.entity_code} — {ent.entity_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">
                {requestType === 'EVENT_SUPPORT' ? 'Event / Pameran Terkait' : 'Tanggal Dibutuhkan'}
              </label>
              {requestType === 'EVENT_SUPPORT' ? (
                <select
                  value={eventId ?? ''}
                  onChange={(e) => setEventId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  <option value="">-- Pilih Event / Pameran --</option>
                  {events.map((ev) => (
                    <option key={ev.event_id} value={ev.event_id}>
                      {ev.nama_event}
                    </option>
                  ))}
                </select>
              ) : (
                <AppDateInput
                  value={neededDate}
                  onChange={(val) => setNeededDate(val)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                />
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Barang yang Diminta</span>
              <CrudButton
                variant="indigoSoft"
                size="xs"
                icon="add"
                onClick={() => setLines([...lines, { kode_produk: '', qty_requested: 10, est_unit_cost: 0 }])}
              >
                Tambah Baris
              </CrudButton>
            </div>

            {lines.map((ln, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={ln.kode_produk}
                  onChange={(e) => {
                    const code = e.target.value;
                    const p = products.find((x) => x.kode_produk === code);
                    const next = [...lines];
                    next[idx] = { ...ln, kode_produk: code, est_unit_cost: p?.hpp ?? ln.est_unit_cost };
                    setLines(next);
                  }}
                  className="col-span-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Produk --</option>
                  {products.map((p) => (
                    <option key={p.kode_produk} value={p.kode_produk}>
                      {p.kode_produk} — {p.nama_produk}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={ln.qty_requested}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, qty_requested: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Qty"
                  className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-right"
                />
                <input
                  type="number"
                  min={0}
                  value={ln.est_unit_cost}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, est_unit_cost: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Estimasi HPP"
                  className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-right"
                />
                <div className="col-span-1 flex justify-center">
                  <ActionIconButton
                    icon="delete"
                    tone="rose"
                    title="Hapus Baris"
                    disabled={lines.length === 1}
                    onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoApprove}
                  onChange={(e) => setAutoApprove(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                Langsung Approve (siap diterima via GRN)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan permintaan / lokasi pameran..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs w-64"
              />
            </div>
            <CrudButton
              variant="primary"
              icon="save"
              loading={createMut.isPending}
              loadingText="Menyimpan..."
              onClick={handleSubmit}
            >
              Simpan Inventory Request
            </CrudButton>
          </div>
        </div>
      )}

      <DataGridTable
        rows={irGrid.visibleRows}
        exportRows={irGrid.sortedRows}
        columns={irColumns}
        getRowId={(ir) => ir.request_id}
        loading={isLoading}
        sortKey={irGrid.sortKey}
        sortDir={irGrid.sortDir}
        onSort={irGrid.toggleSort}
        showInlineFilter
        columnFilters={irGrid.columnFilters}
        onColumnFilterChange={irGrid.setColumnFilter}
        activeRowId={selectedId}
        onRowClick={(ir) => setSelectedId(ir.request_id)}
        hasMore={irGrid.hasMore}
        onLoadMore={irGrid.loadMore}
        exportTitle="Daftar Inventory Request (IR)"
        exportFileName="scm-inventory-requests"
        emptyText="Belum ada Inventory Request. Buat permintaan stok toko atau support pameran di sini."
      />

      {irDetail && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-xs">
              Detail Permintaan: <span className="font-mono text-indigo-600">{irDetail.request_no}</span> — {irDetail.request_warehouse_name}
            </div>
            <div className="flex items-center gap-2">
              <CrudButton
                variant="primary"
                size="xs"
                icon="print"
                onClick={() => setPrintDocs([buildInventoryRequestPrintableDoc(irDetail, { org, branding, warehouses })])}
              >
                Cetak / PDF Permintaan
              </CrudButton>
              <ActionIconButton icon="close" title="Tutup Detail" onClick={() => setSelectedId(null)} />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-100 dark:divide-slate-800">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-1.5 text-left">Produk</th>
                  <th className="py-1.5 text-right">Diminta</th>
                  <th className="py-1.5 text-right">Sudah Diterima (GRN)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(irDetail.items ?? []).map((it) => (
                  <tr key={it.request_item_id}>
                    <td className="py-1.5 font-medium">{it.kode_produk} — {it.nama_produk}</td>
                    <td className="py-1.5 text-right font-mono">{it.qty_requested}</td>
                    <td className="py-1.5 text-right font-mono text-emerald-600 font-bold">{it.qty_fulfilled}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => {
          if (!cancelTarget) return;
          statusMut.mutate({ id: cancelTarget.request_id, st: 'CANCELLED' });
          setCancelTarget(null);
        }}
        title="Batalkan Inventory Request?"
        message={
          cancelTarget ? (
            <>
              Dokumen permintaan <b className="font-mono">{cancelTarget.request_no}</b> ({cancelTarget.request_warehouse_name}) akan dibatalkan dan tidak dapat diproses ke GRN.
            </>
          ) : null
        }
        confirmLabel="Ya, Batalkan IR"
        tone="danger"
      />

      {printDocs && (
        <Suspense fallback={null}>
          <PrintDocumentViewer
            open={Boolean(printDocs)}
            documents={printDocs}
            defaultPaper="A4_PORTRAIT"
            onClose={() => setPrintDocs(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
