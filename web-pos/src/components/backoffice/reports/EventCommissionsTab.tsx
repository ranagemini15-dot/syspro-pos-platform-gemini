import { CheckCircle2, ChevronRight, Clock } from 'lucide-react';
import type { EventCommissionRow, EventItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { DrilldownState } from './salesReportHelpers';

interface PicOption {
    sales_id: number;
    nama_pic: string;
    kode_customer: string;
}

interface EventCommissionsTabProps {
    items: EventCommissionRow[];
    isFetching: boolean;
    eventsOptions: EventItem[];
    picsOptions: PicOption[];
    tglAwal: string;
    tglAkhir: string;
    commEventFilter: string;
    commSalesId: number;
    commPicType: string;
    commFeedback: string | null;
    onChangeEventFilter: (val: string) => void;
    onChangeSalesId: (val: number) => void;
    onChangePicType: (val: string) => void;
    onSettleCommission: (row: EventCommissionRow) => void;
    onOpenDrilldown: (next: DrilldownState) => void;
}

function picBadgeClass(picType?: string): string {
    switch ((picType || 'KARYAWAN').toUpperCase()) {
        case 'MITRA_EKSTERNAL':
            return 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300';
        case 'TOUR_LEADER':
            return 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300';
        case 'OUTSOURCE_EO':
            return 'bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300';
        default:
            return 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300';
    }
}

export function EventCommissionsTab({
    items,
    isFetching,
    eventsOptions,
    picsOptions,
    tglAwal,
    tglAkhir,
    commEventFilter,
    commSalesId,
    commPicType,
    commFeedback,
    onChangeEventFilter,
    onChangeSalesId,
    onChangePicType,
    onSettleCommission,
    onOpenDrilldown,
}: EventCommissionsTabProps) {
    return (
        <div className="space-y-3">
            {/* Filter Khusus Tab Komisi: Per Event & Per PIC */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm flex flex-wrap items-center gap-2.5">
                <select
                    value={commEventFilter}
                    onChange={(e) => onChangeEventFilter(e.target.value)}
                    className="flex-1 min-w-[210px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold"
                >
                    <option value="">Semua Event</option>
                    {eventsOptions.map((ev) => {
                        const start = (ev.event_start_date ?? '').slice(0, 10);
                        const sTime = (ev.event_start_time ?? '').slice(0, 5);
                        const eTime = (ev.event_end_time ?? '').slice(0, 5);
                        const slot = ev.is_all_day === false && sTime && eTime ? ` · ${sTime}–${eTime}` : '';
                        return (
                            <option key={ev.event_id} value={ev.kode_event}>
                                {ev.kode_event} — {ev.nama_event}
                                {start ? ` (${start}${slot})` : ''}
                            </option>
                        );
                    })}
                </select>

                <select
                    value={commSalesId}
                    onChange={(e) => onChangeSalesId(Number(e.target.value) || 0)}
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold"
                >
                    <option value={0}>Semua PIC Event</option>
                    {picsOptions.map((pic) => (
                        <option key={pic.sales_id} value={pic.sales_id}>
                            {pic.nama_pic} ({pic.kode_customer})
                        </option>
                    ))}
                </select>

                <select
                    value={commPicType}
                    onChange={(e) => onChangePicType(e.target.value)}
                    className="min-w-[180px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold"
                >
                    <option value="">Semua Tipe PIC</option>
                    <option value="KARYAWAN">Karyawan (Internal)</option>
                    <option value="EKSTERNAL">Semua Eksternal / Rombongan</option>
                    <option value="MITRA_EKSTERNAL">Mitra Eksternal</option>
                    <option value="TOUR_LEADER">Tour Leader / Guide</option>
                    <option value="OUTSOURCE_EO">Outsource / EO</option>
                </select>

                {(commEventFilter !== '' || commSalesId > 0 || commPicType !== '') && (
                    <button
                        type="button"
                        onClick={() => {
                            onChangeEventFilter('');
                            onChangeSalesId(0);
                            onChangePicType('');
                        }}
                        className="rounded-xl border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                        Reset Filter
                    </button>
                )}
            </div>

            {commFeedback && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    {commFeedback}
                </div>
            )}

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-amber-50/70 dark:bg-amber-950/30 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                    <span>Perhitungan Komisi PIC Event — Klik baris event untuk drilldown daftar faktur</span>
                    <div className="flex flex-wrap items-center gap-3 tabular-nums">
                        <span>Total Omzet: {formatCurrency(items.reduce((s, r) => s + r.total_omzet, 0))}</span>
                        <span>Total Komisi: {formatCurrency(items.reduce((s, r) => s + r.commission_amount, 0))}</span>
                        <span className="text-rose-700 dark:text-rose-300">
                            Belum Bayar:{' '}
                            {formatCurrency(items.filter((r) => !r.is_paid).reduce((s, r) => s + r.commission_amount, 0))}
                        </span>
                    </div>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[780px] text-xs tabular-nums">
                        <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                                <th className="py-2.5 pl-4 text-left">Event</th>
                                <th className="py-2.5 text-left">Tanggal &amp; Jam Sesi</th>
                                <th className="py-2.5 text-left">PIC Event</th>
                                <th className="py-2.5 text-right">Trx</th>
                                <th className="py-2.5 text-right">Omzet Event</th>
                                <th className="py-2.5 text-right">Komisi %</th>
                                <th className="py-2.5 text-right">Nominal Komisi</th>
                                <th className="py-2.5 pr-4 text-right">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {isFetching ? (
                                <tr>
                                    <td colSpan={8} className="py-8 text-center text-slate-400">
                                        Menghitung komisi PIC...
                                    </td>
                                </tr>
                            ) : items.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="py-8 text-center text-slate-400">
                                        Tidak ada data komisi event yang cocok dengan filter ini.
                                    </td>
                                </tr>
                            ) : (
                                items.map((r) => {
                                    const tglRange =
                                        r.event_start_date && r.event_end_date && r.event_start_date !== r.event_end_date
                                            ? `${r.event_start_date} s/d ${r.event_end_date}`
                                            : r.event_start_date || '-';
                                    const sesiLabel = r.sesi_jam || 'All Day';
                                    const isTimedSlot = r.is_all_day === false && sesiLabel !== 'All Day';

                                    return (
                                        <tr
                                            key={`${r.event_id}-${r.sales_id}`}
                                            onClick={() =>
                                                onOpenDrilldown({
                                                    kind: 'event',
                                                    kodeEvent: r.kode_event,
                                                    namaPic: r.nama_pic,
                                                    expectedOmzet: r.total_omzet,
                                                    title: `Transaksi Event: ${r.nama_event}`,
                                                    subtitle: `Kode ${r.kode_event} • ${sesiLabel} • PIC: ${r.nama_pic} • ${tglAwal} s/d ${tglAkhir}`,
                                                })
                                            }
                                            className="cursor-pointer hover:bg-amber-50/50 dark:hover:bg-amber-950/25 transition group"
                                        >
                                            <td className="py-2.5 pl-4">
                                                <div className="font-bold flex items-center gap-1.5 flex-wrap">
                                                    <span>{r.nama_event}</span>
                                                    {r.is_active === false && (
                                                        <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[9px] font-extrabold">
                                                            {r.event_status || 'BATAL'}
                                                        </span>
                                                    )}
                                                    <ChevronRight className="h-3.5 w-3.5 text-amber-500 opacity-0 group-hover:opacity-100 transition" />
                                                </div>
                                                <div className="text-[10px] font-mono text-slate-400">{r.kode_event}</div>
                                            </td>
                                            <td className="py-2.5 whitespace-nowrap">
                                                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">{tglRange}</div>
                                                <span
                                                    className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${isTimedSlot
                                                            ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                                        }`}
                                                >
                                                    <Clock className="h-2.5 w-2.5" />
                                                    {sesiLabel}
                                                </span>
                                            </td>
                                            <td className="py-2.5">
                                                <div className="font-semibold flex items-center gap-1.5 flex-wrap">
                                                    <span>{r.nama_pic}</span>
                                                    {r.pic_type && (
                                                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${picBadgeClass(r.pic_type)}`}>
                                                            {r.pic_type}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-[10px] font-mono text-slate-400">{r.kode_customer || '-'}</div>
                                            </td>
                                            <td className="py-2.5 text-right">{r.tx_count}</td>
                                            <td className="py-2.5 text-right font-semibold">{formatCurrency(r.total_omzet)}</td>
                                            <td className="py-2.5 text-right">{r.commission_percentage}%</td>
                                            <td className="py-2.5 text-right font-extrabold text-indigo-700 dark:text-indigo-400">
                                                {formatCurrency(r.commission_amount)}
                                            </td>
                                            <td className="py-2.5 pr-4 text-right" onClick={(e) => e.stopPropagation()}>
                                                {r.sales_id > 0 ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => onSettleCommission(r)}
                                                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${r.is_paid
                                                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                                                : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 hover:bg-emerald-100'
                                                            }`}
                                                    >
                                                        <CheckCircle2 className="h-3 w-3" />
                                                        {r.is_paid ? 'Lunas' : 'Tandai Lunas'}
                                                    </button>
                                                ) : (
                                                    <span className="text-[10px] text-slate-400">-</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}