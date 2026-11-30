import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronRight, ShieldAlert, ShieldCheck } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import { useAuthStore } from '../../store/authStore';
import { resolveSessionRoleId } from '../../lib/roleAccess';

interface FraudAlertWidgetProps {
    tglAwal?: string;
    tglAkhir?: string;
    kodePameran?: string;
}

/**
 * Widget Radar Anti-Fraud ringkas untuk Dashboard Backoffice.
 * Otomatis hanya tampil untuk Administrator (role_id = 1) & Developer (role_id = 99).
 */
export function FraudAlertWidget({ tglAwal, tglAkhir, kodePameran = '' }: FraudAlertWidgetProps) {
    const navigate = useNavigate();
    const { user, role, scopes } = useAuthStore();
    const sessionRoleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
    const isAdminOrDev = sessionRoleId === 1 || sessionRoleId === 99;

    const { data, isLoading } = useQuery({
        queryKey: ['bo-fraud-alerts-widget', tglAwal, tglAkhir, kodePameran],
        queryFn: () =>
            backofficeApi.fraudAlerts({
                tgl_awal: tglAwal,
                tgl_akhir: tglAkhir,
                kode_pameran: kodePameran,
            }),
        enabled: isAdminOrDev,
        staleTime: 60_000,
        retry: false,
    });

    if (!isAdminOrDev || isLoading || !data) return null;

    const s = data.summary;
    const openFullAudit = () => navigate('/backoffice/reports?tab=fraud');

    // Kondisi bersih — tampilkan strip hijau ringkas
    if (s.total_alerts === 0) {
        return (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300 font-semibold">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>
                        Radar Anti-Fraud: <b>Aman</b> — tidak ada transaksi void, selisih shift, buka laci manual, atau diskon
                        ekstrem pada periode ini.
                    </span>
                </div>
                <button
                    type="button"
                    onClick={openFullAudit}
                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline inline-flex items-center gap-0.5"
                >
                    Lihat Audit <ChevronRight className="h-3.5 w-3.5" />
                </button>
            </div>
        );
    }

    const isHigh = s.high_risk_count > 0;

    return (
        <div
            className={`rounded-2xl border px-4 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3 transition ${isHigh
                ? 'border-rose-300 dark:border-rose-800/80 bg-gradient-to-r from-rose-50 via-white to-amber-50/60 dark:from-rose-950/45 dark:via-slate-900 dark:to-amber-950/25'
                : 'border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/25'
                }`}
        >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div
                    className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${isHigh ? 'bg-rose-600 text-white shadow-xs' : 'bg-amber-500 text-slate-950'
                        }`}
                >
                    {isHigh ? <ShieldAlert className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
                </div>
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                            Radar Anti-Fraud &amp; Anomali Kasir
                        </span>
                        {s.high_risk_count > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white">
                                {s.high_risk_count} RISIKO TINGGI
                            </span>
                        )}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                            ({s.total_alerts} temuan)
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                        <span>
                            Void: <b className="text-rose-600 dark:text-rose-400">{s.void_count}×</b> (
                            {formatCurrency(s.void_total_amount)})
                        </span>
                        <span>
                            Selisih Shift: <b className="text-amber-700 dark:text-amber-400">{s.shift_variance_count}×</b>
                            {s.shift_shortage_total > 0 ? ` (Tekor ${formatCurrency(s.shift_shortage_total)})` : ''}
                        </span>
                        <span>
                            Laci No-Sale: <b>{s.drawer_no_sale_count}×</b>
                        </span>
                        <span>
                            Diskon Ekstrem / Override: <b>{s.extreme_discount_count + s.override_action_count}×</b>
                        </span>
                    </div>
                </div>
            </div>

            <button
                type="button"
                onClick={openFullAudit}
                className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-extrabold shrink-0 transition shadow-xs ${isHigh
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    }`}
            >
                Buka Audit Anomali
                <ChevronRight className="h-3.5 w-3.5" />
            </button>
        </div>
    );
}