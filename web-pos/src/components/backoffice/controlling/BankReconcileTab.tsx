import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sparkles, Upload } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type FinBankStatement } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function BankReconcileTab() {
  const perms = useCurrentMenuAccess();
  const [entityId, setEntityId] = useState(0);
  const [cashAccId, setCashAccId] = useState(0);
  const [format, setFormat] = useState<'CSV' | 'MT940'>('CSV');
  const [stmtDate, setStmtDate] = useState(new Date().toISOString().slice(0, 10));
  const [rawContent, setRawContent] = useState('');
  const [selected, setSelected] = useState<FinBankStatement | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const orgQ = useQuery({ queryKey: ['org-hier-ctrl'], queryFn: () => backofficeApi.orgHierarchy() });
  const entities = orgQ.data?.entities ?? [];
  const activeEnt = entityId || entities[0]?.entity_id || 0;

  const coaQ = useQuery({
    queryKey: ['coa-cash-ctrl', activeEnt],
    queryFn: () => (activeEnt > 0 ? backofficeApi.listAccCOA({ entity_id: activeEnt }) : Promise.resolve({ items: [], count: 0 })),
    enabled: activeEnt > 0,
  });
  const cashAccounts = (coaQ.data?.items ?? []).filter((c) => c.is_cash_bank || c.account_code.startsWith('11'));
  const listQ = useQuery({ queryKey: ['fin-bank-stmts'], queryFn: () => backofficeApi.listBankStatements() });

  const handleImport = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const saved = await backofficeApi.importBankStatement({
        entity_id: Number(activeEnt),
        cash_account_id: Number(cashAccId || cashAccounts[0]?.account_id || 0),
        source_format: format,
        statement_date: stmtDate,
        raw_content: rawContent,
      });
      setSelected(saved);
      setRawContent('');
      setFeedback({ type: 'ok', text: `Rekening koran ${saved.statement_no} diimpor (${saved.total_lines} baris mutasi).` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal impor rekening koran.' });
    }
  };

  const handleAutoReconcile = async (id: number) => {
    try {
      const res = await backofficeApi.autoReconcileBankStatement(id);
      setFeedback({ type: 'ok', text: `Auto-Reconcile selesai: ${res.matched_count} baris baru cocok (${res.total_matched}/${res.total_lines}, status ${res.status}).` });
      setSelected(await backofficeApi.getBankStatement(id));
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menjalankan auto-reconcile.' });
    }
  };

  const handleIgnore = async (stmtLineId: number) => {
    await backofficeApi.matchBankStatementLine(stmtLineId, 'IGNORED');
    if (selected) {
      setSelected(await backofficeApi.getBankStatement(selected.statement_id));
    }
    void listQ.refetch();
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
          {feedback.text}
        </div>
      )}

      {perms.canAdd && (
      <form onSubmit={handleImport} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs">
        <div className="font-bold uppercase tracking-wider text-slate-500">Impor Rekening Koran (CSV / SWIFT MT940)</div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <select value={activeEnt} onChange={(e) => setEntityId(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value={0}>Pilih Entitas</option>
            {entities.map((en) => <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>)}
          </select>
          <select value={cashAccId || cashAccounts[0]?.account_id || ''} onChange={(e) => setCashAccId(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value="">Akun Kas/Bank</option>
            {cashAccounts.map((c) => <option key={c.account_id} value={c.account_id}>{c.account_code} — {c.account_name}</option>)}
          </select>
          <select value={format} onChange={(e) => setFormat(e.target.value as 'CSV' | 'MT940')} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950 font-semibold">
            <option value="CSV">CSV (date,direction,amount,ref,desc)</option>
            <option value="MT940">SWIFT MT940 (:61: / :86:)</option>
          </select>
          <input type="date" value={stmtDate} onChange={(e) => setStmtDate(e.target.value)} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
        </div>
        <textarea
          value={rawContent}
          onChange={(e) => setRawContent(e.target.value)}
          rows={4}
          placeholder={format === 'CSV'
            ? 'date,direction,amount,reference,description\n2026-12-27,CREDIT,1500000,INV-001,Pelunasan B2B'
            : ':61:2612271227C1500000,00NTRFINV001\n:86:Transfer masuk'}
          className="w-full rounded border px-3 py-2 font-mono text-[11px] bg-white dark:bg-slate-950"
          required
        />
        <div className="flex justify-end">
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 font-bold text-white">
            <Upload className="h-3.5 w-3.5" /> Impor Statement
          </button>
        </div>
      </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-4 py-2.5 border-b text-xs font-bold">Daftar Statement Bank</div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">No. Statement</th>
                <th className="px-3 py-2 text-center">Match</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(listQ.data ?? []).map((s) => (
                <tr key={s.statement_id}>
                  <td className="px-3 py-2">
                    <button type="button" onClick={async () => setSelected(await backofficeApi.getBankStatement(s.statement_id))} className="font-mono font-bold text-indigo-600 hover:underline">{s.statement_no}</button>
                    <div className="text-[11px] text-slate-500">{s.source_format} · {s.account_code} {s.statement_date}</div>
                  </td>
                  <td className="px-3 py-2 text-center font-semibold">{s.matched_lines}/{s.total_lines} · {s.status}</td>
                  <td className="px-3 py-2 text-right">
                    {perms.canEdit && (
                      <button type="button" onClick={() => handleAutoReconcile(s.statement_id)} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white">
                        <Sparkles className="h-3 w-3" /> Auto-Match
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {(listQ.data ?? []).length === 0 && (
                <tr><td colSpan={3} className="px-4 py-6 text-center text-slate-400">Belum ada rekening koran diimpor.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
          {selected ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-mono text-xs font-bold">{selected.statement_no} ({selected.status})</div>
                {perms.canEdit && (
                  <button type="button" onClick={() => handleAutoReconcile(selected.statement_id)} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"><Sparkles className="h-3 w-3" /> Jalankan Auto-Reconcile</button>
                )}
              </div>
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-2 py-1 text-left">Tgl / Ref</th>
                    <th className="px-2 py-1 text-right">Nominal</th>
                    <th className="px-2 py-1 text-center">Status</th>
                    <th className="px-2 py-1 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(selected.lines ?? []).map((ln) => (
                    <tr key={ln.stmt_line_id}>
                      <td className="px-2 py-1"><div className="font-mono">{ln.tx_date} · {ln.reference_no || '-'}</div><div className="text-slate-400 truncate max-w-[180px]">{ln.description}</div></td>
                      <td className={`px-2 py-1 text-right font-mono font-bold ${ln.direction === 'CREDIT' ? 'text-emerald-600' : 'text-rose-600'}`}>{ln.direction === 'CREDIT' ? '+' : '-'}{formatCurrency(ln.amount)}</td>
                      <td className="px-2 py-1 text-center font-semibold">{ln.match_status} {ln.match_score ? `(${ln.match_score})` : ''}</td>
                      <td className="px-2 py-1 text-right">
                        {ln.match_status === 'UNMATCHED' && perms.canEdit && (
                          <button type="button" onClick={() => handleIgnore(ln.stmt_line_id)} className="rounded border px-1.5 py-0.5 text-[10px]">Ignore</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">Pilih statement bank untuk melihat rincian mutasi dan skor auto-reconcile.</div>
          )}
        </div>
      </div>
    </div>
  );
}
