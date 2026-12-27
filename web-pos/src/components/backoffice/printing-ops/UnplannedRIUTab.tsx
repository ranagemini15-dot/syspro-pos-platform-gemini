import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type UnplannedRIU } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintRIU: (r: UnplannedRIU) => void;
}

export function UnplannedRIUTab({ onPrintRIU }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({
    warehouse_id: 0, tx_direction: 'ISSUE' as 'RECEIPT' | 'ISSUE', reason_code: 'SAMPLE',
    cost_center: '', recipient_name: '', notes: '', items: [{ kode_produk: '', qty: 1, unit_cost: 0 }],
  });

  const whQ = useQuery({ queryKey: ['bo-wh-riu'], queryFn: () => backofficeApi.listWarehouses({}) });
  const listQ = useQuery({ queryKey: ['prn-rius'], queryFn: backofficeApi.listRIUs });
  const warehouses = whQ.data?.items ?? [];
  const rius = listQ.data?.items ?? [];

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const whId = form.warehouse_id || warehouses[0]?.warehouse_id || 0;
      const r = await backofficeApi.createRIU({
        ...form,
        warehouse_id: whId,
        items: form.items.filter((i) => i.kode_produk.trim() && i.qty > 0),
      });
      setModalOpen(false);
      setFeedback({ tone: 'success', text: `Dokumen RIU ${r.riu_no} berhasil dibuat.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat RIU.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Unplanned Receipt / Issue &amp; Sample (`RIU`)</h2>
            <p className="text-[11px] text-slate-500">Pengeluaran sample, donasi, scrap, R&amp;D, atau temuan stok di luar PO/SO lengkap dengan jurnal otomatis.</p>
          </div>
          {canInv && perms.canAdd && <CrudButton variant="primary" icon="add" onClick={() => setModalOpen(true)}>Buat RIU Baru</CrudButton>}
        </div>

        {rius.length === 0 ? (
          <EmptyState icon="inventory" title="Belum ada transaksi RIU" description="Klik Buat RIU Baru untuk mencatat penerimaan/pengeluaran non-PO/SO." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">No. RIU</th>
                  <th className="px-3 py-2">Arah &amp; Alasan</th>
                  <th className="px-3 py-2">Gudang &amp; Penerima</th>
                  <th className="px-3 py-2 text-right">Qty / Nilai</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rius.map((r) => (
                  <tr key={r.riu_id}>
                    <td className="px-3 py-2 font-mono font-bold">{r.riu_no}<div className="font-sans font-normal text-slate-500">{r.tx_date}</div></td>
                    <td className="px-3 py-2"><StatusBadge tone={r.tx_direction === 'RECEIPT' ? 'emerald' : 'amber'} label={`${r.tx_direction} • ${r.reason_code}`} /></td>
                    <td className="px-3 py-2">{r.warehouse_name}<div className="text-slate-500">{r.recipient_name || r.cost_center || '-'}</div></td>
                    <td className="px-3 py-2 text-right font-mono">{r.total_qty} / {formatCurrency(r.total_value)}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={r.status} label={r.status} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {r.status === 'DRAFT' && perms.isAdmin && perms.canEdit && (
                        <CrudButton variant="success" size="xs" onClick={async () => {
                          try { const p = await backofficeApi.postRIU(r.riu_id); setFeedback({ tone: 'success', text: `RIU ${p.riu_no} diposting${p.journal_id ? ` (Jurnal #${p.journal_id})` : ''}.` }); void listQ.refetch(); }
                          catch (err) { setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal posting RIU.' }); }
                        }}>Posting</CrudButton>
                      )}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={async () => onPrintRIU(await backofficeApi.getRIU(r.riu_id))}>Cetak</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title="Buat Transaksi Unplanned (RIU)" icon="inventory" size="md">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <select value={form.warehouse_id} onChange={(e) => setForm({ ...form, warehouse_id: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2">
              {warehouses.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
            </select>
            <select value={form.tx_direction} onChange={(e) => setForm({ ...form, tx_direction: e.target.value as 'RECEIPT' | 'ISSUE' })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2">
              <option value="ISSUE">ISSUE (Keluar)</option>
              <option value="RECEIPT">RECEIPT (Masuk)</option>
            </select>
            <select value={form.reason_code} onChange={(e) => setForm({ ...form, reason_code: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2">
              {['SAMPLE', 'SCRAP', 'DONATION', 'FOUND_STOCK', 'ADJUSTMENT', 'INTERNAL_USE', 'R_AND_D'].map((rc) => <option key={rc} value={rc}>{rc}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={form.recipient_name} onChange={(e) => setForm({ ...form, recipient_name: e.target.value })} placeholder="Penerima / Pic" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
            <input value={form.cost_center} onChange={(e) => setForm({ ...form, cost_center: e.target.value })} placeholder="Cost Center" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono" />
          </div>
          {form.items.map((it, idx) => (
            <div key={idx} className="grid grid-cols-4 gap-2">
              <input required value={it.kode_produk} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === idx ? { ...x, kode_produk: e.target.value } : x)) })} placeholder="SKU" className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
              <input type="number" min={0.01} step="any" value={it.qty} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === idx ? { ...x, qty: Number(e.target.value) } : x)) })} placeholder="Qty" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
              <input type="number" min={0} value={it.unit_cost} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === idx ? { ...x, unit_cost: Number(e.target.value) } : x)) })} placeholder="HPP (0=auto)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            </div>
          ))}
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setModalOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan Draft</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
