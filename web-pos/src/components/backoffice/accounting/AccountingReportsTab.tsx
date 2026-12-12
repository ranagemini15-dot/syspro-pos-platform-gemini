import { formatAppDate, getAppTodayIso, getAppMonthStartIso } from '../../../lib/regional';
import { AppDateInput } from '../../ui/AppDateInput';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { backofficeApi, type AccCOA, type OrgHierarchyResult, type OrgOutletOption } from '../../../lib/backofficeApi';
import { useDocumentPrintStudio } from '../../../hooks/useDocumentPrintStudio';
import { buildAccountingReportPrintableDoc, readCashFlowField, readCashFlowStr } from './accountingPrintDocs';
import { formatCurrency } from '../../../lib/format';

type ReportSubTab = 'tb' | 'gl' | 'pl' | 'bs' | 'cf' | 'tax' | 'aging';

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AccountingReportsTab({
  entityId,
  coaList,
  outlets,
  org,
}: {
  entityId: number;
  coaList: AccCOA[];
  outlets: OrgOutletOption[];
  org?: Partial<OrgHierarchyResult> | null;
}) {
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();
  const today = getAppTodayIso();
  const firstDay = getAppMonthStartIso();

  const [subTab, setSubTab] = useState<ReportSubTab>('tb');
  const [startDate, setStartDate] = useState(firstDay);
  const [endDate, setEndDate] = useState(today);
  const [outletId, setOutletId] = useState('');
  const [eventCode, setEventCode] = useState('');

  const postableCOA = useMemo(() => coaList.filter((a) => !a.is_header), [coaList]);
  const [selectedAccId, setSelectedAccId] = useState<number>(0);
  const effectiveAccId = selectedAccId || postableCOA[0]?.account_id || 0;

  const tbQ = useQuery({
    queryKey: ['acc-rep-tb', entityId, startDate, endDate, outletId],
    queryFn: () => backofficeApi.getAccTrialBalance({ entity_id: entityId || undefined, tgl_awal: startDate, tgl_akhir: endDate, outlet_id: outletId ? Number(outletId) : undefined }),
    enabled: subTab === 'tb',
  });

  const glQ = useQuery({
    queryKey: ['acc-rep-gl', entityId, effectiveAccId, startDate, endDate],
    queryFn: () => backofficeApi.getAccGeneralLedger({ entity_id: entityId || undefined, account_id: effectiveAccId, tgl_awal: startDate, tgl_akhir: endDate }),
    enabled: subTab === 'gl' && effectiveAccId > 0,
  });

  const plQ = useQuery({
    queryKey: ['acc-rep-pl', entityId, startDate, endDate, outletId, eventCode],
    queryFn: () => backofficeApi.getAccProfitLoss({ entity_id: entityId || undefined, tgl_awal: startDate, tgl_akhir: endDate, outlet_id: outletId ? Number(outletId) : undefined, event_code: eventCode || undefined }),
    enabled: subTab === 'pl',
  });

  const bsQ = useQuery({
    queryKey: ['acc-rep-bs', entityId, endDate],
    queryFn: () => backofficeApi.getAccBalanceSheet({ entity_id: entityId || undefined, as_of_date: endDate }),
    enabled: subTab === 'bs',
  });

  const cfQ = useQuery({
    queryKey: ['acc-rep-cf', entityId, startDate, endDate],
    queryFn: () => backofficeApi.getAccCashFlow({ entity_id: entityId || undefined, tgl_awal: startDate, tgl_akhir: endDate }),
    enabled: subTab === 'cf',
  });

  const taxQ = useQuery({
    queryKey: ['acc-rep-tax', entityId, startDate, endDate],
    queryFn: () => backofficeApi.getAccTaxSummary({ entity_id: entityId || undefined, tgl_awal: startDate, tgl_akhir: endDate }),
    enabled: subTab === 'tax',
  });

  const agingQ = useQuery({
    queryKey: ['acc-rep-aging', entityId],
    queryFn: () => backofficeApi.listAccOpenItems({ entity_id: entityId || undefined }),
    enabled: subTab === 'aging',
  });

  const handleExport = () => {
    if (subTab === 'tb') {
      const rows = (tbQ.data?.items ?? []).map((r) => [r.account_code, r.account_name, r.opening_balance, r.period_debit, r.period_credit, r.ending_debit, r.ending_credit]);
      downloadCsv('neraca-saldo-' + startDate + '_' + endDate + '.csv', ['Kode', 'Akun', 'Saldo Awal', 'Debit', 'Kredit', 'Akhir Debit', 'Akhir Kredit'], rows);
    } else if (subTab === 'gl') {
      const rows = (glQ.data?.items ?? []).map((r) => [r.journal_date, r.journal_no, r.source_doc_no, r.description, r.debit, r.credit, r.running_balance]);
      downloadCsv('buku-besar-' + startDate + '_' + endDate + '.csv', ['Tanggal', 'No Jurnal', 'Dok Asal', 'Keterangan', 'Debit', 'Kredit', 'Saldo'], rows);
    } else if (subTab === 'pl' && plQ.data) {
      const pl = plQ.data;
      const rows: Array<Array<string | number>> = [
        ...(pl.revenues ?? []).map((r) => ['PENDAPATAN', r.account_code, r.account_name, r.amount]),
        ...(pl.cogs ?? []).map((r) => ['HPP', r.account_code, r.account_name, r.amount]),
        ...(pl.expenses ?? []).map((r) => ['BEBAN', r.account_code, r.account_name, r.amount]),
        ...(pl.others ?? []).map((r) => ['LAIN-LAIN', r.account_code, r.account_name, r.amount]),
        ['TOTAL', '', 'LABA / (RUGI) BERSIH', pl.net_profit],
      ];
      downloadCsv('laba-rugi-' + startDate + '_' + endDate + '.csv', ['Kelompok', 'Kode', 'Nama Akun', 'Nominal'], rows);
    } else if (subTab === 'bs' && bsQ.data) {
      const bs = bsQ.data;
      const rows: Array<Array<string | number>> = [
        ...(bs.assets ?? []).map((r) => ['ASET', r.account_code, r.account_name, r.amount]),
        ...(bs.liabilities ?? []).map((r) => ['KEWAJIBAN', r.account_code, r.account_name, r.amount]),
        ...(bs.equities ?? []).map((r) => ['EKUITAS', r.account_code, r.account_name, r.amount]),
        ['EKUITAS', '3299.00', 'Laba/(Rugi) Berjalan', bs.current_period_profit],
      ];
      downloadCsv('neraca-' + endDate + '.csv', ['Klasifikasi', 'Kode', 'Nama Akun', 'Saldo'], rows);
    } else if (subTab === 'cf') {
      const rows = (cfQ.data?.items ?? []).map((r) => [
        readCashFlowStr(r, ['cashflow_category', 'category'], 'OPERATING'),
        readCashFlowStr(r, ['account_code']),
        readCashFlowStr(r, ['account_name']),
        readCashFlowField(r, ['cash_in', 'inflow', 'total_inflow', 'debit']),
        readCashFlowField(r, ['cash_out', 'outflow', 'total_outflow', 'credit']),
        readCashFlowField(r, ['net_cash', 'net_flow', 'net_amount']),
      ]);
      downloadCsv('arus-kas-' + startDate + '_' + endDate + '.csv', ['Aktivitas', 'Kode', 'Akun', 'Masuk', 'Keluar', 'Bersih'], rows);
    } else if (subTab === 'tax') {
      const rows = (taxQ.data?.items ?? []).map((r) => [r.tax_code, r.tax_rate, r.tx_count, r.tax_base_amount, r.tax_amount]);
      downloadCsv('rekap-pajak-' + startDate + '_' + endDate + '.csv', ['Kode Pajak', 'Tarif %', 'Transaksi', 'DPP', 'Pajak'], rows);
    } else if (subTab === 'aging') {
      const rows = (agingQ.data?.items ?? []).map((r) => [r.item_category, r.partner_id, r.partner_name ?? '', r.source_doc_no, r.due_date, r.remaining_amount, r.aging_bucket]);
      downloadCsv('aging-open-items-' + endDate + '.csv', ['Kategori', 'ID Pihak', 'Nama', 'Dokumen', 'Jatuh Tempo', 'Sisa', 'Bucket'], rows);
    }
  };

  const handlePrint = () => {
    const selectedOutlet = outletId ? outlets.find((o) => String(o.outlet_id) === outletId) : undefined;
    const selectedAcc = postableCOA.find((a) => a.account_id === effectiveAccId) ?? null;
    const doc = buildAccountingReportPrintableDoc({
      subTab,
      entityId,
      startDate,
      endDate,
      outletId: outletId ? Number(outletId) : null,
      outletLabel: selectedOutlet ? `${selectedOutlet.outlet_code} - ${selectedOutlet.outlet_name}` : undefined,
      eventCode: eventCode || undefined,
      selectedAccount: selectedAcc,
      org,
      tbItems: tbQ.data?.items,
      glOpening: glQ.data?.opening_balance,
      glItems: glQ.data?.items,
      plReport: plQ.data,
      bsReport: bsQ.data,
      cfItems: cfQ.data?.items,
      taxItems: taxQ.data?.items,
      agingItems: agingQ.data?.items,
    });
    openPrintStudio(doc);
  };

  const tabs: Array<{ id: ReportSubTab; label: string }> = [
    { id: 'tb', label: 'Neraca Saldo' },
    { id: 'gl', label: 'Buku Besar (GL)' },
    { id: 'pl', label: 'Laba Rugi (P&L)' },
    { id: 'bs', label: 'Neraca' },
    { id: 'cf', label: 'Arus Kas' },
    { id: 'tax', label: 'Rekap PPN / Pajak' },
    { id: 'aging', label: 'AP/AR Aging' },
  ];

  const tbTotals = useMemo(() => {
    const items = tbQ.data?.items ?? [];
    return items.reduce(
      (acc, r) => ({
        pd: acc.pd + r.period_debit,
        pc: acc.pc + r.period_credit,
        ed: acc.ed + r.ending_debit,
        ec: acc.ec + r.ending_credit,
      }),
      { pd: 0, pc: 0, ed: 0, ec: 0 },
    );
  }, [tbQ.data]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={
                subTab === t.id
                  ? 'px-3 py-1.5 rounded-xl text-xs font-bold transition bg-indigo-600 text-white shadow-sm'
                  : 'px-3 py-1.5 rounded-xl text-xs font-bold transition bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 print:hidden">
          {(subTab === 'tb' || subTab === 'gl' || subTab === 'aging') && (
            <button type="button" onClick={handleExport} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800">
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
          )}
          <button type="button" onClick={handlePrint} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 text-white px-3 py-1.5 text-xs font-bold hover:bg-slate-900">
            <Printer className="h-3.5 w-3.5" /> Cetak
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-3 text-xs">
        {subTab !== 'bs' && subTab !== 'aging' && (
          <>
            <AppDateInput value={startDate} onChange={(val) => setStartDate(val)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
            <span className="text-slate-400">s/d</span>
          </>
        )}
        {subTab !== 'aging' && (
          <AppDateInput value={endDate} onChange={(val) => setEndDate(val)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5" />
        )}
        {(subTab === 'tb' || subTab === 'pl') && (
          <select value={outletId} onChange={(e) => setOutletId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5">
            <option value="">Semua Outlet (Konsolidasi)</option>
            {outlets.map((o) => <option key={o.outlet_id} value={o.outlet_id}>{o.outlet_name}</option>)}
          </select>
        )}
        {subTab === 'pl' && (
          <input value={eventCode} onChange={(e) => setEventCode(e.target.value)} placeholder="Filter Kode Event (opsional)..." className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 w-48" />
        )}
        {subTab === 'gl' && (
          <select value={effectiveAccId} onChange={(e) => setSelectedAccId(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 min-w-72">
            {postableCOA.map((a) => <option key={a.account_id} value={a.account_id}>{a.account_code} - {a.account_name}</option>)}
          </select>
        )}
      </div>

      {subTab === 'tb' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b">
              <tr>
                <th className="text-left px-4 py-3">Kode</th>
                <th className="text-left px-3 py-3">Nama Akun</th>
                <th className="text-right px-3 py-3">Mutasi Debit</th>
                <th className="text-right px-3 py-3">Mutasi Kredit</th>
                <th className="text-right px-3 py-3">Saldo Akhir Debit</th>
                <th className="text-right px-4 py-3">Saldo Akhir Kredit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(tbQ.data?.items ?? []).map((r) => (
                <tr key={r.account_id}>
                  <td className="px-4 py-2 font-mono font-bold">{r.account_code}</td>
                  <td className="px-3 py-2">{r.account_name}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatCurrency(r.period_debit)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatCurrency(r.period_credit)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">{r.ending_debit > 0 ? formatCurrency(r.ending_debit) : '-'}</td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold">{r.ending_credit > 0 ? formatCurrency(r.ending_credit) : '-'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 dark:bg-slate-800/70 border-t font-extrabold font-mono">
              <tr>
                <td colSpan={2} className="px-4 py-2.5 text-right">TOTAL NERACA SALDO</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(tbTotals.pd)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(tbTotals.pc)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{formatCurrency(tbTotals.ed)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{formatCurrency(tbTotals.ec)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {subTab === 'gl' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold bg-slate-50 dark:bg-slate-800/50">
            <span>Saldo Awal Periode:</span>
            <span className="font-mono tabular-nums">{formatCurrency(glQ.data?.opening_balance ?? 0)}</span>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b">
              <tr>
                <th className="text-left px-4 py-2.5">Tanggal</th>
                <th className="text-left px-3 py-2.5">No. Jurnal</th>
                <th className="text-left px-3 py-2.5">Dok. Asal</th>
                <th className="text-left px-3 py-2.5">Keterangan / Memo</th>
                <th className="text-right px-3 py-2.5">Debit</th>
                <th className="text-right px-3 py-2.5">Kredit</th>
                <th className="text-right px-4 py-2.5">Saldo Berjalan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(glQ.data?.items ?? []).map((r, i) => (
                <tr key={String(r.journal_id) + '-' + i}>
                  <td className="px-4 py-2 font-mono">{formatAppDate(r.journal_date)}</td>
                  <td className="px-3 py-2 font-mono font-bold text-indigo-600">{r.journal_no}</td>
                  <td className="px-3 py-2 font-mono text-slate-500">{r.source_doc_no || '-'}</td>
                  <td className="px-3 py-2">{r.memo || r.description}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{r.debit > 0 ? formatCurrency(r.debit) : '-'}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{r.credit > 0 ? formatCurrency(r.credit) : '-'}</td>
                  <td className="px-4 py-2 text-right font-mono font-bold tabular-nums">{formatCurrency(r.running_balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'pl' && plQ.data && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/50 p-3">
              <div className="text-[11px] text-slate-500 font-bold">Total Pendapatan</div>
              <div className="text-base font-black font-mono tabular-nums text-indigo-700 dark:text-indigo-300">{formatCurrency(plQ.data.total_revenue)}</div>
            </div>
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 p-3">
              <div className="text-[11px] text-slate-500 font-bold">Total HPP (COGS)</div>
              <div className="text-base font-black font-mono tabular-nums text-amber-700 dark:text-amber-300">{formatCurrency(plQ.data.total_cogs)}</div>
            </div>
            <div className="rounded-xl bg-sky-50 dark:bg-sky-950/50 p-3">
              <div className="text-[11px] text-slate-500 font-bold">Laba Kotor (Gross Profit)</div>
              <div className="text-base font-black font-mono tabular-nums text-sky-700 dark:text-sky-300">{formatCurrency(plQ.data.gross_profit)}</div>
            </div>
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 p-3">
              <div className="text-[11px] text-slate-500 font-bold">Laba Bersih (Net Profit)</div>
              <div className="text-base font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-300">{formatCurrency(plQ.data.net_profit)}</div>
            </div>
          </div>

          {[
            { title: 'Pendapatan Usaha', list: plQ.data.revenues, total: plQ.data.total_revenue },
            { title: 'Beban Pokok Penjualan (HPP)', list: plQ.data.cogs, total: plQ.data.total_cogs },
            { title: 'Beban Operasional, Promosi & MDR', list: plQ.data.expenses, total: plQ.data.total_expense },
            { title: 'Pendapatan / Beban Lain-Lain (Net)', list: plQ.data.others, total: plQ.data.total_other_net },
          ].map((sec) => (
            <div key={sec.title} className="border-t border-slate-200 dark:border-slate-800 pt-3">
              <div className="font-extrabold text-slate-800 dark:text-slate-100 mb-1.5">{sec.title}</div>
              {sec.list.map((it) => (
                <div key={it.account_id} className="flex justify-between py-1 text-slate-600 dark:text-slate-300">
                  <span><span className="font-mono mr-2">{it.account_code}</span>{it.account_name}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(it.amount)}</span>
                </div>
              ))}
              <div className="flex justify-between py-1.5 font-extrabold border-t border-dashed border-slate-200 dark:border-slate-700 mt-1">
                <span>Subtotal {sec.title}</span>
                <span className="font-mono tabular-nums">{formatCurrency(sec.total)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'bs' && bsQ.data && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold text-sm">Posisi Neraca per {bsQ.data.as_of_date}</h3>
            <span className={bsQ.data.is_balanced ? 'px-3 py-1 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-700' : 'px-3 py-1 rounded-full text-[11px] font-extrabold bg-rose-100 text-rose-700'}>
              {bsQ.data.is_balanced ? 'NERACA SEIMBANG (Aset = Kewajiban + Ekuitas)' : 'TIDAK SEIMBANG'}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <div className="font-extrabold text-indigo-700 dark:text-indigo-400 border-b pb-1.5 mb-2">ASET</div>
              {bsQ.data.assets.map((it) => (
                <div key={it.account_id} className="flex justify-between py-1">
                  <span><span className="font-mono mr-2">{it.account_code}</span>{it.account_name}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(it.amount)}</span>
                </div>
              ))}
              <div className="flex justify-between pt-2 mt-2 border-t font-extrabold text-sm">
                <span>TOTAL ASET</span>
                <span className="font-mono tabular-nums">{formatCurrency(bsQ.data.total_assets)}</span>
              </div>
            </div>
            <div className="space-y-4">
              <div>
                <div className="font-extrabold text-amber-700 dark:text-amber-400 border-b pb-1.5 mb-2">KEWAJIBAN</div>
                {bsQ.data.liabilities.map((it) => (
                  <div key={it.account_id} className="flex justify-between py-1">
                    <span><span className="font-mono mr-2">{it.account_code}</span>{it.account_name}</span>
                    <span className="font-mono tabular-nums">{formatCurrency(it.amount)}</span>
                  </div>
                ))}
              </div>
              <div>
                <div className="font-extrabold text-emerald-700 dark:text-emerald-400 border-b pb-1.5 mb-2">EKUITAS & LABA BERJALAN</div>
                {bsQ.data.equities.map((it) => (
                  <div key={it.account_id} className="flex justify-between py-1">
                    <span><span className="font-mono mr-2">{it.account_code}</span>{it.account_name}</span>
                    <span className="font-mono tabular-nums">{formatCurrency(it.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-1 font-semibold text-indigo-600">
                  <span>Laba / (Rugi) Periode Berjalan</span>
                  <span className="font-mono tabular-nums">{formatCurrency(bsQ.data.current_period_profit)}</span>
                </div>
              </div>
              <div className="flex justify-between pt-2 border-t font-extrabold text-sm">
                <span>TOTAL KEWAJIBAN & EKUITAS</span>
                <span className="font-mono tabular-nums">{formatCurrency(bsQ.data.total_liab_and_equity)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'cf' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b">
              <tr>
                <th className="text-left px-4 py-3">Kategori</th>
                <th className="text-left px-3 py-3">Akun Kas / Bank</th>
                <th className="text-right px-3 py-3">Kas Masuk</th>
                <th className="text-right px-3 py-3">Kas Keluar</th>
                <th className="text-right px-4 py-3">Arus Kas Bersih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(cfQ.data?.items ?? []).map((r, i) => (
                <tr key={r.account_code + '-' + i}>
                  <td className="px-4 py-2 font-bold">{r.category}</td>
                  <td className="px-3 py-2"><span className="font-mono mr-2">{r.account_code}</span>{r.account_name}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">{formatCurrency(r.cash_in)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-600">{formatCurrency(r.cash_out)}</td>
                  <td className="px-4 py-2 text-right font-mono font-bold tabular-nums">{formatCurrency(r.net_cash)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'tax' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b">
              <tr>
                <th className="text-left px-4 py-3">Kode Pajak</th>
                <th className="text-right px-3 py-3">Tarif (%)</th>
                <th className="text-right px-3 py-3">Jml Jurnal</th>
                <th className="text-right px-3 py-3">DPP (Tax Base)</th>
                <th className="text-right px-4 py-3">PPN Terutang</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(taxQ.data?.items ?? []).length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-slate-400">Belum ada transaksi pajak pada periode ini.</td></tr>
              ) : (
                (taxQ.data?.items ?? []).map((r, i) => (
                  <tr key={r.tax_code + '-' + i}>
                    <td className="px-4 py-2 font-mono font-bold">{r.tax_code}</td>
                    <td className="px-3 py-2 text-right font-mono">{r.tax_rate}%</td>
                    <td className="px-3 py-2 text-right font-mono">{r.tx_count}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatCurrency(r.tax_base_amount)}</td>
                    <td className="px-4 py-2 text-right font-mono font-bold tabular-nums">{formatCurrency(r.tax_amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'aging' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b">
              <tr>
                <th className="text-left px-4 py-3">Kategori</th>
                <th className="text-left px-3 py-3">Pihak / Partner</th>
                <th className="text-left px-3 py-3">Dokumen</th>
                <th className="text-left px-3 py-3">Jatuh Tempo</th>
                <th className="text-right px-3 py-3">Nilai Awal</th>
                <th className="text-right px-3 py-3">Sisa Terbuka</th>
                <th className="text-center px-4 py-3">Bucket Aging</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(agingQ.data?.items ?? []).length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">Tidak ada saldo AP/AR/DP terbuka saat ini.</td></tr>
              ) : (
                (agingQ.data?.items ?? []).map((it) => (
                  <tr key={it.open_item_id}>
                    <td className="px-4 py-2 font-bold">{it.item_category}</td>
                    <td className="px-3 py-2">{it.partner_name || it.partner_id}</td>
                    <td className="px-3 py-2 font-mono">{it.source_doc_no}</td>
                    <td className="px-3 py-2 font-mono">{formatAppDate(it.due_date)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatCurrency(it.original_amount)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-rose-600">{formatCurrency(it.remaining_amount)}</td>
                    <td className="px-4 py-2 text-center">
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">{it.aging_bucket}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      {PrintStudioPortal}
    </div>
  );
}