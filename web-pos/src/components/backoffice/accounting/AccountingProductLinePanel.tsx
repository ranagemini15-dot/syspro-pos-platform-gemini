import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Layers, Pencil, Plus, RefreshCw, Tags, X } from 'lucide-react';
import {
  backofficeApi,
  type AccCOA,
  type AccProductLine,
  type AccProductLineUpsertInput,
} from '../../../lib/backofficeApi';

const OWN_BADGE: Record<string, { label: string; cls: string }> = {
  CONSIGNMENT: {
    label: 'KONSINYASI (Titipan)',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
  OWNED: {
    label: 'BELI PUTUS (Milik Sendiri)',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  NON_INVENTORY: {
    label: 'NON-PERSEDIAAN / PAKET',
    cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  },
};

export function AccountingProductLinePanel({
  entityId,
  coaList,
}: {
  entityId: number;
  coaList: AccCOA[];
}) {
  const qc = useQueryClient();
  const postableCOA = useMemo(() => coaList.filter((a) => !a.is_header && a.is_active), [coaList]);

  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const [form, setForm] = useState<AccProductLineUpsertInput>({
    entity_id: entityId || undefined,
    product_line_code: '',
    product_line_name: '',
    inventory_ownership: 'CONSIGNMENT',
    recognize_ap_on_grn: false,
    cogs_recognition: 'ON_SALE',
    is_default: false,
    is_active: true,
    description: '',
    inventory_account_id: null,
    sales_account_id: null,
    discount_account_id: null,
    return_account_id: null,
    cogs_account_id: null,
    ap_account_id: null,
    opname_variance_account_id: null,
    promo_expense_account_id: null,
  });

  const [bulkPL, setBulkPL] = useState('PL_OUTRIGHT');
  const [bulkSup, setBulkSup] = useState('');
  const [bulkCat, setBulkCat] = useState('');

  const plQ = useQuery({
    queryKey: ['acc-product-lines', entityId],
    queryFn: () => backofficeApi.listAccProductLines({ entity_id: entityId || undefined, include_inactive: true }),
  });

  const suppliersQ = useQuery({
    queryKey: ['acc-pl-suppliers'],
    queryFn: () => backofficeApi.listSuppliers(),
    enabled: bulkOpen,
    staleTime: 60_000,
  });

  const categoriesQ = useQuery({
    queryKey: ['acc-pl-categories'],
    queryFn: () => backofficeApi.listCategories(),
    enabled: bulkOpen,
    staleTime: 60_000,
  });

  const saveMut = useMutation({
    mutationFn: () =>
      backofficeApi.upsertAccProductLine({
        ...form,
        entity_id: entityId || undefined,
        product_line_code: form.product_line_code.trim().toUpperCase(),
        product_line_name: form.product_line_name.trim(),
        recognize_ap_on_grn: form.inventory_ownership === 'OWNED' ? form.recognize_ap_on_grn : false,
      }),
    onSuccess: (doc) => {
      setEditOpen(false);
      setErrMsg('');
      setBanner({
        type: 'ok',
        text: `Product Line ${doc.product_line_code} (${doc.product_line_name}) & matriks akun berhasil disimpan.`,
      });
      void qc.invalidateQueries({ queryKey: ['acc-product-lines'] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const bulkMut = useMutation({
    mutationFn: () =>
      backofficeApi.bulkAssignAccProductLine({
        product_line_code: bulkPL,
        kode_suplier: bulkSup.trim() || undefined,
        category: bulkCat.trim() || undefined,
      }),
    onSuccess: (res) => {
      setBulkOpen(false);
      setErrMsg('');
      setBanner({
        type: 'ok',
        text: `${res.updated_count} produk berhasil dipindahkan ke Product Line ${res.product_line_code}.`,
      });
      void qc.invalidateQueries({ queryKey: ['acc-product-lines'] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const openCreate = () => {
    setErrMsg('');
    setForm({
      entity_id: entityId || undefined,
      product_line_id: 0,
      product_line_code: '',
      product_line_name: '',
      inventory_ownership: 'OWNED',
      recognize_ap_on_grn: true,
      cogs_recognition: 'ON_SALE',
      is_default: false,
      is_active: true,
      description: '',
      inventory_account_id: postableCOA.find((a) => a.account_code === '1301.01')?.account_id ?? null,
      sales_account_id: postableCOA.find((a) => a.account_code === '4101.01')?.account_id ?? null,
      discount_account_id: postableCOA.find((a) => a.account_code === '4102.01')?.account_id ?? null,
      return_account_id: postableCOA.find((a) => a.account_code === '4103.01')?.account_id ?? null,
      cogs_account_id: postableCOA.find((a) => a.account_code === '5101.01')?.account_id ?? null,
      ap_account_id: postableCOA.find((a) => a.account_code === '2101.01')?.account_id ?? null,
      opname_variance_account_id: postableCOA.find((a) => a.account_code === '5102.01')?.account_id ?? null,
      promo_expense_account_id: postableCOA.find((a) => a.account_code === '6101.01')?.account_id ?? null,
    });
    setEditOpen(true);
  };

  const openEdit = (pl: AccProductLine) => {
    setErrMsg('');
    setForm({
      entity_id: entityId || undefined,
      product_line_id: pl.product_line_id,
      product_line_code: pl.product_line_code,
      product_line_name: pl.product_line_name,
      inventory_ownership: pl.inventory_ownership,
      recognize_ap_on_grn: pl.recognize_ap_on_grn,
      cogs_recognition: pl.cogs_recognition,
      is_default: pl.is_default,
      is_active: pl.is_active,
      description: pl.description ?? '',
      inventory_account_id: pl.inventory_account_id ?? null,
      sales_account_id: pl.sales_account_id ?? null,
      discount_account_id: pl.discount_account_id ?? null,
      return_account_id: pl.return_account_id ?? null,
      cogs_account_id: pl.cogs_account_id ?? null,
      ap_account_id: pl.ap_account_id ?? null,
      opname_variance_account_id: pl.opname_variance_account_id ?? null,
      promo_expense_account_id: pl.promo_expense_account_id ?? null,
    });
    setEditOpen(true);
  };

  const items = plQ.data?.items ?? [];

  const renderCOASelect = (
    label: string,
    val: number | null | undefined,
    onChange: (next: number | null) => void,
    disabled = false,
  ) => (
    <label className="space-y-1">
      <span className="font-bold text-slate-700 dark:text-slate-300">{label}</span>
      <select
        disabled={disabled}
        value={val ?? 0}
        onChange={(e) => {
          const n = Number(e.target.value);
          onChange(n > 0 ? n : null);
        }}
        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-45 px-2.5 py-1.5 text-xs"
      >
        <option value={0}>-- Default / Tidak Dipakai --</option>
        {postableCOA.map((a) => (
          <option key={a.account_id} value={a.account_id}>
            {a.account_code} — {a.account_name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-4">
      {banner && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
          <Layers className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
          <p>
            <strong>Product Line Maintenance (Config-Driven):</strong> Menetapkan perlakuan akuntansi (Konsinyasi vs Beli
            Putus vs Paket Event) dan matriks akun COA per badan usaha. Mendukung keranjang campuran di POS tanpa merusak
            saldo Persediaan (1301.01) maupun menimbulkan utang supplier semu saat IR/GRN titipan masuk.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void plQ.refetch()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setErrMsg('');
              setBulkSup('');
              setBulkCat('');
              setBulkOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 text-xs font-bold"
          >
            <Tags className="h-3.5 w-3.5" /> Assign Massal Produk
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-bold"
          >
            <Plus className="h-4 w-4" /> Tambah Product Line
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4">Product Line</th>
              <th className="py-2.5 px-3">Kepemilikan &amp; Aturan Transaksi</th>
              <th className="py-2.5 px-3 text-center">SKU</th>
              <th className="py-2.5 px-3">Persediaan</th>
              <th className="py-2.5 px-3">Penjualan</th>
              <th className="py-2.5 px-3">HPP / COGS</th>
              <th className="py-2.5 px-3">AP / Hak Setor</th>
              <th className="py-2.5 px-4 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-400">
                  Belum ada Product Line terdaftar.
                </td>
              </tr>
            ) : (
              items.map((pl) => {
                const badge = OWN_BADGE[pl.inventory_ownership] ?? {
                  label: pl.inventory_ownership,
                  cls: 'bg-slate-100 text-slate-700',
                };
                return (
                  <tr key={pl.product_line_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                          {pl.product_line_code}
                        </span>
                        {pl.is_default && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 text-[9px] font-extrabold">
                            DEFAULT
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-slate-700 dark:text-slate-200">{pl.product_line_name}</div>
                      {pl.description && (
                        <div className="text-[10px] text-slate-500 max-w-xs truncate">{pl.description}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 space-y-1">
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <div className="text-[10px] text-slate-500 font-mono">
                        GRN AP: <strong>{pl.recognize_ap_on_grn ? 'YA' : 'TIDAK'}</strong> · HPP:{' '}
                        <strong>{pl.cogs_recognition}</strong>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-extrabold">{pl.product_count}</td>
                    <td className="py-2.5 px-3 font-mono">{pl.inventory_account_code || '—'}</td>
                    <td className="py-2.5 px-3 font-mono">{pl.sales_account_code || '—'}</td>
                    <td className="py-2.5 px-3 font-mono">{pl.cogs_account_code || '—'}</td>
                    <td className="py-2.5 px-3 font-mono">{pl.ap_account_code || '—'}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(pl)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                      >
                        <Pencil className="h-3 w-3" /> Atur Akun
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {editOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-4">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <h3 className="text-sm font-extrabold">
                {form.product_line_id ? `Edit Product Line ${form.product_line_code}` : 'Tambah Product Line Baru'}
              </h3>
              <button type="button" onClick={() => setEditOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
              {errMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 font-semibold">
                  {errMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-bold">Kode Product Line *</span>
                  <input
                    disabled={Boolean(form.product_line_id)}
                    value={form.product_line_code}
                    onChange={(e) => setForm({ ...form, product_line_code: e.target.value.toUpperCase() })}
                    placeholder="PL_MERCH_OWNED"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-55 px-3 py-2 font-mono font-bold"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-bold">Nama Product Line *</span>
                  <input
                    value={form.product_line_name}
                    onChange={(e) => setForm({ ...form, product_line_name: e.target.value })}
                    placeholder="Contoh: Merchandise Beli Putus / Buku Konsinyasi"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-bold">Kepemilikan Persediaan</span>
                  <select
                    value={form.inventory_ownership}
                    onChange={(e) => {
                      const own = e.target.value as 'CONSIGNMENT' | 'OWNED' | 'NON_INVENTORY';
                      setForm({
                        ...form,
                        inventory_ownership: own,
                        recognize_ap_on_grn: own === 'OWNED',
                        cogs_recognition: own === 'NON_INVENTORY' ? 'NONE' : 'ON_SALE',
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-bold"
                  >
                    <option value="CONSIGNMENT">CONSIGNMENT (Barang Titipan)</option>
                    <option value="OWNED">OWNED (Beli Putus / Milik Sendiri)</option>
                    <option value="NON_INVENTORY">NON_INVENTORY (Paket / Jasa)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Waktu Pengakuan HPP</span>
                  <select
                    value={form.cogs_recognition}
                    onChange={(e) =>
                      setForm({ ...form, cogs_recognition: e.target.value as 'ON_SALE' | 'ON_SETTLEMENT' | 'NONE' })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-bold"
                  >
                    <option value="ON_SALE">ON_SALE (Harian saat POS diposting)</option>
                    <option value="ON_SETTLEMENT">ON_SETTLEMENT (Saat Closing Settlement)</option>
                    <option value="NONE">NONE (Tanpa HPP)</option>
                  </select>
                </label>
                <div className="flex flex-col justify-end gap-1.5 pb-1">
                  <label className="inline-flex items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      disabled={form.inventory_ownership !== 'OWNED'}
                      checked={form.inventory_ownership === 'OWNED' && form.recognize_ap_on_grn}
                      onChange={(e) => setForm({ ...form, recognize_ap_on_grn: e.target.checked })}
                    />
                    Catat AP Supplier saat GRN Masuk
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      checked={form.is_default}
                      onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
                    />
                    Jadikan Default Produk Baru
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-3">
                <div className="font-extrabold text-slate-800 dark:text-slate-100">
                  Matriks Akun COA (Khusus Badan Usaha / Entity Aktif)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {renderCOASelect(
                    'Akun Persediaan (Khusus OWNED)',
                    form.inventory_account_id,
                    (v) => setForm({ ...form, inventory_account_id: v }),
                    form.inventory_ownership !== 'OWNED',
                  )}
                  {renderCOASelect('Akun Pendapatan Penjualan', form.sales_account_id, (v) =>
                    setForm({ ...form, sales_account_id: v }),
                  )}
                  {renderCOASelect('Akun HPP / COGS', form.cogs_account_id, (v) =>
                    setForm({ ...form, cogs_account_id: v }),
                  )}
                  {renderCOASelect('Akun Utang Supplier / Hak Setor Konsinyasi', form.ap_account_id, (v) =>
                    setForm({ ...form, ap_account_id: v }),
                  )}
                  {renderCOASelect('Akun Diskon Penjualan', form.discount_account_id, (v) =>
                    setForm({ ...form, discount_account_id: v }),
                  )}
                  {renderCOASelect('Akun Retur Penjualan', form.return_account_id, (v) =>
                    setForm({ ...form, return_account_id: v }),
                  )}
                  {renderCOASelect('Akun Selisih Stok Opname', form.opname_variance_account_id, (v) =>
                    setForm({ ...form, opname_variance_account_id: v }),
                  )}
                  {renderCOASelect('Akun Beban Promosi / Hadiah', form.promo_expense_account_id, (v) =>
                    setForm({ ...form, promo_expense_account_id: v }),
                  )}
                </div>
              </div>

              <label className="block space-y-1">
                <span className="font-bold">Catatan Kebijakan (Opsional)</span>
                <input
                  value={form.description ?? ''}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saveMut.isPending}
                  onClick={() => saveMut.mutate()}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
                >
                  {saveMut.isPending ? 'Menyimpan...' : 'Simpan Product Line'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {bulkOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <h3 className="text-sm font-extrabold">Assign Massal Produk ke Product Line</h3>
              <button type="button" onClick={() => setBulkOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {errMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 font-semibold">
                  {errMsg}
                </div>
              )}
              <p className="text-slate-600 dark:text-slate-300">
                Pindahkan seluruh produk dari supplier atau kategori tertentu (misalnya supplier beli putus baru) ke Product
                Line tujuan dalam 1 klik.
              </p>
              <label className="block space-y-1">
                <span className="font-bold">Product Line Tujuan *</span>
                <select
                  value={bulkPL}
                  onChange={(e) => setBulkPL(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-bold"
                >
                  {items
                    .filter((x) => x.is_active)
                    .map((x) => (
                      <option key={x.product_line_code} value={x.product_line_code}>
                        {x.product_line_code} — {x.product_line_name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-bold">Filter Supplier (Opsional)</span>
                <select
                  value={bulkSup}
                  onChange={(e) => setBulkSup(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="">-- Semua Supplier --</option>
                  {(suppliersQ.data?.items ?? []).map((s) => (
                    <option key={s.kode_suplier} value={s.kode_suplier}>
                      {s.kode_suplier} — {s.nama_suplier}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-bold">Filter Kategori Produk (Opsional)</span>
                <select
                  value={bulkCat}
                  onChange={(e) => setBulkCat(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="">-- Semua Kategori --</option>
                  {(categoriesQ.data?.items ?? []).map((c) => (
                    <option key={c.id_kategori} value={c.nama_kategori}>
                      {c.nama_kategori}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={bulkMut.isPending || (!bulkSup && !bulkCat)}
                  onClick={() => bulkMut.mutate()}
                  className="rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-45 text-white px-4 py-2 font-bold"
                >
                  {bulkMut.isPending ? 'Memproses...' : 'Terapkan ke Produk'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}