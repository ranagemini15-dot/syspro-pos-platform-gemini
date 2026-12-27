import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function POSATPSyncTab() {
  const perms = useCurrentMenuAccess();
  const [whId, setWhId] = useState<number | undefined>(undefined);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const whQ = useQuery({ queryKey: ['bo-wh-bi'], queryFn: () => backofficeApi.listWarehouses({}) });
  const driftQ = useQuery({
    queryKey: ['bi-atp-drift', whId],
    queryFn: () => backofficeApi.listPOSATPDrift({ warehouse_id: whId }),
  });
  const logsQ = useQuery({
    queryKey: ['bi-atp-logs', whId],
    queryFn: () => backofficeApi.listPOSATPSyncLogs(whId),
  });

  const whOptions = whQ.data?.items ?? [];

  const handleSync = async (targetWhId: number) => {
    setSyncing(true);
    setFeedback(null);
    try {
      const log = await backofficeApi.runPOSATPSync({ warehouse_id: targetWhId, sync_mode: 'WMS_TO_POS' });
      setFeedback({
        type: 'ok',
        text: `Sinkronisasi selesai (${log.kode_cabang}): ${log.skus_checked} SKU dicek, ${log.skus_updated} SKU diperbarui (total selisih ${log.total_variance}).`,
      });
      void driftQ.refetch();
      void logsQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menjalankan sinkronisasi ATP.' });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs">
        <select
          value={whId ?? ''}
          onChange={(e) => setWhId(e.target.value ? Number(e.target.value) : undefined)}
          className="rounded border px-3 py-1.5 bg-white dark:bg-slate-950 font-semibold"
        >
          <option value="">Semua Gudang Terhubung Outlet</option>
          {whOptions.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
        </select>
        <div className="flex gap-2">
          <button type="button" onClick={() => void driftQ.refetch()} className="inline-flex items-center gap-1 rounded border px-3 py-1.5 font-semibold">
            <RefreshCw className="h-3.5 w-3.5" /> Cek Ulang Drift
          </button>
          {perms.canEdit && (
            <button
              type="button"
              disabled={syncing || (!whId && !whOptions[0])}
              onClick={() => handleSync(whId || whOptions[0].warehouse_id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} /> Sinkronkan WMS → POS ATP
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="px-4 py-2.5 border-b text-xs font-bold">Daftar Selisih (Drift) Stok POS vs WMS ATP</div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left">Gudang / Outlet</th>
              <th className="px-3 py-2 text-left">SKU</th>
              <th className="px-3 py-2 text-right">POS Avail</th>
              <th className="px-3 py-2 text-right">WMS ATP</th>
              <th className="px-3 py-2 text-right">Selisih</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(driftQ.data ?? []).map((d) => (
              <tr key={`${d.warehouse_id}-${d.kode_produk}`}>
                <td className="px-3 py-2">{d.warehouse_name} <span className="text-slate-400">({d.kode_cabang})</span></td>
                <td className="px-3 py-2"><div className="font-semibold">{d.kode_produk}</div><div className="text-[11px] text-slate-500">{d.nama_produk}</div></td>
                <td className="px-3 py-2 text-right font-mono">{d.pos_qty_available}</td>
                <td className="px-3 py-2 text-right font-mono font-bold text-indigo-600">{d.wms_qty_atp}</td>
                <td className="px-3 py-2 text-right font-mono font-bold text-rose-600">{d.drift_qty > 0 ? `+${d.drift_qty}` : d.drift_qty}</td>
              </tr>
            ))}
            {(driftQ.data ?? []).length === 0 && (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-emerald-600 font-semibold">Tidak ada drift stok. Saldo POS dan WMS ATP sudah selaras.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="px-4 py-2.5 border-b text-xs font-bold">Histori Sinkronisasi ATP</div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left">Waktu</th>
              <th className="px-3 py-2 text-left">Gudang / Cabang</th>
              <th className="px-3 py-2 text-right">SKU Dicek</th>
              <th className="px-3 py-2 text-right">Diperbarui</th>
              <th className="px-3 py-2 text-left">Oleh</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(logsQ.data ?? []).map((l) => (
              <tr key={l.sync_id}>
                <td className="px-3 py-2 font-mono text-[11px]">{l.synced_at.slice(0, 19).replace('T', ' ')}</td>
                <td className="px-3 py-2">{l.warehouse_name} ({l.kode_cabang})</td>
                <td className="px-3 py-2 text-right font-mono">{l.skus_checked}</td>
                <td className="px-3 py-2 text-right font-mono font-bold text-indigo-600">{l.skus_updated}</td>
                <td className="px-3 py-2">{l.triggered_by || '-'}</td>
              </tr>
            ))}
            {(logsQ.data ?? []).length === 0 && (
              <tr><td colSpan={5} className="px-4 py-4 text-center text-slate-400">Belum ada riwayat sinkronisasi.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
