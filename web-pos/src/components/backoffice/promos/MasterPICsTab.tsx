import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, Building2, Pencil, Phone, Plus, Search, Users } from 'lucide-react';
import {
    backofficeApi,
    type PICPayoutMethod,
    type PICRow,
    type PICType,
} from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { DataGridTable } from '../../common/DataGridTable';
import {
    EditModeBanner,
    editModeFormCardClass,
    editModeSubmitButtonClass,
} from '../../common/EditModeBanner';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
import type { Customer } from '../../../types/pos';

interface MasterPICsTabProps {
    picsList: PICRow[];
    activeEmployees: Customer[];
    onSaved: () => void;
    onFeedback: (err: string | null, ok: string | null) => void;
}

const PIC_TYPE_META: Record<string, { label: string; badgeClass: string }> = {
    KARYAWAN: {
        label: 'Karyawan (HRIS)',
        badgeClass: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300',
    },
    MITRA_EKSTERNAL: {
        label: 'Mitra / Pembawa Rombongan',
        badgeClass: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
    },
    TOUR_LEADER: {
        label: 'Tour Leader / Guide',
        badgeClass: 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300',
    },
    OUTSOURCE_EO: {
        label: 'Outsource / EO',
        badgeClass: 'bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300',
    },
};

export function picTypeMeta(picType?: string | null) {
    const key = (picType ?? 'KARYAWAN').toUpperCase();
    return PIC_TYPE_META[key] ?? {
        label: key || 'KARYAWAN',
        badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
    };
}

const createInitialForm = () => ({
    sales_id: 0,
    customer_id: 0,
    pic_type: 'MITRA_EKSTERNAL' as PICType,
    nama_pic: '',
    phone: '',
    organization_name: '',
    origin_supplier_code: '',
    assigned_area: '',
    default_commission_pct: '5',
    payout_method: 'TUNAI' as PICPayoutMethod,
    bank_account_info: '',
    notes: '',
    is_active: true,
});

export function MasterPICsTab({
    picsList,
    activeEmployees,
    onSaved,
    onFeedback,
}: MasterPICsTabProps) {
    const [form, setForm] = useState(createInitialForm);
    const [empSearch, setEmpSearch] = useState('');
    const [listSearch, setListSearch] = useState('');
    const [typeFilter, setTypeFilter] = useState<string>('ALL');
    const [saving, setSaving] = useState(false);

    const suppliersQ = useQuery({
        queryKey: ['bo-suppliers'],
        queryFn: backofficeApi.listSuppliers,
        staleTime: 5 * 60_000,
    });
    const supplierOptions = suppliersQ.data?.items ?? [];

    const filteredEmployees = useMemo(() => {
        const q = empSearch.trim().toLowerCase();
        if (!q) return activeEmployees.slice(0, 80);
        return activeEmployees
            .filter(
                (e) =>
                    e.nama_customer.toLowerCase().includes(q) ||
                    e.kode_customer.toLowerCase().includes(q) ||
                    (e.remark ?? '').toLowerCase().includes(q),
            )
            .slice(0, 80);
    }, [activeEmployees, empSearch]);

    const filteredPics = useMemo(() => {
        const q = listSearch.trim().toLowerCase();
        return picsList.filter((p) => {
            if (typeFilter === 'EKSTERNAL' && p.pic_type === 'KARYAWAN') return false;
            if (typeFilter !== 'ALL' && typeFilter !== 'EKSTERNAL' && p.pic_type !== typeFilter) return false;
            if (!q) return true;
            return (
                p.nama_pic.toLowerCase().includes(q) ||
                p.kode_customer.toLowerCase().includes(q) ||
                (p.organization_name ?? '').toLowerCase().includes(q) ||
                (p.origin_supplier_code ?? '').toLowerCase().includes(q) ||
                (p.assigned_area ?? '').toLowerCase().includes(q) ||
                (p.phone ?? '').toLowerCase().includes(q)
            );
        });
    }, [picsList, listSearch, typeFilter]);

    const handleEdit = (p: PICRow) => {
        onFeedback(null, null);
        setForm({
            sales_id: p.sales_id,
            customer_id: p.customer_id,
            pic_type: (p.pic_type as PICType) || 'KARYAWAN',
            nama_pic: p.nama_pic,
            phone: p.phone ?? '',
            organization_name: p.organization_name ?? '',
            origin_supplier_code: p.origin_supplier_code ?? '',
            assigned_area: p.assigned_area ?? '',
            default_commission_pct: String(p.default_commission_pct ?? 0),
            payout_method: (p.payout_method as PICPayoutMethod) || 'TRANSFER',
            bank_account_info: p.bank_account_info ?? '',
            notes: p.notes ?? '',
            is_active: p.is_active,
        });
    };

    const handleToggleStatus = async (p: PICRow) => {
        onFeedback(null, null);
        try {
            await backofficeApi.setPICStatus(p.sales_id, !p.is_active);
            onFeedback(null, `PIC "${p.nama_pic}" berhasil ${!p.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`);
            onSaved();
        } catch (err) {
            onFeedback(err instanceof APIError ? err.message : 'Gagal mengubah status PIC.', null);
        }
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        onFeedback(null, null);

        if (form.pic_type === 'KARYAWAN' && form.sales_id === 0 && form.customer_id <= 0) {
            onFeedback('Pilih karyawan aktif HRIS terlebih dahulu untuk PIC tipe KARYAWAN.', null);
            return;
        }
        if (form.pic_type !== 'KARYAWAN' && form.sales_id === 0 && !form.nama_pic.trim()) {
            onFeedback('Nama lengkap PIC eksternal / pembawa rombongan wajib diisi.', null);
            return;
        }

        setSaving(true);
        try {
            await backofficeApi.upsertPIC({
                sales_id: form.sales_id || undefined,
                customer_id: form.customer_id || undefined,
                pic_type: form.pic_type,
                nama_pic: form.nama_pic.trim(),
                phone: form.phone.trim(),
                organization_name: form.organization_name.trim(),
                origin_supplier_code: form.origin_supplier_code.trim().toUpperCase(),
                assigned_area: form.assigned_area.trim(),
                default_commission_pct: Number(form.default_commission_pct) || 0,
                payout_method: form.payout_method,
                bank_account_info: form.bank_account_info.trim(),
                notes: form.notes.trim(),
                is_active: form.is_active,
            });
            setForm(createInitialForm());
            onFeedback(
                null,
                form.sales_id > 0
                    ? 'Profil PIC Event berhasil diperbarui.'
                    : 'PIC Event / Pembawa Rombongan baru berhasil didaftarkan.',
            );
            onSaved();
        } catch (err) {
            onFeedback(err instanceof APIError ? err.message : 'Gagal menyimpan data PIC.', null);
        } finally {
            setSaving(false);
        }
    };

    const isExternalType = form.pic_type !== 'KARYAWAN';

    const picColumns = useMemo<DataGridColumn<PICRow>[]>(
        () => [
            {
                key: 'nama_pic',
                header: 'Nama & Tipe PIC',
                accessor: (p) => `${p.nama_pic} ${p.kode_customer} ${p.pic_type}`,
                render: (p) => {
                    const meta = picTypeMeta(p.pic_type);
                    return (
                        <div>
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                <span>{p.nama_pic}</span>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${meta.badgeClass}`}>
                                    {meta.label}
                                </span>
                                {p.origin_supplier_code && (
                                    <span
                                        title={`Sales/PIC berasal dari supplier ${p.origin_supplier_code}. Penjualan produk ${p.origin_supplier_code} dihitung sebagai Omzet Sendiri (Komisi Rp 0); penjualan produk supplier lain mendapat Komisi.`}
                                        className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                                    >
                                        Asal: {p.origin_supplier_code}
                                    </span>
                                )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5 flex items-center gap-1.5">
                                <span>{p.kode_customer}</span>
                                {p.is_employee && (
                                    <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                                        <Briefcase className="h-2.5 w-2.5" /> HRIS Aktif
                                    </span>
                                )}
                            </div>
                        </div>
                    );
                },
            },
            {
                key: 'organization_name',
                header: 'Instansi / Kontak',
                accessor: (p) => `${p.organization_name ?? ''} ${p.phone ?? ''} ${p.assigned_area ?? ''}`,
                render: (p) => (
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        {p.organization_name && (
                            <div className="flex items-center gap-1 font-medium">
                                <Building2 className="h-3 w-3 text-slate-400" />
                                {p.organization_name}
                            </div>
                        )}
                        {p.phone && (
                            <div className="flex items-center gap-1 text-[10px] text-slate-400">
                                <Phone className="h-2.5 w-2.5" />
                                {p.phone}
                            </div>
                        )}
                        {!p.organization_name && !p.phone && (
                            <span className="text-slate-400">{p.assigned_area || '—'}</span>
                        )}
                    </div>
                ),
            },
            {
                key: 'default_commission_pct',
                header: 'Komisi & Cair',
                align: 'right',
                accessor: (p) => p.default_commission_pct ?? 0,
                render: (p) => (
                    <div className="tabular-nums">
                        <div className="font-bold text-indigo-700 dark:text-indigo-400">
                            {p.default_commission_pct}%
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {p.payout_method || 'TRANSFER'}
                        </div>
                    </div>
                ),
            },
            {
                key: 'is_active',
                header: 'Status',
                align: 'center',
                accessor: (p) => (p.is_active ? 'Aktif' : 'Non-Aktif'),
                render: (p) => (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleStatus(p);
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            p.is_active
                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}
                    >
                        {p.is_active ? 'Aktif' : 'Non-Aktif'}
                    </button>
                ),
            },
            {
                key: '_actions',
                header: 'Aksi',
                align: 'right',
                sortable: false,
                filterable: false,
                render: (p) => (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            handleEdit(p);
                        }}
                        title="Edit PIC"
                        className="p-1.5 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-700 dark:text-indigo-400"
                    >
                        <Pencil className="h-3.5 w-3.5" />
                    </button>
                ),
            },
        ],
        [picsList],
    );

    const picGrid = useDataGrid({
        rows: filteredPics,
        columns: picColumns,
        getRowId: (p) => p.sales_id,
        pageSize: 50,
    });

    return (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <form
                onSubmit={handleSubmit}
                className={editModeFormCardClass(form.sales_id > 0, 'xl:col-span-5 text-xs h-fit')}
            >
                <EditModeBanner
                    isEditing={form.sales_id > 0}
                    itemLabel={
                        form.sales_id > 0 ? `#${form.sales_id} — ${form.nama_pic || 'PIC Event'}` : undefined
                    }
                    createTitle="Daftarkan PIC Event / Pembawa Rombongan"
                    createIcon={<Plus className="h-4 w-4 text-indigo-600 shrink-0" />}
                    onCancelEdit={() => setForm(createInitialForm())}
                />

                <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 px-3 py-2 text-[11px] text-indigo-900 dark:text-indigo-200">
                    <b>Pemisahan Peran:</b> PIC bisa <b>Karyawan HRIS</b> atau <b>Non-Karyawan</b> (Ketua Rombongan / Tour Leader / EO).
                    PIC Eksternal <b>tidak perlu akun login POS</b> dan tidak mendapat diskon karyawan 40%.
                </div>

                <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Tipe PIC *</label>
                    <select
                        value={form.pic_type}
                        disabled={form.sales_id > 0 && form.pic_type === 'KARYAWAN'}
                        onChange={(e) => {
                            const nextType = e.target.value as PICType;
                            setForm((prev) => ({
                                ...prev,
                                pic_type: nextType,
                                customer_id: nextType === 'KARYAWAN' ? prev.customer_id : 0,
                                payout_method: nextType === 'KARYAWAN' ? 'TRANSFER' : 'TUNAI',
                            }));
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                    >
                        <option value="MITRA_EKSTERNAL">Mitra Eksternal / Pembawa Rombongan</option>
                        <option value="TOUR_LEADER">Tour Leader / Guide Wisata</option>
                        <option value="OUTSOURCE_EO">Outsource / Koordinator EO</option>
                        <option value="KARYAWAN">Karyawan Internal (HRIS)</option>
                    </select>
                </div>

                {!isExternalType && form.sales_id === 0 ? (
                    <div className="space-y-1.5">
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            Pilih Karyawan Aktif HRIS * ({activeEmployees.length} tersedia)
                        </label>
                        <input
                            value={empSearch}
                            onChange={(e) => setEmpSearch(e.target.value)}
                            placeholder="Cari nama / NIK / divisi karyawan..."
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5"
                        />
                        <select
                            required
                            value={form.customer_id}
                            onChange={(e) => {
                                const cid = Number(e.target.value);
                                const picked = activeEmployees.find((c) => c.customer_id === cid);
                                setForm((prev) => ({
                                    ...prev,
                                    customer_id: cid,
                                    nama_pic: picked?.nama_customer ?? '',
                                    phone: picked?.telepon_customer ?? prev.phone,
                                    organization_name: picked?.remark ?? prev.organization_name,
                                }));
                            }}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                        >
                            <option value={0}>-- Pilih Karyawan HRIS --</option>
                            {filteredEmployees.map((emp) => (
                                <option key={emp.customer_id} value={emp.customer_id}>
                                    {emp.nama_customer} ({emp.kode_customer}){emp.remark ? ` — ${emp.remark}` : ''}
                                </option>
                            ))}
                        </select>
                    </div>
                ) : (
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            Nama Lengkap PIC {isExternalType ? '*' : '(Tersinkron HRIS)'}
                        </label>
                        <input
                            required={isExternalType}
                            disabled={!isExternalType}
                            value={form.nama_pic}
                            onChange={(e) => setForm({ ...form, nama_pic: e.target.value })}
                            placeholder="Contoh: Ust. Ahmad / Ibu Siti (Tour Leader)"
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:bg-slate-100 dark:disabled:bg-slate-800/50 px-3 py-2"
                        />
                    </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            {isExternalType ? 'Instansi / Travel / Majelis' : 'Divisi / Unit'}
                        </label>
                        <input
                            value={form.organization_name}
                            onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
                            placeholder={isExternalType ? 'MT Al-Ikhlas / PT Travel' : 'Marketing / Event'}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                        />
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">No. HP / WhatsApp</label>
                        <input
                            value={form.phone}
                            onChange={(e) => setForm({ ...form, phone: e.target.value })}
                            placeholder="0812..."
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                        />
                    </div>
                </div>

                <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/40 dark:bg-indigo-950/20 p-2.5 space-y-1.5">
                    <label className="font-semibold text-indigo-900 dark:text-indigo-200 block">
                        Asal Supplier / Entitas PIC (Aturan Komisi Lintas-Supplier)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                        <select
                            value={
                                supplierOptions.some((s) => s.kode_suplier === form.origin_supplier_code)
                                    ? form.origin_supplier_code
                                    : ''
                            }
                            onChange={(e) =>
                                setForm((prev) => ({ ...prev, origin_supplier_code: e.target.value.toUpperCase() }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold"
                        >
                            <option value="">— Tanpa Supplier Asal (Semua Kena Komisi) —</option>
                            {supplierOptions.map((s) => (
                                <option key={s.kode_suplier} value={s.kode_suplier}>
                                    {s.kode_suplier} — {s.nama_suplier}
                                </option>
                            ))}
                        </select>
                        <input
                            value={form.origin_supplier_code}
                            onChange={(e) =>
                                setForm((prev) => ({ ...prev, origin_supplier_code: e.target.value.toUpperCase() }))
                            }
                            placeholder="Atau ketik kode (mis: SMA, SDI)"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono uppercase text-xs"
                        />
                    </div>
                    <p className="text-[10px] text-slate-600 dark:text-slate-400">
                        Penjualan produk dari <b>supplier asal sendiri</b> (mis. Sales <b>SMA</b> jual <b>SMA</b>) dihitung sebagai{' '}
                        <b>Omzet Sendiri (Komisi Rp 0)</b>; penjualan produk <b>supplier lain</b> (mis. Sales <b>SMA</b> jual{' '}
                        <b>SDI</b>) mendapat <b>Komisi</b>.
                    </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Default Komisi (%)</label>
                        <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={form.default_commission_pct}
                            onChange={(e) => setForm({ ...form, default_commission_pct: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold"
                        />
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Metode Pencairan Komisi</label>
                        <select
                            value={form.payout_method}
                            onChange={(e) => setForm({ ...form, payout_method: e.target.value as PICPayoutMethod })}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                        >
                            <option value="TUNAI">Tunai Langsung (Same-Day)</option>
                            <option value="TRANSFER">Transfer Bank</option>
                            {!isExternalType && <option value="PAYROLL">Payroll / Gaji Bulanan</option>}
                        </select>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Info Rekening / Bank</label>
                        <input
                            value={form.bank_account_info}
                            onChange={(e) => setForm({ ...form, bank_account_info: e.target.value })}
                            placeholder="BSI 700123456 a.n. ..."
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                        />
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Area / Wilayah</label>
                        <input
                            value={form.assigned_area}
                            onChange={(e) => setForm({ ...form, assigned_area: e.target.value })}
                            placeholder="Bandung / Jabodetabek"
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                        />
                    </div>
                </div>

                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                    <input
                        type="checkbox"
                        checked={form.is_active}
                        onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600"
                    />
                    PIC Aktif (muncul di pilihan Event &amp; Kasir)
                </label>

                <button
                    type="submit"
                    disabled={saving}
                    className={`w-full py-2.5 rounded-xl font-extrabold shadow-sm disabled:opacity-60 transition ${editModeSubmitButtonClass(
                        form.sales_id > 0,
                        'bg-indigo-600 hover:bg-indigo-700 text-white',
                    )}`}
                >
                    {saving ? 'Menyimpan...' : form.sales_id > 0 ? 'Simpan Perubahan PIC' : 'Simpan PIC Baru'}
                </button>
            </form>

            <div className="xl:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col">
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Users className="h-4 w-4 text-indigo-500" />
                        Daftar PIC Event &amp; Pembawa Rombongan ({filteredPics.length})
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative">
                            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                                value={listSearch}
                                onChange={(e) => setListSearch(e.target.value)}
                                placeholder="Cari nama, instansi, kode..."
                                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs"
                            />
                        </div>
                        <select
                            value={typeFilter}
                            onChange={(e) => setTypeFilter(e.target.value)}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold"
                        >
                            <option value="ALL">Semua Tipe PIC</option>
                            <option value="KARYAWAN">Karyawan (HRIS)</option>
                            <option value="EKSTERNAL">Semua Eksternal / Rombongan</option>
                            <option value="MITRA_EKSTERNAL">Mitra Eksternal</option>
                            <option value="TOUR_LEADER">Tour Leader / Guide</option>
                            <option value="OUTSOURCE_EO">Outsource / EO</option>
                        </select>
                    </div>
                </div>

                <DataGridTable
                    rows={picGrid.visibleRows}
                    exportRows={picGrid.sortedRows}
                    columns={picColumns}
                    getRowId={(p) => p.sales_id}
                    sortKey={picGrid.sortKey}
                    sortDir={picGrid.sortDir}
                    onSort={picGrid.toggleSort}
                    showInlineFilter
                    columnFilters={picGrid.columnFilters}
                    onColumnFilterChange={picGrid.setColumnFilter}
                    activeRowId={form.sales_id > 0 ? form.sales_id : null}
                    onRowDoubleClick={handleEdit}
                    hasMore={picGrid.hasMore}
                    onLoadMore={picGrid.loadMore}
                    emptyText="Belum ada PIC yang cocok dengan filter ini."
                    hideFooterExport
                />
            </div>
        </div>
    );
}
