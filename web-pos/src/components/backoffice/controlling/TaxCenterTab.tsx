import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { backofficeApi, buildTaxCenterCSVUrl, type TaxCenterSummary } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useAuthStore } from '../../../store/authStore';

interface Props {
  onPrintTax: (rep: TaxCenterSummary) => void;
}

export function TaxCenterTab({ onPrintTax }: Props) {
  const curYear = new Date().getFullYear();
  const [entityId, setEntityId] = useState<number | undefined>(undefined);
  const [year, setYear] = useState(curYear);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const token = useAuthStore((s) => s.accessToken);

  const orgQ = useQuery({ queryKey: ['org-hier-ctrl'], queryFn: () => backofficeApi.orgHierarchy() });
  const taxQ = useQuery({
    queryKey: ['fin-tax-center', entityId, year, month],
    queryFn: () => backofficeApi.getTaxCenterSummary({ entity_id: entityId, year, month }),
  });

  const rep = taxQ.data;

  const handleExportCSV = async () => {
    const url = buildTaxCenterCSVUrl({ entity_id: entityId, year, month });
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) return;
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tax-center-${year}-${String(month).padStart(2, '0')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs">
        <div className="flex flex-wrap gap-2">
          <select value={entityId ?? ''} onChange={(e) => setEntityId(e.target.value ? Number(e.target.value) : undefined)} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950">
            <option value="">Semua Entitas</option>
            {(orgQ.data?.entities ?? []).map((en) => <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>)}
          </select>
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-24 rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950">
            <option value={0}>Setahun Penuh</option>
            {[1,2,3,4,5,6,7,8,9,10,11,12].map((m) => <option key={m} value={m}>Bulan {m}</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={handleExportCSV} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700">
            <Download className="h-3.5 w-3.5" /> Export CSV e-Faktur
          </button>
          {rep && (
            <button type="button" onClick={() => onPrintTax(rep)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-bold">
              <Printer className="h-3.5 w-3.5" /> Cetak SPT Summary
            </button>
          )}
        </div>
      </div>

      {rep && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-[11px] text-slate-500 font-semibold">PPN Keluaran (AR)</div>
            <div className="text-lg font-bold font-mono text-indigo-600">{formatCurrency(rep.ppn_out_total)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-[11px] text-slate-500 font-semibold">PPN Masukan (AP)</div>
            <div className="text-lg font-bold font-mono text-emerald-600">{formatCurrency(rep.ppn_in_total)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-[11px] text-slate-500 font-semibold">{rep.ppn_net_payable >= 0 ? 'PPN Kurang Bayar' : 'PPN Lebih Bayar'}</div>
            <div className={`text-lg font-bold font-mono ${rep.ppn_net_payable >= 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{formatCurrency(Math.abs(rep.ppn_net_payable))}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-[11px] text-slate-500 font-semibold">Total PPh (21/23/4(2))</div>
            <div className="text-lg font-bold font-mono text-amber-600">{formatCurrency(rep.total_pph)}</div>
            <div className="text-[10px] text-slate-400">Ref. POS Ritel: {rep.pos_sales_count} trx ({formatCurrency(rep.pos_sales_gross)})</div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="px-4 py-2.5 border-b text-xs font-bold">Rincian Faktur &amp; Bukti Potong Pajak</div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left">Jenis</th>
              <th className="px-3 py-2 text-left">No. Dokumen</th>
              <th className="px-3 py-2 text-left">Tanggal</th>
              <th className="px-3 py-2 text-left">Partner</th>
              <th className="px-3 py-2 text-right">DPP</th>
              <th className="px-3 py-2 text-right">Pajak</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(rep?.lines ?? []).map((l, idx) => (
              <tr key={`${l.tax_type}-${l.doc_no}-${idx}`}>
                <td className="px-3 py-2 font-bold">{l.tax_type}</td>
                <td className="px-3 py-2 font-mono">{l.doc_no}</td>
                <td className="px-3 py-2">{l.doc_date}</td>
                <td className="px-3 py-2">{l.partner}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(l.dpp_base)}</td>
                <td className="px-3 py-2 text-right font-mono font-semibold">{formatCurrency(l.tax_amount)}</td>
              </tr>
            ))}
            {(rep?.lines ?? []).length === 0 && (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">Tidak ada transaksi berpajak pada periode ini.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
