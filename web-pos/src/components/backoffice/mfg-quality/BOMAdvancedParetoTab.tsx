import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type BOMSimulatedPickRow } from '../../../lib/backofficeApi';
import { CrudButton, FeedbackAlert, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintSimPick: (bomLabel: string, qtyPlan: number, rows: BOMSimulatedPickRow[]) => void;
}

export function BOMAdvancedParetoTab({ onPrintSimPick }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [whereSKU, setWhereSKU] = useState('');
  const [whereUsed, setWhereUsed] = useState<Array<{ bom_code: string; parent_kode_produk: string; parent_nama_produk: string; qty_per_base: number }>>([]);
  const [simForm, setSimForm] = useState({ bom_id: 0, qty_plan: 100, warehouse_id: 0 });
  const [simRows, setSimRows] = useState<BOMSimulatedPickRow[]>([]);
  const [subForm, setSubForm] = useState({ primary_kode_produk: '', substitute_kode_produk: '', substitute_nama_produk: '', conversion_ratio: 1, priority: 1 });
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const bomsQ = useQuery({ queryKey: ['mfg-boms-adv'], queryFn: backofficeApi.listBOMs });
  const subsQ = useQuery({ queryKey: ['mfg-bom-subs'], queryFn: () => backofficeApi.listBOMSubstitutes() });
  const toolsQ = useQuery({ queryKey: ['mfg-tools'], queryFn: backofficeApi.listMfgTools });
  const reasonsQ = useQuery({ queryKey: ['mfg-reasons'], queryFn: () => backofficeApi.listMfgReasonCodes() });
  const paretoQ = useQuery({ queryKey: ['mfg-downtime-pareto'], queryFn: backofficeApi.getDowntimePareto });

  const boms = bomsQ.data?.items ?? [];
  const pareto = paretoQ.data?.items ?? [];

  const handleWhereUsed = async (e: FormEvent) => {
    e.preventDefault();
    const res = await backofficeApi.getBOMWhereUsed(whereSKU);
    setWhereUsed(res.items ?? []);
  };

  const handleSimPick = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await backofficeApi.simulateBOMPickList({ bom_id: simForm.bom_id || boms[0]?.bom_id || 0, qty_plan: Number(simForm.qty_plan), warehouse_id: Number(simForm.warehouse_id) });
      setSimRows(res.items ?? []);
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menjalankan simulasi pick list.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Where-Used */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
          <h3 className="font-bold text-sm">BOM Where-Used Explorer</h3>
          <form onSubmit={handleWhereUsed} className="flex gap-2">
            <input required value={whereSKU} onChange={(e) => setWhereSKU(e.target.value)} placeholder="Cari SKU bahan baku..." className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            <CrudButton type="submit" variant="primary" size="xs" icon="search">Cari BOM</CrudButton>
          </form>
          {whereUsed.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-2 py-1.5">BOM</th><th className="px-2 py-1.5">Produk Induk</th><th className="px-2 py-1.5 text-right">Qty/Base</th></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {whereUsed.map((w, i) => <tr key={i}><td className="px-2 py-1.5 font-mono font-bold">{w.bom_code}</td><td className="px-2 py-1.5">{w.parent_kode_produk} — {w.parent_nama_produk}</td><td className="px-2 py-1.5 text-right font-mono">{w.qty_per_base}</td></tr>)}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Simulated Pick List */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">Simulated Pick List (Pre-WO)</h3>
            {simRows.length > 0 && <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintSimPick(String(simForm.bom_id || boms[0]?.bom_code || 'BOM'), Number(simForm.qty_plan), simRows)}>Cetak</CrudButton>}
          </div>
          <form onSubmit={handleSimPick} className="grid grid-cols-3 gap-2">
            <select value={simForm.bom_id} onChange={(e) => setSimForm({ ...simForm, bom_id: Number(e.target.value) })} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5">
              {boms.map((b) => <option key={b.bom_id} value={b.bom_id}>{b.bom_code} — {b.parent_kode_produk}</option>)}
            </select>
            <div className="flex gap-1">
              <input type="number" min={1} value={simForm.qty_plan} onChange={(e) => setSimForm({ ...simForm, qty_plan: Number(e.target.value) })} className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
              <CrudButton type="submit" variant="primary" size="xs">Sim</CrudButton>
            </div>
          </form>
          {simRows.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-2 py-1.5">SKU</th><th className="px-2 py-1.5 text-right">Butuh / Stok</th><th className="px-2 py-1.5 text-center">Status</th><th className="px-2 py-1.5">Substitusi</th></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {simRows.map((r, i) => <tr key={i}><td className="px-2 py-1.5 font-mono font-bold">{r.component_kode_produk}</td><td className="px-2 py-1.5 text-right font-mono">{r.qty_required} / {r.qty_on_hand}</td><td className="px-2 py-1.5 text-center"><StatusBadge status={r.status} label={r.status} tone={r.status === 'OK' ? 'emerald' : 'rose'} /></td><td className="px-2 py-1.5 font-mono text-[10px]">{r.substitute_options || '-'}</td></tr>)}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Substitute Parts */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
          <h3 className="font-bold text-sm">Substitute Part (Bahan Pengganti)</h3>
          {canInv && perms.canAdd && (
          <form onSubmit={async (e: FormEvent) => { e.preventDefault(); await backofficeApi.upsertBOMSubstitute(subForm); setFeedback({ tone: 'success', text: 'Substitusi tersimpan.' }); void subsQ.refetch(); }} className="grid grid-cols-4 gap-1.5">
            <input required placeholder="SKU Utama" value={subForm.primary_kode_produk} onChange={(e) => setSubForm({ ...subForm, primary_kode_produk: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
            <input required placeholder="SKU Pengganti" value={subForm.substitute_kode_produk} onChange={(e) => setSubForm({ ...subForm, substitute_kode_produk: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
            <input type="number" step="0.01" placeholder="Rasio" value={subForm.conversion_ratio} onChange={(e) => setSubForm({ ...subForm, conversion_ratio: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
            <CrudButton type="submit" variant="primary" size="xs" icon="add">Tambah</CrudButton>
          </form>
          )}
          <div className="flex flex-wrap gap-1.5">
            {(subsQ.data?.items ?? []).map((s) => <StatusBadge key={s.sub_id} status={s.primary_kode_produk} label={`${s.primary_kode_produk} → ${s.substitute_kode_produk} (x${s.conversion_ratio})`} tone="sky" />)}
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
            <div className="font-semibold text-[11px] text-slate-500">Tool Master ({toolsQ.data?.items?.length ?? 0}) &amp; Reason Codes ({reasonsQ.data?.items?.length ?? 0})</div>
            <div className="flex flex-wrap gap-1">
              {(reasonsQ.data?.items ?? []).map((r) => <StatusBadge key={r.reason_id} status={r.reason_code} label={`${r.reason_code}: ${r.reason_name}`} tone={r.reason_type === 'REJECT' ? 'rose' : 'amber'} />)}
            </div>
          </div>
        </div>

        {/* Downtime Pareto */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
          <h3 className="font-bold text-sm">Analitik Pareto Downtime</h3>
          {pareto.length === 0 ? (
            <p className="text-[11px] text-slate-400">Belum ada data downtime dari Shop-Floor OEE (`t_mfg_shopfloor_log`).</p>
          ) : (
            <div className="space-y-2">
              {pareto.map((p, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="font-semibold">{p.reason} ({p.events_count}x)</span>
                    <span className="font-mono">{p.total_minutes} mnt ({p.share_pct}% | cum {p.cumulative_pct}%)</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-rose-500" style={{ width: `${Math.min(p.share_pct, 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
