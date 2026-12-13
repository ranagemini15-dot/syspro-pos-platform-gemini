import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, Layers, Pencil, Plus, X } from 'lucide-react';
import { backofficeApi, type AccCOA, type AccMapping, type OrgOutletOption } from '../../../lib/backofficeApi';
import { AccountingProductLinePanel } from './AccountingProductLinePanel';

export function AccountingMappingTab({
  entityId,
  coaList,
  outlets,
}: {
  entityId: number;
  coaList: AccCOA[];
  outlets: OrgOutletOption[];
}) {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<'product_lines' | 'mappings'>('product_lines');
  const [modalOpen, setModalOpen] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [form, setForm] = useState({
    mapping_key: 'SALES_REVENUE',
    ref_code: '',
    outlet_id: '',
    account_id: 0,
    description: '',
    is_active: true,
  });

  const postableCOA = useMemo(() => coaList.filter((a) => !a.is_header && a.is_active), [coaList]);

  const mapQ = useQuery({
    queryKey: ['acc-mappings', entityId],
    queryFn: () => backofficeApi.listAccMappings(entityId || undefined),
  });

  const saveMut = useMutation({
    mutationFn: () =>
      backofficeApi.upsertAccMapping({
        entity_id: entityId || undefined,
        outlet_id: form.outlet_id ? Number(form.outlet_id) : null,
        mapping_key: form.mapping_key.trim().toUpperCase(),
        ref_code: form.ref_code.trim().toUpperCase(),
        account_id: form.account_id,
        description: form.description.trim(),
        is_active: form.is_active,
      }),
    onSuccess: () => {
      setModalOpen(false);
      setErrMsg('');
      void qc.invalidateQueries({ queryKey: ['acc-mappings'] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const openEdit = (m: AccMapping) => {
    setErrMsg('');
    setForm({
      mapping_key: m.mapping_key,
      ref_code: m.ref_code || '',
      outlet_id: m.outlet_id ? String(m.outlet_id) : '',
      account_id: m.account_id,
      description: m.description ?? '',
      is_active: m.is_active,
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setSubTab('product_lines')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            subTab === 'product_lines'
              ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-sm'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Layers className="h-3.5 w-3.5" /> Product Line &amp; Akun (Konsinyasi / Putus)
        </button>
        <button
          type="button"
          onClick={() => setSubTab('mappings')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            subTab === 'mappings'
              ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-sm'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <GitBranch className="h-3.5 w-3.5" /> Mapping Event &amp; Global
        </button>
      </div>

      {subTab === 'product_lines' ? (
        <AccountingProductLinePanel entityId={entityId} coaList={coaList} />
      ) : (
        <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Aturan <strong>Auto-Posting</strong> (pola <em>NullMeansAll</em>): jika Outlet kosong, mapping berlaku default untuk seluruh outlet pada Entitas ini.
        </p>
        <button
          type="button"
          onClick={() => {
            setErrMsg('');
            setForm({
              mapping_key: '',
              ref_code: '',
              outlet_id: '',
              account_id: postableCOA[0]?.account_id ?? 0,
              description: '',
              is_active: true,
            });
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shrink-0"
        >
          <Plus className="h-4 w-4" /> Tambah Override Mapping
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
            <tr>
              <th className="text-left px-4 py-3 font-bold">Mapping Key</th>
              <th className="text-left px-3 py-3 font-bold">Ref / Sub-Kode</th>
              <th className="text-left px-3 py-3 font-bold">Scope Outlet</th>
              <th className="text-left px-4 py-3 font-bold">Akun COA Target</th>
              <th className="text-left px-3 py-3 font-bold">Keterangan</th>
              <th className="text-right px-4 py-3 font-bold">Ubah</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(mapQ.data?.items ?? []).map((m) => (
              <tr key={m.mapping_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                <td className="px-4 py-2.5 font-mono font-bold text-indigo-700 dark:text-indigo-400">{m.mapping_key}</td>
                <td className="px-3 py-2.5 font-mono text-slate-500">{m.ref_code || 'DEFAULT'}</td>
                <td className="px-3 py-2.5">
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
                    {m.outlet_name || 'Semua Outlet (Default)'}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  <span className="font-mono font-bold mr-2">{m.account_code}</span>
                  <span>{m.account_name}</span>
                </td>
                <td className="px-3 py-2.5 text-slate-500">{m.description || '-'}</td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => openEdit(m)}
                    className="p-1.5 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-600"
                    title="Ubah Akun Target"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-extrabold">Konfigurasi Mapping Akun</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {errMsg && <div className="rounded-xl bg-rose-50 text-rose-700 px-3 py-2 font-semibold">{errMsg}</div>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Mapping Key *</label>
                  <input
                    value={form.mapping_key}
                    onChange={(e) => setForm({ ...form, mapping_key: e.target.value })}
                    placeholder="PAYMENT_CLEARING"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Ref Code (Opsional)</label>
                  <input
                    value={form.ref_code}
                    onChange={(e) => setForm({ ...form, ref_code: e.target.value })}
                    placeholder="QRIS / SPONSORSHIP"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Scope Outlet (Kosong = Semua Outlet)</label>
                <select
                  value={form.outlet_id}
                  onChange={(e) => setForm({ ...form, outlet_id: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                >
                  <option value="">Semua Outlet (Default Entity)</option>
                  {outlets.map((o) => (
                    <option key={o.outlet_id} value={o.outlet_id}>{o.outlet_code} - {o.outlet_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Akun COA Target (Postable) *</label>
                <select
                  value={form.account_id}
                  onChange={(e) => setForm({ ...form, account_id: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                >
                  <option value={0}>-- Pilih Akun COA --</option>
                  {postableCOA.map((a) => (
                    <option key={a.account_id} value={a.account_id}>{a.account_code} - {a.account_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Keterangan</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50 dark:bg-slate-800/40">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">
                Batal
              </button>
              <button
                type="button"
                disabled={saveMut.isPending || !form.mapping_key.trim() || !form.account_id}
                onClick={() => saveMut.mutate()}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                {saveMut.isPending ? 'Menyimpan...' : 'Simpan Mapping'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
      )}
    </div>
  );
}
