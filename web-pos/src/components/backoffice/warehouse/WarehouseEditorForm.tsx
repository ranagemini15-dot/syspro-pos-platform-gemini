import { useMemo } from 'react';
import type { OrgBranchOption, OrgEntityOption, OrgOutletOption } from '../../../lib/backoffice/usersOrgRbacApi';
import { WAREHOUSE_TYPE_META, type WarehouseUpsertPayload } from '../../../lib/backoffice/warehouseApi';

interface WarehouseEditorFormProps {
  form: WarehouseUpsertPayload;
  onChange: (next: WarehouseUpsertPayload) => void;
  entities: OrgEntityOption[];
  branches: OrgBranchOption[];
  outlets: OrgOutletOption[];
  errorMsg?: string | null;
}

export function WarehouseEditorForm({
  form,
  onChange,
  entities,
  branches,
  outlets,
  errorMsg,
}: WarehouseEditorFormProps) {
  const filteredBranches = useMemo(
    () => branches.filter((b) => !form.entity_id || b.entity_id === form.entity_id),
    [branches, form.entity_id],
  );

  const filteredOutlets = useMemo(
    () =>
      outlets.filter((o) => {
        if (form.entity_id && o.entity_id && o.entity_id !== form.entity_id) return false;
        if (form.branch_id && o.branch_id !== form.branch_id) return false;
        return true;
      }),
    [outlets, form.entity_id, form.branch_id],
  );

  const isEditing = Boolean(form.warehouse_id && form.warehouse_id > 0);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 shadow-sm">
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Kode Gudang <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={form.warehouse_code}
            onChange={(e) => onChange({ ...form, warehouse_code: e.target.value.toUpperCase() })}
            placeholder="Contoh: WH-DC-BDG atau WH-STR-DAGO"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Nama Gudang <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={form.warehouse_name}
            onChange={(e) => onChange({ ...form, warehouse_name: e.target.value })}
            placeholder="Contoh: Gudang Pusat Bandung / Stok Toko Dago"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Tipe Gudang <span className="text-rose-500">*</span>
          </label>
          <select
            value={form.warehouse_type}
            onChange={(e) => onChange({ ...form, warehouse_type: e.target.value })}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
          >
            {Object.entries(WAREHOUSE_TYPE_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Kepemilikan Hierarki Organisasi */}
      <div className="rounded-xl border border-indigo-100 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-3">
        <div>
          <h3 className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
            Kepemilikan Organisasi &amp; Penautan Lokasi
          </h3>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Setiap gudang wajib dimiliki oleh 1 Entitas (PT) untuk isolasi akuntansi &amp; stok. Cabang dan Outlet bersifat
            opsional (kosongkan Cabang &amp; Outlet untuk Gudang Pusat / Distribution Center tingkat PT).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Entitas / PT Pemilik <span className="text-rose-500">*</span>
            </label>
            <select
              value={form.entity_id || ''}
              onChange={(e) => {
                const nextEntityId = Number(e.target.value) || 0;
                onChange({
                  ...form,
                  entity_id: nextEntityId,
                  branch_id: null,
                  outlet_id: null,
                  set_as_outlet_default: false,
                });
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="">-- Pilih Entitas (PT) --</option>
              {entities.map((ent) => (
                <option key={ent.entity_id} value={ent.entity_id}>
                  {ent.entity_code} — {ent.entity_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Cabang (Opsional)
            </label>
            <select
              value={form.branch_id ?? ''}
              onChange={(e) => {
                const nextBranchId = e.target.value ? Number(e.target.value) : null;
                onChange({
                  ...form,
                  branch_id: nextBranchId,
                  outlet_id: null,
                  set_as_outlet_default: false,
                });
              }}
              disabled={!form.entity_id}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-50 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Tingkat Pusat PT (Tanpa Cabang)</option>
              {filteredBranches.map((br) => (
                <option key={br.branch_id} value={br.branch_id}>
                  {br.branch_code} — {br.branch_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Outlet / Pameran Tertaut (Opsional)
            </label>
            <select
              value={form.outlet_id ?? ''}
              onChange={(e) => {
                const nextOutletId = e.target.value ? Number(e.target.value) : null;
                const matchedOutlet = outlets.find((o) => o.outlet_id === nextOutletId);
                onChange({
                  ...form,
                  outlet_id: nextOutletId,
                  branch_id: matchedOutlet ? matchedOutlet.branch_id : form.branch_id,
                  set_as_outlet_default: nextOutletId ? form.set_as_outlet_default : false,
                });
              }}
              disabled={!form.entity_id}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-50 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Tidak Terikat Outlet Spesifik</option>
              {filteredOutlets.map((o) => (
                <option key={o.outlet_id} value={o.outlet_id}>
                  {o.outlet_code} — {o.outlet_name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Alamat Fisik Gudang
          </label>
          <textarea
            rows={2}
            value={form.address ?? ''}
            onChange={(e) => onChange({ ...form, address: e.target.value })}
            placeholder="Alamat lengkap lokasi gudang / area penyimpanan..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Telepon / Kontak PIC Gudang
            </label>
            <input
              type="text"
              value={form.phone ?? ''}
              onChange={(e) => onChange({ ...form, phone: e.target.value })}
              placeholder="Contoh: 022-7201234 / 0812..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => onChange({ ...form, is_active: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Gudang Aktif
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allow_negative_stock}
                onChange={(e) => onChange({ ...form, allow_negative_stock: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              Izinkan Stok Negatif
            </label>

            {form.outlet_id && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.set_as_outlet_default)}
                  onChange={(e) => onChange({ ...form, set_as_outlet_default: e.target.checked })}
                  className="h-4 w-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                />
                Jadikan Gudang Utama Outlet
              </label>
            )}
          </div>
        </div>
      </div>

      {!isEditing && (
        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-xl px-3.5 py-2">
          Saat gudang baru disimpan, sistem otomatis membuatkan 1 lokasi/rak utama default (<code>MAIN</code>) sehingga
          gudang langsung siap dipakai untuk penerimaan barang, mutasi stok, maupun transaksi kasir POS.
        </p>
      )}
    </div>
  );
}
