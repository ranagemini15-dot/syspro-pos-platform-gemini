import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Send, Truck, X } from 'lucide-react';
import { backofficeApi, type ASNShipment, type PurchaseOrder } from '../../lib/backofficeApi';

interface SupplierASNCreateModalProps {
  po: PurchaseOrder;
  onClose: () => void;
  onCreated: (asn: ASNShipment) => void;
}

interface DraftASNLine {
  po_item_id: number;
  kode_produk: string;
  nama_produk: string;
  uom: string;
  qty_remaining: number;
  qty_shipped: number;
  batch_no: string;
  expiry_date: string;
}

export function SupplierASNCreateModal({ po, onClose, onCreated }: SupplierASNCreateModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [supplierSJNo, setSupplierSJNo] = useState('');
  const [shipDate, setShipDate] = useState(today);
  const [etaDate, setEtaDate] = useState(po.supplier_eta_date || po.expected_date || today);
  const [carrierName, setCarrierName] = useState('');
  const [trackingNo, setTrackingNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [totalColli, setTotalColli] = useState(1);
  const [notes, setNotes] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [lines, setLines] = useState<DraftASNLine[]>(() =>
    (po.items ?? [])
      .map((it) => {
        const rem = Math.max(0, it.qty_ordered - it.qty_received);
        return {
          po_item_id: it.po_item_id,
          kode_produk: it.kode_produk,
          nama_produk: it.nama_produk || it.kode_produk,
          uom: it.uom || 'PCS',
          qty_remaining: rem,
          qty_shipped: rem,
          batch_no: '',
          expiry_date: '',
        };
      })
      .filter((l) => l.qty_remaining > 0),
  );

  const createMut = useMutation({
    mutationFn: backofficeApi.createSupplierPortalASN,
    onSuccess: (created) => {
      onCreated(created);
    },
    onError: (e: Error) => {
      setErrMsg(e.message || 'Gagal menerbitkan e-Surat Jalan (ASN)');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = lines.filter((l) => l.qty_shipped > 0);
    if (valid.length === 0) {
      setErrMsg('Minimal 1 produk harus memiliki Qty Kirim > 0.');
      return;
    }
    setErrMsg(null);
    createMut.mutate({
      po_id: po.po_id,
      supplier_sj_no: supplierSJNo.trim() || undefined,
      ship_date: shipDate,
      eta_date: etaDate || undefined,
      carrier_name: carrierName.trim() || undefined,
      tracking_no: trackingNo.trim() || undefined,
      driver_name: driverName.trim() || undefined,
      driver_phone: driverPhone.trim() || undefined,
      total_colli: Math.max(1, totalColli),
      notes: notes.trim() || undefined,
      items: valid.map((l) => ({
        po_item_id: l.po_item_id,
        kode_produk: l.kode_produk,
        qty_shipped: l.qty_shipped,
        batch_no: l.batch_no.trim() || undefined,
        expiry_date: l.expiry_date || undefined,
      })),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 flex items-center justify-center">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Terbitkan e-Surat Jalan (ASN) ber-QR — {po.po_no}
              </h3>
              <p className="text-[11px] text-slate-500">
                Tujuan: {po.warehouse_name || po.warehouse_code} • Sistem otomatis menerbitkan QR Code untuk Scan-to-Receive di gudang.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {errMsg && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2 font-semibold">
              {errMsg}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                No. Surat Jalan Supplier
              </label>
              <input
                type="text"
                value={supplierSJNo}
                onChange={(e) => setSupplierSJNo(e.target.value)}
                placeholder="Mis. SJ/2026/001"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tanggal Kirim
              </label>
              <input
                type="date"
                value={shipDate}
                onChange={(e) => setShipDate(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Estimasi Tiba (ETA)
              </label>
              <input
                type="date"
                value={etaDate}
                onChange={(e) => setEtaDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Jumlah Koli / Dus
              </label>
              <input
                type="number"
                min={1}
                value={totalColli}
                onChange={(e) => setTotalColli(Number(e.target.value) || 1)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Ekspedisi / Armada
              </label>
              <input
                type="text"
                value={carrierName}
                onChange={(e) => setCarrierName(e.target.value)}
                placeholder="Armada Sendiri / JNE Cargo"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                No. Resi / Plat Armada
              </label>
              <input
                type="text"
                value={trackingNo}
                onChange={(e) => setTrackingNo(e.target.value)}
                placeholder="D 1234 ABC / Resi"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Nama Supir / Kurir
              </label>
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Opsional"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                No. WA / HP Supir
              </label>
              <input
                type="text"
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                placeholder="08..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 px-3">SKU / Produk</th>
                  <th className="py-2 px-3 text-right">Sisa PO</th>
                  <th className="py-2 px-3 text-right w-28">Qty Kirim</th>
                  <th className="py-2 px-3 w-32">No. Batch</th>
                  <th className="py-2 px-3 w-36">Expiry Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      Seluruh item PO ini sudah selesai diterima.
                    </td>
                  </tr>
                ) : (
                  lines.map((line, idx) => (
                    <tr key={line.po_item_id}>
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">{line.nama_produk}</div>
                        <div className="font-mono text-[10px] text-slate-400">{line.kode_produk}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-slate-500 tabular-nums">
                        {line.qty_remaining} {line.uom}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          step="1"
                          value={line.qty_shipped}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setLines((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, qty_shipped: val } : row)),
                            );
                          }}
                          className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right font-bold"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={line.batch_no}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, batch_no: e.target.value } : row)),
                            )
                          }
                          placeholder="Batch..."
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="date"
                          value={line.expiry_date}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, expiry_date: e.target.value } : row)),
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Catatan Pengiriman (Opsional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Mis. Barang dikirim dalam 2 batch, harap hubungi driver sebelum bongkar"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold text-slate-600 dark:text-slate-300"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={createMut.isPending || lines.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 font-bold shadow-sm"
            >
              <Send className="h-3.5 w-3.5" />
              {createMut.isPending ? 'Menerbitkan QR...' : 'Terbitkan e-Surat Jalan & QR Code'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
