import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type CMMSMaintWO } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintMWO: (m: CMMSMaintWO) => void;
}

export function CMMSMaintenanceTab({ onPrintMWO }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [mModal, setMModal] = useState(false);
  const [woModal, setWoModal] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [mForm, setMForm] = useState({ machine_code: '', machine_name: '', serial_no: '', meter_hours: 0 });
  const [woForm, setWoForm] = useState({ machine_id: 0, maint_type: 'CORRECTIVE', priority: 'HIGH', technician_name: '', issue_summary: '' });

  const machQ = useQuery({ queryKey: ['cmms-machines'], queryFn: backofficeApi.listMachines });
  const pmQ = useQuery({ queryKey: ['cmms-pm'], queryFn: backofficeApi.listPMSchedules });
  const mwoQ = useQuery({ queryKey: ['cmms-mwos'], queryFn: backofficeApi.listMaintWOs });
  const machines = machQ.data?.items ?? [];

  const saveMachine = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await backofficeApi.upsertMachine({ ...mForm, meter_hours: Number(mForm.meter_hours) });
      setMModal(false);
      setFeedback({ tone: 'success', text: 'Mesin berhasil didaftarkan.' });
      void machQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan mesin.' });
    }
  };

  const saveMWO = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await backofficeApi.createMaintWO({ ...woForm, machine_id: woForm.machine_id || machines[0]?.machine_id || 0 });
      setWoModal(false);
      setFeedback({ tone: 'success', text: 'Work Order Maintenance berhasil dibuat.' });
      void mwoQ.refetch();
      void machQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat MWO.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm">Daftar Mesin &amp; Status Operasional</h2>
            {canInv && perms.canAdd && <CrudButton variant="primary" size="xs" icon="add" onClick={() => setMModal(true)}>Tambah Mesin</CrudButton>}
          </div>
          {machines.length === 0 ? (
            <EmptyState icon="settings" title="Belum ada mesin" description="Daftarkan mesin cetak, potong, atau jilid untuk pelacakan PM." />
          ) : (
            <div className="space-y-2">
              {machines.map((m) => (
                <div key={m.machine_id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between">
                  <div>
                    <div className="font-mono font-bold">{m.machine_code} — {m.machine_name}</div>
                    <div className="text-[11px] text-slate-500">Meter: {m.meter_hours} jam • Servis terakhir: {m.last_service_date || '-'}</div>
                  </div>
                  <StatusBadge tone={m.status === 'RUNNING' ? 'emerald' : m.status === 'BREAKDOWN' ? 'rose' : 'amber'} label={m.status} />
                </div>
              ))}
            </div>
          )}
          {(pmQ.data?.items ?? []).length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-bold text-[11px] uppercase text-slate-500">Jadwal PM Terdekat</div>
              {(pmQ.data?.items ?? []).map((p) => (
                <div key={p.pm_id} className="flex justify-between text-[11px]">
                  <span>{p.machine_code} — {p.pm_title}</span>
                  <span className="font-mono text-indigo-600">Due: {p.next_due_date}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm">Work Order Maintenance (`MWO`)</h2>
            {canInv && perms.canAdd && <CrudButton variant="primary" size="xs" icon="add" disabled={machines.length === 0} onClick={() => setWoModal(true)}>Lapor Kerusakan / PM</CrudButton>}
          </div>
          {(mwoQ.data?.items ?? []).length === 0 ? (
            <EmptyState icon="warning" title="Belum ada MWO" description="Tidak ada tiket perbaikan atau PM aktif." />
          ) : (
            <div className="space-y-2">
              {(mwoQ.data?.items ?? []).map((m) => (
                <div key={m.mwo_id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold">{m.mwo_no} ({m.machine_code})</span>
                    <div className="flex gap-1">
                      <StatusBadge tone={m.priority === 'CRITICAL' || m.priority === 'HIGH' ? 'rose' : 'amber'} label={m.priority} />
                      <StatusBadge status={m.status} label={m.status} />
                    </div>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{m.issue_summary}</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Teknisi: {m.technician_name || '-'} • Biaya: {formatCurrency(m.parts_cost + m.labor_cost)}</span>
                    <div className="space-x-1">
                      {m.status !== 'COMPLETED' && canInv && perms.canEdit && (
                        <CrudButton variant="success" size="xs" onClick={async () => {
                          await backofficeApi.completeMaintWO(m.mwo_id, { downtime_hours: 1, parts_cost: 0, labor_cost: 0, resolution_note: 'Selesai diperbaiki' });
                          void mwoQ.refetch();
                          void machQ.refetch();
                        }}>Selesai</CrudButton>
                      )}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintMWO(m)}>Cetak</CrudButton>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ModalDialog open={mModal} onClose={() => setMModal(false)} title="Daftarkan Mesin Baru" icon="settings" size="sm">
        <form onSubmit={saveMachine} className="space-y-3 text-xs">
          <input required value={mForm.machine_code} onChange={(e) => setMForm({ ...mForm, machine_code: e.target.value })} placeholder="Kode Mesin (MCH-01)" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
          <input required value={mForm.machine_name} onChange={(e) => setMForm({ ...mForm, machine_name: e.target.value })} placeholder="Nama Mesin" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          <input value={mForm.serial_no} onChange={(e) => setMForm({ ...mForm, serial_no: e.target.value })} placeholder="Serial Number" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          <div className="flex justify-end gap-2"><CrudButton variant="secondary" onClick={() => setMModal(false)}>Batal</CrudButton><CrudButton variant="primary" type="submit">Simpan</CrudButton></div>
        </form>
      </ModalDialog>

      <ModalDialog open={woModal} onClose={() => setWoModal(false)} title="Buat Work Order Maintenance" icon="warning" size="md">
        <form onSubmit={saveMWO} className="space-y-3 text-xs">
          <select value={woForm.machine_id} onChange={(e) => setWoForm({ ...woForm, machine_id: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
            {machines.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_code} — {m.machine_name}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <select value={woForm.maint_type} onChange={(e) => setWoForm({ ...woForm, maint_type: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2"><option value="CORRECTIVE">CORRECTIVE</option><option value="PREVENTIVE">PREVENTIVE</option><option value="CALIBRATION">CALIBRATION</option></select>
            <select value={woForm.priority} onChange={(e) => setWoForm({ ...woForm, priority: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2"><option value="LOW">LOW</option><option value="MEDIUM">MEDIUM</option><option value="HIGH">HIGH</option><option value="CRITICAL">CRITICAL</option></select>
            <input value={woForm.technician_name} onChange={(e) => setWoForm({ ...woForm, technician_name: e.target.value })} placeholder="Teknisi" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
          </div>
          <textarea required rows={3} value={woForm.issue_summary} onChange={(e) => setWoForm({ ...woForm, issue_summary: e.target.value })} placeholder="Ringkasan keluhan / pekerjaan PM" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5" />
          <div className="flex justify-end gap-2"><CrudButton variant="secondary" onClick={() => setWoModal(false)}>Batal</CrudButton><CrudButton variant="primary" type="submit">Buat MWO</CrudButton></div>
        </form>
      </ModalDialog>
    </div>
  );
}
