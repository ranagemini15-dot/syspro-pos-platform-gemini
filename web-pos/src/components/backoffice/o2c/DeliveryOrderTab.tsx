import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, GitBranch, Printer, Receipt, Send, Upload } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type DeliveryOrder } from '../../../lib/backofficeApi';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrint: (d: DeliveryOrder) => void;
}

export function DeliveryOrderTab({ onPrint }: Props) {
  const perms = useCurrentMenuAccess();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [podTarget, setPodTarget] = useState<DeliveryOrder | null>(null);
  const [podReceiver, setPodReceiver] = useState('');
  const [podFile, setPodFile] = useState<File | null>(null);
  const [flowTarget, setFlowTarget] = useState<{ docId: string; docNo: string } | null>(null);

  const listQ = useQuery({ queryKey: ['o2c-delivery-orders'], queryFn: () => backofficeApi.listDeliveryOrders() });

  const handleShip = async (d: DeliveryOrder) => {
    if (!window.confirm(`Kirim DO ${d.do_no}? Stok gudang akan langsung dipotong.`)) return;
    try {
      const upd = await backofficeApi.shipDeliveryOrder(d.do_id);
      setFeedback({ type: 'ok', text: `DO ${upd.do_no} dikirim (SHIPPED) & stok gudang telah dipotong.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengirim DO.' });
    }
  };

  const handlePOD = async () => {
    if (!podTarget) return;
    try {
      let attUUID = '';
      if (podFile) {
        const att = await backofficeApi.uploadERPAttachment({
          file: podFile,
          module_code: 'DO',
          source_doc_id: String(podTarget.do_id),
          source_doc_no: podTarget.do_no,
          doc_category: 'POD_HARDCOPY',
        });
        attUUID = att.attachment_uuid;
      }
      await backofficeApi.markDeliveryOrderDelivered(podTarget.do_id, {
        pod_received_by: podReceiver.trim(),
        pod_attachment_uuid: attUUID || undefined,
      });
      setFeedback({ type: 'ok', text: `DO ${podTarget.do_no} ditandai DELIVERED (POD tersimpan).` });
      setPodTarget(null);
      setPodReceiver('');
      setPodFile(null);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan POD.' });
    }
  };

  const handleInvoice = async (d: DeliveryOrder) => {
    if (!window.confirm(`Terbitkan AR Invoice otomatis dari DO ${d.do_no}?`)) return;
    try {
      const inv = await backofficeApi.convertDOToARInvoice(d.do_id);
      setFeedback({ type: 'ok', text: `AR Invoice ${inv.invoice_no} berhasil diterbitkan & diposting ke GL dari DO ${d.do_no}.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menerbitkan AR Invoice.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="font-bold text-sm text-slate-800 dark:text-slate-100">Surat Jalan (Delivery Order)</div>

      {feedback && (
        <div className={`rounded-xl border px-4 py-2.5 font-medium ${feedback.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
          {feedback.text}
        </div>
      )}

      {podTarget && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="font-bold text-sm">Konfirmasi Terima Barang (POD) — {podTarget.do_no}</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input value={podReceiver} onChange={(e) => setPodReceiver(e.target.value)} placeholder="Nama Penerima Barang *" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <label className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-3 py-1.5 cursor-pointer">
              <Upload className="h-4 w-4 text-indigo-600" />
              <span className="truncate">{podFile ? podFile.name : 'Upload scan hardcopy Surat Jalan (opsional)'}</span>
              <input type="file" className="hidden" onChange={(e) => setPodFile(e.target.files?.[0] ?? null)} />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPodTarget(null)} className="rounded-xl border border-slate-300 px-3 py-1.5">Batal</button>
            <button type="button" onClick={() => void handlePOD()} className="rounded-xl bg-emerald-600 text-white px-4 py-1.5 font-bold">Simpan POD</button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">No. DO / SO</th>
              <th className="py-2 pr-3">Penerima</th>
              <th className="py-2 pr-3 text-right">Total Qty</th>
              <th className="py-2 pr-3">AR Invoice</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(listQ.data ?? []).map((d) => (
              <tr key={d.do_id}>
                <td className="py-2 pr-3"><div className="font-mono font-bold text-indigo-600">{d.do_no}</div><div className="font-mono text-[10px] text-slate-400">SO: {d.so_no || '-'}</div></td>
                <td className="py-2 pr-3"><div className="font-semibold">{d.customer_name}</div><div className="text-[10px] text-slate-400">{d.do_date} • {d.warehouse_name}</div></td>
                <td className="py-2 pr-3 text-right font-mono">{d.total_qty}</td>
                <td className="py-2 pr-3 font-mono text-[11px]">{d.ar_invoice_no || '-'}</td>
                <td className="py-2 pr-3"><span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold">{d.status}</span></td>
                <td className="py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    {d.status === 'DRAFT' && perms.canEdit && (
                      <button type="button" onClick={() => void handleShip(d)} className="inline-flex items-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 px-2 py-1 text-[10px] font-bold text-white">
                        <Send className="h-3 w-3" /> Kirim
                      </button>
                    )}
                    {d.status === 'SHIPPED' && perms.canEdit && (
                      <button type="button" onClick={() => setPodTarget(d)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white">
                        <CheckCircle2 className="h-3 w-3" /> POD
                      </button>
                    )}
                    {(d.status === 'SHIPPED' || d.status === 'DELIVERED') && !d.ar_invoice_id && perms.canEdit && (
                      <button type="button" onClick={() => void handleInvoice(d)} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2 py-1 text-[10px] font-bold text-white">
                        <Receipt className="h-3 w-3" /> AR Invoice
                      </button>
                    )}
                    <button type="button" onClick={async () => onPrint(await backofficeApi.getDeliveryOrder(d.do_id))} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Cetak Surat Jalan"><Printer className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setFlowTarget({ docId: String(d.do_id), docNo: d.do_no })} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Alur Dokumen"><GitBranch className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {!listQ.isLoading && (listQ.data ?? []).length === 0 && (
              <tr><td colSpan={6} className="py-8 text-center text-slate-400">Belum ada Surat Jalan (DO).</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <DocumentFlowDrawer open={flowTarget !== null} docType="DO" docId={flowTarget?.docId ?? ''} docNo={flowTarget?.docNo} onClose={() => setFlowTarget(null)} />
    </div>
  );
}
