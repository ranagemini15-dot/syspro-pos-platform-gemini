import { AppDateInput } from '../../ui/AppDateInput';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { backofficeApi, type PurchaseOrder, type WarehouseItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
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
import { buildPurchaseOrderPrintableDoc } from './scmPrintDocs';

const PrintDocumentViewer = lazy(() =>
  import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

interface SCMPurchaseOrderTabProps {
  warehouses: WarehouseItem[];
  onStartGRNFromPO: (poId: number) => void;
}

interface DraftLine {
  kode_produk: string;
  qty_ordered: number;
  unit_cost: number;
}

export function SCMPurchaseOrderTab({ warehouses, onStartGRNFromPO }: SCMPurchaseOrderTabProps) {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PurchaseOrder | null>(null);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const branding = useBrandingStore((s) => s.branding);
  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const handlePrintPO = async (id: number) => {
    try {
      const full = await backofficeApi.getPurchaseOrder(id);
      setPrintDocs([buildPurchaseOrderPrintableDoc(full, { org, branding, warehouses })]);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal memuat dokumen cetak PO');
    }
  };

  const [warehouseId, setWarehouseId] = useState<number>(warehouses[0]?.warehouse_id ?? 0);
  const [kodeSuplier, setKodeSuplier] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [autoApprove, setAutoApprove] = useState(true);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ kode_produk: '', qty_ordered: 1, unit_cost: 0 }]);

  const { data: poRes, isLoading } = useQuery({
    queryKey: ['bo-scm-pos', statusFilter, search],
    queryFn: () => backofficeApi.listPurchaseOrders({ status: statusFilter, q: search }),
  });
  const { data: suppliersRes } = useQuery({
    queryKey: ['bo-suppliers-scm'],
    queryFn: () => backofficeApi.listSuppliers(),
    staleTime: 60_000,
  });
  const { data: productsRes } = useQuery({
    queryKey: ['bo-products-scm-pick'],
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 500 }),
    staleTime: 60_000,
  });
  const { data: poDetail } = useQuery({
    queryKey: ['bo-scm-po-detail', selectedPoId],
    queryFn: () => backofficeApi.getPurchaseOrder(selectedPoId!),
    enabled: Boolean(selectedPoId),
  });

  const createMut = useMutation({
    mutationFn: backofficeApi.createPurchaseOrder,
    onSuccess: (created) => {
      setCreating(false);
      setErrMsg(null);
      setSelectedPoId(created.po_id);
      setLines([{ kode_produk: '', qty_ordered: 1, unit_cost: 0 }]);
      setNotes('');
      void qc.invalidateQueries({ queryKey: ['bo-scm-pos'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal membuat Purchase Order'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, st }: { id: number; st: string }) => backofficeApi.updatePurchaseOrderStatus(id, st),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['bo-scm-pos'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-po-detail'] });
    },
  });

  const suppliers = suppliersRes?.items ?? [];
  const products = productsRes?.items ?? [];
  const rows = poRes?.items ?? [];

  const poColumns = useMemo<DataGridColumn<PurchaseOrder>[]>(
    () => [
      {
        key: 'po_no',
        header: 'No. PO',
        render: (po) => <span className="font-mono font-bold text-slate-900 dark:text-white">{po.po_no}</span>,
      },
      {
        key: 'po_date',
        header: 'Tanggal',
        render: (po) => <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">{po.po_date}</span>,
      },
      {
        key: 'supplier_name',
        header: 'Supplier',
        accessor: (po) => `${po.supplier_name} ${po.kode_suplier}`,
        render: (po) => (
          <div>
            <div className="font-semibold text-slate-800 dark:text-slate-100">{po.supplier_name}</div>
            <div className="text-[10px] font-mono text-slate-400">{po.kode_suplier}</div>
          </div>
        ),
      },
      {
        key: 'warehouse_name',
        header: 'Entitas / Gudang',
        accessor: (po) => `${po.warehouse_name} ${po.entity_name ?? ''}`,
        render: (po) => (
          <div>
            <div className="font-medium text-slate-800 dark:text-slate-200">{po.warehouse_name}</div>
            <div className="text-[10px] text-slate-400">{po.entity_name}</div>
          </div>
        ),
      },
      {
        key: 'total_received',
        header: 'Progress Terima',
        align: 'right',
        accessor: (po) => `${po.total_received ?? 0} / ${po.total_ordered ?? 0}`,
        render: (po) => (
          <span className="font-mono font-semibold tabular-nums">
            {po.total_received ?? 0} / {po.total_ordered ?? 0}
          </span>
        ),
      },
      {
        key: 'grand_total',
        header: 'Grand Total',
        isMoney: true,
        align: 'right',
        render: (po) => <span className="font-bold tabular-nums">{formatCurrency(po.grand_total)}</span>,
      },
      {
        key: 'status',
        header: 'Status',
        align: 'center',
        render: (po) => (
          <div className="flex flex-col items-center gap-1">
            <StatusBadge status={po.status} dot />
            {po.status !== 'DRAFT' && (
              <StatusBadge
                tone={
                  po.supplier_ack_status === 'ACKNOWLEDGED'
                    ? 'emerald'
                    : po.supplier_ack_status === 'PARTIAL_ACK'
                      ? 'sky'
                      : po.supplier_ack_status === 'REJECTED'
                        ? 'rose'
                        : 'amber'
                }
                label={
                  po.supplier_ack_status === 'ACKNOWLEDGED'
                    ? `Supplier OK${po.supplier_eta_date ? ` · ETA ${po.supplier_eta_date}` : ''}`
                    : po.supplier_ack_status === 'PARTIAL_ACK'
                      ? 'Supplier Parsial'
                      : po.supplier_ack_status === 'REJECTED'
                        ? 'Ditolak Supplier'
                        : 'Menunggu Konfirmasi'
                }
              />
            )}
          </div>
        ),
      },
      {
        key: '_actions',
        header: 'Aksi',
        align: 'right',
        sortable: false,
        filterable: false,
        render: (po) => (
          <RowActionGroup
            onView={() => setSelectedPoId(po.po_id)}
            viewTitle="Lihat Detail PO"
            onPrint={() => void handlePrintPO(po.po_id)}
            printTitle="Cetak / Export PDF Purchase Order untuk dikirim ke Supplier"
            extra={
              <>
                {po.status === 'DRAFT' && (
                  <ActionIconButton
                    icon="success"
                    tone="emerald"
                    title="Approve PO"
                    onClick={() => statusMut.mutate({ id: po.po_id, st: 'APPROVED' })}
                  />
                )}
                {(po.status === 'APPROVED' || po.status === 'PARTIAL_RECEIVED') && (
                  <CrudButton
                    variant="success"
                    size="xs"
                    icon="inventory"
                    onClick={() => onStartGRNFromPO(po.po_id)}
                  >
                    Terima GRN
                  </CrudButton>
                )}
              </>
            }
            onDelete={po.status === 'DRAFT' ? () => setCancelTarget(po) : undefined}
            deleteTitle="Batalkan PO"
          />
        ),
      },
    ],
    [onStartGRNFromPO, org, branding, warehouses],
  );

  const poGrid = useDataGrid({
    rows,
    columns: poColumns,
    getRowId: (po) => po.po_id,
    pageSize: 50,
  });

  const handleSubmit = () => {
    const wh = warehouseId || warehouses[0]?.warehouse_id || 0;
    const validLines = lines.filter((l) => l.kode_produk.trim() && l.qty_ordered > 0);
    if (!wh || !kodeSuplier || validLines.length === 0) {
      setErrMsg('Gudang tujuan, supplier, dan minimal 1 produk wajib diisi.');
      return;
    }
    createMut.mutate({
      warehouse_id: wh,
      kode_suplier: kodeSuplier,
      expected_date: expectedDate || undefined,
      auto_approve: autoApprove,
      notes,
      items: validLines,
    });
  };

  return (
    <div className="space-y-4">
      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari No. PO / Supplier..."
        hasActiveFilter={search !== '' || statusFilter !== 'ALL'}
        onResetFilter={() => {
          setSearch('');
          setStatusFilter('ALL');
        }}
        actions={
          <CrudButton
            variant={creating ? 'secondary' : 'primary'}
            icon={creating ? 'cancel' : 'add'}
            onClick={() => {
              setErrMsg(null);
              setWarehouseId((prev) => prev || warehouses[0]?.warehouse_id || 0);
              setCreating((v) => !v);
            }}
          >
            {creating ? 'Tutup Form PO' : 'Buat Purchase Order (PO)'}
          </CrudButton>
        }
      >
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="ALL">Semua Status</option>
          <option value="DRAFT">Draft</option>
          <option value="APPROVED">Approved (Siap Terima)</option>
          <option value="PARTIAL_RECEIVED">Diterima Sebagian</option>
          <option value="RECEIVED">Selesai Diterima</option>
          <option value="CANCELLED">Dibatalkan</option>
        </select>
      </FilterToolbar>

      {errMsg && (
        <FeedbackAlert tone="error" onDismiss={() => setErrMsg(null)}>
          {errMsg}
        </FeedbackAlert>
      )}

      {creating && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
          <div className="font-extrabold text-sm text-indigo-900 dark:text-indigo-200">Form Purchase Order Baru ke Supplier</div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Gudang Tujuan *</label>
              <select
                value={warehouseId || warehouses[0]?.warehouse_id || ''}
                onChange={(e) => setWarehouseId(Number(e.target.value))}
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
              <label className="block text-[11px] font-bold mb-1">Supplier *</label>
              <select
                value={kodeSuplier}
                onChange={(e) => setKodeSuplier(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="">-- Pilih Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.kode_suplier} value={s.kode_suplier}>
                    {s.kode_suplier} — {s.nama_suplier}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Estimasi Tiba</label>
              <AppDateInput
                value={expectedDate}
                onChange={(val) => setExpectedDate(val)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Catatan</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="No. referensi / catatan kirim..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Item Barang Dipesan</span>
              <CrudButton
                variant="indigoSoft"
                size="xs"
                icon="add"
                onClick={() => setLines([...lines, { kode_produk: '', qty_ordered: 1, unit_cost: 0 }])}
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
                    next[idx] = { ...ln, kode_produk: code, unit_cost: p?.hpp ?? ln.unit_cost };
                    setLines(next);
                  }}
                  className="col-span-6 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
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
                  value={ln.qty_ordered}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, qty_ordered: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Qty"
                  className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-right"
                />
                <input
                  type="number"
                  min={0}
                  value={ln.unit_cost}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, unit_cost: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Harga Beli (HPP)"
                  className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-right"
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
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={autoApprove}
                onChange={(e) => setAutoApprove(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Langsung Approve PO (siap terima barang / GRN)
            </label>
            <div className="flex items-center gap-3">
              <span className="text-xs font-extrabold text-slate-800 dark:text-white">
                Estimasi Total: {formatCurrency(lines.reduce((a, b) => a + b.qty_ordered * b.unit_cost, 0))}
              </span>
              <CrudButton
                variant="primary"
                icon="save"
                loading={createMut.isPending}
                loadingText="Menyimpan..."
                onClick={handleSubmit}
              >
                Simpan Purchase Order
              </CrudButton>
            </div>
          </div>
        </div>
      )}

      <DataGridTable
        rows={poGrid.visibleRows}
        exportRows={poGrid.sortedRows}
        columns={poColumns}
        getRowId={(po) => po.po_id}
        loading={isLoading}
        sortKey={poGrid.sortKey}
        sortDir={poGrid.sortDir}
        onSort={poGrid.toggleSort}
        showInlineFilter
        columnFilters={poGrid.columnFilters}
        onColumnFilterChange={poGrid.setColumnFilter}
        activeRowId={selectedPoId}
        onRowClick={(po) => setSelectedPoId(po.po_id)}
        hasMore={poGrid.hasMore}
        onLoadMore={poGrid.loadMore}
        exportTitle="Daftar Purchase Order (PO)"
        exportFileName="scm-purchase-orders"
        emptyText='Belum ada Purchase Order. Klik "Buat Purchase Order (PO)" untuk memulai pengadaan ke supplier.'
      />

      {poDetail && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-xs text-slate-900 dark:text-white">
              Detail Item PO: <span className="font-mono text-indigo-600">{poDetail.po_no}</span> — {poDetail.supplier_name}
            </div>
            <div className="flex items-center gap-2">
              <CrudButton
                variant="primary"
                size="xs"
                icon="print"
                onClick={() => setPrintDocs([buildPurchaseOrderPrintableDoc(poDetail, { org, branding, warehouses })])}
              >
                Cetak / PDF Purchase Order
              </CrudButton>
              <ActionIconButton icon="close" title="Tutup Detail" onClick={() => setSelectedPoId(null)} />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-100 dark:divide-slate-800">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-1.5 text-left">Produk</th>
                  <th className="py-1.5 text-right">Dipesan</th>
                  <th className="py-1.5 text-right">Sudah Diterima</th>
                  <th className="py-1.5 text-right">Harga Beli</th>
                  <th className="py-1.5 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(poDetail.items ?? []).map((it) => (
                  <tr key={it.po_item_id}>
                    <td className="py-1.5 font-medium">{it.kode_produk} — {it.nama_produk}</td>
                    <td className="py-1.5 text-right font-mono">{it.qty_ordered}</td>
                    <td className="py-1.5 text-right font-mono text-emerald-600 font-bold">{it.qty_received}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatCurrency(it.unit_cost)}</td>
                    <td className="py-1.5 text-right font-bold tabular-nums">{formatCurrency(it.line_total)}</td>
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
          statusMut.mutate({ id: cancelTarget.po_id, st: 'CANCELLED' });
          setCancelTarget(null);
        }}
        title="Batalkan Purchase Order?"
        message={
          cancelTarget ? (
            <>
              Purchase Order <b className="font-mono">{cancelTarget.po_no}</b> ke supplier <b>{cancelTarget.supplier_name}</b> akan dibatalkan.
            </>
          ) : null
        }
        confirmLabel="Ya, Batalkan PO"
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
