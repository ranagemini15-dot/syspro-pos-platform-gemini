import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { CrudButton, EmptyState, FeedbackAlert, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function CMMSTemplateMeterTab() {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [tmplForm, setTmplForm] = useState({ tmpl_name: '', machine_category: 'OFFSET', interval_days: 30, interval_meter_hours: 500, est_duration_min: 60, need_machine_stop: true, task1: 'Cek pelumasan & oli', task2: 'Bersihkan rol tinta & sensor' });
  const [meterForm, setMeterForm] = useState({ machine_id: 0, meter_reading: 0, notes: '' });

  const tmplsQ = useQuery({ queryKey: ['cmms-pm-templates'], queryFn: backofficeApi.listCMMSPMTemplates });
  const machinesQ = useQuery({ queryKey: ['cmms-machines-pro'], queryFn: backofficeApi.listMachines });
  const metersQ = useQuery({ queryKey: ['cmms-meter-logs'], queryFn: () => backofficeApi.listCMMSMeterLogs() });
  const triggersQ = useQuery({ queryKey: ['cmms-pm-triggers'], queryFn: backofficeApi.checkCMMSPMTriggers });

  const machines = machinesQ.data?.items ?? [];

  const handleSaveTmpl = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const tasks = [tmplForm.task1, tmplForm.task2].filter(Boolean).map((name, i) => ({
        seq: (i + 1) * 10, task_name: name, pm_method: 'INSPECT', pass_standard: 'Normal / Bersih', require_photo: false, is_mandatory: true,
      }));
      const res = await backofficeApi.createCMMSPMTemplate({
        tmpl_name: tmplForm.tmpl_name, machine_category: tmplForm.machine_category,
        interval_days: Number(tmplForm.interval_days), interval_meter_hours: Number(tmplForm.interval_meter_hours),
        est_duration_min: Number(tmplForm.est_duration_min), need_machine_stop: tmplForm.need_machine_stop, tasks,
      });
      setTmplForm({ ...tmplForm, tmpl_name: '' });
      setFeedback({ tone: 'success', text: `Template PM ${res.tmpl_no} tersimpan.` });
      void tmplsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan template PM.' });
    }
  };

  const handleMeter = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.recordCMMSMeterLog({ machine_id: meterForm.machine_id || machines[0]?.machine_id || 0, meter_reading: Number(meterForm.meter_reading), notes: meterForm.notes });
      setFeedback({ tone: 'success', text: 'Pembacaan meter mesin dicatat.' });
      void metersQ.refetch();
      void triggersQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal mencatat meter.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm">PM Checklist Template (Hari / Jam Meter)</h3>
          {canInv && perms.canAdd && (
          <form onSubmit={handleSaveTmpl} className="space-y-2">
            <input required placeholder="Nama Template PM" value={tmplForm.tmpl_name} onChange={(e) => setTmplForm({ ...tmplForm, tmpl_name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            <div className="grid grid-cols-3 gap-2">
              <input placeholder="Kategori" value={tmplForm.machine_category} onChange={(e) => setTmplForm({ ...tmplForm, machine_category: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
              <input type="number" placeholder="Intv Hari" value={tmplForm.interval_days} onChange={(e) => setTmplForm({ ...tmplForm, interval_days: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
              <input type="number" placeholder="Intv Jam" value={tmplForm.interval_meter_hours} onChange={(e) => setTmplForm({ ...tmplForm, interval_meter_hours: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="Tugas Checklist 1" value={tmplForm.task1} onChange={(e) => setTmplForm({ ...tmplForm, task1: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
              <input placeholder="Tugas Checklist 2" value={tmplForm.task2} onChange={(e) => setTmplForm({ ...tmplForm, task2: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
            </div>
            <CrudButton type="submit" variant="primary" size="xs" icon="save">Simpan Template PM</CrudButton>
          </form>
          )}
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {(tmplsQ.data?.items ?? []).map((t) => (
              <div key={t.tmpl_id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2">
                <div className="flex justify-between"><span className="font-mono font-bold">{t.tmpl_no} — {t.tmpl_name}</span><StatusBadge status={t.machine_category} label={`${t.interval_days}h / ${t.interval_meter_hours}j`} tone="sky" /></div>
                <div className="text-[10px] text-slate-500 mt-0.5">{(t.tasks ?? []).map((tk) => tk.task_name).join(' • ')}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm">Machine Meter Log &amp; PM Due Triggers</h3>
          {machines.length === 0 ? (
            <EmptyState icon="settings" title="Belum ada mesin CMMS" description="Daftarkan mesin terlebih dahulu di modul Manufaktur -> CMMS." />
          ) : canInv && perms.canAdd ? (
            <form onSubmit={handleMeter} className="grid grid-cols-3 gap-2">
              <select value={meterForm.machine_id} onChange={(e) => setMeterForm({ ...meterForm, machine_id: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5">
                {machines.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_code} ({m.meter_hours}j)</option>)}
              </select>
              <input type="number" step="0.1" min={0} placeholder="Reading Baru" value={meterForm.meter_reading} onChange={(e) => setMeterForm({ ...meterForm, meter_reading: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
              <CrudButton type="submit" variant="primary" size="xs" icon="add">Catat Meter</CrudButton>
            </form>
          ) : null}
          <div className="space-y-1.5">
            {(triggersQ.data?.items ?? []).map((tr, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5">
                <div><span className="font-mono font-bold">{tr.machine_code}</span> — {tr.pm_title}<div className="text-[10px] text-slate-500">Due: {tr.next_due_date} | Meter: {tr.current_meter}j</div></div>
                <StatusBadge status={tr.trigger_reason} label={tr.is_due ? `DUE (${tr.trigger_reason})` : 'OK'} tone={tr.is_due ? 'rose' : 'emerald'} />
              </div>
            ))}
          </div>
          {(metersQ.data?.items ?? []).length > 0 && (
            <div className="text-[10px] text-slate-500 pt-1">
              Log terbaru: {(metersQ.data?.items ?? []).slice(0, 3).map((l) => `${l.machine_code}: ${l.meter_reading}j (+${l.delta_hours})`).join(' · ')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
