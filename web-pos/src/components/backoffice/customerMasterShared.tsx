import { Briefcase, CheckCircle2, X } from 'lucide-react';
import type { PICPayoutMethod, PICRow, PICType } from '../../lib/backofficeApi';
import type { Customer } from '../../types/pos';

export type CustomerExtended = Customer & {
  acquisition_source?: string | null;
    remark?: string | null;
    last_trans?: string | null;
    membership_name?: string | null;
    total_spent?: number;
    total_points?: number;
    cashback_balance?: number;
    sync_source?: string | null;
    external_employee_id?: string | null;
    last_synced_at?: string | null;
};

export interface SalesDialogForm {
    sales_id: number;
    customer_id: number;
    is_employee: boolean;
    kode_customer: string;
    nama_pic: string;
    pic_type: PICType;
    default_commission_pct: string;
    payout_method: PICPayoutMethod;
    bank_account_info: string;
    assigned_area: string;
    organization_name: string;
    phone: string;
    notes: string;
    is_active: boolean;
}

const EXTERNAL_PIC_TYPES: PICType[] = ['MITRA_EKSTERNAL', 'TOUR_LEADER', 'OUTSOURCE_EO'];
const VALID_PAYOUT_METHODS: PICPayoutMethod[] = ['TUNAI', 'TRANSFER', 'PAYROLL'];

export function toValidPicType(val?: string | null, isEmployee?: boolean): PICType {
    if (isEmployee) return 'KARYAWAN';
    if (val && EXTERNAL_PIC_TYPES.includes(val as PICType)) return val as PICType;
    return 'MITRA_EKSTERNAL';
}

export function toValidPayoutMethod(val?: string | null, isEmployee?: boolean): PICPayoutMethod {
    if (val && VALID_PAYOUT_METHODS.includes(val as PICPayoutMethod)) {
        if (!isEmployee && val === 'PAYROLL') return 'TRANSFER';
        return val as PICPayoutMethod;
    }
    return isEmployee ? 'PAYROLL' : 'TRANSFER';
}

export function normalizePhoneWA(raw?: string | null): string {
    const digits = (raw ?? '').replace(/\D+/g, '');
    if (digits.length < 9) return '';
    if (digits.startsWith('62') && digits.length >= 10) return `0${digits.slice(2)}`;
    return digits;
}

export function toWhatsAppLink(phone: string): string {
    const clean = normalizePhoneWA(phone);
    if (!clean) return '';
    return `https://wa.me/${clean.startsWith('0') ? `62${clean.slice(1)}` : clean}`;
}

export function isPhoneValid(raw?: string | null): boolean {
    return normalizePhoneWA(raw).length >= 9;
}

export function isCstCode(code?: string | null): boolean {
    return (code ?? '').trim().toUpperCase().startsWith('CST-');
}

export function parseBoolCell(val: unknown, fallback: boolean): boolean {
    if (val === null || val === undefined || String(val).trim() === '') return fallback;
    const s = String(val).trim().toLowerCase();
    if (['y', 'ya', 'yes', '1', 'true', 'aktif'].includes(s)) return true;
    if (['n', 'no', 'tidak', '0', 'false'].includes(s)) return false;
    return fallback;
}

export function generateNextCustomerCode(existing: CustomerExtended[]): string {
    const now = new Date();
    const prefix = `CST-${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
    let maxSeq = 0;
    for (const c of existing) {
        const code = (c.kode_customer ?? '').trim().toUpperCase();
        if (code.startsWith(prefix)) {
            const seq = Number.parseInt(code.slice(prefix.length), 10);
            if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
        }
    }
    return `${prefix}${String(maxSeq + 1).padStart(5, '0')}`;
}

export function buildSalesDialogForm(c: CustomerExtended, existing?: PICRow): SalesDialogForm {
    return {
        sales_id: existing?.sales_id ?? 0,
        customer_id: c.customer_id,
        is_employee: Boolean(c.is_employee),
        kode_customer: c.kode_customer,
        nama_pic: existing?.nama_pic || c.nama_customer,
        pic_type: toValidPicType(existing?.pic_type, c.is_employee),
        default_commission_pct: String(existing?.default_commission_pct ?? 0),
        payout_method: toValidPayoutMethod(existing?.payout_method, c.is_employee),
        bank_account_info: existing?.bank_account_info ?? '',
        assigned_area: existing?.assigned_area ?? '',
        organization_name: existing?.organization_name ?? c.remark ?? c.alamat_customer ?? '',
        phone: existing?.phone ?? (normalizePhoneWA(c.telepon_customer) || c.telepon_customer || ''),
        notes: existing?.notes ?? '',
        is_active: true,
    };
}

interface SalesPicModalProps {
    open: boolean;
    form: SalesDialogForm | null;
    saving: boolean;
    onChange: (next: SalesDialogForm) => void;
    onClose: () => void;
    onSave: () => void;
}

export function SalesPicModal({ open, form, saving, onChange, onClose, onSave }: SalesPicModalProps) {
    if (!open || !form) return null;

    return (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-amber-600 text-white flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Briefcase className="h-5 w-5" />
                        <div>
                            <h3 className="font-bold text-sm">
                                {form.sales_id
                                    ? 'Update Data Wiraniaga / Sales (public.t_sales)'
                                    : 'Daftarkan Sebagai Sales / Wiraniaga (public.t_sales)'}
                            </h3>
                            <p className="text-[11px] text-amber-100">
                                {form.nama_pic} ({form.kode_customer}) • customer_id #{form.customer_id}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={onClose}
                        className="p-1 rounded-lg hover:bg-white/15"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="p-5 space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
                        <div>
                            <div className="text-[10px] text-slate-500">NIK / Kode Customer</div>
                            <div className="font-mono font-bold text-slate-900 dark:text-slate-100">{form.kode_customer}</div>
                        </div>
                        <div>
                            <div className="text-[10px] text-slate-500">Nama Lengkap (Read-Only)</div>
                            <div className="font-bold text-slate-900 dark:text-slate-100">{form.nama_pic}</div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <div>
                            <label className="font-semibold text-slate-700 dark:text-slate-200">Tipe PIC (pic_type) *</label>
                            <select
                                value={form.pic_type}
                                disabled={form.is_employee}
                                onChange={(e) => onChange({ ...form, pic_type: e.target.value as PICType })}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 px-3 py-2 text-xs"
                            >
                                {form.is_employee ? (
                                    <option value="KARYAWAN">KARYAWAN (HRIS)</option>
                                ) : (
                                    <>
                                        <option value="MITRA_EKSTERNAL">MITRA_EKSTERNAL (Pembawa Rombongan)</option>
                                        <option value="TOUR_LEADER">TOUR_LEADER (Guide / Travel)</option>
                                        <option value="OUTSOURCE_EO">OUTSOURCE_EO (Agensi / EO)</option>
                                    </>
                                )}
                            </select>
                        </div>

                        <div>
                            <label className="font-semibold text-slate-700 dark:text-slate-200">Komisi Default (%) *</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                max="100"
                                value={form.default_commission_pct}
                                onChange={(e) => onChange({ ...form, default_commission_pct: e.target.value })}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono"
                            />
                        </div>

                        <div>
                            <label className="font-semibold text-slate-700 dark:text-slate-200">Area Tugas (assigned_area)</label>
                            <input
                                value={form.assigned_area}
                                onChange={(e) => onChange({ ...form, assigned_area: e.target.value })}
                                placeholder="Contoh: Bandung, Jabodetabek"
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <div>
                            <label className="font-semibold text-slate-700 dark:text-slate-200">Metode Payout</label>
                            <select
                                value={form.payout_method}
                                onChange={(e) => onChange({ ...form, payout_method: e.target.value as PICPayoutMethod })}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                            >
                                <option value="TRANSFER">TRANSFER</option>
                                {form.is_employee && <option value="PAYROLL">PAYROLL</option>}
                                <option value="TUNAI">TUNAI</option>
                            </select>
                        </div>

                        <div className="sm:col-span-2">
                            <label className="font-semibold text-slate-700 dark:text-slate-200">
                                Info Rekening Bank (bank_account_info)
                            </label>
                            <input
                                maxLength={150}
                                value={form.bank_account_info}
                                onChange={(e) => onChange({ ...form, bank_account_info: e.target.value })}
                                placeholder="Contoh: BCA 1234567890 a.n. Nama Sales"
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                            <label className="font-semibold text-slate-700 dark:text-slate-200">
                                Organisasi / Divisi (organization_name)
                            </label>
                            <input
                                maxLength={120}
                                value={form.organization_name}
                                onChange={(e) => onChange({ ...form, organization_name: e.target.value })}
                                placeholder="Contoh: Sales & Marketing / PT Visitama"
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                            />
                        </div>

                        <div>
                            <label className="font-semibold text-slate-700 dark:text-slate-200">No. HP / WhatsApp (phone)</label>
                            <input
                                maxLength={30}
                                value={form.phone}
                                onChange={(e) => onChange({ ...form, phone: e.target.value })}
                                placeholder="0812xxxxxxxx"
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="font-semibold text-slate-700 dark:text-slate-200">Catatan (notes)</label>
                        <input
                            maxLength={255}
                            value={form.notes}
                            onChange={(e) => onChange({ ...form, notes: e.target.value })}
                            placeholder="Catatan tambahan PIC / Wiraniaga..."
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                        />
                    </div>

                    <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                        <input
                            type="checkbox"
                            checked={form.is_active}
                            onChange={(e) => onChange({ ...form, is_active: e.target.checked })}
                            className="h-4 w-4 rounded border-slate-300 text-amber-600"
                        />
                        Sales Aktif (tampil di pilihan PIC Event & Wiraniaga POS)
                    </label>
                </div>

                <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                    <button
                        type="button"
                        disabled={saving}
                        onClick={onClose}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={onSave}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-bold"
                    >
                        <CheckCircle2 className="h-4 w-4" />
                        {saving ? 'Menyimpan ke t_sales...' : 'Simpan Data Sales'}
                    </button>
                </div>
            </div>
        </div>
    );
}
