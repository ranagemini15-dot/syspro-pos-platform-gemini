import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { AlertTriangle, Briefcase, Delete, RefreshCw, Search, UserCheck } from 'lucide-react';
import { posApi } from '../../../lib/api';
import type { BankCodeRow, BankRow, PaymentMethodRow } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { Customer, QRISGenerateResult } from '../../../types/pos';
import { currentMonthStr, getMethodDisplayLabel } from './paymentHelpers';

export function CashTenderPanel({
    splitMode,
    cashInput,
    quickDenominations,
    onChangeCashInput,
    onNumpad,
}: {
    splitMode: boolean;
    cashInput: string;
    quickDenominations: number[];
    onChangeCashInput: (val: string) => void;
    onNumpad: (key: string) => void;
}) {
    return (
        <>
            <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {splitMode ? 'Nominal Tunai untuk Split' : 'Uang Tunai Diterima (Rp)'}
                </label>
                <input
                    type="number"
                    min={0}
                    value={cashInput}
                    onChange={(e) => onChangeCashInput(e.target.value)}
                    autoFocus
                    className="w-full rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-right text-2xl font-extrabold text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none tabular-nums"
                />
            </div>

            {/* Quick Denominations */}
            <div className="flex flex-wrap gap-2">
                {quickDenominations.map((amt, idx) => (
                    <button
                        key={amt}
                        type="button"
                        onClick={() => onChangeCashInput(String(amt))}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:border-indigo-400 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums"
                    >
                        {idx === 0 ? `Uang Pas (${formatCurrency(amt)})` : formatCurrency(amt)}
                    </button>
                ))}
            </div>

            {/* Touch Numpad */}
            <div className="grid grid-cols-3 gap-2 pt-1">
                {['7', '8', '9', '4', '5', '6', '1', '2', '3', '000', '0', 'BS'].map((k) => (
                    <button
                        key={k}
                        type="button"
                        onClick={() => onNumpad(k)}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 py-2.5 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center transition active:scale-95"
                    >
                        {k === 'BS' ? <Delete className="w-4 h-4" /> : k}
                    </button>
                ))}
            </div>
        </>
    );
}

export function DeduksiPayrollPanel({
    selectedEmployee,
    onSelectEmployee,
    onClearEmployee,
    payrollPeriod,
    onChangePayrollPeriod,
    payrollTenor,
    onChangePayrollTenor,
    splitMode,
    splitRemaining,
    effectiveGrandTotal,
    cashInput,
    onChangeCashInput,
    deduksiNote,
    onChangeDeduksiNote,
}: {
    selectedEmployee: Customer | null;
    onSelectEmployee: (emp: Customer) => void;
    onClearEmployee: () => void;
    payrollPeriod: string;
    onChangePayrollPeriod: (val: string) => void;
    payrollTenor: number;
    onChangePayrollTenor: (val: number) => void;
    splitMode: boolean;
    splitRemaining: number;
    effectiveGrandTotal: number;
    cashInput: string;
    onChangeCashInput: (val: string) => void;
    deduksiNote: string;
    onChangeDeduksiNote: (val: string) => void;
}) {
    const [empSearch, setEmpSearch] = useState('');

    const { data: empResults, isFetching: empLoading } = useQuery({
        queryKey: ['pos-deduksi-employees', empSearch],
        queryFn: async () => {
            const res = await posApi.searchCustomers(empSearch, 40);
            return (res.items ?? []).filter((c) => c.is_employee);
        },
        enabled: !selectedEmployee,
        staleTime: 30_000,
    });

    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-violet-200 dark:border-violet-900 bg-violet-50/70 dark:bg-violet-950/30 p-3.5 flex items-start gap-2.5 text-xs text-violet-900 dark:text-violet-200">
                <Briefcase className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
                <div>
                    <div className="font-bold">Pembayaran Deduksi — Potong Gaji Karyawan</div>
                    <p className="text-[11px] text-violet-700 dark:text-violet-300 mt-0.5">
                        Wajib terhubung ke profil Karyawan aktif (<span className="font-mono">is_employee = true</span>).
                        Laci kasir tidak terbuka dan struk otomatis mencetak bukti tanda tangan karyawan untuk HRD/Payroll.
                    </p>
                </div>
            </div>

            {selectedEmployee ? (
                <div className="rounded-xl border-2 border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-800 p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                            <UserCheck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {selectedEmployee.nama_customer}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                NIK/Kode: {selectedEmployee.kode_customer}
                                {selectedEmployee.telepon_customer ? ` • ${selectedEmployee.telepon_customer}` : ''}
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClearEmployee}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0"
                    >
                        Ganti Karyawan
                    </button>
                </div>
            ) : (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Pilih Karyawan untuk Potong Gaji
                    </div>
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={empSearch}
                            onChange={(e) => setEmpSearch(e.target.value)}
                            placeholder="Cari nama atau NIK/kode karyawan..."
                            autoFocus
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
                        />
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                        {empLoading ? (
                            <div className="text-center py-4 text-xs text-slate-400">Mencari data karyawan...</div>
                        ) : (empResults ?? []).length === 0 ? (
                            <div className="text-center py-4 text-xs text-slate-500">
                                Karyawan tidak ditemukan. Pastikan status <b>Karyawan</b> aktif di Master Pelanggan/Karyawan.
                            </div>
                        ) : (
                            (empResults ?? []).map((emp) => (
                                <button
                                    key={emp.customer_id}
                                    type="button"
                                    onClick={() => onSelectEmployee(emp)}
                                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/40 px-3 py-2 text-left flex items-center justify-between text-xs transition"
                                >
                                    <div>
                                        <div className="font-bold text-slate-800 dark:text-slate-100">{emp.nama_customer}</div>
                                        <div className="text-[10px] font-mono text-slate-400">{emp.kode_customer}</div>
                                    </div>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900 text-violet-700 dark:text-violet-300">
                                        Pilih
                                    </span>
                                </button>
                            ))
                        )}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Periode Potong Gaji
                    </label>
                    <input
                        type="month"
                        value={payrollPeriod}
                        onChange={(e) => onChangePayrollPeriod(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
                    />
                    <div className="flex gap-1.5 mt-1.5">
                        <button
                            type="button"
                            onClick={() => onChangePayrollPeriod(currentMonthStr(0))}
                            className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-violet-100"
                        >
                            Bulan Ini
                        </button>
                        <button
                            type="button"
                            onClick={() => onChangePayrollPeriod(currentMonthStr(1))}
                            className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-violet-100"
                        >
                            Bulan Depan
                        </button>
                    </div>
                </div>
                <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Skema Pemotongan
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                        {[1, 2, 3].map((t) => (
                            <button
                                key={t}
                                type="button"
                                onClick={() => onChangePayrollTenor(t)}
                                className={`rounded-xl border py-2 text-xs font-bold transition ${payrollTenor === t
                                        ? 'bg-violet-600 text-white border-violet-600'
                                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                    }`}
                            >
                                {t === 1 ? '1x Lunas' : `${t}x Bln`}
                            </button>
                        ))}
                    </div>
                    <div className="text-[11px] text-violet-700 dark:text-violet-300 font-semibold mt-1.5 tabular-nums">
                        Est. Potongan:{' '}
                        {formatCurrency((splitMode ? Number(cashInput) || splitRemaining : effectiveGrandTotal) / payrollTenor)} / bln
                    </div>
                </div>
            </div>

            {splitMode && (
                <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Nominal Potong Gaji untuk Split (Rp)
                    </label>
                    <input
                        type="number"
                        min={0}
                        max={splitRemaining}
                        value={cashInput}
                        onChange={(e) => onChangeCashInput(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold text-base tabular-nums"
                    />
                </div>
            )}

            <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan HRD / Payroll (Opsional)
                </label>
                <input
                    type="text"
                    value={deduksiNote}
                    onChange={(e) => onChangeDeduksiNote(e.target.value)}
                    placeholder="Contoh: Pembelian buku / seragam divisi operasional"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
            </div>
        </div>
    );
}

export function QrisPaymentPanel({
    merchantBanks,
    selectedBankId,
    selectedBank,
    onSelectBankId,
    refNumber,
    onChangeRefNumber,
    qris,
    qrisLoading,
    onGenerateQRIS,
}: {
    merchantBanks: BankRow[];
    selectedBankId: number;
    selectedBank: BankRow | null;
    onSelectBankId: (id: number) => void;
    refNumber: string;
    onChangeRefNumber: (val: string) => void;
    qris: QRISGenerateResult | null;
    qrisLoading: boolean;
    onGenerateQRIS: () => void;
}) {
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Merchant Bank / QRIS (<span className="font-mono">t_bank</span>)
                    </label>
                    <select
                        value={selectedBankId}
                        onChange={(e) => onSelectBankId(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium"
                    >
                        {merchantBanks.length === 0 && <option value={0}>QRIS Default</option>}
                        {merchantBanks.map((b) => (
                            <option key={b.bank_id} value={b.bank_id}>
                                {b.bank_name} {b.bank_account_name ? `— ${b.bank_account_name}` : ''}
                                {b.bank_qris_raw ? ' [QRIS]' : ''}
                            </option>
                        ))}
                    </select>
                </div>
                <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        NMID / No. Ref QRIS
                    </label>
                    <input
                        type="text"
                        value={refNumber}
                        onChange={(e) => onChangeRefNumber(e.target.value)}
                        placeholder={selectedBank?.bank_qris_nmid || 'No. Referensi (opsional)'}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono"
                    />
                </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex flex-col items-center">
                {qrisLoading ? (
                    <div className="py-10 text-xs text-slate-500">Membuat QRIS dinamis dari t_bank...</div>
                ) : qris ? (
                    <>
                        <div className="bg-white p-3.5 rounded-2xl shadow-sm border border-slate-200">
                            <QRCodeSVG value={qris.payload} size={185} level="M" includeMargin />
                        </div>
                        <p className="mt-2.5 text-sm font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
                            {formatCurrency(qris.amount)}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            {selectedBank?.bank_account_name || selectedBank?.bank_name || 'Merchant QRIS'}
                        </p>
                        <p className="text-[10px] text-slate-500 font-mono">
                            CRC16: {qris.crc} • NMID: {selectedBank?.bank_qris_nmid || '-'}
                        </p>
                    </>
                ) : (
                    <button
                        type="button"
                        onClick={onGenerateQRIS}
                        className="rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-semibold"
                    >
                        Generate QRIS
                    </button>
                )}

                <button
                    type="button"
                    onClick={onGenerateQRIS}
                    disabled={qrisLoading}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
                >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Regenerate &amp; Kirim ke Customer Display
                </button>
            </div>
        </div>
    );
}

export function BankTransferPanel({
    selectedMethodKey,
    activeMethodMeta,
    merchantBanks,
    selectedBankId,
    onSelectBankId,
    bankCodes,
    selectedBankCode,
    onSelectBankCode,
    refNumber,
    onChangeRefNumber,
}: {
    selectedMethodKey: string;
    activeMethodMeta?: PaymentMethodRow;
    merchantBanks: BankRow[];
    selectedBankId: number;
    onSelectBankId: (id: number) => void;
    bankCodes: BankCodeRow[];
    selectedBankCode: string;
    onSelectBankCode: (code: string) => void;
    refNumber: string;
    onChangeRefNumber: (val: string) => void;
}) {
    const [bankCodeQuery, setBankCodeQuery] = useState('');

    const filteredBankCodes = useMemo(() => {
        const q = bankCodeQuery.trim().toLowerCase();
        if (!q) return bankCodes.slice(0, 40);
        return bankCodes
            .filter((b) => b.bank_name.toLowerCase().includes(q) || b.bank_code.toLowerCase().includes(q))
            .slice(0, 40);
    }, [bankCodes, bankCodeQuery]);

    return (
        <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Detail Pembayaran {getMethodDisplayLabel(selectedMethodKey, activeMethodMeta?.pay_name)}
                </div>

                <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Rekening / EDC Toko (<span className="font-mono">t_bank</span>)
                    </label>
                    <select
                        value={selectedBankId}
                        onChange={(e) => onSelectBankId(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium"
                    >
                        {merchantBanks.length === 0 && <option value={0}>Belum ada bank di Master Bank</option>}
                        {merchantBanks.map((b) => (
                            <option key={b.bank_id} value={b.bank_id}>
                                [{b.bank_code}] {b.bank_name}
                                {b.bank_account_number ? ` — ${b.bank_account_number}` : ''}
                                {b.bank_account_name ? ` (${b.bank_account_name})` : ''}
                            </option>
                        ))}
                    </select>
                </div>

                {bankCodes.length > 0 && (
                    <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Bank Kartu / Pengirim (<span className="font-mono">t_bank_kode</span> — {bankCodes.length} bank)
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                                type="text"
                                value={bankCodeQuery}
                                onChange={(e) => setBankCodeQuery(e.target.value)}
                                placeholder="Filter bank (BCA, Mandiri, BRI...)"
                                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                            />
                            <select
                                value={selectedBankCode}
                                onChange={(e) => onSelectBankCode(e.target.value)}
                                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium"
                            >
                                <option value="">-- Sama dengan Bank Toko --</option>
                                {filteredBankCodes.map((bc) => (
                                    <option key={bc.bank_code} value={bc.bank_code}>
                                        {bc.bank_code} — {bc.bank_name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                )}

                <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Nomor Approval EDC / Referensi Transfer
                    </label>
                    <input
                        type="text"
                        value={refNumber}
                        onChange={(e) => onChangeRefNumber(e.target.value)}
                        placeholder="Contoh: APPR-882910 / 4 digit akhir kartu"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono"
                    />
                </div>
            </div>
        </div>
    );
}