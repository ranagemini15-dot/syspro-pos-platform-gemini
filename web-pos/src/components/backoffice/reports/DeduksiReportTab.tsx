import { ChevronRight } from 'lucide-react';
import type { DeduksiReportRow } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { DrilldownState } from './salesReportHelpers';

interface DeduksiReportTabProps {
    items: DeduksiReportRow[];
    isFetching: boolean;
    onOpenDrilldown: (next: DrilldownState) => void;
}

export function DeduksiReportTab({ items, isFetching, onOpenDrilldown }: DeduksiReportTabProps) {
    return (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-violet-50/70 dark:bg-violet-950/30 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-violet-900 dark:text-violet-200">
                <span>Rekap Potong Gaji Karyawan (Deduksi) — Klik baris untuk lihat item belanja</span>
                <span className="tabular-nums">
                    Total Potongan: {formatCurrency(items.reduce((s, r) => s + r.amount, 0))}
                </span>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-xs tabular-nums">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                            <th className="py-2.5 pl-4 text-left">No. Faktur</th>
                            <th className="py-2.5 text-left">Tanggal</th>
                            <th className="py-2.5 text-left">NIK / Karyawan</th>
                            <th className="py-2.5 text-left">Detail Periode &amp; Tenor</th>
                            <th className="py-2.5 pr-4 text-right">Nominal Deduksi</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {isFetching ? (
                            <tr>
                                <td colSpan={5} className="py-8 text-center text-slate-400">
                                    Memuat data deduksi...
                                </td>
                            </tr>
                        ) : items.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="py-8 text-center text-slate-400">
                                    Belum ada transaksi Deduksi pada periode ini.
                                </td>
                            </tr>
                        ) : (
                            items.map((r) => (
                                <tr
                                    key={r.kode_penjualan}
                                    onClick={() =>
                                        onOpenDrilldown({
                                            kind: 'invoice_direct',
                                            kodePenjualan: r.kode_penjualan,
                                            title: `Detail Faktur Deduksi ${r.kode_penjualan}`,
                                            subtitle: `${r.cust_name} (${r.cust_kode}) • ${r.tanggal} • Potongan ${formatCurrency(r.amount)}`,
                                        })
                                    }
                                    className="cursor-pointer hover:bg-violet-50/60 dark:hover:bg-violet-950/30 transition group"
                                >
                                    <td className="py-2.5 pl-4 font-mono font-bold text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                                        <span>{r.kode_penjualan}</span>
                                        <ChevronRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                                    </td>
                                    <td className="py-2.5 font-mono">{r.tanggal}</td>
                                    <td className="py-2.5">
                                        <div className="font-bold">{r.cust_name}</div>
                                        <div className="text-[10px] font-mono text-slate-400">{r.cust_kode}</div>
                                    </td>
                                    <td className="py-2.5 text-slate-600 dark:text-slate-300">{r.keterangan || '-'}</td>
                                    <td className="py-2.5 pr-4 text-right font-extrabold">{formatCurrency(r.amount)}</td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}