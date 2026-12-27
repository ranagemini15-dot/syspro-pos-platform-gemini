import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, FeedbackAlert, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function PrintingRateMastersTab() {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [paperForm, setPaperForm] = useState({ paper_code: '', paper_name: '', gramasi: 70, plano_size: '65x100', price_per_sheet: 950 });
  const [plateForm, setPlateForm] = useState({ plate_code: '', plate_name: '', plate_cost: 55000, print_run_cost: 150000 });
  const [finForm, setFinForm] = useState({ fin_code: '', fin_name: '', fin_type: 'LAMINASI', unit_cost: 650, min_charge: 350000 });

  const papersQ = useQuery({ queryKey: ['prn-papers'], queryFn: backofficeApi.listPrnPapers });
  const platesQ = useQuery({ queryKey: ['prn-plates'], queryFn: backofficeApi.listPrnPlates });
  const impsQ = useQuery({ queryKey: ['prn-imps'], queryFn: backofficeApi.listPrnImpositions });
  const finsQ = useQuery({ queryKey: ['prn-fins'], queryFn: backofficeApi.listPrnFinishings });
  const bopsQ = useQuery({ queryKey: ['prn-bops'], queryFn: backofficeApi.listPrnBOPBTKL });
  const moqsQ = useQuery({ queryKey: ['prn-moqs'], queryFn: backofficeApi.listPrnMOQTiers });

  const runSave = async (label: string, fn: () => Promise<unknown>, refetch: () => Promise<unknown>) => {
    setFeedback(null);
    try {
      await fn();
      setFeedback({ tone: 'success', text: `${label} berhasil disimpan.` });
      void refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : `Gagal menyimpan ${label}.` });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Kertas */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
          <h3 className="font-bold text-sm">Master Tarif Kertas Plano</h3>
          {canInv && perms.canAdd && (
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); void runSave('Tarif kertas', () => backofficeApi.upsertPrnPaper(paperForm), papersQ.refetch); }} className="grid grid-cols-4 gap-1.5">
            <input required placeholder="Kode" value={paperForm.paper_code} onChange={(e) => setPaperForm({ ...paperForm, paper_code: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
            <input required placeholder="Nama Kertas" value={paperForm.paper_name} onChange={(e) => setPaperForm({ ...paperForm, paper_name: e.target.value })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
            <CrudButton type="submit" variant="primary" size="xs" icon="save">Simpan</CrudButton>
            <input type="number" placeholder="GSM" value={paperForm.gramasi} onChange={(e) => setPaperForm({ ...paperForm, gramasi: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
            <input placeholder="Plano" value={paperForm.plano_size} onChange={(e) => setPaperForm({ ...paperForm, plano_size: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
            <input type="number" placeholder="Harga/lbr" value={paperForm.price_per_sheet} onChange={(e) => setPaperForm({ ...paperForm, price_per_sheet: Number(e.target.value) })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
          </form>
          )}
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-2 py-1.5">Kode / Nama</th><th className="px-2 py-1.5">Spec</th><th className="px-2 py-1.5 text-right">Harga/Lbr</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(papersQ.data?.items ?? []).map((p) => (
                  <tr key={p.paper_id}><td className="px-2 py-1.5"><span className="font-mono font-bold">{p.paper_code}</span><div className="text-[10px] text-slate-500">{p.paper_name}</div></td><td className="px-2 py-1.5">{p.gramasi}gr • {p.plano_size}</td><td className="px-2 py-1.5 text-right font-mono">{formatCurrency(p.price_per_sheet)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Plate */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
          <h3 className="font-bold text-sm">Master Tarif Plate CTP &amp; Ongkos Naik</h3>
          {canInv && perms.canAdd && (
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); void runSave('Tarif plate', () => backofficeApi.upsertPrnPlate(plateForm), platesQ.refetch); }} className="grid grid-cols-4 gap-1.5">
            <input required placeholder="Kode" value={plateForm.plate_code} onChange={(e) => setPlateForm({ ...plateForm, plate_code: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
            <input required placeholder="Nama Plate" value={plateForm.plate_name} onChange={(e) => setPlateForm({ ...plateForm, plate_name: e.target.value })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
            <CrudButton type="submit" variant="primary" size="xs" icon="save">Simpan</CrudButton>
            <input type="number" placeholder="Harga Plate" value={plateForm.plate_cost} onChange={(e) => setPlateForm({ ...plateForm, plate_cost: Number(e.target.value) })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
            <input type="number" placeholder="Ongkos Naik" value={plateForm.print_run_cost} onChange={(e) => setPlateForm({ ...plateForm, print_run_cost: Number(e.target.value) })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
          </form>
          )}
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-2 py-1.5">Plate</th><th className="px-2 py-1.5 text-right">Biaya Plate</th><th className="px-2 py-1.5 text-right">Ongkos Naik</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(platesQ.data?.items ?? []).map((p) => (
                  <tr key={p.plate_id}><td className="px-2 py-1.5 font-mono font-bold">{p.plate_code} <span className="font-sans font-normal text-slate-500">{p.plate_name}</span></td><td className="px-2 py-1.5 text-right font-mono">{formatCurrency(p.plate_cost)}</td><td className="px-2 py-1.5 text-right font-mono">{formatCurrency(p.print_run_cost)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Finishing */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
          <h3 className="font-bold text-sm">Master Tarif Pasca Cetak / Finishing</h3>
          {canInv && perms.canAdd && (
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); void runSave('Tarif finishing', () => backofficeApi.upsertPrnFinishing(finForm), finsQ.refetch); }} className="grid grid-cols-4 gap-1.5">
            <input required placeholder="Kode" value={finForm.fin_code} onChange={(e) => setFinForm({ ...finForm, fin_code: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
            <input required placeholder="Nama Finishing" value={finForm.fin_name} onChange={(e) => setFinForm({ ...finForm, fin_name: e.target.value })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
            <CrudButton type="submit" variant="primary" size="xs" icon="save">Simpan</CrudButton>
            <input type="number" placeholder="Biaya/Unit" value={finForm.unit_cost} onChange={(e) => setFinForm({ ...finForm, unit_cost: Number(e.target.value) })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
            <input type="number" placeholder="Min Charge" value={finForm.min_charge} onChange={(e) => setFinForm({ ...finForm, min_charge: Number(e.target.value) })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
          </form>
          )}
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-2 py-1.5">Kode / Nama</th><th className="px-2 py-1.5 text-right">Unit</th><th className="px-2 py-1.5 text-right">Min Charge</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(finsQ.data?.items ?? []).map((f) => (
                  <tr key={f.fin_id}><td className="px-2 py-1.5"><span className="font-mono font-bold">{f.fin_code}</span> {f.fin_name}</td><td className="px-2 py-1.5 text-right font-mono">{formatCurrency(f.unit_cost)}</td><td className="px-2 py-1.5 text-right font-mono">{formatCurrency(f.min_charge)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Imposisi, BOP/BTKL & MOQ */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm">Imposisi, BOP/BTKL &amp; MOQ Tiers</h3>
          <div className="space-y-2 text-[11px]">
            <div className="font-semibold text-slate-500">Imposisi &amp; Matras</div>
            <div className="flex flex-wrap gap-1.5">
              {(impsQ.data?.items ?? []).map((im) => <StatusBadge key={im.imp_id} status={im.imp_code} label={`${im.imp_name} (${im.up_count}up)`} tone="sky" />)}
            </div>
            <div className="font-semibold text-slate-500 pt-1">Tarif BOP / BTKL</div>
            <div className="space-y-1">
              {(bopsQ.data?.items ?? []).map((b) => (
                <div key={b.bop_id} className="flex justify-between rounded border border-slate-200 dark:border-slate-800 px-2 py-1">
                  <span className="font-mono font-bold">{b.rate_code} <span className="font-sans font-normal text-slate-500">{b.work_stage}</span></span>
                  <span className="font-mono">BOP {formatCurrency(b.bop_per_unit)} | BTKL {formatCurrency(b.btkl_per_unit)} | Insh {b.insheet_pct}%</span>
                </div>
              ))}
            </div>
            <div className="font-semibold text-slate-500 pt-1">MOQ Margin Tiers</div>
            <div className="flex flex-wrap gap-1.5">
              {(moqsQ.data?.items ?? []).map((t) => <StatusBadge key={t.tier_id} status={t.tier_name} label={`${t.tier_name}: ${t.margin_adj_pct >= 0 ? '+' : ''}${t.margin_adj_pct}%`} tone="indigo" />)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
