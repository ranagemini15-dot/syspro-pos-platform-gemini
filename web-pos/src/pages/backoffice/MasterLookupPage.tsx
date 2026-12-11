import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Lock, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { backofficeApi, type LookupItem } from '../../lib/backofficeApi';
import { useAuthStore } from '../../store/authStore';
import { isAdminOrDeveloperRole, resolveSessionRoleId } from '../../lib/roleAccess';

const META_PRESETS: Array<{ label: string; sample: Record<string, unknown> }> = [
  {
    label: 'Hadiah / GI',
    sample: { default_cost_bearer: 'INTERNAL', require_pin: true, mapping_key: 'PROMO_GIFT_EXPENSE' },
  },
  {
    label: 'Pajak / PPN',
    sample: { rate: 11, is_inclusive: true, mapping_key: 'VAT_OUTPUT' },
  },
  {
    label: 'Kas Shift',
    sample: { direction: 'OUT', mapping_key: 'SHIFT_PETTY_EXPENSE' },
  },
  {
    label: 'Kosong {}',
    sample: {},
  },
];

export function MasterLookupPage() {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const canEdit = isAdminOrDeveloperRole(resolveSessionRoleId(user?.role_id, role?.role_id, scopes));

  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalErr, setModalErr] = useState('');
  const [customCategory, setCustomCategory] = useState(false);
  const [form, setForm] = useState({
    lookup_id: 0,
    category: 'COMP_REASON',
    lookup_code: '',
    lookup_value: '',
    extra_value: '',
    sort_order: 10,
    is_active: true,
    is_system: false,
    meta_text: '{}',
  });

  const catQ = useQuery({
    queryKey: ['bo-lookup-categories'],
    queryFn: backofficeApi.listLookupCategories,
  });

  const listQ = useQuery({
    queryKey: ['bo-lookups', selectedCategory, showInactive],
    queryFn: () =>
      backofficeApi.listBackofficeLookups({
        category: selectedCategory || undefined,
        include_inactive: showInactive,
      }),
  });

  const categories = catQ.data?.items ?? [];
  const allRows = listQ.data?.items ?? [];

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter(
      (r) =>
        r.category.toLowerCase().includes(q) ||
        r.lookup_code.toLowerCase().includes(q) ||
        r.lookup_value.toLowerCase().includes(q) ||
        (r.extra_value ?? '').toLowerCase().includes(q),
    );
  }, [allRows, search]);

  const jsonValidation = useMemo(() => {
    const raw = form.meta_text.trim();
    if (!raw) return { ok: true, parsed: {} as Record<string, unknown> };
    try {
      const parsed = JSON.parse(raw);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: 'Meta JSON harus berupa objek {...}' };
      }
      return { ok: true, parsed: parsed as Record<string, unknown> };
    } catch {
      return { ok: false, error: 'Format JSON tidak valid' };
    }
  }, [form.meta_text]);

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: ['bo-lookup-categories'] });
    void qc.invalidateQueries({ queryKey: ['bo-lookups'] });
  };

  const saveMut = useMutation({
    mutationFn: () => {
      if (!jsonValidation.ok || !jsonValidation.parsed) {
        throw new Error(jsonValidation.error || 'Meta JSON tidak valid');
      }
      return backofficeApi.upsertBackofficeLookup({
        lookup_id: form.lookup_id || undefined,
        category: form.category.trim(),
        lookup_code: form.lookup_code.trim(),
        lookup_value: form.lookup_value.trim(),
        extra_value: form.extra_value.trim(),
        meta_json: jsonValidation.parsed,
        sort_order: Number(form.sort_order) || 10,
        is_active: form.is_active,
      });
    },
    onSuccess: (saved) => {
      setModalOpen(false);
      setModalErr('');
      setFeedback({ type: 'ok', text: 'Kode "' + saved.lookup_code + '" (' + saved.category + ') berhasil disimpan.' });
      refreshAll();
    },
    onError: (e: Error) => setModalErr(e.message),
  });

  const toggleMut = useMutation({
    mutationFn: (p: { id: number; active: boolean }) => backofficeApi.toggleBackofficeLookup(p.id, p.active),
    onSuccess: (saved) => {
      setFeedback({
        type: 'ok',
        text: 'Kode "' + saved.lookup_code + '" ' + (saved.is_active ? 'diaktifkan' : 'dinonaktifkan') + '.',
      });
      refreshAll();
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => backofficeApi.deleteBackofficeLookup(id),
    onSuccess: () => {
      setFeedback({ type: 'ok', text: 'Kode berhasil dihapus permanen.' });
      refreshAll();
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message }),
  });

  const openCreate = () => {
    setModalErr('');
    setCustomCategory(false);
    setForm({
      lookup_id: 0,
      category: selectedCategory || categories[0]?.category || 'COMP_REASON',
      lookup_code: '',
      lookup_value: '',
      extra_value: '',
      sort_order: 50,
      is_active: true,
      is_system: false,
      meta_text: '{}',
    });
    setModalOpen(true);
  };

  const openEdit = (row: LookupItem) => {
    setModalErr('');
    setCustomCategory(false);
    let prettyMeta = '{}';
    try {
      prettyMeta = JSON.stringify(row.meta_json ?? {}, null, 2);
    } catch {
      prettyMeta = '{}';
    }
    setForm({
      lookup_id: row.lookup_id,
      category: row.category,
      lookup_code: row.lookup_code,
      lookup_value: row.lookup_value,
      extra_value: row.extra_value ?? '',
      sort_order: row.sort_order ?? 10,
      is_active: row.is_active,
      is_system: row.is_system,
      meta_text: prettyMeta,
    });
    setModalOpen(true);
  };

  const totalAll = useMemo(() => categories.reduce((s, c) => s + c.total_count, 0), [categories]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              Master Kode & Lookup Dinamis (public.t_lookup)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sumber referensi terpusat lintas modul POS, Event, SCM, dan Akuntansi tanpa hardcode
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refreshAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-sm"
            >
              <Plus className="h-4 w-4" /> Tambah Kode Baru
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={
            feedback.type === 'ok'
              ? 'rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 px-4 py-2.5 text-xs font-semibold flex items-center justify-between'
              : 'rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 px-4 py-2.5 text-xs font-semibold flex items-center justify-between'
          }
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Pill Filter Kategori */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedCategory('')}
          className={
            selectedCategory === ''
              ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-sm'
              : 'px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          }
        >
          Semua Kategori ({totalAll})
        </button>
        {categories.map((c) => (
          <button
            key={c.category}
            type="button"
            onClick={() => setSelectedCategory(c.category)}
            className={
              selectedCategory === c.category
                ? 'px-3 py-1.5 rounded-xl text-xs font-bold font-mono bg-indigo-600 text-white shadow-sm'
                : 'px-3 py-1.5 rounded-xl text-xs font-bold font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }
          >
            {c.category} ({c.active_count}/{c.total_count})
          </button>
        ))}
      </div>

      {/* Bar Pencarian */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode, label, extra value..."
              className="w-72 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded"
            />
            Tampilkan Nonaktif
          </label>
        </div>
        <span className="text-xs text-slate-500">
          Menampilkan <strong>{filteredRows.length}</strong> kode{!canEdit ? ' (Mode Baca)' : ''}
        </span>
      </div>

      {/* Tabel Data */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
            <tr>
              <th className="text-center px-3 py-3 font-bold w-14">Urut</th>
              <th className="text-left px-3 py-3 font-bold">Kategori</th>
              <th className="text-left px-3 py-3 font-bold">Lookup Code</th>
              <th className="text-left px-3 py-3 font-bold">Label Tampil</th>
              <th className="text-left px-3 py-3 font-bold">Extra / Kanonis</th>
              <th className="text-left px-3 py-3 font-bold">Atribut (meta_json)</th>
              <th className="text-center px-3 py-3 font-bold">Status</th>
              {canEdit && <th className="text-right px-4 py-3 font-bold">Aksi</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {listQ.isLoading ? (
              <tr><td colSpan={canEdit ? 8 : 7} className="py-8 text-center text-slate-400">Memuat Master Lookup...</td></tr>
            ) : filteredRows.length === 0 ? (
              <tr><td colSpan={canEdit ? 8 : 7} className="py-8 text-center text-slate-400">Tidak ada kode untuk filter ini.</td></tr>
            ) : (
              filteredRows.map((row) => {
                const metaEntries = Object.entries(row.meta_json ?? {});
                return (
                  <tr key={row.lookup_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2.5 text-center font-mono text-slate-500">{row.sort_order}</td>
                    <td className="px-3 py-2.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px] font-bold">
                        {row.category}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono font-bold text-indigo-700 dark:text-indigo-400">
                      <div className="flex items-center gap-1.5">
                        <span>{row.lookup_code}</span>
                        {row.is_system && (
                          <span title="Kode Inti Sistem (Locked)" className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9px] font-extrabold">
                            <Lock className="h-2.5 w-2.5" /> SYS
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">{row.lookup_value}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-300">{row.extra_value || '-'}</td>
                    <td className="px-3 py-2.5">
                      {metaEntries.length === 0 ? (
                        <span className="text-slate-400">-</span>
                      ) : (
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {metaEntries.slice(0, 4).map(([k, v]) => (
                            <span key={k} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                              {k}:{String(v)}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {canEdit && !row.is_system ? (
                        <button
                          type="button"
                          onClick={() => toggleMut.mutate({ id: row.lookup_id, active: !row.is_active })}
                          className={
                            row.is_active
                              ? 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                              : 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 hover:bg-rose-200'
                          }
                        >
                          {row.is_active ? 'AKTIF' : 'NONAKTIF'}
                        </button>
                      ) : (
                        <span
                          className={
                            row.is_active
                              ? 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700'
                              : 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700'
                          }
                        >
                          {row.is_active ? 'AKTIF' : 'NONAKTIF'}
                        </span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            title="Edit Kode"
                            className="p-1.5 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-600 dark:text-indigo-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {!row.is_system && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm('Hapus permanen kode "' + row.lookup_code + '"?')) {
                                  deleteMut.mutate(row.lookup_id);
                                }
                              }}
                              title="Hapus Permanen"
                              className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Tambah / Edit Kode */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-extrabold">
                {form.lookup_id ? 'Edit Kode Lookup #' + form.lookup_id : 'Tambah Kode Lookup Baru'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              {modalErr && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 px-3 py-2 font-semibold">
                  {modalErr}
                </div>
              )}

              {form.is_system && (
                <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 px-3 py-2 text-[11px] font-semibold">
                  Kode ini bertanda SYSTEM (terkait engine/FK). Anda tetap bisa mengubah Label Tampil, Extra Value, Urutan, dan Meta JSON, namun Kategori & Lookup Code terkunci.
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold">Kategori *</label>
                    {!form.is_system && (
                      <button
                        type="button"
                        onClick={() => setCustomCategory(!customCategory)}
                        className="text-[11px] font-bold text-indigo-600 hover:underline"
                      >
                        {customCategory ? 'Pilih dari daftar' : '+ Kategori Baru'}
                      </button>
                    )}
                  </div>
                  {customCategory && !form.is_system ? (
                    <input
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      placeholder="MISAL: CUSTOM_REASON"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                    />
                  ) : (
                    <select
                      disabled={form.is_system}
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono disabled:opacity-60"
                    >
                      {categories.map((c) => (
                        <option key={c.category} value={c.category}>{c.category}</option>
                      ))}
                      {!categories.some((c) => c.category === form.category) && form.category && (
                        <option value={form.category}>{form.category}</option>
                      )}
                    </select>
                  )}
                </div>

                <div>
                  <label className="font-bold block mb-1">Lookup Code (Unik Global) *</label>
                  <input
                    disabled={form.is_system}
                    value={form.lookup_code}
                    onChange={(e) => setForm({ ...form, lookup_code: e.target.value })}
                    placeholder="Contoh: COMP_GIFT_VIP"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">Label Tampil (Dropdown / Laporan) *</label>
                <input
                  value={form.lookup_value}
                  onChange={(e) => setForm({ ...form, lookup_value: e.target.value })}
                  placeholder="Contoh: Hadiah Khusus Pelanggan VIP"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Extra Value / Nilai Kanonis (Opsional)</label>
                  <input
                    value={form.extra_value}
                    onChange={(e) => setForm({ ...form, extra_value: e.target.value })}
                    placeholder="Contoh: BONUS_VIP atau 11"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Urutan Tampil (Sort Order)</label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    value={form.sort_order}
                    onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) || 10 })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="font-bold">Atribut Dinamis (meta_json)</label>
                  <div className="flex flex-wrap gap-1">
                    {META_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setForm({ ...form, meta_text: JSON.stringify(p.sample, null, 2) })}
                        className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-950 text-[10px] font-bold"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={form.meta_text}
                  onChange={(e) => setForm({ ...form, meta_text: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-[11px]"
                />
                <div className={jsonValidation.ok ? 'mt-1 text-[11px] font-bold text-emerald-600' : 'mt-1 text-[11px] font-bold text-rose-600'}>
                  {jsonValidation.ok ? 'JSON Valid' : jsonValidation.error}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  disabled={form.is_system}
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                />
                Status Aktif
              </label>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50 dark:bg-slate-800/40">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">
                Batal
              </button>
              <button
                type="button"
                disabled={saveMut.isPending || !jsonValidation.ok || !form.category.trim() || !form.lookup_code.trim() || !form.lookup_value.trim()}
                onClick={() => saveMut.mutate()}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                {saveMut.isPending ? 'Menyimpan...' : 'Simpan Kode'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}