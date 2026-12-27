import { useQuery } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { backofficeApi } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  entityId?: number;
  onCaptureSnapshot: () => void;
  capturing: boolean;
}

export function KPISnapshotsTab({ entityId, onCaptureSnapshot, capturing }: Props) {
  const perms = useCurrentMenuAccess();
  const snapQ = useQuery({
    queryKey: ['bi-snapshots', entityId],
    queryFn: () => backofficeApi.listKPISnapshots({ entity_id: entityId, limit: 60 }),
  });

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <div className="text-xs font-bold">Histori Snapshot KPI Eksekutif Harian</div>
        {perms.canAdd && (
          <button
            type="button"
            onClick={onCaptureSnapshot}
            disabled={capturing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Camera className="h-3.5 w-3.5" /> {capturing ? 'Menyimpan...' : 'Capture Snapshot Hari Ini'}
          </button>
        )}
      </div>
      <table className="w-full text-xs">
        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
          <tr>
            <th className="px-3 py-2 text-left">Tanggal</th>
            <th className="px-3 py-2 text-left">Entitas</th>
            <th className="px-3 py-2 text-right">POS MTD</th>
            <th className="px-3 py-2 text-right">B2B MTD</th>
            <th className="px-3 py-2 text-right">AR Open</th>
            <th className="px-3 py-2 text-right">AP Open</th>
            <th className="px-3 py-2 text-right">Nilai Stok</th>
            <th className="px-3 py-2 text-center">Short/Exp/Appr</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {(snapQ.data ?? []).map((s) => (
            <tr key={s.snapshot_id}>
              <td className="px-3 py-2 font-mono font-bold">{s.snapshot_date}</td>
              <td className="px-3 py-2">{s.entity_name || 'Semua PT'}</td>
              <td className="px-3 py-2 text-right font-mono">{formatCurrency(s.pos_revenue)}</td>
              <td className="px-3 py-2 text-right font-mono">{formatCurrency(s.b2b_revenue)}</td>
              <td className="px-3 py-2 text-right font-mono">{formatCurrency(s.total_ar_open)}</td>
              <td className="px-3 py-2 text-right font-mono">{formatCurrency(s.total_ap_open)}</td>
              <td className="px-3 py-2 text-right font-mono">{formatCurrency(s.inventory_value)}</td>
              <td className="px-3 py-2 text-center font-mono">{s.atp_shortage_skus} / {s.expiring_lots_30d} / {s.pending_approvals}</td>
            </tr>
          ))}
          {(snapQ.data ?? []).length === 0 && (
            <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">Belum ada snapshot KPI tersimpan.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
