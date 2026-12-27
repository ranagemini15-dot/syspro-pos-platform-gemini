import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type QMSInspection, type QMSNCR } from '../../../lib/backofficeApi';
import { DocumentCommentPanel } from '../../common/DocumentCommentPanel';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintInspection: (i: QMSInspection) => void;
  onPrintNCR: (n: QMSNCR) => void;
}

export function QMSInspectionNCRTab({ onPrintInspection, onPrintNCR }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [inspOpen, setInspOpen] = useState(false);
  const [selectedNCR, setSelectedNCR] = useState<QMSNCR | null>(null);
  const [inspForm, setInspForm] = useState({
    insp_type: 'IQC', ref_doc_type: 'GRN', ref_doc_no: '', kode_produk: '', batch_no: '',
    qty_sample: 10, qty_passed: 10, qty_failed: 0, inspector_name: '', notes: '', auto_create_ncr: true,
    param_name: 'Dimensi / Warna', spec_target: 'Sesuai Proof', actual_value: 'OK', is_pass: true,
  });

  const inspsQ = useQuery({ queryKey: ['qms-inspections'], queryFn: () => backofficeApi.listQMSInspections() });
  const ncrsQ = useQuery({ queryKey: ['qms-ncrs'], queryFn: () => backofficeApi.listQMSNCRs() });
  const insps = inspsQ.data?.items ?? [];
  const ncrs = ncrsQ.data?.items ?? [];

  const handleSaveInsp = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await backofficeApi.createQMSInspection({
        insp_type: inspForm.insp_type, ref_doc_type: inspForm.ref_doc_type, ref_doc_no: inspForm.ref_doc_no,
        kode_produk: inspForm.kode_produk, batch_no: inspForm.batch_no,
        qty_sample: Number(inspForm.qty_sample), qty_passed: Number(inspForm.qty_passed), qty_failed: Number(inspForm.qty_failed),
        inspector_name: inspForm.inspector_name, notes: inspForm.notes, auto_create_ncr: inspForm.auto_create_ncr,
        items: [{ parameter_name: inspForm.param_name, spec_target: inspForm.spec_target, actual_value: inspForm.actual_value, is_pass: inspForm.is_pass }],
      });
      setInspOpen(false);
      setFeedback({ tone: 'success', text: `Inspeksi ${res.insp_no} tersimpan dengan hasil ${res.result}.` });
      void inspsQ.refetch();
      void ncrsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan inspeksi QC.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm">Quality Inspections (IQC / IPQC / FQC)</h2>
            <p className="text-[11px] text-slate-500">Auto-evaluasi PASS/FAIL/HOLD dan penerbitan otomatis NCR bila ditemukan cacat.</p>
          </div>
          {canInv && perms.canAdd && <CrudButton variant="primary" icon="add" onClick={() => setInspOpen(true)}>Inspeksi Baru</CrudButton>}
        </div>
        {insps.length === 0 ? (
          <EmptyState icon="success" title="Belum ada inspeksi QC" description="Klik Inspeksi Baru untuk mencatat hasil uji IQC/IPQC/FQC." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-3 py-2">No. / Jenis</th><th className="px-3 py-2">SKU / Ref</th><th className="px-3 py-2 text-right">Sample / Fail</th><th className="px-3 py-2 text-center">Hasil</th><th className="px-3 py-2 text-right">Aksi</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {insps.map((i) => (
                  <tr key={i.insp_id}>
                    <td className="px-3 py-2 font-mono font-bold">{i.insp_no}<div className="text-[10px] font-sans font-normal text-slate-500">{i.insp_type}</div></td>
                    <td className="px-3 py-2"><span className="font-mono font-semibold">{i.kode_produk}</span><div className="text-[10px] text-slate-500">{i.ref_doc_type} {i.ref_doc_no}</div></td>
                    <td className="px-3 py-2 text-right font-mono">{i.qty_sample} / {i.qty_failed}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={i.result} label={i.result} tone={i.result === 'PASS' ? 'emerald' : i.result === 'FAIL' ? 'rose' : 'amber'} /></td>
                    <td className="px-3 py-2 text-right"><CrudButton variant="secondary" size="xs" icon="print" onClick={async () => onPrintInspection(await backofficeApi.getQMSInspection(i.insp_id))}>Sertifikat</CrudButton></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <h2 className="font-bold text-sm">Non-Conformance Report (NCR) &amp; CAPA</h2>
        {ncrs.length === 0 ? (
          <p className="text-[11px] text-slate-400">Tidak ada NCR terbuka.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-3 py-2">No. NCR</th><th className="px-3 py-2">Isu / SKU</th><th className="px-3 py-2 text-center">Severity / Status</th><th className="px-3 py-2 text-right">Aksi</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ncrs.map((n) => (
                  <tr key={n.ncr_id}>
                    <td className="px-3 py-2"><button type="button" onClick={() => setSelectedNCR(n)} className="font-mono font-bold text-indigo-600 hover:underline">{n.ncr_no}</button></td>
                    <td className="px-3 py-2"><span className="font-mono font-semibold">{n.kode_produk}</span> — {n.issue_description}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={n.status} label={`${n.severity} • ${n.status}`} tone={n.status === 'CLOSED' ? 'emerald' : 'amber'} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {n.status !== 'CLOSED' && (
                        <>
                          {canInv && perms.canEdit && <CrudButton variant="indigoSoft" size="xs" onClick={async () => {
                            const rc = window.prompt('Root Cause:', n.root_cause) ?? '';
                            const ca = window.prompt('Corrective Action:', n.corrective_action) ?? '';
                            if (rc || ca) { await backofficeApi.updateQMSNCRCAPA(n.ncr_id, { root_cause: rc, corrective_action: ca, preventive_action: '' }); void ncrsQ.refetch(); }
                          }}>CAPA</CrudButton>}
                          {perms.isAdmin && perms.canEdit && <CrudButton variant="success" size="xs" onClick={async () => { await backofficeApi.closeQMSNCR(n.ncr_id); void ncrsQ.refetch(); }}>Close</CrudButton>}
                        </>
                      )}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintNCR(n)}>Cetak</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedNCR && <DocumentCommentPanel docType="NCR" docId={selectedNCR.ncr_id} docNo={selectedNCR.ncr_no} title={`Investigasi NCR ${selectedNCR.ncr_no}`} />}

      <ModalDialog open={inspOpen} onClose={() => setInspOpen(false)} title="Catat Inspeksi Kualitas (IQC/IPQC/FQC)" icon="check" size="md">
        <form onSubmit={handleSaveInsp} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <select value={inspForm.insp_type} onChange={(e) => setInspForm({ ...inspForm, insp_type: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"><option value="IQC">IQC (GRN)</option><option value="IPQC">IPQC (WO)</option><option value="FQC">FQC (FG)</option></select>
            <input required placeholder="SKU Produk" value={inspForm.kode_produk} onChange={(e) => setInspForm({ ...inspForm, kode_produk: e.target.value })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input type="number" min={0} placeholder="Sample" value={inspForm.qty_sample} onChange={(e) => setInspForm({ ...inspForm, qty_sample: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            <input type="number" min={0} placeholder="Pass" value={inspForm.qty_passed} onChange={(e) => setInspForm({ ...inspForm, qty_passed: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            <input type="number" min={0} placeholder="Fail" value={inspForm.qty_failed} onChange={(e) => setInspForm({ ...inspForm, qty_failed: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
          </div>
          <input placeholder="No. Ref (GRN/WO)" value={inspForm.ref_doc_no} onChange={(e) => setInspForm({ ...inspForm, ref_doc_no: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
          <label className="inline-flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={inspForm.auto_create_ncr} onChange={(e) => setInspForm({ ...inspForm, auto_create_ncr: e.target.checked })} /> Otomatis terbitkan NCR jika FAIL</label>
          <div className="flex justify-end gap-2"><CrudButton variant="secondary" type="button" onClick={() => setInspOpen(false)}>Batal</CrudButton><CrudButton variant="primary" type="submit" icon="save">Simpan QC</CrudButton></div>
        </form>
      </ModalDialog>
    </div>
  );
}
