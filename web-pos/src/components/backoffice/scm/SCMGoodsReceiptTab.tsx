import { lazy, Suspense, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Camera, Eye, PackageCheck, Plus, Printer, Trash2, Upload, X } from 'lucide-react';
import {
  backofficeApi,
  GRN_SOURCE_META,
  resolvePublicMediaUrl,
  type ASNShipment,
  type GoodsReceipt,
  type GRNReceiptSource,
  type OrgEntityOption,
  type WarehouseItem,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { ImportedInventoryRow, InventoryImportParseResult } from '../../../lib/inventoryImportUtils';
import type { PrintableDocument } from '../../common/PrintDocumentViewer';
import { useBrandingStore } from '../../../store/brandingStore';
import { buildGRNPrintableDoc } from './scmPrintDocs';
import { SCMScanASNBar } from './SCMScanASNBar';

const InventoryImportModal = lazy(() =>
  import('../../common/InventoryImportModal').then((m) => ({ default: m.InventoryImportModal })),
);
const PrintDocumentViewer = lazy(() =>
  import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

interface SCMGoodsReceiptTabProps {
  entities: OrgEntityOption[];
  warehouses: WarehouseItem[];
  preselectedPoId?: number | null;
  preselectedRequestId?: number | null;
  onClearPreselected?: () => void;
}

interface GRNDraftLine {
  po_item_id?: number | null;
  asn_item_id?: number | null;
  request_item_id?: number | null;
  kode_produk: string;
  nama_produk?: string;
  kode_barcode?: string;
  kode_isbn?: string;
  satuan?: string;
  location_id?: number | null;
  qty_expected?: number;
  qty_received: number;
  qty_damaged?: number;
  unit_cost: number;
  batch_no: string;
  expiry_date: string;
  discrepancy_reason?: string;
  discrepancy_note?: string;
  discrepancy_photo_url?: string;
  showDiscrepancy?: boolean;
}

export function SCMGoodsReceiptTab({
  entities,
  warehouses,
  preselectedPoId,
  preselectedRequestId,
  onClearPreselected,
}: SCMGoodsReceiptTabProps) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [selectedGrnId, setSelectedGrnId] = useState<number | null>(null);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const branding = useBrandingStore((s) => s.branding);
  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const [receiptSource, setReceiptSource] = useState<GRNReceiptSource>('INVENTORY_REQUEST');
  const [poId, setPoId] = useState<number | null>(null);
  const [activeASN, setActiveASN] = useState<ASNShipment | null>(null);
  const [requestId, setRequestId] = useState<number | null>(null);
  const [sourceEntityId, setSourceEntityId] = useState<number | null>(null);
  const [eventId, setEventId] = useState<number | null>(null);
  const [warehouseId, setWarehouseId] = useState<number>(warehouses[0]?.warehouse_id ?? 0);
  const [kodeSuplier, setKodeSuplier] = useState('');
  const [supplierDocNo, setSupplierDocNo] = useState('');
  const [landedCostAdd, setLandedCostAdd] = useState(0);
  const [updateHPP, setUpdateHPP] = useState(true);
  const [autoPrintPDF, setAutoPrintPDF] = useState(true);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<GRNDraftLine[]>([
    { kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' },
  ]);

  const { data: grnRes, isLoading } = useQuery({
    queryKey: ['bo-scm-grns', search],
    queryFn: () => backofficeApi.listGoodsReceipts({ q: search }),
  });
  const { data: openPosRes } = useQuery({
    queryKey: ['bo-scm-pos-open'],
    queryFn: () => backofficeApi.listPurchaseOrders({ status: 'ALL' }),
  });
  const { data: openIrsRes } = useQuery({
    queryKey: ['bo-scm-irs-open'],
    queryFn: () => backofficeApi.listInventoryRequests({ status: 'ALL' }),
  });
  const { data: suppliersRes } = useQuery({
    queryKey: ['bo-suppliers-scm'],
    queryFn: () => backofficeApi.listSuppliers(),
    staleTime: 60_000,
  });
  const { data: eventsRes } = useQuery({
    queryKey: ['bo-events-scm-pick'],
    queryFn: () => backofficeApi.listEvents(),
    staleTime: 60_000,
  });
  const { data: productsRes } = useQuery({
    queryKey: ['bo-products-scm-pick'],
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 500 }),
    staleTime: 60_000,
  });
  const { data: locationsRes } = useQuery({
    queryKey: ['bo-warehouse-locations', warehouseId],
    queryFn: () => backofficeApi.listWarehouseLocations(warehouseId, false),
    enabled: warehouseId > 0,
  });
  const { data: grnDetail } = useQuery({
    queryKey: ['bo-scm-grn-detail', selectedGrnId],
    queryFn: () => backofficeApi.getGoodsReceipt(selectedGrnId!),
    enabled: Boolean(selectedGrnId),
  });

  const loadFromPO = async (targetPoId: number) => {
    try {
      const po = await backofficeApi.getPurchaseOrder(targetPoId);
      setReceiptSource('FROM_PO');
      setPoId(po.po_id);
      setRequestId(null);
      setWarehouseId(po.warehouse_id);
      setKodeSuplier(po.kode_suplier);
      const remaining = (po.items ?? [])
        .filter((it) => it.qty_ordered > it.qty_received)
        .map((it) => ({
          po_item_id: it.po_item_id,
          kode_produk: it.kode_produk,
          nama_produk: it.nama_produk,
          qty_expected: Math.max(0, it.qty_ordered - it.qty_received),
          qty_received: Math.max(0, it.qty_ordered - it.qty_received),
          qty_damaged: 0,
          unit_cost: it.unit_cost,
          batch_no: '',
          expiry_date: '',
        }));
      setLines(
        remaining.length > 0
          ? remaining
          : [{ kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' }],
      );
      setActiveASN(null);
      setCreating(true);
      setErrMsg(null);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal memuat item PO');
    }
  };

  const loadFromASN = (asn: ASNShipment) => {
    setActiveASN(asn);
    setReceiptSource(asn.po_id ? 'FROM_PO' : 'DIRECT_SUPPLIER');
    setPoId(asn.po_id ?? null);
    setRequestId(null);
    setWarehouseId(asn.warehouse_id || warehouses[0]?.warehouse_id || 0);
    setKodeSuplier(asn.kode_suplier);
    setSupplierDocNo(asn.supplier_sj_no || asn.asn_no);
    const asnLines: GRNDraftLine[] = (asn.items ?? [])
      .map((it) => {
        const rem = Math.max(0, it.qty_shipped - it.qty_received);
        return {
          po_item_id: it.po_item_id ?? null,
          asn_item_id: it.asn_item_id,
          kode_produk: it.kode_produk,
          nama_produk: it.nama_produk,
          kode_barcode: it.kode_barcode,
          satuan: it.uom,
          qty_expected: rem,
          qty_received: rem,
          qty_damaged: 0,
          unit_cost: it.unit_cost,
          batch_no: it.batch_no || '',
          expiry_date: it.expiry_date || '',
        };
      })
      .filter((l) => (l.qty_expected ?? 0) > 0);
    setLines(
      asnLines.length > 0
        ? asnLines
        : [{ kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' }],
    );
    setCreating(true);
    setErrMsg(null);
    setInfoMsg(
      `QR e-Surat Jalan ${asn.asn_no} (${asn.supplier_name || asn.kode_suplier}) berhasil dimuat (${asnLines.length} SKU). Verifikasi fisik lalu klik Posting GRN.`,
    );
  };

  const handleUploadDiscrepancyPhoto = async (idx: number, file: File) => {
    setUploadingIdx(idx);
    setErrMsg(null);
    try {
      const res = await backofficeApi.uploadGRNDiscrepancyPhoto(file);
      setLines((prev) =>
        prev.map((row, i) => (i === idx ? { ...row, discrepancy_photo_url: res.photo_url } : row)),
      );
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal mengunggah foto bukti selisih');
    } finally {
      setUploadingIdx(null);
    }
  };

  const loadFromRequest = async (targetReqId: number) => {
    try {
      const ir = await backofficeApi.getInventoryRequest(targetReqId);
      setReceiptSource(ir.request_type === 'EVENT_SUPPORT' ? 'EVENT_SUPPORT' : 'INVENTORY_REQUEST');
      setRequestId(ir.request_id);
      setPoId(null);
      setWarehouseId(ir.request_warehouse_id);
      setSourceEntityId(ir.source_entity_id ?? null);
      setEventId(ir.event_id ?? null);
      const remaining = (ir.items ?? [])
        .filter((it) => it.qty_requested > it.qty_fulfilled)
        .map((it) => ({
          request_item_id: it.request_item_id,
          kode_produk: it.kode_produk,
          nama_produk: it.nama_produk,
          qty_received: Math.max(0, it.qty_requested - it.qty_fulfilled),
          unit_cost: it.est_unit_cost,
          batch_no: '',
          expiry_date: '',
        }));
      setLines(
        remaining.length > 0
          ? remaining
          : [{ kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' }],
      );
      setCreating(true);
      setErrMsg(null);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal memuat item Inventory Request');
    }
  };

  useEffect(() => {
    if (preselectedPoId) {
      void loadFromPO(preselectedPoId);
      onClearPreselected?.();
    } else if (preselectedRequestId) {
      void loadFromRequest(preselectedRequestId);
      onClearPreselected?.();
    }
  }, [preselectedPoId, preselectedRequestId]);

  const handlePrintGRN = async (grnId: number) => {
    try {
      const full = await backofficeApi.getGoodsReceipt(grnId);
      setPrintDocs([buildGRNPrintableDoc(full, { org, branding, warehouses })]);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal memuat dokumen cetak GRN');
    }
  };

  const handleConfirmImport = (parsed: InventoryImportParseResult, validRows: ImportedInventoryRow[]) => {
    if (parsed.header.no_faktur) setSupplierDocNo(parsed.header.no_faktur);
    if (parsed.header.keterangan) setNotes(parsed.header.keterangan);
    if (parsed.header.kode_cabang) {
      const matchWh = warehouses.find(
        (w) =>
          w.warehouse_code.toLowerCase() === parsed.header.kode_cabang?.toLowerCase() ||
          w.outlet_code?.toLowerCase() === parsed.header.kode_cabang?.toLowerCase(),
      );
      if (matchWh) setWarehouseId(matchWh.warehouse_id);
    }
    const importedLines: GRNDraftLine[] = validRows.map((r) => ({
      kode_produk: r.kode_produk,
      nama_produk: r.nama_produk,
      kode_barcode: r.kode_barcode,
      kode_isbn: r.kode_isbn,
      satuan: r.satuan,
      qty_received: r.qty,
      unit_cost: r.harga_beli,
      batch_no: '',
      expiry_date: '',
    }));
    setLines((prev) => {
      const nonEmpty = prev.filter((l) => l.kode_produk.trim() !== '');
      return [...nonEmpty, ...importedLines];
    });
    setShowImport(false);
    setCreating(true);
    setInfoMsg(
      `${validRows.length} item berhasil diimpor dari ${parsed.fileName} (${parsed.fileType}). Pilih sumber penerimaan lalu klik Posting GRN.`,
    );
  };

  const createMut = useMutation({
    mutationFn: backofficeApi.createGoodsReceipt,
    onSuccess: (created) => {
      setCreating(false);
      setPoId(null);
      setActiveASN(null);
      setRequestId(null);
      setSupplierDocNo('');
      setLandedCostAdd(0);
      setNotes('');
      setErrMsg(null);
      setInfoMsg(
        `Dokumen GRN ${created.grn_no} berhasil diposting & menambah stok gudang/POS${created.has_discrepancy ? ' (dengan Berita Acara Selisih tercatat ke Portal Supplier)' : ''}.`,
      );
      setSelectedGrnId(created.grn_id);
      setLines([{ kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' }]);
      if (autoPrintPDF) {
        setPrintDocs([buildGRNPrintableDoc(created, { org, branding, warehouses })]);
      }
      void qc.invalidateQueries({ queryKey: ['bo-scm-grns'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-pos'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-asns-shipped'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-irs'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-supplier-stock-sales'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal mencatat penerimaan barang'),
  });

  const openPos = (openPosRes?.items ?? []).filter((p) => p.status === 'APPROVED' || p.status === 'PARTIAL_RECEIVED');
  const openIrs = (openIrsRes?.items ?? []).filter((r) => r.status === 'APPROVED' || r.status === 'PARTIAL_FULFILLED');
  const suppliers = suppliersRes?.items ?? [];
  const events = eventsRes?.items ?? [];
  const products = productsRes?.items ?? [];
  const locations = locationsRes?.items ?? [];
  const rows = grnRes?.items ?? [];

  const handleSubmit = () => {
    const wh = warehouseId || warehouses[0]?.warehouse_id || 0;
    const valid = lines.filter((l) => l.kode_produk.trim() && (l.qty_received > 0 || (l.qty_damaged ?? 0) > 0));
    if (!wh || valid.length === 0) {
      setErrMsg('Gudang penerima dan minimal 1 item penerimaan wajib diisi.');
      return;
    }
    createMut.mutate({
      receipt_source: receiptSource,
      po_id: receiptSource === 'FROM_PO' ? poId : null,
      asn_id: activeASN?.asn_id ?? null,
      request_id: receiptSource === 'INVENTORY_REQUEST' || receiptSource === 'EVENT_SUPPORT' ? requestId : null,
      source_entity_id:
        receiptSource === 'INTERNAL_PUSH' || receiptSource === 'EVENT_SUPPORT' || receiptSource === 'INVENTORY_REQUEST'
          ? sourceEntityId
          : null,
      event_id: receiptSource === 'EVENT_SUPPORT' ? eventId : null,
      warehouse_id: wh,
      kode_suplier: kodeSuplier || undefined,
      supplier_doc_no: supplierDocNo || undefined,
      landed_cost_add: landedCostAdd,
      update_hpp: updateHPP,
      notes,
      items: valid.map((l) => ({
        po_item_id: l.po_item_id ?? null,
        asn_item_id: l.asn_item_id ?? null,
        request_item_id: l.request_item_id ?? null,
        location_id: l.location_id ?? null,
        kode_produk: l.kode_produk,
        nama_produk: l.nama_produk,
        kode_barcode: l.kode_barcode,
        kode_isbn: l.kode_isbn,
        satuan: l.satuan,
        qty_expected: l.qty_expected ?? 0,
        qty_received: l.qty_received,
        qty_damaged: l.qty_damaged ?? 0,
        unit_cost: l.unit_cost,
        batch_no: l.batch_no || undefined,
        expiry_date: l.expiry_date || undefined,
        discrepancy_reason: l.discrepancy_reason || undefined,
        discrepancy_note: l.discrepancy_note || undefined,
        discrepancy_photo_url: l.discrepancy_photo_url || undefined,
      })),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari No. GRN / Request / Surat Jalan / Supplier..."
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-72"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setErrMsg(null);
              setShowImport(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 px-3.5 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
          >
            <Upload className="h-3.5 w-3.5" /> Import Excel / XML
          </button>
          <button
            type="button"
            onClick={() => {
              setErrMsg(null);
              setInfoMsg(null);
              setWarehouseId((prev) => prev || warehouses[0]?.warehouse_id || 0);
              setCreating((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 shadow-sm"
          >
            {creating ? <X className="h-3.5 w-3.5" /> : <PackageCheck className="h-3.5 w-3.5" />}
            {creating ? 'Tutup Form GRN' : 'Catat Penerimaan Barang (GRN)'}
          </button>
        </div>
      </div>

      {infoMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {infoMsg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errMsg}
        </div>
      )}

      {creating && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-sm text-emerald-900 dark:text-emerald-200">
              Form Penerimaan Barang (GRN — Multi-Sumber: IR / Drop Group / Support Event / PO / Supplier)
            </div>
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 dark:border-indigo-700 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
            >
              <Upload className="h-3 w-3" /> Import Item dari Excel/XML
            </button>
          </div>

          {/* Paperless Scan QR e-Surat Jalan (ASN Supplier) */}
          <SCMScanASNBar
            activeASN={activeASN}
            onASNLoaded={loadFromASN}
            onClearASN={() => setActiveASN(null)}
          />

          {/* 5 Source Selector Pills */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {(Object.keys(GRN_SOURCE_META) as GRNReceiptSource[]).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setReceiptSource(src)}
                className={`text-left rounded-xl border p-2.5 text-[11px] font-bold transition ${
                  receiptSource === src
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 ring-1 ring-emerald-500'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50'
                }`}
              >
                {GRN_SOURCE_META[src].label}
              </button>
            ))}
          </div>

          {/* Context-sensitive source controls */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Gudang Penerima *</label>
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

            {receiptSource === 'INVENTORY_REQUEST' || receiptSource === 'EVENT_SUPPORT' ? (
              <div>
                <label className="block text-[11px] font-bold mb-1">Tarik dari Inventory Request</label>
                <select
                  value={requestId ?? ''}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    if (id > 0) void loadFromRequest(id);
                    else setRequestId(null);
                  }}
                  className="w-full rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  <option value="">-- Tanpa Referensi IR (Input Langsung) --</option>
                  {openIrs.map((ir) => (
                    <option key={ir.request_id} value={ir.request_id}>
                      {ir.request_no} — {ir.request_warehouse_name}
                    </option>
                  ))}
                </select>
              </div>
            ) : receiptSource === 'FROM_PO' ? (
              <div>
                <label className="block text-[11px] font-bold mb-1">Tarik dari Purchase Order (PO)</label>
                <select
                  value={poId ?? ''}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    if (id > 0) void loadFromPO(id);
                    else setPoId(null);
                  }}
                  className="w-full rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  <option value="">-- Pilih PO Disetujui --</option>
                  {openPos.map((p) => (
                    <option key={p.po_id} value={p.po_id}>
                      {p.po_no} — {p.supplier_name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold mb-1">Supplier Eksternal / Internal</label>
                <select
                  value={kodeSuplier}
                  onChange={(e) => setKodeSuplier(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  <option value="">-- Pilih Supplier (Opsional) --</option>
                  {suppliers.map((s) => (
                    <option key={s.kode_suplier} value={s.kode_suplier}>
                      {s.kode_suplier} — {s.nama_suplier}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {receiptSource === 'INTERNAL_PUSH' || receiptSource === 'EVENT_SUPPORT' || receiptSource === 'INVENTORY_REQUEST' ? (
              <div>
                <label className="block text-[11px] font-bold mb-1">PT / Unit Pengirim (Satu Group)</label>
                <select
                  value={sourceEntityId ?? ''}
                  onChange={(e) => setSourceEntityId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full rounded-lg border border-purple-300 dark:border-purple-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  <option value="">-- Pilih PT / Unit Group --</option>
                  {entities.map((ent) => (
                    <option key={ent.entity_id} value={ent.entity_id}>
                      {ent.entity_code} — {ent.entity_name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold mb-1">Supplier</label>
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
            )}

            {receiptSource === 'EVENT_SUPPORT' ? (
              <div>
                <label className="block text-[11px] font-bold mb-1">Event / Pameran</label>
                <select
                  value={eventId ?? ''}
                  onChange={(e) => setEventId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  <option value="">-- Pilih Event Pameran --</option>
                  {events.map((ev) => (
                    <option key={ev.event_id} value={ev.event_id}>
                      {ev.nama_event}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold mb-1">No. Surat Jalan / DO</label>
                <input
                  type="text"
                  value={supplierDocNo}
                  onChange={(e) => setSupplierDocNo(e.target.value)}
                  placeholder="SJ / DO dari Group / Supplier"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {receiptSource === 'EVENT_SUPPORT' && (
              <div>
                <label className="block text-[11px] font-bold mb-1">No. Surat Jalan / DO</label>
                <input
                  type="text"
                  value={supplierDocNo}
                  onChange={(e) => setSupplierDocNo(e.target.value)}
                  placeholder="SJ-EVENT-..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                />
              </div>
            )}
            <div>
              <label className="block text-[11px] font-bold mb-1">Biaya Ongkir / Landed Cost (Rp)</label>
              <input
                type="number"
                min={0}
                value={landedCostAdd}
                onChange={(e) => setLandedCostAdd(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-right"
              />
            </div>
            <div className={receiptSource === 'EVENT_SUPPORT' ? '' : 'md:col-span-2'}>
              <label className="block text-[11px] font-bold mb-1">Catatan Penerimaan</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Kiriman drop internal tanpa PO dari PT Sygma untuk jualan reguler / pameran..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Barang Diterima ({lines.length} baris)</span>
              <button
                type="button"
                onClick={() =>
                  setLines([
                    ...lines,
                    { kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
              >
                <Plus className="h-3 w-3" /> Tambah Item
              </button>
            </div>

            {lines.map((ln, idx) => {
              const isImportedNew = ln.kode_produk && !products.some((p) => p.kode_produk === ln.kode_produk);
              const qtyExp = ln.qty_expected ?? 0;
              const qtyDmg = ln.qty_damaged ?? 0;
              const hasLineDiff =
                (qtyExp > 0 && ln.qty_received !== qtyExp) ||
                qtyDmg > 0 ||
                Boolean(ln.discrepancy_reason) ||
                Boolean(ln.showDiscrepancy);
              return (
                <div
                  key={idx}
                  className={`rounded-xl p-2 space-y-2 border transition ${
                    hasLineDiff
                      ? 'border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20'
                      : 'border-transparent'
                  }`}
                >
                  <div className="grid grid-cols-12 gap-2 items-center">
                    {isImportedNew ? (
                      <div className="col-span-4 rounded-lg border border-amber-300 bg-amber-50/50 dark:bg-amber-950/30 px-2 py-1.5 text-xs">
                        <span className="font-mono font-bold">{ln.kode_produk}</span> — {ln.nama_produk || 'SKU Baru'}
                      </div>
                    ) : (
                      <select
                        value={ln.kode_produk}
                        onChange={(e) => {
                          const code = e.target.value;
                          const p = products.find((x) => x.kode_produk === code);
                          const next = [...lines];
                          next[idx] = { ...ln, kode_produk: code, unit_cost: p?.hpp ?? ln.unit_cost };
                          setLines(next);
                        }}
                        className="col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                      >
                        <option value="">-- Produk --</option>
                        {products.map((p) => (
                          <option key={p.kode_produk} value={p.kode_produk}>
                            {p.kode_produk} — {p.nama_produk}
                          </option>
                        ))}
                      </select>
                    )}
                    <select
                      value={ln.location_id ?? ''}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...ln, location_id: e.target.value ? Number(e.target.value) : null };
                        setLines(next);
                      }}
                      className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                    >
                      <option value="">Rak Default</option>
                      {locations.map((loc) => (
                        <option key={loc.location_id} value={loc.location_id}>
                          {loc.location_code}
                        </option>
                      ))}
                    </select>
                    <div className="col-span-1">
                      <input
                        type="number"
                        min={0}
                        value={ln.qty_received}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...ln, qty_received: Number(e.target.value) || 0 };
                          setLines(next);
                        }}
                        title={qtyExp > 0 ? `Qty Kirim ASN/PO: ${qtyExp}` : 'Qty Diterima Baik'}
                        placeholder="Qty"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-right font-bold"
                      />
                      {qtyExp > 0 && (
                        <div className="text-[9px] text-right text-slate-400 font-mono">Kirim: {qtyExp}</div>
                      )}
                    </div>
                    <input
                      type="number"
                      min={0}
                      value={ln.unit_cost}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...ln, unit_cost: Number(e.target.value) || 0 };
                        setLines(next);
                      }}
                      placeholder="HPP"
                      className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-right"
                    />
                    <input
                      type="text"
                      value={ln.batch_no}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...ln, batch_no: e.target.value };
                        setLines(next);
                      }}
                      placeholder="Batch"
                      className="col-span-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                    />
                    <input
                      type="date"
                      value={ln.expiry_date}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...ln, expiry_date: e.target.value };
                        setLines(next);
                      }}
                      className="col-span-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1.5 text-[11px]"
                    />
                    <div className="col-span-1 flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...lines];
                          next[idx] = { ...ln, showDiscrepancy: !ln.showDiscrepancy };
                          setLines(next);
                        }}
                        title="Catat Selisih / Barang Rusak + Foto Bukti"
                        className={`rounded-lg p-1.5 ${
                          hasLineDiff
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'
                            : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                        disabled={lines.length === 1}
                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {hasLineDiff && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-1.5 border-t border-amber-200/80 dark:border-amber-800/60 text-[11px]">
                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-bold text-amber-800 dark:text-amber-300 mb-0.5">
                          Qty Rusak / Reject
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={ln.qty_damaged ?? 0}
                          onChange={(e) => {
                            const next = [...lines];
                            next[idx] = { ...ln, qty_damaged: Math.max(0, Number(e.target.value) || 0) };
                            setLines(next);
                          }}
                          className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 px-2 py-1 text-right font-bold"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <label className="block text-[10px] font-bold text-amber-800 dark:text-amber-300 mb-0.5">
                          Alasan Selisih (Discrepancy)
                        </label>
                        <select
                          value={ln.discrepancy_reason ?? ''}
                          onChange={(e) => {
                            const next = [...lines];
                            next[idx] = { ...ln, discrepancy_reason: e.target.value };
                            setLines(next);
                          }}
                          className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 px-2 py-1"
                        >
                          <option value="">-- Otomatis Deteksi --</option>
                          <option value="SHORTAGE">SHORTAGE (Kurang Kirim)</option>
                          <option value="OVERAGE">OVERAGE (Lebih Kirim)</option>
                          <option value="DAMAGED">DAMAGED (Rusak / Cacat)</option>
                          <option value="WRONG_ITEM">WRONG_ITEM (Salah SKU)</option>
                          <option value="EXPIRED">EXPIRED (Kedaluwarsa)</option>
                        </select>
                      </div>
                      <div className="md:col-span-4">
                        <label className="block text-[10px] font-bold text-amber-800 dark:text-amber-300 mb-0.5">
                          Catatan Berita Acara Selisih
                        </label>
                        <input
                          type="text"
                          value={ln.discrepancy_note ?? ''}
                          onChange={(e) => {
                            const next = [...lines];
                            next[idx] = { ...ln, discrepancy_note: e.target.value };
                            setLines(next);
                          }}
                          placeholder="Mis. 2 dus basah/penyok saat bongkar"
                          className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 px-2 py-1"
                        />
                      </div>
                      <div className="md:col-span-3 flex flex-col justify-end">
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1 cursor-pointer rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1.5 font-bold">
                            <Camera className="h-3.5 w-3.5" />
                            {uploadingIdx === idx ? 'Mengunggah...' : ln.discrepancy_photo_url ? 'Ganti Foto' : 'Foto Bukti'}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              disabled={uploadingIdx === idx}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void handleUploadDiscrepancyPhoto(idx, f);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {ln.discrepancy_photo_url && (
                            <a
                              href={resolvePublicMediaUrl(ln.discrepancy_photo_url)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] font-bold text-indigo-600 hover:underline"
                            >
                              Lihat Foto
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateHPP}
                  onChange={(e) => setUpdateHPP(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                Perbarui HPP Master Produk sesuai landed cost
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPrintPDF}
                  onChange={(e) => setAutoPrintPDF(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                Buka PDF GRN otomatis setelah posting
              </label>
            </div>
            <button
              type="button"
              disabled={createMut.isPending}
              onClick={handleSubmit}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {createMut.isPending ? 'Memproses Stok...' : 'Posting Penerimaan Barang (GRN)'}
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70">
            <tr>
              <th className="px-3 py-2.5 text-left font-bold">No. GRN</th>
              <th className="px-3 py-2.5 text-left font-bold">Sumber Penerimaan</th>
              <th className="px-3 py-2.5 text-left font-bold">Pengirim / Ref.</th>
              <th className="px-3 py-2.5 text-left font-bold">Gudang Penerima</th>
              <th className="px-3 py-2.5 text-right font-bold">Total Qty</th>
              <th className="px-3 py-2.5 text-right font-bold">Nilai</th>
              <th className="px-3 py-2.5 text-right font-bold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">Memuat riwayat GRN...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">Belum ada dokumen GRN.</td>
              </tr>
            ) : (
              rows.map((g: GoodsReceipt) => {
                const sm = GRN_SOURCE_META[g.receipt_source as GRNReceiptSource] ?? {
                  shortLabel: g.receipt_source || 'GRN',
                  badgeClass: 'bg-slate-100 text-slate-700',
                };
                return (
                  <tr key={g.grn_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">{g.grn_no}</div>
                      <div className="text-[10px] text-slate-400">{g.grn_date}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${sm.badgeClass}`}>
                          {sm.shortLabel}
                        </span>
                        {g.has_discrepancy && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                            <AlertTriangle className="h-2.5 w-2.5" /> Selisih
                          </span>
                        )}
                      </div>
                      {g.event_name && <div className="text-[10px] text-amber-600 mt-0.5">{g.event_name}</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold">
                        {g.source_entity_name || g.supplier_name || 'Internal / Langsung'}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {[
                          g.po_no && `PO:${g.po_no}`,
                          g.asn_no && `ASN:${g.asn_no}`,
                          g.request_no && `IR:${g.request_no}`,
                          g.supplier_doc_no && `SJ:${g.supplier_doc_no}`,
                        ]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{g.warehouse_name}</div>
                      <div className="text-[10px] text-slate-400">{g.entity_name}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">{g.total_qty}</td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatCurrency(g.total_cost)}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedGrnId(g.grn_id)}
                          title="Lihat Detail"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePrintGRN(g.grn_id)}
                          title="Cetak Bukti Penerimaan Barang (Print / PDF)"
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                        >
                          <Printer className="h-3 w-3" /> Cetak
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {grnDetail && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="font-bold text-xs">
              Detail GRN: <span className="font-mono text-emerald-600">{grnDetail.grn_no}</span> ({grnDetail.warehouse_name})
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPrintDocs([buildGRNPrintableDoc(grnDetail, { org, branding, warehouses })])}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
              >
                <Printer className="h-3 w-3" /> Cetak Dokumen GRN
              </button>
              <button type="button" onClick={() => setSelectedGrnId(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-100 dark:divide-slate-800">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-1.5 text-left">Produk</th>
                  <th className="py-1.5 text-left">Rak</th>
                  <th className="py-1.5 text-left">Batch / Exp</th>
                  <th className="py-1.5 text-right">Qty Terima</th>
                  <th className="py-1.5 text-right">Landed Cost</th>
                  <th className="py-1.5 text-left">Selisih & Foto Bukti</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(grnDetail.items ?? []).map((it) => (
                  <tr key={it.grn_item_id}>
                    <td className="py-1.5 font-medium">{it.kode_produk} — {it.nama_produk}</td>
                    <td className="py-1.5 font-mono">{it.location_code || 'MAIN'}</td>
                    <td className="py-1.5 font-mono text-[11px]">{[it.batch_no, it.expiry_date].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="py-1.5 text-right font-mono font-bold text-emerald-600">
                      +{it.qty_received}
                      {(it.qty_damaged ?? 0) > 0 && (
                        <span className="ml-1 text-rose-600">({it.qty_damaged} rusak)</span>
                      )}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{formatCurrency(it.landed_unit_cost)}</td>
                    <td className="py-1.5 text-[11px]">
                      {it.discrepancy_reason ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold text-[10px]">
                            {it.discrepancy_reason}
                          </span>
                          {it.discrepancy_note && <span className="text-slate-600 dark:text-slate-300">{it.discrepancy_note}</span>}
                          {it.discrepancy_photo_url && (
                            <a
                              href={resolvePublicMediaUrl(it.discrepancy_photo_url)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline"
                            >
                              <Camera className="h-3 w-3" /> Foto Bukti
                            </a>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showImport && (
        <Suspense fallback={null}>
          <InventoryImportModal
            open={showImport}
            target="pembelian"
            products={products}
            defaultCabang={warehouses.find((w) => w.warehouse_id === warehouseId)?.outlet_code || 'PMR-007'}
            onClose={() => setShowImport(false)}
            onConfirm={handleConfirmImport}
          />
        </Suspense>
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
