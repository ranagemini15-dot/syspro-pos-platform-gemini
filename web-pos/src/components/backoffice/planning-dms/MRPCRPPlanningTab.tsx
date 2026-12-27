import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type MRPRun } from '../../../lib/backofficeApi';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintRun: (run: MRPRun) => void;
}

export function MRPCRPPlanningTab({ onPrintRun }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [horizonDays, setHorizonDays] = useState(30);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [policyForm, setPolicyForm] = useState({
    kode_produk: '',
    plan_method: 'MRP',
    lot_rule: 'LFL',
    moq_qty: 0,
    foq_qty: 0,
    safety_stock: 0,
    lead_time_days: 7,
    make_or_buy: 'BUY',
    preferred_supplier_code: '',
  });

  const policiesQ = useQuery({ queryKey: ['mrp-policies'], queryFn: backofficeApi.listMRPPolicies });
  const runsQ = useQuery({ queryKey: ['mrp-runs'], queryFn: backofficeApi.listMRPRuns });
  const runDetailQ = useQuery({
    queryKey: ['mrp-run-detail', selectedRunId],
    queryFn: () => backofficeApi.getMRPRun(selectedRunId!),
    enabled: selectedRunId !== null,
  });
  const crpQ = useQuery({
    queryKey: ['crp-heatmap', horizonDays],
    queryFn: () => backofficeApi.getCRPCapacityHeatmap(horizonDays),
  });

  const policies = policiesQ.data?.items ?? [];
  const runs = runsQ.data?.items ?? [];
  const activeRun = runDetailQ.data;
  const crpRows = crpQ.data?.items ?? [];

  const handleExecuteMRP = async () => {
    setRunning(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.executeMRPRun({ horizon_days: horizonDays });
      setSelectedRunId(res.run_id);
      setFeedback({
        tone: 'success',
        text: `MRP Run ${res.run_no} selesai: ${res.total_skus_analyzed} SKU (${res.planned_buy_count} BUY, ${res.planned_make_count} MAKE).`,
      });
      void runsQ.refetch();
      void crpQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menjalankan MRP netting.' });
    } finally {
      setRunning(false);
    }
  };

  const handleRelease = async (plannedId: number) => {
    setFeedback(null);
    try {
      const res = await backofficeApi.releaseMRPPlannedOrder(plannedId);
      setFeedback({
        tone: 'success',
        text: `Planned order ${res.kode_produk} berhasil dirilis ke ${res.released_doc_type} ${res.released_doc_no}.`,
      });
      void runDetailQ.refetch();
      void runsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal merilis planned order.' });
    }
  };

  const handleSavePolicy = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.upsertMRPPolicy({
        ...policyForm,
        moq_qty: Number(policyForm.moq_qty),
        foq_qty: Number(policyForm.foq_qty),
        safety_stock: Number(policyForm.safety_stock),
        lead_time_days: Number(policyForm.lead_time_days),
      });
      setPolicyModalOpen(false);
      setFeedback({ tone: 'success', text: `Kebijakan MRP untuk ${policyForm.kode_produk} berhasil disimpan.` });
      void policiesQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan kebijakan MRP.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && (
        <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.text}
        </FeedbackAlert>
      )}

      {/* Control Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-sm">Closed-Loop MRP Netting &amp; CRP Capacity Heatmap</h2>
            <p className="text-[11px] text-slate-500">
              Kalkulasi netting SO + safety stock vs stok nettable + supply terbuka, lalu rilis 1-klik ke PR / WO.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              Horizon:
              <select
                value={horizonDays}
                onChange={(e) => setHorizonDays(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
              >
                <option value={14}>14 hari</option>
                <option value={30}>30 hari</option>
                <option value={60}>60 hari</option>
                <option value={90}>90 hari</option>
              </select>
            </label>
            {canInv && perms.canAdd && (
              <>
                <CrudButton variant="secondary" icon="sliders" onClick={() => setPolicyModalOpen(true)}>
                  Atur Kebijakan Item
                </CrudButton>
                <CrudButton variant="primary" icon="refresh" disabled={running} onClick={handleExecuteMRP}>
                  {running ? 'Menghitung...' : 'Jalankan MRP Netting'}
                </CrudButton>
              </>
            )}
          </div>
        </div>

        {/* CRP Heatmap */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="font-bold text-[11px] uppercase tracking-wide text-slate-500">
            CRP Work Center Capacity Load ({horizonDays} Hari)
          </div>
          {crpRows.length === 0 ? (
            <p className="text-[11px] text-slate-400">Belum ada Work Center aktif untuk simulasi kapasitas.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {crpRows.map((row) => {
                const pct = Math.min(Math.max(row.load_pct, 0), 150);
                const barColor =
                  row.status === 'OVERLOADED'
                    ? 'bg-rose-500'
                    : row.status === 'HIGH'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';
                const tone =
                  row.status === 'OVERLOADED' ? 'rose' : row.status === 'HIGH' ? 'amber' : 'emerald';
                return (
                  <div
                    key={row.work_center_id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{row.wc_code}</span>
                        <div className="text-[10px] text-slate-500">{row.wc_name}</div>
                      </div>
                      <StatusBadge status={row.status} label={`${row.load_pct.toFixed(0)}%`} tone={tone} />
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${Math.min(pct, 100)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                      <span>Beban: {row.load_hours.toFixed(1)} jam</span>
                      <span>Kapasitas: {row.available_hours.toFixed(1)} jam ({row.open_ops_count} op)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Runs & Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2">
          <h3 className="font-bold text-xs">Riwayat MRP Run</h3>
          {runs.length === 0 ? (
            <EmptyState icon="clock" title="Belum ada MRP Run" description="Klik Jalankan MRP Netting." />
          ) : (
            <div className="space-y-1.5 max-h-96 overflow-y-auto">
              {runs.map((r) => (
                <button
                  key={r.run_id}
                  type="button"
                  onClick={() => setSelectedRunId(r.run_id)}
                  className={`w-full text-left rounded-xl border p-2.5 transition ${
                    selectedRunId === r.run_id
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold">{r.run_no}</span>
                    <StatusBadge status={r.status} label={r.status} />
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {r.run_date} • {r.horizon_days}h • {r.planned_buy_count} BUY / {r.planned_make_count} MAKE
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-xs">
              {activeRun ? `Planned Orders — ${activeRun.run_no}` : 'Detail Planned Orders'}
            </h3>
            {activeRun && (
              <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintRun(activeRun)}>
                Cetak Hasil MRP
              </CrudButton>
            )}
          </div>
          {!activeRun ? (
            <EmptyState
              icon="search"
              title="Pilih MRP Run"
              description="Pilih salah satu riwayat run di kiri atau jalankan netting baru."
            />
          ) : (activeRun.planned_orders ?? []).length === 0 ? (
            <EmptyState
              icon="success"
              title="Tidak ada kekurangan stok"
              description="Seluruh permintaan pada horizon ini tertutup oleh stok nettable & supply terbuka."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                  <tr>
                    <th className="px-2.5 py-2">SKU</th>
                    <th className="px-2.5 py-2 text-center">Jenis</th>
                    <th className="px-2.5 py-2 text-right">Net Req</th>
                    <th className="px-2.5 py-2 text-right">Plan Qty</th>
                    <th className="px-2.5 py-2 text-center">Rilis</th>
                    <th className="px-2.5 py-2 text-center">Status</th>
                    <th className="px-2.5 py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(activeRun.planned_orders ?? []).map((o) => (
                    <tr key={o.planned_id}>
                      <td className="px-2.5 py-2">
                        <span className="font-mono font-bold">{o.kode_produk}</span>
                        <div className="text-[10px] text-slate-500">{o.nama_produk}</div>
                      </td>
                      <td className="px-2.5 py-2 text-center">
                        <StatusBadge
                          status={o.order_type}
                          label={o.order_type}
                          tone={o.order_type === 'MAKE' ? 'sky' : 'amber'}
                        />
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono">{o.net_req}</td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold">{o.planned_qty}</td>
                      <td className="px-2.5 py-2 text-center font-mono text-[10px]">{o.release_date}</td>
                      <td className="px-2.5 py-2 text-center">
                        <StatusBadge
                          status={o.status}
                          label={o.released_doc_no ? `${o.released_doc_no}` : o.status}
                        />
                      </td>
                      <td className="px-2.5 py-2 text-right">
                        {o.status === 'PLANNED' && canInv && perms.canEdit && (
                          <CrudButton
                            variant={o.order_type === 'MAKE' ? 'indigoSoft' : 'warningSoft'}
                            size="xs"
                            onClick={() => handleRelease(o.planned_id)}
                          >
                            Rilis ke {o.order_type === 'MAKE' ? 'WO' : 'PR'}
                          </CrudButton>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Policies Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2">
        <h3 className="font-bold text-xs">Kebijakan Perencanaan Item (MOQ / FOQ / Safety Stock / Lead Time)</h3>
        {policies.length === 0 ? (
          <p className="text-[11px] text-slate-400">Belum ada kebijakan MRP khusus. Default: LFL, lead time 7 hari.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">SKU</th>
                  <th className="px-3 py-2 text-center">Make/Buy</th>
                  <th className="px-3 py-2 text-center">Lot Rule</th>
                  <th className="px-3 py-2 text-right">MOQ / FOQ</th>
                  <th className="px-3 py-2 text-right">Safety Stock</th>
                  <th className="px-3 py-2 text-right">Lead Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {policies.map((p) => (
                  <tr key={p.policy_id}>
                    <td className="px-3 py-2 font-mono font-semibold">{p.kode_produk}<span className="font-sans font-normal text-slate-500 ml-1.5">{p.nama_produk || ''}</span></td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={p.make_or_buy} label={p.make_or_buy} /></td>
                    <td className="px-3 py-2 text-center font-mono">{p.lot_rule}</td>
                    <td className="px-3 py-2 text-right font-mono">{p.moq_qty} / {p.foq_qty}</td>
                    <td className="px-3 py-2 text-right font-mono">{p.safety_stock}</td>
                    <td className="px-3 py-2 text-right font-mono">{p.lead_time_days} hr</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={policyModalOpen} onClose={() => setPolicyModalOpen(false)} title="Atur Kebijakan MRP Item" icon="sliders" size="md">
        <form onSubmit={handleSavePolicy} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold">SKU Produk</label>
              <input required value={policyForm.kode_produk} onChange={(e) => setPolicyForm({ ...policyForm, kode_produk: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            </div>
            <div>
              <label className="text-[11px] font-semibold">Make / Buy</label>
              <select value={policyForm.make_or_buy} onChange={(e) => setPolicyForm({ ...policyForm, make_or_buy: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                <option value="BUY">BUY (Rilis ke PR)</option>
                <option value="MAKE">MAKE (Rilis ke WO)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] font-semibold">Lot Rule</label>
              <select value={policyForm.lot_rule} onChange={(e) => setPolicyForm({ ...policyForm, lot_rule: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5">
                <option value="LFL">LFL (Lot-for-Lot)</option>
                <option value="MOQ">MOQ</option>
                <option value="FOQ">FOQ</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold">MOQ Qty</label>
              <input type="number" min={0} value={policyForm.moq_qty} onChange={(e) => setPolicyForm({ ...policyForm, moq_qty: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            </div>
            <div>
              <label className="text-[11px] font-semibold">FOQ Qty</label>
              <input type="number" min={0} value={policyForm.foq_qty} onChange={(e) => setPolicyForm({ ...policyForm, foq_qty: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] font-semibold">Safety Stock</label>
              <input type="number" min={0} value={policyForm.safety_stock} onChange={(e) => setPolicyForm({ ...policyForm, safety_stock: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            </div>
            <div>
              <label className="text-[11px] font-semibold">Lead Time (hari)</label>
              <input type="number" min={0} value={policyForm.lead_time_days} onChange={(e) => setPolicyForm({ ...policyForm, lead_time_days: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            </div>
            <div>
              <label className="text-[11px] font-semibold">Supplier Utama</label>
              <input value={policyForm.preferred_supplier_code} onChange={(e) => setPolicyForm({ ...policyForm, preferred_supplier_code: e.target.value })} placeholder="Kode supplier" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <CrudButton variant="secondary" type="button" onClick={() => setPolicyModalOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" type="submit" icon="save">Simpan Kebijakan</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
