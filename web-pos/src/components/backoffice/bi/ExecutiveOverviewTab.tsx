import { Link } from 'react-router-dom';
import { AlertTriangle, Camera, Printer } from 'lucide-react';
import type { ExecutiveBIOverview } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  data: ExecutiveBIOverview;
  onCaptureSnapshot: () => void;
  onPrintBrief: () => void;
  capturing: boolean;
}

export function ExecutiveOverviewTab({ data, onCaptureSnapshot, onPrintBrief, capturing }: Props) {
  const perms = useCurrentMenuAccess();
  const maxTrend = Math.max(1, ...data.daily_trends.map((d) => d.total_revenue));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">
        {perms.canAdd && (
          <button
            type="button"
            onClick={onCaptureSnapshot}
            disabled={capturing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Camera className="h-3.5 w-3.5" /> {capturing ? 'Menyimpan...' : 'Simpan Snapshot Hari Ini'}
          </button>
        )}
        <button
          type="button"
          onClick={onPrintBrief}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-bold"
        >
          <Printer className="h-3.5 w-3.5" /> Cetak Executive Brief
        </button>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Total Omzet (POS + B2B)</div>
          <div className="text-lg font-bold font-mono text-indigo-600">{formatCurrency(data.total_revenue)}</div>
          <div className="text-[10px] text-slate-400">POS {formatCurrency(data.pos_revenue)} · B2B {data.b2b_share_pct.toFixed(1)}%</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Piutang B2B Open (AR)</div>
          <div className="text-lg font-bold font-mono">{formatCurrency(data.total_ar_open)}</div>
          <div className="text-[10px] text-rose-500 font-semibold">Overdue: {formatCurrency(data.overdue_ar_amount)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Utang Supplier Open (AP)</div>
          <div className="text-lg font-bold font-mono">{formatCurrency(data.total_ap_open)}</div>
          <div className="text-[10px] text-rose-500 font-semibold">Overdue: {formatCurrency(data.overdue_ap_amount)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Nilai Persediaan WMS</div>
          <div className="text-lg font-bold font-mono text-emerald-600">{formatCurrency(data.inventory_value)}</div>
          <div className="text-[10px] text-slate-400">{data.total_lot_count} lot · {data.expiring_lots_30d} exp ≤30h</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">SKU Kurang &amp; Putaway</div>
          <div className="text-lg font-bold font-mono text-amber-600">{data.shortage_skus} SKU</div>
          <div className="text-[10px] text-slate-400">Putaway: {data.open_putaway_tasks} · Wave: {data.open_pick_waves}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">PR / RFQ Terbuka</div>
          <div className="text-lg font-bold font-mono">{data.open_pr_count} / {data.open_rfq_count}</div>
          <div className="text-[10px] text-slate-400">IC Open: {formatCurrency(data.ic_open_amount)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Approval Pending</div>
          <div className="text-lg font-bold font-mono text-indigo-600">{data.pending_approvals}</div>
          <div className="text-[10px] text-slate-400">Bank Unrec: {data.unreconciled_bank_lines} baris</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Drift POS vs WMS ATP</div>
          <div className={`text-lg font-bold font-mono ${data.pos_wms_drift_count > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {data.pos_wms_drift_count} SKU
          </div>
          <div className="text-[10px] text-slate-400">{data.pos_wms_drift_count === 0 ? 'Tersinkron penuh' : 'Perlu sinkronisasi'}</div>
        </div>
      </div>

      {/* Actionable Alerts */}
      {data.alerts.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="text-xs font-bold flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-amber-500" /> Peringatan Eksekutif ({data.alerts.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {data.alerts.map((a) => (
              <Link
                key={a.code}
                to={a.route}
                className={`rounded-lg border px-3 py-2 text-xs transition hover:opacity-90 ${
                  a.severity === 'CRITICAL'
                    ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                    : a.severity === 'WARNING'
                    ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                    : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200'
                }`}
              >
                <div className="font-bold">[{a.severity}] {a.title}</div>
                <div className="text-[11px] opacity-85">{a.detail}</div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Daily Trend Bars */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-bold">
          <span>Tren Omzet Harian (POS Ritel vs B2B)</span>
          <span className="text-[11px] font-normal text-slate-500">
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-emerald-500 mr-1" />POS
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-indigo-500 ml-3 mr-1" />B2B
          </span>
        </div>
        {data.daily_trends.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">Belum ada transaksi pada rentang tanggal ini.</div>
        ) : (
          <div className="flex items-end gap-1.5 h-40 overflow-x-auto pb-2">
            {data.daily_trends.map((d) => {
              const posH = Math.max(0, Math.round((d.pos_revenue / maxTrend) * 100));
              const b2bH = Math.max(0, Math.round((d.b2b_revenue / maxTrend) * 100));
              return (
                <div key={d.date} className="flex flex-col items-center gap-1 min-w-[28px] flex-1" title={`${d.date}: POS ${formatCurrency(d.pos_revenue)} | B2B ${formatCurrency(d.b2b_revenue)}`}>
                  <div className="w-full flex flex-col justify-end h-28 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden">
                    {b2bH > 0 && <div className="w-full bg-indigo-500" style={{ height: `${b2bH}%` }} />}
                    {posH > 0 && <div className="w-full bg-emerald-500" style={{ height: `${posH}%` }} />}
                  </div>
                  <div className="text-[9px] text-slate-500 font-mono">{d.date.slice(5)}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Per-Entity Breakdown */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="px-4 py-2.5 border-b text-xs font-bold">Kinerja Per Entitas (PT)</div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left">Entitas</th>
              <th className="px-3 py-2 text-right">Omzet POS</th>
              <th className="px-3 py-2 text-right">Omzet B2B</th>
              <th className="px-3 py-2 text-right">Total Omzet</th>
              <th className="px-3 py-2 text-right">AR Open</th>
              <th className="px-3 py-2 text-right">AP Open</th>
              <th className="px-3 py-2 text-right">Nilai Stok</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.entities.map((e) => (
              <tr key={e.entity_id}>
                <td className="px-3 py-2 font-semibold">{e.entity_name}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.pos_revenue)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.b2b_revenue)}</td>
                <td className="px-3 py-2 text-right font-mono font-bold text-indigo-600">{formatCurrency(e.total_revenue)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.ar_open)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.ap_open)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.inventory_value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
