import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Edit3, MapPin, Plus, Power, Star, Trash2, X } from 'lucide-react';
import {
  backofficeApi,
  LOCATION_TYPE_META,
  type WarehouseItem,
  type WarehouseLocationItem,
  type WarehouseLocationUpsertPayload,
} from '../../../lib/backofficeApi';

interface WarehouseLocationPanelProps {
  warehouse: WarehouseItem | null;
  onLocationsChanged?: () => void;
}

const emptyLocationForm = (warehouseId: number): WarehouseLocationUpsertPayload => ({
  location_id: undefined,
  warehouse_id: warehouseId,
  location_code: '',
  location_name: '',
  location_type: 'STORAGE',
  aisle: '',
  rack: '',
  bin: '',
  description: '',
  is_default: false,
  is_active: true,
});

export function WarehouseLocationPanel({ warehouse, onLocationsChanged }: WarehouseLocationPanelProps) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<WarehouseLocationUpsertPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const warehouseId = warehouse?.warehouse_id ?? 0;

  const { data, isLoading } = useQuery({
    queryKey: ['bo-warehouse-locations', warehouseId],
    queryFn: () => backofficeApi.listWarehouseLocations(warehouseId, true),
    enabled: warehouseId > 0,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['bo-warehouse-locations', warehouseId] });
    void queryClient.invalidateQueries({ queryKey: ['bo-warehouses'] });
    onLocationsChanged?.();
  };

  const saveMutation = useMutation({
    mutationFn: (payload: WarehouseLocationUpsertPayload) =>
      backofficeApi.upsertWarehouseLocation(warehouseId, payload),
    onSuccess: () => {
      setEditing(null);
      setErrorMsg(null);
      invalidateAll();
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || 'Gagal menyimpan data rak/bin');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      backofficeApi.setWarehouseLocationStatus(id, active),
    onSuccess: () => {
      setErrorMsg(null);
      invalidateAll();
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || 'Gagal mengubah status rak');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => backofficeApi.deleteWarehouseLocation(id),
    onSuccess: () => {
      setErrorMsg(null);
      invalidateAll();
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || 'Gagal menghapus rak');
    },
  });

  if (!warehouse) {
    return (
      <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
        Pilih salah satu gudang di tabel atas untuk melihat dan mengelola daftar Rak / Bin.
      </div>
    );
  }

  const locations = data?.items ?? [];

  const handleEdit = (loc: WarehouseLocationItem) => {
    setErrorMsg(null);
    setEditing({
      location_id: loc.location_id,
      warehouse_id: loc.warehouse_id,
      location_code: loc.location_code,
      location_name: loc.location_name,
      location_type: loc.location_type || 'STORAGE',
      aisle: loc.aisle ?? '',
      rack: loc.rack ?? '',
      bin: loc.bin ?? '',
      description: loc.description ?? '',
      is_default: loc.is_default,
      is_active: loc.is_active,
    });
  };

  const handleSave = () => {
    if (!editing) return;
    if (!editing.location_code.trim() || !editing.location_name.trim()) {
      setErrorMsg('Kode rak dan nama rak wajib diisi.');
      return;
    }
    saveMutation.mutate(editing);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Daftar Rak / Bin — {warehouse.warehouse_name}
            <span className="ml-1 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-300">
              {warehouse.warehouse_code}
            </span>
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Atur zona penyimpanan, lorong (aisle), rak (rack), dan bin di dalam gudang ini untuk pelacakan WMS &amp; Stock
            Opname presisi.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setEditing(emptyLocationForm(warehouse.warehouse_id));
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 transition shadow-sm"
        >
          <Plus className="h-3.5 w-3.5" /> Tambah Rak / Bin
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-2 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {editing && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
              {editing.location_id ? 'Ubah Rak / Bin' : 'Tambah Rak / Bin Baru'}
            </span>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Kode Rak / Lokasi *
              </label>
              <input
                type="text"
                value={editing.location_code}
                onChange={(e) => setEditing({ ...editing, location_code: e.target.value.toUpperCase() })}
                placeholder="Contoh: A-01-01 / RCV-01"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Nama Rak / Zona *
              </label>
              <input
                type="text"
                value={editing.location_name}
                onChange={(e) => setEditing({ ...editing, location_name: e.target.value })}
                placeholder="Contoh: Rak Buku Utama Lorong A"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Fungsi / Tipe Lokasi
              </label>
              <select
                value={editing.location_type}
                onChange={(e) => setEditing({ ...editing, location_type: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              >
                {Object.entries(LOCATION_TYPE_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Lorong (Aisle)</label>
              <input
                type="text"
                value={editing.aisle ?? ''}
                onChange={(e) => setEditing({ ...editing, aisle: e.target.value.toUpperCase() })}
                placeholder="A"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Rak (Rack)</label>
              <input
                type="text"
                value={editing.rack ?? ''}
                onChange={(e) => setEditing({ ...editing, rack: e.target.value.toUpperCase() })}
                placeholder="01"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Slot / Bin</label>
              <input
                type="text"
                value={editing.bin ?? ''}
                onChange={(e) => setEditing({ ...editing, bin: e.target.value.toUpperCase() })}
                placeholder="B1"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Keterangan</label>
              <input
                type="text"
                value={editing.description ?? ''}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                placeholder="Catatan kapasitas/barang..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.is_default}
                  onChange={(e) => setEditing({ ...editing, is_default: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-amber-500"
                />
                Jadikan Rak Default Utama
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.is_active}
                  onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                Aktif
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saveMutation.isPending}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Rak'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70">
            <tr>
              <th className="px-3 py-2.5 text-left font-bold text-slate-600 dark:text-slate-300">Kode Rak</th>
              <th className="px-3 py-2.5 text-left font-bold text-slate-600 dark:text-slate-300">Nama Zona / Rak</th>
              <th className="px-3 py-2.5 text-left font-bold text-slate-600 dark:text-slate-300">Tipe</th>
              <th className="px-3 py-2.5 text-left font-bold text-slate-600 dark:text-slate-300">Koordinat (A/R/B)</th>
              <th className="px-3 py-2.5 text-left font-bold text-slate-600 dark:text-slate-300">Status</th>
              <th className="px-3 py-2.5 text-right font-bold text-slate-600 dark:text-slate-300">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  Memuat daftar rak...
                </td>
              </tr>
            ) : locations.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  Belum ada rak terdaftar pada gudang ini. Klik &ldquo;Tambah Rak / Bin&rdquo; untuk memulai.
                </td>
              </tr>
            ) : (
              locations.map((loc) => {
                const typeMeta = LOCATION_TYPE_META[loc.location_type] ?? {
                  label: loc.location_type,
                  badgeClass: 'bg-slate-100 text-slate-700',
                };
                const coord = [loc.aisle, loc.rack, loc.bin].filter(Boolean).join(' / ') || '—';
                return (
                  <tr key={loc.location_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        {loc.location_code}
                        {loc.is_default && (
                          <span
                            title="Rak Default Utama"
                            className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300"
                          >
                            <Star className="h-2.5 w-2.5 fill-current" /> Utama
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">
                      <div className="font-semibold">{loc.location_name}</div>
                      {loc.description && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{loc.description}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${typeMeta.badgeClass}`}>
                        {typeMeta.label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {coord}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          loc.is_active
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {loc.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEdit(loc)}
                          title="Edit Rak"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-indigo-950/50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleMutation.mutate({ id: loc.location_id, active: !loc.is_active })}
                          title={loc.is_active ? 'Nonaktifkan Rak' : 'Aktifkan Rak'}
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-amber-50 hover:text-amber-600 dark:text-slate-300 dark:hover:bg-amber-950/50"
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        {!loc.is_default && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Hapus rak "${loc.location_code} - ${loc.location_name}"?`)) {
                                deleteMutation.mutate(loc.location_id);
                              }
                            }}
                            title="Hapus Rak"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
