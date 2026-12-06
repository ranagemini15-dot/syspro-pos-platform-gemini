import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus, Star, Trash2, Edit3, ExternalLink } from 'lucide-react';
import {
  backofficeApi,
  type OrgAddressItem,
  type OrgAddressType,
  type OrgOwnerLevel,
} from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';

const ADDRESS_TYPE_OPTIONS: Array<{ value: OrgAddressType; label: string }> = [
  { value: 'HEAD_OFFICE', label: 'Kantor Pusat (Head Office)' },
  { value: 'OPERATIONAL', label: 'Kantor Operasional / Cabang' },
  { value: 'BILLING', label: 'Alamat Penagihan (Billing / Finance)' },
  { value: 'SHIPPING', label: 'Alamat Pengiriman / Gudang' },
  { value: 'TAX_DOMICILE', label: 'Domisili Pajak / NPWP' },
  { value: 'EVENT_VENUE', label: 'Lokasi Acara / Galeri / Pameran' },
];

interface OrgAddressBookPanelProps {
  ownerLevel: OrgOwnerLevel;
  ownerId: number;
  ownerLabel: string;
  onSynced?: () => void;
}

const emptyDraft = () => ({
  address_id: 0,
  address_type: 'OPERATIONAL' as OrgAddressType,
  label: '',
  address_line1: '',
  address_line2: '',
  kelurahan: '',
  kecamatan: '',
  city: '',
  province: '',
  postal_code: '',
  phone: '',
  email: '',
  pic_name: '',
  maps_url: '',
  is_primary: false,
});

export function OrgAddressBookPanel({
  ownerLevel,
  ownerId,
  ownerLabel,
  onSynced,
}: OrgAddressBookPanelProps) {
  const queryClient = useQueryClient();
  const [openForm, setOpenForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState(emptyDraft);

  const addrQ = useQuery({
    queryKey: ['bo-org-addresses', ownerLevel, ownerId],
    queryFn: () => backofficeApi.listOrgAddresses({ owner_level: ownerLevel, owner_id: ownerId }),
    enabled: ownerId > 0,
  });

  if (ownerId <= 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-3 text-[11px] text-slate-500">
        Simpan data <strong>{ownerLabel}</strong> terlebih dahulu untuk menambahkan multi-alamat (Penagihan, Pengiriman, Domisili Pajak, Venue Acara) di <code>t_org_address</code>.
      </div>
    );
  }

  const items = addrQ.data?.items ?? [];

  const handleEdit = (a: OrgAddressItem) => {
    setErr(null);
    setDraft({
      address_id: a.address_id,
      address_type: a.address_type,
      label: a.label,
      address_line1: a.address_line1,
      address_line2: a.address_line2 ?? '',
      kelurahan: a.kelurahan ?? '',
      kecamatan: a.kecamatan ?? '',
      city: a.city ?? '',
      province: a.province ?? '',
      postal_code: a.postal_code ?? '',
      phone: a.phone ?? '',
      email: a.email ?? '',
      pic_name: a.pic_name ?? '',
      maps_url: a.maps_url ?? '',
      is_primary: a.is_primary,
    });
    setOpenForm(true);
  };

  const handleSave = async () => {
    if (!draft.address_line1.trim()) {
      setErr('Alamat jalan (baris 1) wajib diisi.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      await backofficeApi.upsertOrgAddress({
        address_id: draft.address_id || undefined,
        owner_level: ownerLevel,
        owner_id: ownerId,
        address_type: draft.address_type,
        label: draft.label.trim() || ADDRESS_TYPE_OPTIONS.find((x) => x.value === draft.address_type)?.label || 'Alamat',
        address_line1: draft.address_line1.trim(),
        address_line2: draft.address_line2.trim(),
        kelurahan: draft.kelurahan.trim(),
        kecamatan: draft.kecamatan.trim(),
        city: draft.city.trim(),
        province: draft.province.trim(),
        postal_code: draft.postal_code.trim(),
        phone: draft.phone.trim(),
        email: draft.email.trim(),
        pic_name: draft.pic_name.trim(),
        maps_url: draft.maps_url.trim(),
        is_primary: draft.is_primary || items.length === 0,
      });
      setOpenForm(false);
      setDraft(emptyDraft());
      void addrQ.refetch();
      void queryClient.invalidateQueries({ queryKey: ['bo-org-hierarchy'] });
      onSynced?.();
    } catch (e) {
      setErr(e instanceof APIError ? e.message : 'Gagal menyimpan alamat perusahaan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Nonaktifkan alamat ini dari buku alamat perusahaan?')) return;
    try {
      await backofficeApi.deleteOrgAddress(id);
      void addrQ.refetch();
      void queryClient.invalidateQueries({ queryKey: ['bo-org-hierarchy'] });
      onSynced?.();
    } catch (e) {
      setErr(e instanceof APIError ? e.message : 'Gagal menghapus alamat.');
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-indigo-500" /> Buku Alamat Perusahaan (<code>t_org_address</code>)
          </div>
          <p className="text-[11px] text-slate-500">
            Kelola alamat utama (Kop Surat), billing, gudang pengiriman, domisili pajak, atau lokasi acara untuk {ownerLabel}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setErr(null);
            setDraft({ ...emptyDraft(), is_primary: items.length === 0 });
            setOpenForm((v) => !v);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 text-[11px] font-bold"
        >
          <Plus className="h-3.5 w-3.5" /> {openForm ? 'Tutup Form' : 'Tambah Alamat'}
        </button>
      </div>

      {err && (
        <div className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-rose-700 dark:text-rose-300 font-semibold">
          {err}
        </div>
      )}

      {openForm && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-3 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Tipe Alamat</label>
              <select
                value={draft.address_type}
                onChange={(e) => setDraft({ ...draft, address_type: e.target.value as OrgAddressType })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              >
                {ADDRESS_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Label Alamat</label>
              <input
                value={draft.label}
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                placeholder="Mis. Kantor Cabang Bandung / Gudang Utama"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Alamat Lengkap (Jalan / Gedung) *</label>
            <input
              value={draft.address_line1}
              onChange={(e) => setDraft({ ...draft, address_line1: e.target.value })}
              placeholder="Jl. Babakan Sari I No. 71, Kiaracondong"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input
              value={draft.kelurahan}
              onChange={(e) => setDraft({ ...draft, kelurahan: e.target.value })}
              placeholder="Kelurahan"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
            <input
              value={draft.kecamatan}
              onChange={(e) => setDraft({ ...draft, kecamatan: e.target.value })}
              placeholder="Kecamatan"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
            <input
              value={draft.city}
              onChange={(e) => setDraft({ ...draft, city: e.target.value })}
              placeholder="Kota / Kabupaten"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
            <input
              value={draft.province}
              onChange={(e) => setDraft({ ...draft, province: e.target.value })}
              placeholder="Provinsi"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input
              value={draft.postal_code}
              onChange={(e) => setDraft({ ...draft, postal_code: e.target.value })}
              placeholder="Kode Pos"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
            <input
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              placeholder="Telepon"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
            <input
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              placeholder="Email"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
            <input
              value={draft.pic_name}
              onChange={(e) => setDraft({ ...draft, pic_name: e.target.value })}
              placeholder="PIC Lokasi"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.is_primary}
                onChange={(e) => setDraft({ ...draft, is_primary: e.target.checked })}
              />
              Jadikan Alamat Utama (otomatis digunakan pada Kop Surat)
            </label>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3.5 py-1.5 font-bold"
            >
              {saving ? 'Menyimpan...' : 'Simpan Alamat'}
            </button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="text-[11px] text-slate-400 italic">Belum ada alamat tersimpan pada buku alamat unit ini.</div>
      ) : (
        <div className="space-y-2">
          {items.map((a) => {
            const fullAddr = [a.address_line1, a.address_line2, a.kelurahan, a.kecamatan, a.city, a.province, a.postal_code]
              .filter(Boolean)
              .join(', ');
            return (
              <div
                key={a.address_id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-slate-900 dark:text-white">{a.label}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                      {a.address_type}
                    </span>
                    {a.is_primary && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold">
                        <Star className="h-2.5 w-2.5" /> Utama / Kop Surat
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{fullAddr}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5 space-x-2">
                    {a.phone && <span>Telp: {a.phone}</span>}
                    {a.email && <span>· {a.email}</span>}
                    {a.pic_name && <span>· PIC: {a.pic_name}</span>}
                    {a.maps_url && (
                      <a
                        href={a.maps_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline"
                      >
                        <ExternalLink className="h-2.5 w-2.5" /> Maps
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEdit(a)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                    title="Edit alamat"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(a.address_id)}
                    className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950 text-rose-600"
                    title="Hapus alamat"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
