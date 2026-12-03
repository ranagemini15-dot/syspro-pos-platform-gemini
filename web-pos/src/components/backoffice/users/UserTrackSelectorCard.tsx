import { useMemo, useState } from 'react';
import { Briefcase, CalendarClock, ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react';
import type { UserAccountType } from '../../../lib/backoffice/usersOrgRbacApi';
import type { Customer } from '../../../types/pos';

interface UserTrackSelectorCardProps {
    userType: UserAccountType;
    employeeNik: string;
    validUntil: string;
    supervisorNik: string;
    externalNote: string;
    callerIsDeveloper: boolean;
    activeEmployees: Customer[];
    isNewUser: boolean;
    onChangeUserType: (next: UserAccountType) => void;
    onSelectEmployee: (emp: Customer) => void;
    onChangeEmployeeNik: (nik: string) => void;
    onChangeValidUntil: (dateStr: string) => void;
    onChangeSupervisorNik: (nik: string) => void;
    onChangeExternalNote: (note: string) => void;
}

export function UserTrackSelectorCard({
    userType,
    employeeNik,
    validUntil,
    supervisorNik,
    externalNote,
    callerIsDeveloper,
    activeEmployees,
    isNewUser,
    onChangeUserType,
    onSelectEmployee,
    onChangeEmployeeNik,
    onChangeValidUntil,
    onChangeSupervisorNik,
    onChangeExternalNote,
}: UserTrackSelectorCardProps) {
    const [empSearch, setEmpSearch] = useState('');

    const filteredEmployees = useMemo(() => {
        const q = empSearch.trim().toLowerCase();
        if (!q) return activeEmployees.slice(0, 60);
        return activeEmployees
            .filter(
                (c) =>
                    c.nama_customer.toLowerCase().includes(q) ||
                    c.kode_customer.toLowerCase().includes(q) ||
                    (c.remark ?? '').toLowerCase().includes(q),
            )
            .slice(0, 60);
    }, [activeEmployees, empSearch]);

    return (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                        <UserCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        Klasifikasi Akun (Dual-Track HRIS &amp; Outsource Pameran)
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pisahkan akun karyawan tetap HRIS dari tenaga outsource pameran agar auto-nonaktif &amp; hak akses tetap aman.
                    </p>
                </div>

                <div className="inline-flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[11px] font-bold">
                    <button
                        type="button"
                        onClick={() => onChangeUserType('EMPLOYEE')}
                        className={`px-3 py-1.5 rounded-lg transition inline-flex items-center gap-1 ${userType === 'EMPLOYEE'
                                ? 'bg-emerald-600 text-white shadow-sm'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                    >
                        <Briefcase className="h-3 w-3" /> Karyawan (HRIS)
                    </button>
                    <button
                        type="button"
                        onClick={() => onChangeUserType('OUTSOURCE')}
                        className={`px-3 py-1.5 rounded-lg transition inline-flex items-center gap-1 ${userType === 'OUTSOURCE'
                                ? 'bg-amber-600 text-white shadow-sm'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                    >
                        <CalendarClock className="h-3 w-3" /> Outsource / Pameran
                    </button>
                    {callerIsDeveloper && (
                        <button
                            type="button"
                            onClick={() => onChangeUserType('SYSTEM')}
                            className={`px-3 py-1.5 rounded-lg transition inline-flex items-center gap-1 ${userType === 'SYSTEM'
                                    ? 'bg-purple-600 text-white shadow-sm'
                                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                        >
                            <ShieldCheck className="h-3 w-3" /> Sistem (99)
                        </button>
                    )}
                </div>
            </div>

            {userType === 'EMPLOYEE' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            Lookup Karyawan Aktif HRIS ({activeEmployees.length} tersedia)
                        </label>
                        <input
                            value={empSearch}
                            onChange={(e) => setEmpSearch(e.target.value)}
                            placeholder="Ketik nama / NIK / divisi karyawan HRIS..."
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-1.5 text-xs"
                        />
                        <select
                            value={employeeNik}
                            onChange={(e) => {
                                const nik = e.target.value;
                                onChangeEmployeeNik(nik);
                                const found = activeEmployees.find((c) => c.kode_customer === nik);
                                if (found) onSelectEmployee(found);
                            }}
                            className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-1.5 text-xs font-medium"
                        >
                            <option value="">-- Pilih Karyawan HRIS (opsional untuk akun lama) --</option>
                            {filteredEmployees.map((emp) => (
                                <option key={emp.customer_id} value={emp.kode_customer}>
                                    {emp.nama_customer} ({emp.kode_customer})
                                    {emp.remark ? ` — ${emp.remark}` : ''}
                                </option>
                            ))}
                        </select>
                        {isNewUser && (
                            <p className="mt-1 text-[10px] text-emerald-700 dark:text-emerald-400">
                                Memilih karyawan otomatis mengisi Nama Lengkap, Telepon, NIK, dan saran Username.
                            </p>
                        )}
                    </div>

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            NIK Karyawan Tertaut (`employee_nik`)
                        </label>
                        <input
                            maxLength={45}
                            value={employeeNik}
                            onChange={(e) => onChangeEmployeeNik(e.target.value)}
                            placeholder="Contoh: 1.12.0205"
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-1.5 text-xs font-mono"
                        />
                        <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                            Saat HRIS Auto-Sync mendeteksi NIK ini resign/non-aktif, akun login ini otomatis dinonaktifkan tanpa mengganggu akun outsource.
                        </p>
                    </div>
                </div>
            )}

            {userType === 'OUTSOURCE' && (
                <div className="space-y-3 pt-1">
                    <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>
                            <b>Guardrail Outsource Pameran:</b> Tidak masuk data karyawan HRIS (tidak dapat diskon karyawan/deduksi),
                            role dibatasi non-Admin, wajib terkunci pada 1 Outlet/Pameran spesifik, dan login otomatis ditolak setelah
                            tanggal kedaluwarsa (23:59 WIB).
                        </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300">
                                Berlaku Sampai Tanggal *
                            </label>
                            <input
                                type="date"
                                required
                                value={validUntil}
                                onChange={(e) => onChangeValidUntil(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-1.5 text-xs font-semibold"
                            />
                        </div>

                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300">
                                Supervisor Penanggung Jawab (Karyawan)
                            </label>
                            <select
                                value={supervisorNik}
                                onChange={(e) => onChangeSupervisorNik(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-1.5 text-xs"
                            >
                                <option value="">-- Pilih Karyawan SPV Pameran --</option>
                                {activeEmployees.slice(0, 250).map((emp) => (
                                    <option key={emp.customer_id} value={emp.kode_customer}>
                                        {emp.nama_customer} ({emp.kode_customer})
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300">
                                Catatan Event / Agensi / KTP
                            </label>
                            <input
                                maxLength={255}
                                value={externalNote}
                                onChange={(e) => onChangeExternalNote(e.target.value)}
                                placeholder="Mis: SPG IBF 2026 - PT Mitra"
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-1.5 text-xs"
                            />
                        </div>
                    </div>
                </div>
            )}

            {userType === 'SYSTEM' && (
                <div className="rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 px-3 py-2 text-[11px] text-purple-800 dark:text-purple-300">
                    Akun <b>SYSTEM</b> hanya dikelola Developer (`role_id = 99`), tidak terpengaruh sinkronisasi HRIS maupun masa berlaku pameran.
                </div>
            )}
        </div>
    );
}
