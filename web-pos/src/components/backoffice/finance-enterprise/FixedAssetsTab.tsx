import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type FADepreciationRun } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintDeprRun: (run: FADepreciationRun) => void;
}

export function FixedAssetsTab({ onPrintDeprRun }: Props) {
  const perms = useCurrentMenuAccess();
  const [periodYM, setPeriodYM] = useState(new Date().toISOString().slice(0, 7));
  const [createOpen, setCreateOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({
    asset_name: '',
    asset_category: 'PERALATAN',
    serial_no: '',
    acquisition_cost: 0,
    salvage_value: 0,
    useful_life_months: 60,
    depr_method: 'STRAIGHT_LINE',
    assigned_to: '',
    department: '',
    location_name: '',
    ref_po_no: '',
  });

  const assetsQ = useQuery({ queryKey: ['fa-assets'], queryFn: () => backofficeApi.listFAAssets() });
  const runsQ = useQuery({ queryKey: ['fa-depr-runs'], queryFn: backofficeApi.listFADepreciationRuns });
  const assets = assetsQ.data?.items ?? [];
  const runs = runsQ.data?.items ?? [];

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const a = await backofficeApi.createFAAsset({
        ...form,
        acquisition_cost: Number(form.acquisition_cost),
        salvage_value: Number(form.salvage_value),
        useful_life_months: Number(form.useful_life_months),
      });
      setCreateOpen(false);
      setForm({ asset_name: '', asset_category: 'PERALATAN', serial_no: '', acquisition_cost: 0, salvage_value: 0, useful_life_months: 60, depr_method: 'STRAIGHT_LINE', assigned_to: '', department: '', location_name: '', ref_po_no: '' });
      setFeedback({ tone: 'success', text: `Aset tetap ${a.asset_no} berhasil didaftarkan.` });
      void assetsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal mendaftarkan aset.' });
    }
  };

  const handleRunDepr = async () => {
    setFeedback(null);
    try {
      const res = await backofficeApi.executeFADepreciationRun({ period_ym: periodYM });
      setFeedback({ tone: 'success', text: `Penyusutan ${res.run_no} selesai: ${res.asset_count} aset, total ${formatCurrency(res.total_depr_amount)}.` });
      void runsQ.refetch();
      void assetsQ.refetch();
      onPrintDeprRun(res);
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menjalankan penyusutan bulanan.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm">Fixed Assets (FA) Full Lifecycle &amp; Penyusutan Otomatis</h2>
            <p className="text-[11px] text-slate-500">Registrasi aset, mutasi/serah terima, pelepasan (gain/loss), dan posting jurnal penyusutan bulanan Straight-Line / Declining Balance.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input type="month" value={periodYM} onChange={(e) => setPeriodYM(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs" />
            {perms.isAdmin && perms.canEdit && <CrudButton variant="warningSoft" icon="refresh" onClick={handleRunDepr}>Run Penyusutan</CrudButton>}
            {perms.isAdmin && perms.canAdd && <CrudButton variant="primary" icon="add" onClick={() => setCreateOpen(true)}>Registrasi Aset</CrudButton>}
          </div>
        </div>

        {assets.length === 0 ? (
          <EmptyState icon="inventory" title="Belum ada aset tetap" description="Klik Registrasi Aset untuk menambahkan aset perusahaan." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">No. Aset</th>
                  <th className="px-3 py-2">Nama / Kategori</th>
                  <th className="px-3 py-2 text-right">Perolehan</th>
                  <th className="px-3 py-2 text-right">Akum. / NBV</th>
                  <th className="px-3 py-2">PIC / Lokasi</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assets.map((a) => (
                  <tr key={a.asset_id}>
                    <td className="px-3 py-2 font-mono font-bold">{a.asset_no}<div className="text-[10px] font-sans font-normal text-slate-500">{a.depr_method} ({a.useful_life_months} bln)</div></td>
                    <td className="px-3 py-2"><div className="font-semibold">{a.asset_name}</div><div className="text-[10px] text-slate-500">{a.asset_category} {a.serial_no ? `• SN: ${a.serial_no}` : ''}</div></td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(a.acquisition_cost)}<div className="text-[10px] text-slate-500">Residu: {formatCurrency(a.salvage_value)}</div></td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(a.accum_depr)}<div className="font-bold text-indigo-600 dark:text-indigo-400">NBV: {formatCurrency(a.net_book_value)}</div></td>
                    <td className="px-3 py-2">{a.assigned_to || '-'}<div className="text-[10px] text-slate-500">{a.location_name || a.department || '-'}</div></td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={a.status} label={a.status} tone={a.status === 'ACTIVE' ? 'emerald' : 'neutral'} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {a.status === 'ACTIVE' && perms.isAdmin && (
                        <>
                          {perms.canEdit && <CrudButton variant="indigoSoft" size="xs" onClick={async () => {
                            const to = window.prompt('Pindahkan ke PIC / Karyawan:', a.assigned_to);
                            if (to === null) return;
                            const loc = window.prompt('Lokasi baru:', a.location_name) ?? a.location_name;
                            await backofficeApi.moveFAAsset(a.asset_id, { move_type: 'TRANSFER', to_assignee: to, to_location: loc });
                            setFeedback({ tone: 'success', text: `Mutasi aset ${a.asset_no} tersimpan.` });
                            void assetsQ.refetch();
                          }}>Mutasi</CrudButton>}
                          {perms.canDelete && <CrudButton variant="dangerSoft" size="xs" onClick={async () => {
                            const raw = window.prompt(`Nilai jual/pelepasan aset ${a.asset_no} (NBV ${a.net_book_value}):`, '0');
                            if (raw === null) return;
                            try {
                              const res = await backofficeApi.disposeFAAsset(a.asset_id, { disposal_amount: Number(raw) });
                              setFeedback({ tone: 'success', text: `Aset ${res.asset_no} dilepas (Laba/Rugi: ${formatCurrency(res.disposal_gain_loss)}).` });
                              void assetsQ.refetch();
                            } catch (err) {
                              setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal melepas aset.' });
                            }
                          }}>Dispose</CrudButton>}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2">
        <h3 className="font-bold text-xs">Riwayat Penyusutan Bulanan (DEP)</h3>
        {runs.length === 0 ? (
          <p className="text-[11px] text-slate-400">Belum ada run penyusutan bulanan.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-1.5">No. Run</th>
                  <th className="px-3 py-1.5">Periode</th>
                  <th className="px-3 py-1.5 text-right">Jml Aset</th>
                  <th className="px-3 py-1.5 text-right">Total Penyusutan</th>
                  <th className="px-3 py-1.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {runs.map((r) => (
                  <tr key={r.run_id}>
                    <td className="px-3 py-1.5 font-mono font-bold">{r.run_no}</td>
                    <td className="px-3 py-1.5 font-mono">{r.period_ym}</td>
                    <td className="px-3 py-1.5 text-right">{r.asset_count}</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold">{formatCurrency(r.total_depr_amount)}</td>
                    <td className="px-3 py-1.5 text-center"><StatusBadge status={r.status} label={r.status} tone="emerald" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={createOpen} onClose={() => setCreateOpen(false)} title="Registrasi Aset Tetap Baru" icon="add" size="md">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div><label className="text-[11px] font-semibold">Nama Aset</label><input required value={form.asset_name} onChange={(e) => setForm({ ...form, asset_name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" /></div>
            <div><label className="text-[11px] font-semibold">Kategori</label><select value={form.asset_category} onChange={(e) => setForm({ ...form, asset_category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"><option value="PERALATAN">Peralatan</option><option value="MESIN">Mesin Produksi</option><option value="KENDARAAN">Kendaraan</option><option value="BANGUNAN">Bangunan</option><option value="IT">Komputer / IT</option></select></div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div><label className="text-[11px] font-semibold">Nilai Perolehan</label><input type="number" min={1} required value={form.acquisition_cost} onChange={(e) => setForm({ ...form, acquisition_cost: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" /></div>
            <div><label className="text-[11px] font-semibold">Nilai Residu</label><input type="number" min={0} value={form.salvage_value} onChange={(e) => setForm({ ...form, salvage_value: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" /></div>
            <div><label className="text-[11px] font-semibold">Umur (Bln)</label><input type="number" min={1} required value={form.useful_life_months} onChange={(e) => setForm({ ...form, useful_life_months: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="text-[11px] font-semibold">Metode Penyusutan</label><select value={form.depr_method} onChange={(e) => setForm({ ...form, depr_method: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"><option value="STRAIGHT_LINE">Straight-Line (Garis Lurus)</option><option value="DECLINING_BALANCE">Declining Balance (Saldo Menurun)</option></select></div>
            <div><label className="text-[11px] font-semibold">Serial No / Ref PO</label><input value={form.serial_no} onChange={(e) => setForm({ ...form, serial_no: e.target.value })} placeholder="SN..." className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })} placeholder="PIC / Pemegang Aset" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            <input value={form.location_name} onChange={(e) => setForm({ ...form, location_name: e.target.value })} placeholder="Lokasi / Ruangan" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <CrudButton variant="secondary" type="button" onClick={() => setCreateOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" type="submit" icon="save">Simpan Aset</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
