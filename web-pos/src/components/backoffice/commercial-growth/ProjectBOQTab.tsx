import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type PrjBOQ } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintBOQ: (boq: PrjBOQ) => void;
}

export function ProjectBOQTab({ onPrintBOQ }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [prjOpen, setPrjOpen] = useState(false);
  const [boqOpen, setBoqOpen] = useState(false);
  const [prjForm, setPrjForm] = useState({ project_name: '', customer_name: '', contract_value: 0 });
  const [boqForm, setBoqForm] = useState({ project_id: 0, kode_produk: '', item_desc: '', qty_plan: 100, est_unit_cost: 5000 });

  const prjsQ = useQuery({ queryKey: ['prj-projects'], queryFn: backofficeApi.listProjects });
  const boqsQ = useQuery({ queryKey: ['prj-boqs'], queryFn: backofficeApi.listBOQs });
  const mkosQ = useQuery({ queryKey: ['prj-mkos'], queryFn: backofficeApi.listMarketingOrders });
  const projects = prjsQ.data?.items ?? [];
  const boqs = boqsQ.data?.items ?? [];

  const handleSavePrj = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const p = await backofficeApi.createProject({ ...prjForm, contract_value: Number(prjForm.contract_value) });
      setPrjOpen(false);
      setPrjForm({ project_name: '', customer_name: '', contract_value: 0 });
      setFeedback({ tone: 'success', text: `Proyek ${p.project_no} dibuat.` });
      void prjsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat proyek.' });
    }
  };

  const handleSaveBOQ = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const b = await backofficeApi.createBOQ({
        project_id: boqForm.project_id || projects[0]?.project_id || 0,
        items: [{ kode_produk: boqForm.kode_produk, item_desc: boqForm.item_desc || boqForm.kode_produk, uom: 'PCS', qty_plan: Number(boqForm.qty_plan), est_unit_cost: Number(boqForm.est_unit_cost) }],
      });
      setBoqOpen(false);
      setFeedback({ tone: 'success', text: `BOQ ${b.boq_no} berhasil dibuat.` });
      void boqsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat BOQ.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm">Proyek Pelanggan, BOQ &amp; 1-Klik Generate PR</h2>
            <p className="text-[11px] text-slate-500">Alur: Proyek → Bill of Quantity (BOQ) → Approve → 1-Klik Terbitkan Purchase Requisition (`PR`).</p>
          </div>
          {perms.canAdd && (
            <div className="flex gap-2">
              <CrudButton variant="secondary" icon="add" onClick={() => setPrjOpen(true)}>Proyek Baru</CrudButton>
              <CrudButton variant="primary" icon="add" onClick={() => setBoqOpen(true)} disabled={projects.length === 0}>BOQ Baru</CrudButton>
            </div>
          )}
        </div>

        {boqs.length === 0 ? (
          <EmptyState icon="inventory" title="Belum ada BOQ proyek" description="Buat proyek lalu tambahkan BOQ untuk dikonversi otomatis ke PR." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-3 py-2">No. BOQ / Proyek</th><th className="px-3 py-2 text-right">Est. Biaya</th><th className="px-3 py-2 text-center">Status / PR</th><th className="px-3 py-2 text-right">Aksi</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {boqs.map((b) => (
                  <tr key={b.boq_id}>
                    <td className="px-3 py-2 font-mono font-bold">{b.boq_no}<div className="text-[10px] font-sans font-normal text-slate-500">Proyek: {b.project_no}</div></td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{formatCurrency(b.total_est_cost)}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={b.status} label={b.generated_pr_no ? `${b.status} (${b.generated_pr_no})` : b.status} tone={b.status === 'PR_GENERATED' ? 'emerald' : b.status === 'APPROVED' ? 'sky' : 'neutral'} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {b.status === 'DRAFT' && perms.isAdmin && perms.canEdit && <CrudButton variant="indigoSoft" size="xs" onClick={async () => { await backofficeApi.approveBOQ(b.boq_id); void boqsQ.refetch(); }}>Approve</CrudButton>}
                      {b.status === 'APPROVED' && canInv && perms.canEdit && <CrudButton variant="success" size="xs" onClick={async () => {
                        try {
                          const res = await backofficeApi.generatePRFromBOQ(b.boq_id);
                          setFeedback({ tone: 'success', text: `PR ${res.generated_pr_no} berhasil diterbitkan dari BOQ ${res.boq_no}.` });
                          void boqsQ.refetch();
                        } catch (err) { setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal generate PR.' }); }
                      }}>1-Klik PR</CrudButton>}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={async () => onPrintBOQ(await backofficeApi.getBOQ(b.boq_id))}>Cetak</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="text-[11px] text-slate-500 pt-1">
          Proyek aktif: <strong>{projects.length}</strong> • Marketing Order (MKO): <strong>{mkosQ.data?.items?.length ?? 0}</strong>
        </div>
      </div>

      <ModalDialog open={prjOpen} onClose={() => setPrjOpen(false)} title="Buat Proyek Baru" icon="add" size="sm">
        <form onSubmit={handleSavePrj} className="space-y-3 text-xs">
          <input required placeholder="Nama Proyek" value={prjForm.project_name} onChange={(e) => setPrjForm({ ...prjForm, project_name: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          <input placeholder="Customer" value={prjForm.customer_name} onChange={(e) => setPrjForm({ ...prjForm, customer_name: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          <input type="number" min={0} placeholder="Nilai Kontrak" value={prjForm.contract_value} onChange={(e) => setPrjForm({ ...prjForm, contract_value: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
          <div className="flex justify-end gap-2"><CrudButton variant="secondary" type="button" onClick={() => setPrjOpen(false)}>Batal</CrudButton><CrudButton variant="primary" type="submit" icon="save">Simpan</CrudButton></div>
        </form>
      </ModalDialog>

      <ModalDialog open={boqOpen} onClose={() => setBoqOpen(false)} title="Buat BOQ Baru" icon="add" size="md">
        <form onSubmit={handleSaveBOQ} className="space-y-3 text-xs">
          <select value={boqForm.project_id} onChange={(e) => setBoqForm({ ...boqForm, project_id: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
            {projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.project_no} — {p.project_name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input required placeholder="SKU Bahan" value={boqForm.kode_produk} onChange={(e) => setBoqForm({ ...boqForm, kode_produk: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            <input placeholder="Deskripsi" value={boqForm.item_desc} onChange={(e) => setBoqForm({ ...boqForm, item_desc: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min={1} placeholder="Qty Plan" value={boqForm.qty_plan} onChange={(e) => setBoqForm({ ...boqForm, qty_plan: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            <input type="number" min={0} placeholder="Harga Satuan Est." value={boqForm.est_unit_cost} onChange={(e) => setBoqForm({ ...boqForm, est_unit_cost: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
          </div>
          <div className="flex justify-end gap-2"><CrudButton variant="secondary" type="button" onClick={() => setBoqOpen(false)}>Batal</CrudButton><CrudButton variant="primary" type="submit" icon="save">Simpan BOQ</CrudButton></div>
        </form>
      </ModalDialog>
    </div>
  );
}
