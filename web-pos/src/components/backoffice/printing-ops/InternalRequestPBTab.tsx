import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type InternalRequestPB } from '../../../lib/backofficeApi';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintPB: (pb: InternalRequestPB) => void;
}

export function InternalRequestPBTab({ onPrintPB }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({
    from_warehouse_id: 0, to_warehouse_id: 0, department: 'Produksi', requester_name: '',
    purpose_type: 'PRODUCTION', notes: '', items: [{ kode_produk: '', qty_requested: 1 }],
  });

  const whQ = useQuery({ queryKey: ['bo-wh-pb'], queryFn: () => backofficeApi.listWarehouses({}) });
  const listQ = useQuery({ queryKey: ['prn-pbs'], queryFn: backofficeApi.listPBs });
  const warehouses = whQ.data?.items ?? [];
  const pbs = listQ.data?.items ?? [];

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const fromWh = form.from_warehouse_id || warehouses[0]?.warehouse_id || 0;
      const pb = await backofficeApi.createPB({
        from_warehouse_id: fromWh,
        to_warehouse_id: form.to_warehouse_id || undefined,
        department: form.department,
        requester_name: form.requester_name,
        purpose_type: form.purpose_type,
        notes: form.notes,
        items: form.items.filter((i) => i.kode_produk.trim() && i.qty_requested > 0),
      });
      setModalOpen(false);
      setFeedback({ tone: 'success', text: `Permintaan Barang ${pb.pb_no} berhasil dibuat.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat PB.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Permintaan Barang Internal &amp; Packing (`PB`)</h2>
            <p className="text-[11px] text-slate-500">Alur Draft → Approved → Packed (Koli) → Issued (mutasi stok atomik).</p>
          </div>
          {canInv && perms.canAdd && <CrudButton variant="primary" icon="add" onClick={() => setModalOpen(true)}>Buat PB Baru</CrudButton>}
        </div>

        {pbs.length === 0 ? (
          <EmptyState icon="warehouse" title="Belum ada Permintaan Barang (PB)" description="Klik Buat PB Baru untuk permintaan bahan atau barang internal." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">No. PB</th>
                  <th className="px-3 py-2">Gudang</th>
                  <th className="px-3 py-2">Dept / Peminta</th>
                  <th className="px-3 py-2 text-center">Koli</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pbs.map((pb) => (
                  <tr key={pb.pb_id}>
                    <td className="px-3 py-2 font-mono font-bold">{pb.pb_no}<div className="font-sans font-normal text-slate-500">{pb.pb_date} • {pb.purpose_type}</div></td>
                    <td className="px-3 py-2">{pb.from_warehouse_name} → {pb.to_warehouse_name || 'Internal'}</td>
                    <td className="px-3 py-2">{pb.department} / {pb.requester_name}</td>
                    <td className="px-3 py-2 text-center font-mono">{pb.packed_colli || '-'}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={pb.status} label={pb.status} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {pb.status === 'DRAFT' && perms.isAdmin && perms.canEdit && <CrudButton variant="indigoSoft" size="xs" onClick={async () => { await backofficeApi.approvePB(pb.pb_id); void listQ.refetch(); }}>Approve</CrudButton>}
                      {pb.status === 'APPROVED' && canInv && perms.canEdit && <CrudButton variant="warningSoft" size="xs" onClick={async () => {
                        const colli = Number(window.prompt('Jumlah koli hasil packing:', '1') || 0);
                        if (colli > 0) { await backofficeApi.packPB(pb.pb_id, { packed_colli: colli }); void listQ.refetch(); }
                      }}>Packing</CrudButton>}
                      {(pb.status === 'APPROVED' || pb.status === 'PACKED') && canInv && perms.canEdit && <CrudButton variant="success" size="xs" onClick={async () => {
                        try { await backofficeApi.issuePB(pb.pb_id); setFeedback({ tone: 'success', text: `PB ${pb.pb_no} berhasil dikeluarkan.` }); void listQ.refetch(); }
                        catch (err) { setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal issue PB.' }); }
                      }}>Issue</CrudButton>}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={async () => onPrintPB(await backofficeApi.getPB(pb.pb_id))}>Cetak</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title="Buat Permintaan Barang (PB)" icon="warehouse" size="md">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <select value={form.from_warehouse_id} onChange={(e) => setForm({ ...form, from_warehouse_id: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
              {warehouses.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>Asal: {w.warehouse_name}</option>)}
            </select>
            <select value={form.to_warehouse_id} onChange={(e) => setForm({ ...form, to_warehouse_id: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
              <option value={0}>Tujuan: Pemakaian Internal</option>
              {warehouses.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>Tujuan: {w.warehouse_name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="Departemen" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
            <input required value={form.requester_name} onChange={(e) => setForm({ ...form, requester_name: e.target.value })} placeholder="Nama Peminta" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
            <select value={form.purpose_type} onChange={(e) => setForm({ ...form, purpose_type: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2">
              {['PRODUCTION', 'PACKING', 'INTERNAL_TRANSFER', 'EVENT', 'OFFICE'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          {form.items.map((it, idx) => (
            <div key={idx} className="grid grid-cols-3 gap-2">
              <input required value={it.kode_produk} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === idx ? { ...x, kode_produk: e.target.value } : x)) })} placeholder="SKU Produk" className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
              <input type="number" min={0.01} step="any" value={it.qty_requested} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === idx ? { ...x, qty_requested: Number(e.target.value) } : x)) })} placeholder="Qty" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            </div>
          ))}
          <CrudButton variant="ghost" size="xs" icon="add" onClick={() => setForm({ ...form, items: [...form.items, { kode_produk: '', qty_requested: 1 }] })}>Baris</CrudButton>
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setModalOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan PB</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
