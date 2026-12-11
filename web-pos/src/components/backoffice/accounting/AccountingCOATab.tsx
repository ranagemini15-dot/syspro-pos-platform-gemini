import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { backofficeApi, type AccCOA } from '../../../lib/backofficeApi';

const ACCOUNT_TYPES = [
  { value: 'ASSET', label: 'Aset (Asset)', normal: 'DEBIT' },
  { value: 'LIABILITY', label: 'Kewajiban (Liability)', normal: 'CREDIT' },
  { value: 'EQUITY', label: 'Ekuitas (Equity)', normal: 'CREDIT' },
  { value: 'REVENUE', label: 'Pendapatan (Revenue)', normal: 'CREDIT' },
  { value: 'COGS', label: 'HPP (COGS)', normal: 'DEBIT' },
  { value: 'EXPENSE', label: 'Beban Operasional (Expense)', normal: 'DEBIT' },
  { value: 'OTHER_INCOME', label: 'Pendapatan Lain-Lain', normal: 'CREDIT' },
  { value: 'OTHER_EXPENSE', label: 'Beban Lain-Lain', normal: 'DEBIT' },
];

export function AccountingCOATab({ entityId }: { entityId: number }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [form, setForm] = useState({
    account_id: 0,
    parent_account_id: '',
    account_code: '',
    account_name: '',
    account_type: 'EXPENSE',
    normal_balance: 'DEBIT',
    report_group: 'OPEX',
    cashflow_category: 'OPERATING',
    level_depth: 2,
    is_header: false,
    is_cash_bank: false,
    is_reconcilable: false,
    is_active: true,
  });

  const coaQ = useQuery({
    queryKey: ['acc-coa', entityId, typeFilter, showInactive],
    queryFn: () =>
      backofficeApi.listAccCOA({
        entity_id: entityId || undefined,
        account_type: typeFilter || undefined,
        include_inactive: showInactive,
      }),
  });

  const items = coaQ.data?.items ?? [];
  const headerOptions = useMemo(() => items.filter((a) => a.is_header), [items]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (a) => a.account_code.toLowerCase().includes(q) || a.account_name.toLowerCase().includes(q),
    );
  }, [items, search]);

  const saveMut = useMutation({
    mutationFn: () =>
      backofficeApi.upsertAccCOA({
        account_id: form.account_id || undefined,
        entity_id: entityId || undefined,
        parent_account_id: form.parent_account_id ? Number(form.parent_account_id) : null,
        account_code: form.account_code.trim(),
        account_name: form.account_name.trim(),
        account_type: form.account_type,
        normal_balance: form.normal_balance,
        report_group: form.report_group.trim() || form.account_type,
        cashflow_category: form.is_header ? null : form.cashflow_category || null,
        level_depth: form.level_depth,
        is_header: form.is_header,
        is_cash_bank: form.is_cash_bank,
        is_reconcilable: form.is_reconcilable,
        is_active: form.is_active,
      }),
    onSuccess: () => {
      setModalOpen(false);
      setErrMsg('');
      void qc.invalidateQueries({ queryKey: ['acc-coa'] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const deactivateMut = useMutation({
    mutationFn: (id: number) => backofficeApi.deactivateAccCOA(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['acc-coa'] }),
  });

  const openCreate = () => {
    setErrMsg('');
    setForm({
      account_id: 0,
      parent_account_id: '',
      account_code: '',
      account_name: '',
      account_type: 'EXPENSE',
      normal_balance: 'DEBIT',
      report_group: 'OPEX',
      cashflow_category: 'OPERATING',
      level_depth: 2,
      is_header: false,
      is_cash_bank: false,
      is_reconcilable: false,
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (a: AccCOA) => {
    setErrMsg('');
    setForm({
      account_id: a.account_id,
      parent_account_id: a.parent_account_id ? String(a.parent_account_id) : '',
      account_code: a.account_code,
      account_name: a.account_name,
      account_type: a.account_type,
      normal_balance: a.normal_balance,
      report_group: a.report_group,
      cashflow_category: a.cashflow_category ?? '',
      level_depth: a.level_depth,
      is_header: a.is_header,
      is_cash_bank: a.is_cash_bank,
      is_reconcilable: a.is_reconcilable,
      is_active: a.is_active,
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode atau nama akun..."
              className="w-64 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            <option value="">Semua Tipe Akun</option>
            {ACCOUNT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded"
            />
            Tampilkan Nonaktif
          </label>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-sm"
        >
          <Plus className="h-4 w-4" /> Tambah Akun COA
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="text-left px-4 py-3 font-bold">Kode Akun</th>
              <th className="text-left px-4 py-3 font-bold">Nama Akun</th>
              <th className="text-left px-3 py-3 font-bold">Tipe</th>
              <th className="text-center px-3 py-3 font-bold">Normal</th>
              <th className="text-center px-3 py-3 font-bold">Atribut</th>
              <th className="text-center px-3 py-3 font-bold">Status</th>
              <th className="text-right px-4 py-3 font-bold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {coaQ.isLoading ? (
              <tr><td colSpan={7} className="py-8 text-center text-slate-400">Memuat Master COA...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="py-8 text-center text-slate-400">Belum ada akun COA untuk filter ini.</td></tr>
            ) : (
              filtered.map((a) => (
                <tr key={a.account_id} className={a.is_header ? 'bg-slate-50/70 dark:bg-slate-800/40 font-bold' : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'}>
                  <td className="px-4 py-2.5 font-mono text-slate-800 dark:text-slate-200">
                    <span style={{ paddingLeft: String(Math.max(0, a.level_depth - 1) * 14) + 'px' }}>{a.account_code}</span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-900 dark:text-slate-100">
                    <span style={{ paddingLeft: String(Math.max(0, a.level_depth - 1) * 14) + 'px' }}>{a.account_name}</span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">{a.account_type}</span>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={a.normal_balance === 'DEBIT' ? 'px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300' : 'px-2 py-0.5 rounded-md text-[11px] font-bold bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'}>
                      {a.normal_balance}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-center space-x-1">
                    {a.is_header && <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-bold">HEADER</span>}
                    {a.is_cash_bank && <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-bold">KAS/BANK</span>}
                    {a.is_reconcilable && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-bold">RECON</span>}
                    {a.is_system_locked && <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-[10px] font-bold">SYSTEM</span>}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={a.is_active ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700'}>
                      {a.is_active ? 'AKTIF' : 'NONAKTIF'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(a)}
                        title="Edit Akun"
                        className="p-1.5 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-600 dark:text-indigo-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {!a.is_system_locked && a.is_active && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('Nonaktifkan akun ' + a.account_code + ' - ' + a.account_name + '?')) {
                              deactivateMut.mutate(a.account_id);
                            }
                          }}
                          title="Nonaktifkan Akun"
                          className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-extrabold">{form.account_id ? 'Edit Akun COA' : 'Tambah Akun COA Baru'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {errMsg && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 px-3 py-2 font-semibold">{errMsg}</div>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Kode Akun *</label>
                  <input
                    value={form.account_code}
                    onChange={(e) => setForm({ ...form, account_code: e.target.value })}
                    placeholder="6105.01"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Akun Induk (Header)</label>
                  <select
                    value={form.parent_account_id}
                    onChange={(e) => setForm({ ...form, parent_account_id: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    <option value="">(Root / Tanpa Induk)</option>
                    {headerOptions.map((h) => (
                      <option key={h.account_id} value={h.account_id}>{h.account_code} - {h.account_name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Nama Akun *</label>
                <input
                  value={form.account_name}
                  onChange={(e) => setForm({ ...form, account_name: e.target.value })}
                  placeholder="Beban Sewa Booth Pameran"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Tipe Akun *</label>
                  <select
                    value={form.account_type}
                    onChange={(e) => {
                      const found = ACCOUNT_TYPES.find((t) => t.value === e.target.value);
                      setForm({ ...form, account_type: e.target.value, normal_balance: found?.normal ?? 'DEBIT' });
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Saldo Normal *</label>
                  <select
                    value={form.normal_balance}
                    onChange={(e) => setForm({ ...form, normal_balance: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    <option value="DEBIT">DEBIT</option>
                    <option value="CREDIT">CREDIT</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Kategori Arus Kas</label>
                  <select
                    value={form.cashflow_category}
                    onChange={(e) => setForm({ ...form, cashflow_category: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    <option value="">(Non-Kas)</option>
                    <option value="OPERATING">OPERATING</option>
                    <option value="INVESTING">INVESTING</option>
                    <option value="FINANCING">FINANCING</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Level Kedalaman</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={form.level_depth}
                    onChange={(e) => setForm({ ...form, level_depth: Number(e.target.value) || 2 })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input type="checkbox" checked={form.is_header} onChange={(e) => setForm({ ...form, is_header: e.target.checked })} />
                  Akun Header (Induk)
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input type="checkbox" checked={form.is_cash_bank} onChange={(e) => setForm({ ...form, is_cash_bank: e.target.checked })} />
                  Kas / Bank
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input type="checkbox" checked={form.is_reconcilable} onChange={(e) => setForm({ ...form, is_reconcilable: e.target.checked })} />
                  Dapat Direkonsiliasi
                </label>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50 dark:bg-slate-800/40">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">
                Batal
              </button>
              <button
                type="button"
                disabled={saveMut.isPending || !form.account_code.trim() || !form.account_name.trim()}
                onClick={() => saveMut.mutate()}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                {saveMut.isPending ? 'Menyimpan...' : 'Simpan Akun'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}