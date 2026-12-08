import { lazy, Suspense, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import { backofficeApi, type StockTransfer, type WarehouseItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../common/PrintDocumentViewer';
import { useBrandingStore } from '../../../store/brandingStore';
import {
  ActionIconButton,
  CrudButton,
  DataGridTable,
  FeedbackAlert,
  FilterToolbar,
  RowActionGroup,
  StatusBadge,
  useDataGrid,
  type DataGridColumn,
} from '../../ui';
import { buildStockTransferPrintableDoc } from './scmPrintDocs';

const PrintDocumentViewer = lazy(() =>
  import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

interface SCMTransferTabProps {
  warehouses: WarehouseItem[];
}

interface TransferDraftLine {
  kode_produk: string;
  qty_requested: number;
  transfer_price: number;
}

export function SCMTransferTab({ warehouses }: SCMTransferTabProps) {
  const qc = useQueryClient();
  const [modeFilter, setModeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const branding = useBrandingStore((s) => s.branding);
  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const handlePrintTransfer = async (id: number) => {
    try {
      const full = await backofficeApi.getStockTransfer(id);
      setPrintDocs([buildStockTransferPrintableDoc(full, { org, branding, warehouses })]);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal memuat surat jalan transfer');
    }
  };

  const [fromWhId, setFromWhId] = useState<number>(warehouses[0]?.warehouse_id ?? 0);
  const [toWhId, setToWhId] = useState<number>(warehouses[1]?.warehouse_id ?? 0);
  const [autoShip, setAutoShip] = useState(true);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<TransferDraftLine[]>([{ kode_produk: '', qty_requested: 1, transfer_price: 0 }]);

  const { data: trRes, isLoading } = useQuery({
    queryKey: ['bo-scm-transfers', modeFilter, statusFilter],
    queryFn: () => backofficeApi.listStockTransfers({ transfer_mode: modeFilter, status: statusFilter }),
  });
  const { data: productsRes } = useQuery({
    queryKey: ['bo-products-scm-pick'],
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 500 }),
    staleTime: 60_000,
  });
  const { data: trDetail } = useQuery({
    queryKey: ['bo-scm-transfer-detail', selectedId],
    queryFn: () => backofficeApi.getStockTransfer(selectedId!),
    enabled: Boolean(selectedId),
  });

  const fromWh = useMemo(() => warehouses.find((w) => w.warehouse_id === fromWhId), [warehouses, fromWhId]);
  const toWh = useMemo(() => warehouses.find((w) => w.warehouse_id === toWhId), [warehouses, toWhId]);
  const isInterCompany = Boolean(fromWh && toWh && fromWh.entity_id !== toWh.entity_id);

  const createMut = useMutation({
    mutationFn: backofficeApi.createStockTransfer,
    onSuccess: (created) => {
      setCreating(false);
      setErrMsg(null);
      setNotes('');
      setSelectedId(created.transfer_id);
      setLines([{ kode_produk: '', qty_requested: 1, transfer_price: 0 }]);
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfers'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal membuat transfer stok'),
  });

  const shipMut = useMutation({
    mutationFn: (id: number) => backofficeApi.shipStockTransfer(id),
    onSuccess: () => {
      setErrMsg(null);
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfers'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfer-detail'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal mengirim transfer'),
  });

  const receiveMut = useMutation({
    mutationFn: (id: number) => backofficeApi.receiveStockTransfer(id, {}),
    onSuccess: () => {
      setErrMsg(null);
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfers'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfer-detail'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-supplier-stock-sales'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal menerima transfer'),
  });

  const products = productsRes?.items ?? [];
  const rows = trRes?.items ?? [];

  const transferColumns = useMemo<DataGridColumn<StockTransfer>[]>(
    () => [
      {
        key: 'transfer_no',
        header: 'No. Transfer',
        accessor: (tr) => `${tr.transfer_no} ${tr.transfer_date}`,
        render: (tr) => (
          <div>
            <div className="font-mono font-bold text-slate-900 dark:text-white">{tr.transfer_no}</div>
            <div className="text-[10px] text-slate-400">{tr.transfer_date}</div>
          </div>
        ),
      },
      {
        key: 'transfer_mode',
        header: 'Mode',
        accessor: (tr) => `${tr.transfer_mode} ${tr.interco_invoice_no ?? ''}`,
        render: (tr) => (
          <div>
            <StatusBadge
              tone={tr.transfer_mode === 'INTER_COMPANY' ? 'violet' : 'sky'}
              label={tr.transfer_mode === 'INTER_COMPANY' ? 'ANTAR PT' : 'INTERNAL'}
            />
            {tr.interco_invoice_no && (
              <div className="text-[10px] font-mono text-purple-600 dark:text-purple-400 mt-0.5">
                IC: {tr.interco_invoice_no}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'from_warehouse_name',
        header: 'Dari Gudang (PT Asal)',
        accessor: (tr) => `${tr.from_warehouse_name} ${tr.from_entity_name ?? ''}`,
        render: (tr) => (
          <div>
            <div className="font-semibold">{tr.from_warehouse_name}</div>
            <div className="text-[10px] text-slate-400">{tr.from_entity_name}</div>
          </div>
        ),
      },
      {
        key: 'to_warehouse_name',
        header: 'Ke Gudang (PT Tujuan)',
        accessor: (tr) => `${tr.to_warehouse_name} ${tr.to_entity_name ?? ''}`,
        render: (tr) => (
          <div>
            <div className="font-semibold">{tr.to_warehouse_name}</div>
            <div className="text-[10px] text-slate-400">{tr.to_entity_name}</div>
          </div>
        ),
      },
      {
        key: 'total_qty_shipped',
        header: 'Qty Kirim / Terima',
        align: 'right',
        accessor: (tr) => `${tr.total_qty_shipped} / ${tr.total_qty_received}`,
        render: (tr) => (
          <span className="font-mono font-semibold tabular-nums">
            {tr.total_qty_shipped} / {tr.total_qty_received}
          </span>
        ),
      },
      {
        key: 'total_value',
        header: 'Nilai',
        isMoney: true,
        align: 'right',
        render: (tr) => <span className="font-bold tabular-nums">{formatCurrency(tr.total_value)}</span>,
      },
      {
        key: 'status',
        header: 'Status',
        align: 'center',
        render: (tr) => <StatusBadge status={tr.status} dot />,
      },
      {
        key: '_actions',
        header: 'Aksi',
        align: 'right',
        sortable: false,
        filterable: false,
        render: (tr) => (
          <RowActionGroup
            onView={() => setSelectedId(tr.transfer_id)}
            viewTitle="Lihat Detail Transfer"
            onPrint={() => void handlePrintTransfer(tr.transfer_id)}
            printTitle="Cetak Surat Jalan Transfer Stok"
            extra={
              <>
                {tr.status === 'DRAFT' && (
                  <CrudButton
                    variant="warning"
                    size="xs"
                    icon="scm"
                    disabled={shipMut.isPending}
                    onClick={() => shipMut.mutate(tr.transfer_id)}
                  >
                    Kirim
                  </CrudButton>
                )}
                {tr.status === 'IN_TRANSIT' && (
                  <CrudButton
                    variant="success"
                    size="xs"
                    icon="success"
                    disabled={receiveMut.isPending}
                    onClick={() => receiveMut.mutate(tr.transfer_id)}
                  >
                    Terima
                  </CrudButton>
                )}
              </>
            }
          />
        ),
      },
    ],
    [shipMut.isPending, receiveMut.isPending, org, branding, warehouses],
  );

  const trGrid = useDataGrid({
    rows,
    columns: transferColumns,
    getRowId: (tr) => tr.transfer_id,
    pageSize: 50,
  });

  const handleSubmit = () => {
    const valid = lines.filter((l) => l.kode_produk.trim() && l.qty_requested > 0);
    if (!fromWhId || !toWhId || fromWhId === toWhId) {
      setErrMsg('Gudang asal dan gudang tujuan wajib dipilih dan harus berbeda.');
      return;
    }
    if (valid.length === 0) {
      setErrMsg('Minimal 1 produk harus dimasukkan ke daftar transfer.');
      return;
    }
    createMut.mutate({
      from_warehouse_id: fromWhId,
      to_warehouse_id: toWhId,
      auto_ship: autoShip,
      notes,
      items: valid,
    });
  };

  return (
    <div className="space-y-4">
      <FilterToolbar
        searchValue={trGrid.globalQuery}
        onSearchChange={trGrid.setGlobalQuery}
        searchPlaceholder="Cari No. Transfer / Gudang / PT..."
        hasActiveFilter={modeFilter !== 'ALL' || statusFilter !== 'ALL' || trGrid.globalQuery !== ''}
        onResetFilter={() => {
          setModeFilter('ALL');
          setStatusFilter('ALL');
          trGrid.setGlobalQuery('');
        }}
        actions={
          <CrudButton
            variant={creating ? 'secondary' : 'primary'}
            icon={creating ? 'cancel' : 'scm'}
            onClick={() => {
              setErrMsg(null);
              if (!fromWhId && warehouses[0]) setFromWhId(warehouses[0].warehouse_id);
              if (!toWhId && warehouses[1]) setToWhId(warehouses[1].warehouse_id);
              setCreating((v) => !v);
            }}
          >
            {creating ? 'Tutup Form Transfer' : 'Buat Transfer Antar Gudang / PT'}
          </CrudButton>
        }
      >
        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="ALL">Semua Mode Transfer</option>
          <option value="INTERNAL">Internal (1 Entitas / PT)</option>
          <option value="INTER_COMPANY">Inter-Company (Antar PT)</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="ALL">Semua Status</option>
          <option value="DRAFT">Draft</option>
          <option value="IN_TRANSIT">Dalam Pengiriman (In-Transit)</option>
          <option value="RECEIVED">Diterima Penuh</option>
        </select>
      </FilterToolbar>

      {errMsg && (
        <FeedbackAlert tone="error" onDismiss={() => setErrMsg(null)}>
          {errMsg}
        </FeedbackAlert>
      )}

      {creating && (
        <div className="rounded-2xl border border-sky-200 dark:border-sky-900 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-sm text-sky-900 dark:text-sky-200">
              Transfer Stok Antar Gudang / Cabang / Antar Entitas (PT)
            </div>
            {isInterCompany && (
              <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 dark:bg-purple-950/70 px-3 py-1 text-[11px] font-bold text-purple-700 dark:text-purple-300">
                <Building2 className="h-3.5 w-3.5" /> Terdeteksi Transfer ANTAR-PT (Auto Inter-Company Settlement)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Gudang Asal (Pengirim) *</label>
              <select
                value={fromWhId}
                onChange={(e) => setFromWhId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                {warehouses.map((w) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    [{w.entity_code || 'PT'}] {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Gudang Tujuan (Penerima) *</label>
              <select
                value={toWhId}
                onChange={(e) => setToWhId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                {warehouses.map((w) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    [{w.entity_code || 'PT'}] {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Catatan Pengiriman</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="No. resi / ekspedisi / keperluan..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Item Barang yang Ditransfer</span>
              <CrudButton
                variant="indigoSoft"
                size="xs"
                icon="add"
                onClick={() => setLines([...lines, { kode_produk: '', qty_requested: 1, transfer_price: 0 }])}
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
                    next[idx] = { ...ln, kode_produk: code, transfer_price: p?.hpp ?? ln.transfer_price };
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
                  value={ln.transfer_price}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, transfer_price: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder={isInterCompany ? 'Harga Transfer Antar PT' : 'HPP / Nilai'}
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
                checked={autoShip}
                onChange={(e) => setAutoShip(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              Langsung Kirim Sekarang (potong stok gudang asal → status IN_TRANSIT)
            </label>
            <CrudButton
              variant="primary"
              icon="save"
              loading={createMut.isPending}
              loadingText="Memproses..."
              onClick={handleSubmit}
            >
              Simpan Transfer Stok
            </CrudButton>
          </div>
        </div>
      )}

      <DataGridTable
        rows={trGrid.visibleRows}
        exportRows={trGrid.sortedRows}
        columns={transferColumns}
        getRowId={(tr) => tr.transfer_id}
        loading={isLoading}
        sortKey={trGrid.sortKey}
        sortDir={trGrid.sortDir}
        onSort={trGrid.toggleSort}
        showInlineFilter
        columnFilters={trGrid.columnFilters}
        onColumnFilterChange={trGrid.setColumnFilter}
        activeRowId={selectedId}
        onRowClick={(tr) => setSelectedId(tr.transfer_id)}
        hasMore={trGrid.hasMore}
        onLoadMore={trGrid.loadMore}
        exportTitle="Daftar Transfer Antar Gudang & PT"
        exportFileName="scm-stock-transfers"
        emptyText="Belum ada dokumen transfer antar gudang / antar PT."
      />

      {trDetail && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-xs">
              Detail Transfer: <span className="font-mono text-sky-600">{trDetail.transfer_no}</span> ({trDetail.from_warehouse_name} → {trDetail.to_warehouse_name})
            </div>
            <div className="flex items-center gap-2">
              <CrudButton
                variant="primary"
                size="xs"
                icon="print"
                onClick={() => setPrintDocs([buildStockTransferPrintableDoc(trDetail, { org, branding, warehouses })])}
              >
                Cetak Surat Jalan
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
                  <th className="py-1.5 text-right">Dikirim</th>
                  <th className="py-1.5 text-right">Diterima</th>
                  <th className="py-1.5 text-right">Harga Transfer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(trDetail.items ?? []).map((it) => (
                  <tr key={it.transfer_item_id}>
                    <td className="py-1.5 font-medium">{it.kode_produk} — {it.nama_produk}</td>
                    <td className="py-1.5 text-right font-mono">{it.qty_requested}</td>
                    <td className="py-1.5 text-right font-mono text-amber-600">{it.qty_shipped}</td>
                    <td className="py-1.5 text-right font-mono text-emerald-600 font-bold">{it.qty_received}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatCurrency(it.transfer_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
