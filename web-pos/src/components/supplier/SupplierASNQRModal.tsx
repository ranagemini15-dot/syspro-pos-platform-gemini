import { QRCodeSVG } from 'qrcode.react';
import { Printer, Truck, X } from 'lucide-react';
import type { ASNShipment } from '../../lib/backofficeApi';
import { useDocumentPrintStudio } from '../../hooks/useDocumentPrintStudio';
import { buildASNShipmentPrintableDoc } from '../backoffice/scm/scmPrintDocs';

interface SupplierASNQRModalProps {
  asn: ASNShipment;
  onClose: () => void;
}

const ASN_STATUS_STYLE: Record<string, string> = {
  SHIPPED: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  PARTIAL_RECEIVED: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  RECEIVED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  CANCELLED: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
};

export function SupplierASNQRModal({ asn, onClose }: SupplierASNQRModalProps) {
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                e-Surat Jalan Digital (ASN) — {asn.asn_no}
              </h3>
              <p className="text-[11px] text-slate-500">
                Scan QR Code ini di Gudang Penerima untuk pengisian GRN otomatis tanpa kertas.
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
          <div className="flex flex-col sm:flex-row items-center gap-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4">
            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs shrink-0 flex flex-col items-center">
              <QRCodeSVG value={asn.qr_token} size={140} level="M" includeMargin={false} />
              <div className="mt-2 font-mono text-[11px] font-extrabold text-slate-900 tracking-wider">
                {asn.qr_token}
              </div>
            </div>

            <div className="flex-1 grid grid-cols-2 gap-x-4 gap-y-2 w-full">
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-semibold">Status Pengiriman</div>
                <span
                  className={`inline-block mt-0.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    ASN_STATUS_STYLE[asn.status] ?? 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {asn.status}
                </span>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-semibold">Referensi PO</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white">{asn.po_no || '—'}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-semibold">Gudang Tujuan</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  {asn.warehouse_name || asn.warehouse_code || '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-semibold">No. SJ Supplier</div>
                <div className="font-mono">{asn.supplier_sj_no || '—'}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-semibold">Tgl Kirim / ETA</div>
                <div>
                  {asn.ship_date} / {asn.eta_date || '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-semibold">Kolli / Total Qty</div>
                <div className="font-bold">
                  {asn.total_colli} kolli • {asn.total_qty.toLocaleString('id-ID')} pcs
                </div>
              </div>
              {(asn.carrier_name || asn.tracking_no) && (
                <div className="col-span-2">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Ekspedisi &amp; Resi</div>
                  <div>{[asn.carrier_name, asn.tracking_no].filter(Boolean).join(' • ')}</div>
                </div>
              )}
              {(asn.driver_name || asn.driver_phone) && (
                <div className="col-span-2">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Supir / Armada</div>
                  <div>{[asn.driver_name, asn.driver_phone].filter(Boolean).join(' • ')}</div>
                </div>
              )}
              {asn.grn_no && (
                <div className="col-span-2">
                  <div className="text-[10px] uppercase text-emerald-600 font-semibold">Nomor GRN Penerimaan</div>
                  <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{asn.grn_no}</div>
                </div>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 px-3">SKU / Produk</th>
                  <th className="py-2 px-3">Batch / Expiry</th>
                  <th className="py-2 px-3 text-right">Qty Kirim</th>
                  <th className="py-2 px-3 text-right">Qty Diterima</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(asn.items ?? []).map((it) => (
                  <tr key={it.asn_item_id}>
                    <td className="py-2 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">{it.nama_produk}</div>
                      <div className="font-mono text-[10px] text-slate-400">{it.kode_produk}</div>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {[it.batch_no, it.expiry_date].filter(Boolean).join(' / ') || '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-extrabold tabular-nums">
                      {it.qty_shipped.toLocaleString('id-ID')} {it.uom}
                    </td>
                    <td className="py-2 px-3 text-right font-bold tabular-nums text-emerald-600">
                      {it.qty_received.toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold text-slate-600 dark:text-slate-300"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={() => openPrintStudio(buildASNShipmentPrintableDoc(asn))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold shadow-sm"
            >
              <Printer className="h-3.5 w-3.5" />
              Pratinjau &amp; Cetak e-Surat Jalan (QR)
            </button>
          </div>
        </div>
      </div>

      {PrintStudioPortal}
    </div>
  );
}
