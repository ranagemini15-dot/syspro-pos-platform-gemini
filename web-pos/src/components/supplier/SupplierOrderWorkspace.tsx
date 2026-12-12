import { AppDateInput } from '../ui/AppDateInput';
import { getAppTodayIso } from '../../lib/regional';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Eye,
  Package,
  Printer,
  QrCode,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  backofficeApi,
  resolvePublicMediaUrl,
  type ASNShipment,
  type GoodsReceipt,
  type PurchaseOrder,
  type SupplierPortalGRNRow,
  type SupplierPortalPORow,
} from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import { useDocumentPrintStudio } from '../../hooks/useDocumentPrintStudio';
import { buildGRNPrintableDoc, buildPurchaseOrderPrintableDoc } from '../backoffice/scm/scmPrintDocs';
import { SupplierASNCreateModal } from './SupplierASNCreateModal';
import { SupplierASNQRModal } from './SupplierASNQRModal';

interface SupplierOrderWorkspaceProps {
  posList: SupplierPortalPORow[];
  grnList: SupplierPortalGRNRow[];
}

const ACK_META: Record<string, { label: string; cls: string }> = {
  PENDING: {
    label: 'Menunggu Konfirmasi',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
  ACKNOWLEDGED: {
    label: 'Dikonfirmasi',
    cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  PARTIAL_ACK: {
    label: 'Konfirmasi Parsial',
    cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  REJECTED: {
    label: 'Ditolak Supplier',
    cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
};

export function SupplierOrderWorkspace({ posList, grnList }: SupplierOrderWorkspaceProps) {
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [ackPO, setAckPO] = useState<PurchaseOrder | null>(null);
  const [ackStatus, setAckStatus] = useState<'ACKNOWLEDGED' | 'PARTIAL_ACK' | 'REJECTED'>('ACKNOWLEDGED');
  const [ackETA, setAckETA] = useState('');
  const [ackNote, setAckNote] = useState('');

  const [asnDraftPO, setAsnDraftPO] = useState<PurchaseOrder | null>(null);
  const [viewingASN, setViewingASN] = useState<ASNShipment | null>(null);
  const [viewingGRN, setViewingGRN] = useState<GoodsReceipt | null>(null);
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();

  const { data: asnsRes } = useQuery({
    queryKey: ['supplier-portal-asns'],
    queryFn: () => backofficeApi.listSupplierPortalASNs(),
  });
  const asnList = asnsRes?.items ?? [];

  const ackMut = useMutation({
    mutationFn: ({ poId, status, eta, note }: { poId: number; status: 'ACKNOWLEDGED' | 'PARTIAL_ACK' | 'REJECTED'; eta: string; note: string }) =>
      backofficeApi.acknowledgeSupplierPortalPO(poId, {
        ack_status: status,
        eta_date: eta || undefined,
        note: note.trim() || undefined,
      }),
    onSuccess: (updated) => {
      setAckPO(null);
      setFeedback({ type: 'ok', text: `PO ${updated.po_no} berhasil dikonfirmasi (${updated.supplier_ack_status}).` });
      void qc.invalidateQueries({ queryKey: ['supplier-portal-orders'] });
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message || 'Gagal mengkonfirmasi PO' }),
  });

  const cancelAsnMut = useMutation({
    mutationFn: (asnId: number) => backofficeApi.cancelSupplierPortalASN(asnId),
    onSuccess: (updated) => {
      setFeedback({ type: 'ok', text: `e-Surat Jalan ${updated.asn_no} berhasil dibatalkan.` });
      void qc.invalidateQueries({ queryKey: ['supplier-portal-asns'] });
      void qc.invalidateQueries({ queryKey: ['supplier-portal-orders'] });
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message || 'Gagal membatalkan ASN' }),
  });

  const openAckModal = async (poId: number) => {
    try {
      const detail = await backofficeApi.getSupplierPortalPODetail(poId);
      setAckPO(detail);
      setAckStatus(
        (detail.supplier_ack_status === 'PARTIAL_ACK' || detail.supplier_ack_status === 'REJECTED'
          ? detail.supplier_ack_status
          : 'ACKNOWLEDGED') as 'ACKNOWLEDGED' | 'PARTIAL_ACK' | 'REJECTED',
      );
      setAckETA(detail.supplier_eta_date || detail.expected_date || getAppTodayIso());
      setAckNote(detail.supplier_ack_note || '');
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat detail PO' });
    }
  };

  const openCreateASN = async (poId: number) => {
    try {
      const detail = await backofficeApi.getSupplierPortalPODetail(poId);
      setAsnDraftPO(detail);
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat detail PO' });
    }
  };

  const handlePrintPO = async (poId: number) => {
    try {
      const detail = await backofficeApi.getSupplierPortalPODetail(poId);
      openPrintStudio(buildPurchaseOrderPrintableDoc(detail));
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Gagal mencetak PDF PO' });
    }
  };

  const handleOpenASNQR = async (asnId: number) => {
    try {
      const detail = await backofficeApi.getSupplierPortalASN(asnId);
      setViewingASN(detail);
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat e-Surat Jalan' });
    }
  };

  const handleOpenGRN = async (grnId: number, autoPrint: boolean) => {
    try {
      const detail = await backofficeApi.getSupplierPortalGRNDetail(grnId);
      if (autoPrint) {
        openPrintStudio(buildGRNPrintableDoc(detail));
      } else {
        setViewingGRN(detail);
      }
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat detail GRN' });
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl px-4 py-2.5 font-semibold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* SECTION 1: PURCHASE ORDERS (ACKNOWLEDGE & CREATE ASN) */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-extrabold text-sm flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-indigo-600" />
              1. Purchase Order Masuk — Konfirmasi Digital ({posList.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Konfirmasi ketersediaan & ETA pengiriman, lalu terbitkan e-Surat Jalan (ASN) ber-QR tanpa kertas.
            </p>
          </div>
        </div>

        {posList.length === 0 ? (
          <div className="py-8 text-center text-slate-400">Belum ada Purchase Order yang diterbitkan.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {posList.map((po) => {
              const ackInfo = ACK_META[po.supplier_ack_status || 'PENDING'] ?? ACK_META.PENDING;
              const canShip = po.status !== 'RECEIVED' && po.status !== 'CANCELLED' && po.total_qty_order > po.total_qty_recv;
              return (
                <div key={po.po_id} className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-slate-900 dark:text-white">{po.po_number}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                        {po.status}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ackInfo.cls}`}>
                        {ackInfo.label}
                      </span>
                      {(po.asn_count ?? 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">
                          {po.asn_count} e-SJ/ASN
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Tgl PO: {po.po_date}
                      {po.supplier_eta_date
                        ? ` • ETA Supplier: ${po.supplier_eta_date}`
                        : po.expected_date
                          ? ` • Target Tiba: ${po.expected_date}`
                          : ''}
                      {po.warehouse_name ? ` • Tujuan: ${po.warehouse_name}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {po.total_items} SKU • Order: <b>{po.total_qty_order}</b> pcs • Diterima:{' '}
                      <b className="text-emerald-600">{po.total_qty_recv}</b> pcs • Nilai:{' '}
                      <b className="text-indigo-700 dark:text-indigo-400">{formatCurrency(po.grand_total)}</b>
                    </div>
                    {po.supplier_ack_note && (
                      <div className="text-[11px] italic text-slate-500">Catatan konfirmasi: “{po.supplier_ack_note}”</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {po.status !== 'RECEIVED' && po.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => void openAckModal(po.po_id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 px-3 py-1.5 font-bold"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {po.supplier_ack_status === 'PENDING' ? 'Konfirmasi PO' : 'Ubah Konfirmasi'}
                      </button>
                    )}
                    {canShip && (
                      <button
                        type="button"
                        onClick={() => void openCreateASN(po.po_id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 font-bold shadow-2xs"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Buat e-Surat Jalan (ASN)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handlePrintPO(po.po_id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      PDF PO
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2 & 3: e-SURAT JALAN (ASN) & BERITA ACARA GRN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* ASN LIST */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xs">
          <h2 className="font-extrabold text-sm flex items-center gap-2">
            <QrCode className="h-4 w-4 text-sky-600" />
            2. e-Surat Jalan Digital / ASN ber-QR ({asnList.length})
          </h2>
          {asnList.length === 0 ? (
            <div className="py-8 text-center text-slate-400">
              Belum ada e-Surat Jalan (ASN). Klik <b>Buat e-Surat Jalan (ASN)</b> pada PO di atas.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {asnList.map((a) => (
                <div key={a.asn_id} className="py-3 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{a.asn_no}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {a.qr_token}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          a.status === 'RECEIVED'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : a.status === 'CANCELLED'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                        }`}
                      >
                        {a.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      PO: <b>{a.po_no || '—'}</b> • Kirim: {a.ship_date}
                      {a.eta_date ? ` • ETA: ${a.eta_date}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {a.item_count} SKU • Kirim: <b>{a.total_qty}</b> pcs • Diterima: <b>{a.total_received}</b> pcs
                      {a.grn_no ? ` • GRN: ${a.grn_no}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleOpenASNQR(a.asn_id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-1.5 text-[11px] font-bold"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      QR / Cetak
                    </button>
                    {a.status === 'SHIPPED' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Batalkan e-Surat Jalan ${a.asn_no}?`)) {
                            cancelAsnMut.mutate(a.asn_id);
                          }
                        }}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="Batalkan ASN"
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* GRN & DISCREPANCY LIST */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xs">
          <h2 className="font-extrabold text-sm flex items-center gap-2">
            <Package className="h-4 w-4 text-emerald-600" />
            3. Berita Acara Penerimaan Barang / GRN ({grnList.length})
          </h2>
          {grnList.length === 0 ? (
            <div className="py-8 text-center text-slate-400">Belum ada dokumen penerimaan barang (GRN).</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {grnList.map((g) => (
                <div key={g.grn_id} className="py-3 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{g.grn_number}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                        {g.status}
                      </span>
                      {g.has_discrepancy && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
                          <AlertTriangle className="h-3 w-3" />
                          Ada Selisih / Foto Bukti
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Tgl: {g.grn_date}
                      {g.po_number ? ` • PO: ${g.po_number}` : ''}
                      {g.asn_number ? ` • ASN: ${g.asn_number}` : ''}
                      {g.reference_doc_no ? ` • SJ: ${g.reference_doc_no}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {g.total_items} SKU • Diterima: <b>{g.total_qty_recv}</b> pcs •{' '}
                      <b className="text-emerald-700 dark:text-emerald-400">{formatCurrency(g.grand_total)}</b>
                    </div>
                    {g.discrepancy_summary && (
                      <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                        Selisih: {g.discrepancy_summary}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleOpenGRN(g.grn_id, false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Detail
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenGRN(g.grn_id, true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-[11px] font-bold"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      PDF GRN
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* PO ACKNOWLEDGE MODAL */}
      {ackPO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-extrabold">Konfirmasi Digital Purchase Order — {ackPO.po_no}</h3>
                <p className="text-[11px] text-slate-500">
                  {ackPO.item_count} SKU • Total {ackPO.total_ordered} pcs • {formatCurrency(ackPO.grand_total)}
                </p>
              </div>
              <button type="button" onClick={() => setAckPO(null)} className="p-1 rounded-lg text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500">
                      <th className="py-1.5 px-3">Produk</th>
                      <th className="py-1.5 px-3 text-right">Order</th>
                      <th className="py-1.5 px-3 text-right">Harga</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(ackPO.items ?? []).map((it) => (
                      <tr key={it.po_item_id}>
                        <td className="py-1.5 px-3">
                          <div className="font-semibold">{it.nama_produk}</div>
                          <div className="font-mono text-[10px] text-slate-400">{it.kode_produk}</div>
                        </td>
                        <td className="py-1.5 px-3 text-right font-bold">{it.qty_ordered}</td>
                        <td className="py-1.5 px-3 text-right tabular-nums">{formatCurrency(it.unit_cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold mb-1">Status Konfirmasi</label>
                  <select
                    value={ackStatus}
                    onChange={(e) => setAckStatus(e.target.value as 'ACKNOWLEDGED' | 'PARTIAL_ACK' | 'REJECTED')}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-semibold"
                  >
                    <option value="ACKNOWLEDGED">Disetujui Penuh (Siap Kirim)</option>
                    <option value="PARTIAL_ACK">Disetujui Sebagian (Kirim Bertahap)</option>
                    <option value="REJECTED">Ditolak / Stok Kosong</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">Komitmen Tanggal Tiba (ETA)</label>
                  <AppDateInput
                    value={ackETA}
                    onChange={(val) => setAckETA(val)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-1">Catatan ke Tim Purchasing / Gudang</label>
                <textarea
                  rows={2}
                  value={ackNote}
                  onChange={(e) => setAckNote(e.target.value)}
                  placeholder="Mis. Siap dikirim besok pagi via armada sendiri"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAckPO(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={ackMut.isPending}
                  onClick={() => ackMut.mutate({ poId: ackPO.po_id, status: ackStatus, eta: ackETA, note: ackNote })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {ackMut.isPending ? 'Menyimpan...' : 'Simpan Konfirmasi PO'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GRN DETAIL & DISCREPANCY PHOTO MODAL */}
      {viewingGRN && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-extrabold flex items-center gap-2">
                  Berita Acara Penerimaan — {viewingGRN.grn_no}
                  {viewingGRN.has_discrepancy && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                      ADA SELISIH
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Tgl: {viewingGRN.grn_date} • Gudang: {viewingGRN.warehouse_name} • PO: {viewingGRN.po_no || '—'}
                  {viewingGRN.asn_no ? ` • ASN: ${viewingGRN.asn_no}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setViewingGRN(null)} className="p-1 rounded-lg text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {viewingGRN.has_discrepancy && viewingGRN.discrepancy_summary && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-rose-800 dark:text-rose-200">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" />
                    Ringkasan Berita Acara Selisih (Discrepancy)
                  </div>
                  <div className="mt-1 text-[11px]">{viewingGRN.discrepancy_summary}</div>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 px-3">SKU / Produk</th>
                      <th className="py-2 px-3 text-right">Kirim</th>
                      <th className="py-2 px-3 text-right">Terima Baik</th>
                      <th className="py-2 px-3 text-right">Rusak</th>
                      <th className="py-2 px-3">Selisih & Foto Bukti</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(viewingGRN.items ?? []).map((it) => (
                      <tr key={it.grn_item_id}>
                        <td className="py-2 px-3">
                          <div className="font-bold">{it.nama_produk || it.kode_produk}</div>
                          <div className="font-mono text-[10px] text-slate-400">{it.kode_produk}</div>
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">{it.qty_expected ?? '—'}</td>
                        <td className="py-2 px-3 text-right font-bold tabular-nums text-emerald-600">{it.qty_received}</td>
                        <td className="py-2 px-3 text-right font-bold tabular-nums text-rose-600">
                          {it.qty_damaged || 0}
                        </td>
                        <td className="py-2 px-3">
                          {it.discrepancy_reason ? (
                            <div className="space-y-1">
                              <span className="inline-block px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                                {it.discrepancy_reason}
                              </span>
                              {it.discrepancy_note && (
                                <div className="text-[11px] text-slate-600 dark:text-slate-300">{it.discrepancy_note}</div>
                              )}
                              {it.discrepancy_photo_url && (
                                <a
                                  href={resolvePublicMediaUrl(it.discrepancy_photo_url)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 hover:underline"
                                >
                                  <Camera className="h-3.5 w-3.5" />
                                  Lihat Foto Bukti Gudang
                                </a>
                              )}
                            </div>
                          ) : (
                            <span className="text-emerald-600 font-semibold">Sesuai</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setViewingGRN(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => openPrintStudio(buildGRNPrintableDoc(viewingGRN))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-bold"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak PDF Berita Acara GRN
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CREATE ASN MODAL */}
      {asnDraftPO && (
        <SupplierASNCreateModal
          po={asnDraftPO}
          onClose={() => setAsnDraftPO(null)}
          onCreated={(created) => {
            setAsnDraftPO(null);
            setViewingASN(created);
            setFeedback({
              type: 'ok',
              text: `e-Surat Jalan ${created.asn_no} berhasil diterbitkan! QR Token: ${created.qr_token}`,
            });
            void qc.invalidateQueries({ queryKey: ['supplier-portal-asns'] });
            void qc.invalidateQueries({ queryKey: ['supplier-portal-orders'] });
          }}
        />
      )}

      {/* ASN QR MODAL */}
      {viewingASN && <SupplierASNQRModal asn={viewingASN} onClose={() => setViewingASN(null)} />}

      {/* STANDARD PRINT DOCUMENT VIEWER FOR PO & GRN PDF */}
      {PrintStudioPortal}
    </div>
  );
}
