import { formatAppDate, getAppTodayIso, getAppMonthStartIso } from '../../../lib/regional';
import { AppDateInput } from '../../ui/AppDateInput';
import { AccountingUnpostedPanel } from './AccountingUnpostedPanel';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, Plus, RotateCcw, Search, Sparkles, Trash2, X, AlertCircle, RefreshCw } from 'lucide-react';
import { backofficeApi, type AccCOA, type AccJournalEntry, type AccJournalLineInput } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';

export function AccountingJournalsTab({ entityId, coaList }: { entityId: number; coaList: AccCOA[] }) {
  const qc = useQueryClient();
  const today = getAppTodayIso();
  const firstDay = getAppMonthStartIso();

  const [startDate, setStartDate] = useState(firstDay);
  const [endDate, setEndDate] = useState(today);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedJournal, setSelectedJournal] = useState<AccJournalEntry | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [banner, setBanner] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const postableCOA = useMemo(() => coaList.filter((a) => !a.is_header && a.is_active), [coaList]);

  const [jDate, setJDate] = useState(today);
  const [jType, setJType] = useState<'MANUAL' | 'ADJUSTMENT' | 'CLOSING'>('MANUAL');
  const [jDocNo, setJDocNo] = useState('');
  const [jDesc, setJDesc] = useState('');
  const [postNow, setPostNow] = useState(true);
  const [lines, setLines] = useState<AccJournalLineInput[]>([
    { account_id: 0, debit: 0, credit: 0, memo: '' },
    { account_id: 0, debit: 0, credit: 0, memo: '' },
  ]);

  const totals = useMemo(() => {
    const d = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
    const c = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
    return { debit: d, credit: c, diff: Math.abs(d - c), balanced: d > 0 && Math.abs(d - c) < 0.01 };
  }, [lines]);

  const journalsQ = useQuery({
    queryKey: ['acc-journals', entityId, startDate, endDate, statusFilter, search],
    queryFn: () =>
      backofficeApi.listAccJournals({
        entity_id: entityId || undefined,
        tgl_awal: startDate,
        tgl_akhir: endDate,
        status: statusFilter || undefined,
        q: search || undefined,
      }),
  });

  const autoPostMut = useMutation({
    mutationFn: () => backofficeApi.autoPostAccBatch({ entity_id: entityId || undefined, limit: 250 }),
    onSuccess: (res) => {
      setBanner(
        'Auto-Post selesai: ' +
          res.sales_posted +
          ' faktur POS diposting (' +
          res.sales_skipped_void +
          ' void dilewati), ' +
          res.goods_issues_posted +
          ' Goods Issue diposting (' +
          res.goods_issues_exempt +
          ' sponsor supplier), ' +
          res.failed_count +
          ' gagal.',
      );
      void qc.invalidateQueries({ queryKey: ['acc-journals'] }); void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] }); void qc.invalidateQueries({ queryKey: ['acc-unposted-queue'] });
      void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] });
      void qc.invalidateQueries({ queryKey: ['acc-unposted-queue'] });
    },
    onError: (e: Error) => setBanner('Gagal Auto-Post: ' + e.message),
  });

  const createMut = useMutation({
    mutationFn: () =>
      backofficeApi.createAccJournal({
        entity_id: entityId || undefined,
        journal_date: jDate,
        journal_type: jType,
        source_doc_no: jDocNo.trim(),
        description: jDesc.trim(),
        post_immediate: postNow,
        lines,
      }),
    onSuccess: () => {
      setCreateOpen(false);
      setErrMsg('');
      void qc.invalidateQueries({ queryKey: ['acc-journals'] }); void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] }); void qc.invalidateQueries({ queryKey: ['acc-unposted-queue'] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const postDraftMut = useMutation({
    mutationFn: (id: number) => backofficeApi.postAccJournal(id),
    onSuccess: (doc) => {
      setSelectedJournal(doc);
      void qc.invalidateQueries({ queryKey: ['acc-journals'] }); void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] }); void qc.invalidateQueries({ queryKey: ['acc-unposted-queue'] });
    },
  });

  const reverseMut = useMutation({
    mutationFn: (p: { id: number; reason: string }) => backofficeApi.reverseAccJournal(p.id, { reason: p.reason }),
    onSuccess: (doc) => {
      setSelectedJournal(doc);
      void qc.invalidateQueries({ queryKey: ['acc-journals'] }); void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] }); void qc.invalidateQueries({ queryKey: ['acc-unposted-queue'] });
    },
  });

  const inspectJournal = async (id: number) => {
    const doc = await backofficeApi.getAccJournal(id);
    setSelectedJournal(doc);
  };

  return (
    <div className="space-y-4">
      <AccountingUnpostedPanel
        entityId={entityId}
        onAutoPost={() => autoPostMut.mutate()}
        isAutoPosting={autoPostMut.isPending}
        onPostDraft={(id) => postDraftMut.mutate(id)}
      />
      {journalsQ.isError && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>
              Gagal memuat Daftar Jurnal Umum:{' '}
              {journalsQ.error instanceof Error
                ? journalsQ.error.message
                : 'Terjadi kesalahan saat menghubungi server.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void journalsQ.refetch()}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 text-[11px] font-bold"
          >
            <RefreshCw className="h-3 w-3" /> Coba Lagi
          </button>
        </div>
      )}
      {banner && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 px-4 py-2.5 text-xs font-semibold text-indigo-800 dark:text-indigo-200 flex items-center justify-between">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')}><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <AppDateInput value={startDate} onChange={(val) => setStartDate(val)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs" />
          <span className="text-xs text-slate-400">s/d</span>
          <AppDateInput value={endDate} onChange={(val) => setEndDate(val)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs" />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs">
            <option value="">Semua Status</option>
            <option value="POSTED">POSTED</option>
            <option value="DRAFT">DRAFT</option>
            <option value="REVERSED">REVERSED</option>
          </select>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari No Jurnal / PJL / ISS..." className="w-52 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs" />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={autoPostMut.isPending}
            onClick={() => autoPostMut.mutate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold shadow-sm disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {autoPostMut.isPending ? 'Memposting...' : 'Auto-Post Pending POS & GI'}
          </button>
          <button
            type="button"
            onClick={() => {
              setErrMsg('');
              setJDesc('');
              setJDocNo('');
              setLines([
                { account_id: postableCOA[0]?.account_id ?? 0, debit: 0, credit: 0, memo: '' },
                { account_id: postableCOA[1]?.account_id ?? 0, debit: 0, credit: 0, memo: '' },
              ]);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-bold shadow-sm"
          >
            <Plus className="h-4 w-4" /> Jurnal Manual
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="text-left px-4 py-3 font-bold">No. Jurnal</th>
              <th className="text-left px-3 py-3 font-bold">Tanggal</th>
              <th className="text-left px-3 py-3 font-bold">Tipe / Sumber</th>
              <th className="text-left px-3 py-3 font-bold">Dok. Asal</th>
              <th className="text-left px-3 py-3 font-bold">Keterangan</th>
              <th className="text-right px-3 py-3 font-bold">Total Debit</th>
              <th className="text-center px-3 py-3 font-bold">Status</th>
              <th className="text-right px-4 py-3 font-bold">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(journalsQ.data?.items ?? []).length === 0 ? (
              <tr><td colSpan={8} className="py-8 text-center text-slate-400">{journalsQ.isLoading
                    ? 'Memuat daftar jurnal umum...'
                    : journalsQ.isError
                      ? 'Gagal memuat data jurnal. Lihat pesan error di atas atau klik Coba Lagi.'
                      : 'Belum ada jurnal pada rentang ini. Periksa pilihan Entitas & rentang tanggal, atau klik Auto-Post untuk menarik transaksi operasional.'}</td></tr>
            ) : (
              (journalsQ.data?.items ?? []).map((j) => (
                <tr key={j.journal_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="px-4 py-2.5 font-mono font-bold text-indigo-700 dark:text-indigo-400">{j.journal_no}</td>
                  <td className="px-3 py-2.5 font-mono">{formatAppDate(j.journal_date)}</td>
                  <td className="px-3 py-2.5"><span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">{j.journal_type}</span></td>
                  <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-300">{j.source_doc_no || '-'}</td>
                  <td className="px-3 py-2.5 max-w-xs truncate">{j.description}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{formatCurrency(j.total_debit)}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={
                      j.status === 'POSTED'
                        ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : j.status === 'DRAFT'
                        ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700'
                        : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700'
                    }>{j.status}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button type="button" onClick={() => void inspectJournal(j.journal_id)} className="p-1.5 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-600" title="Lihat Baris Jurnal">
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedJournal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-extrabold font-mono">{selectedJournal.journal_no} / {selectedJournal.status}</h3>
                <p className="text-xs text-slate-500">{formatAppDate(selectedJournal.journal_date)} - {selectedJournal.description}</p>
              </div>
              <button type="button" onClick={() => setSelectedJournal(null)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b">
                  <tr>
                    <th className="text-left px-3 py-2">Akun COA</th>
                    <th className="text-left px-3 py-2">Memo / Dimensi</th>
                    <th className="text-right px-3 py-2">Debit</th>
                    <th className="text-right px-3 py-2">Kredit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(selectedJournal.lines ?? []).map((ln) => (
                    <tr key={ln.line_id}>
                      <td className="px-3 py-2"><span className="font-mono font-bold mr-2">{ln.account_code}</span>{ln.account_name}</td>
                      <td className="px-3 py-2 text-slate-500">{ln.memo || '-'} {ln.event_code ? '[' + ln.event_code + ']' : ''}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{ln.debit > 0 ? formatCurrency(ln.debit) : '-'}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{ln.credit > 0 ? formatCurrency(ln.credit) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 dark:bg-slate-800/70 font-extrabold border-t">
                  <tr>
                    <td colSpan={2} className="px-3 py-2 text-right">TOTAL</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatCurrency(selectedJournal.total_debit)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatCurrency(selectedJournal.total_credit)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/40">
              <span className="text-[11px] text-slate-500">Dibuat oleh: {selectedJournal.created_by} {selectedJournal.source_doc_no ? '/ Sumber: ' + selectedJournal.source_doc_no : ''}</span>
              <div className="flex items-center gap-2">
                {selectedJournal.status === 'DRAFT' && (
                  <button type="button" onClick={() => postDraftMut.mutate(selectedJournal.journal_id)} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 text-white px-3.5 py-1.5 text-xs font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Post Jurnal
                  </button>
                )}
                {selectedJournal.status === 'POSTED' && (
                  <button
                    type="button"
                    onClick={() => {
                      const r = window.prompt('Masukkan alasan jurnal pembalik (Reversal):');
                      if (r && r.trim()) reverseMut.mutate({ id: selectedJournal.journal_id, reason: r.trim() });
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-600 text-white px-3.5 py-1.5 text-xs font-bold"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Buat Jurnal Pembalik
                  </button>
                )}
                <button type="button" onClick={() => setSelectedJournal(null)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-1.5 text-xs font-bold">Tutup</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <h3 className="text-sm font-extrabold">Buat Jurnal Manual / Penyesuaian</h3>
                <span className={totals.balanced ? 'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-700' : 'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-100 text-rose-700'}>
                  {totals.balanced ? 'BALANCE (Debit = Kredit)' : 'SELISIH ' + formatCurrency(totals.diff)}
                </span>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-5 space-y-4 text-xs max-h-[70vh] overflow-y-auto">
              {errMsg && <div className="rounded-xl bg-rose-50 text-rose-700 px-3 py-2 font-semibold">{errMsg}</div>}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold block mb-1">Tanggal Jurnal *</label>
                  <AppDateInput value={jDate} onChange={(val) => setJDate(val)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Jenis Jurnal</label>
                  <select value={jType} onChange={(e) => setJType(e.target.value as 'MANUAL' | 'ADJUSTMENT' | 'CLOSING')} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="MANUAL">MANUAL</option>
                    <option value="ADJUSTMENT">ADJUSTMENT (Penyesuaian)</option>
                    <option value="CLOSING">CLOSING (Penutup)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">No. Referensi (Opsional)</label>
                  <input value={jDocNo} onChange={(e) => setJDocNo(e.target.value)} placeholder="MEMO-001" className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono" />
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Keterangan Jurnal *</label>
                <input value={jDesc} onChange={(e) => setJDesc(e.target.value)} placeholder="Contoh: Penyesuaian beban operasional bulanan..." className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold">Baris Jurnal (Double-Entry)</span>
                  <button
                    type="button"
                    onClick={() => setLines([...lines, { account_id: postableCOA[0]?.account_id ?? 0, debit: 0, credit: 0, memo: '' }])}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-bold"
                  >
                    <Plus className="h-3.5 w-3.5" /> Tambah Baris
                  </button>
                </div>
                {lines.map((ln, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={ln.account_id}
                      onChange={(e) => setLines(lines.map((it, i) => (i === idx ? { ...it, account_id: Number(e.target.value) } : it)))}
                      className="col-span-5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    >
                      <option value={0}>-- Pilih Akun COA --</option>
                      {postableCOA.map((a) => (
                        <option key={a.account_id} value={a.account_id}>{a.account_code} - {a.account_name}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      placeholder="Debit"
                      value={ln.debit || ''}
                      onChange={(e) => setLines(lines.map((it, i) => (i === idx ? { ...it, debit: Number(e.target.value) || 0, credit: 0 } : it)))}
                      className="col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Kredit"
                      value={ln.credit || ''}
                      onChange={(e) => setLines(lines.map((it, i) => (i === idx ? { ...it, credit: Number(e.target.value) || 0, debit: 0 } : it)))}
                      className="col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-mono"
                    />
                    <input
                      placeholder="Memo baris..."
                      value={ln.memo || ''}
                      onChange={(e) => setLines(lines.map((it, i) => (i === idx ? { ...it, memo: e.target.value } : it)))}
                      className="col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    />
                    <button
                      type="button"
                      disabled={lines.length <= 2}
                      onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                      className="col-span-1 p-2 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30 justify-self-center"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex justify-end gap-6 pt-2 text-xs font-extrabold font-mono">
                  <span>Total Debit: {formatCurrency(totals.debit)}</span>
                  <span>Total Kredit: {formatCurrency(totals.credit)}</span>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/40">
              <label className="inline-flex items-center gap-2 text-xs font-bold">
                <input type="checkbox" checked={postNow} onChange={(e) => setPostNow(e.target.checked)} />
                Langsung POST ke Buku Besar (wajib Balance)
              </label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">Batal</button>
                <button
                  type="button"
                  disabled={createMut.isPending || !jDesc.trim() || (postNow && !totals.balanced)}
                  onClick={() => createMut.mutate()}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold disabled:opacity-50"
                >
                  {createMut.isPending ? 'Menyimpan...' : postNow ? 'Simpan & Post' : 'Simpan Draft'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}