import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type MfgWorkOrder } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintWO: (wo: MfgWorkOrder) => void;
}

export function WorkOrderLifecycleTab({ onPrintWO }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({ warehouse_id: 0, bom_id: 0, kode_produk: '', qty_planned: 100, due_date: new Date().toISOString().slice(0, 10) });

  const whQ = useQuery({ queryKey: ['bo-wh-wo'], queryFn: () => backofficeApi.listWarehouses({}) });
  const bomQ = useQuery({ queryKey: ['mfg-boms'], queryFn: backofficeApi.listBOMs });
  const listQ = useQuery({ queryKey: ['mfg-wos'], queryFn: backofficeApi.listWorkOrders });
  const warehouses = whQ.data?.items ?? [];
  const wos = listQ.data?.items ?? [];

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const wo = await backofficeApi.createWorkOrder({
        warehouse_id: form.warehouse_id || warehouses[0]?.warehouse_id || 0,
        bom_id: form.bom_id || undefined,
        kode_produk: form.kode_produk,
        qty_planned: Number(form.qty_planned),
        due_date: form.due_date,
      });
      setModalOpen(false);
      setFeedback({ tone: 'success', text: `Work Order ${wo.wo_no} berhasil dibuat.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat WO.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm">Siklus Work Order (WO → WOCI → WOR &amp; WIP Variance)</h2>
            <p className="text-[11px] text-slate-500">Auto-explode BOM, keluarkan bahan baku atomik, terima hasil produksi &amp; jurnal WIP otomatis.</p>
          </div>
          {canInv && perms.canAdd && <CrudButton variant="primary" icon="add" onClick={() => setModalOpen(true)}>Buat WO Baru</CrudButton>}
        </div>
        {wos.length === 0 ? (
          <EmptyState icon="inventory" title="Belum ada Work Order" description="Klik Buat WO Baru untuk merencanakan perintah produksi." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">No. WO</th>
                  <th className="px-3 py-2">Produk Jadi</th>
                  <th className="px-3 py-2 text-right">Plan / Jadi / Reject</th>
                  <th className="px-3 py-2 text-right">Bahan / BTKL+BOP</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {wos.map((w) => (
                  <tr key={w.wo_id}>
                    <td className="px-3 py-2 font-mono font-bold">{w.wo_no}<div className="font-sans font-normal text-slate-500">Due: {w.due_date}</div></td>
                    <td className="px-3 py-2"><span className="font-mono font-semibold">{w.kode_produk}</span><div className="text-slate-500">{w.nama_produk}</div></td>
                    <td className="px-3 py-2 text-right font-mono">{w.qty_planned} / {w.qty_completed} / {w.qty_scrapped}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(w.actual_material_cost)}<div className="text-slate-500">+{formatCurrency(w.actual_labor_bop_cost)}</div></td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={w.status} label={w.status} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {w.status === 'DRAFT' && canInv && perms.canEdit && <CrudButton variant="indigoSoft" size="xs" onClick={async () => { await backofficeApi.releaseWorkOrder(w.wo_id); void listQ.refetch(); }}>Release</CrudButton>}
                      {(w.status === 'RELEASED' || w.status === 'IN_PROGRESS') && canInv && perms.canEdit && (
                        <>
                          <CrudButton variant="warningSoft" size="xs" onClick={async () => {
                            try { await backofficeApi.issueWOMaterials(w.wo_id); setFeedback({ tone: 'success', text: `Bahan baku WO ${w.wo_no} dikeluarkan (WOCI).` }); void listQ.refetch(); }
                            catch (err) { setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal issue bahan.' }); }
                          }}>WOCI</CrudButton>
                          <CrudButton variant="success" size="xs" onClick={async () => {
                            const rem = Math.max(w.qty_planned - w.qty_completed, 1);
                            const qGood = Number(window.prompt(`Qty Good diterima (sisa ${rem}):`, String(rem)) || 0);
                            if (qGood > 0) {
                              await backofficeApi.receiveWOOutput(w.wo_id, { qty_good: qGood, qty_scrapped: 0 });
                              setFeedback({ tone: 'success', text: `Hasil produksi ${qGood} unit diterima (WOR).` });
                              void listQ.refetch();
                            }
                          }}>WOR</CrudButton>
                        </>
                      )}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={async () => onPrintWO(await backofficeApi.getWorkOrder(w.wo_id))}>SPK</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title="Buat Work Order Produksi" icon="inventory" size="md">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <select value={form.warehouse_id} onChange={(e) => setForm({ ...form, warehouse_id: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
            {warehouses.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
          </select>
          <select value={form.bom_id} onChange={(e) => {
            const id = Number(e.target.value);
            const b = (bomQ.data?.items ?? []).find((x) => x.bom_id === id);
            setForm({ ...form, bom_id: id, kode_produk: b ? b.parent_kode_produk : form.kode_produk });
          }} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
            <option value={0}>— Pilih BOM (Opsional) —</option>
            {(bomQ.data?.items ?? []).map((b) => <option key={b.bom_id} value={b.bom_id}>{b.bom_code} — {b.parent_kode_produk}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input required value={form.kode_produk} onChange={(e) => setForm({ ...form, kode_produk: e.target.value })} placeholder="SKU Jadi" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono" />
            <input type="number" min={1} required value={form.qty_planned} onChange={(e) => setForm({ ...form, qty_planned: Number(e.target.value) })} placeholder="Qty Plan" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
            <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
          </div>
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setModalOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan WO</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
