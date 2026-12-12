import { AppDateInput } from '../../ui/AppDateInput';
import { useMemo, useState } from 'react';
import { Briefcase, Calendar, CalendarClock, Lock, ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react';
import type { EventItem } from '../../../lib/backoffice/promoEventApi';
import type { UserAccountType } from '../../../lib/backoffice/usersOrgRbacApi';
import type { Customer } from '../../../types/pos';

interface UserTrackSelectorCardProps {
    userType: UserAccountType;
    employeeNik: string;
    eventId: number;
    validUntil: string;
    supervisorNik: string;
    externalNote: string;
    callerIsDeveloper: boolean;
    activeEmployees: Customer[];
    activeEvents: EventItem[];
    isNewUser: boolean;
    onChangeUserType: (next: UserAccountType) => void;
    onSelectEmployee: (emp: Customer) => void;
    onChangeEmployeeNik: (nik: string) => void;
    onSelectEvent: (eventId: number) => void;
    onChangeValidUntil: (dateStr: string) => void;
    onChangeSupervisorNik: (nik: string) => void;
    onChangeExternalNote: (note: string) => void;
}

function fmtShortIDDate(iso?: string | null): string {
    const clean = (iso ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean || '-';
    const [y, m, d] = clean.split('-');
    return `${d}/${m}/${y}`;
}

export function UserTrackSelectorCard({
    userType,
    employeeNik,
    eventId,
    validUntil,
    supervisorNik,
    externalNote,
    callerIsDeveloper,
    activeEmployees,
    activeEvents,
    isNewUser,
    onChangeUserType,
    onSelectEmployee,
    onChangeEmployeeNik,
    onSelectEvent,
    onChangeValidUntil,
    onChangeSupervisorNik,
    onChangeExternalNote,
}: UserTrackSelectorCardProps) {
    const [empSearch, setEmpSearch] = useState('');
    const [spvSearch, setSpvSearch] = useState('');
    const [eventSearch, setEventSearch] = useState('');

    const todayWIB = useMemo(
        () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()),
        [],
    );

    const selectedEvent = useMemo(
        () => activeEvents.find((ev) => ev.event_id === eventId) ?? null,
        [activeEvents, eventId],
    );

    const filteredEvents = useMemo(() => {
        const q = eventSearch.trim().toLowerCase();
        if (!q) return activeEvents;
        return activeEvents.filter(
            (ev) =>
                ev.event_id === eventId ||
                ev.nama_event.toLowerCase().includes(q) ||
                (ev.kode_event ?? '').toLowerCase().includes(q) ||
                (ev.event_start_date ?? '').includes(q) ||
                (ev.event_end_date ?? '').includes(q),
        );
    }, [activeEvents, eventSearch, eventId]);

    const filteredEmployees = useMemo(() => {
        const q = empSearch.trim().toLowerCase();
        if (!q) return activeEmployees;
        return activeEmployees.filter(
            (c) =>
                c.nama_customer.toLowerCase().includes(q) ||
                c.kode_customer.toLowerCase().includes(q) ||
                (c.remark ?? '').toLowerCase().includes(q) ||
                (employeeNik !== '' && c.kode_customer === employeeNik),
        );
    }, [activeEmployees, empSearch, employeeNik]);

    const filteredSupervisors = useMemo(() => {
        const q = spvSearch.trim().toLowerCase();
        if (!q) return activeEmployees;
        return activeEmployees.filter(
            (c) =>
                c.nama_customer.toLowerCase().includes(q) ||
                c.kode_customer.toLowerCase().includes(q) ||
                (c.remark ?? '').toLowerCase().includes(q) ||
                (supervisorNik !== '' && c.kode_customer === supervisorNik),
        );
    }, [activeEmployees, spvSearch, supervisorNik]);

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
                            Lookup Karyawan Aktif ({filteredEmployees.length} / {activeEmployees.length} tersedia)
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
                        <p className="mt-1.5 text-[10px] text-emerald-700 dark:text-emerald-400 leading-relaxed">
                            <b>Proteksi Otomatis HRIS:</b> Jika karyawan ini berubah status menjadi <b>Umum / Non-Aktif</b> di HRIS Auto-Sync atau Master Pelanggan, akun login otomatis dinonaktifkan &amp; sesi kasir langsung diputus secara real-time.
                        </p>
                    </div>
                </div>
            )}

            {userType === 'OUTSOURCE' && (
                <div className="space-y-3 pt-1">
                    <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>
                            <b>Guardrail Outsource / Pameran:</b> Masa aktif akun mengikuti <b>Tanggal Mulai s/d Berakhir Event</b> yang dipilih. Akses kasir/aplikasi hanya dibuka selama periode event berlangsung dan <b>otomatis nonaktif + sesi diputus</b> saat event selesai atau ditutup.
                        </span>
                    </div>

                    {/* Event Aktif Picker (Auto-sync Start & End Date) */}
                    <div className="rounded-xl border border-amber-300/80 dark:border-amber-800 bg-white dark:bg-slate-900/80 p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="font-bold text-slate-800 dark:text-amber-200 flex items-center gap-1.5 text-xs">
                                <Calendar className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                                Event / Pameran yang Diikuti ({filteredEvents.length} event aktif)
                            </label>
                            {selectedEvent && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">
                                    <Lock className="h-2.5 w-2.5" />
                                    Masa Aktif Terkunci Ikut Event
                                </span>
                            )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                            <input
                                value={eventSearch}
                                onChange={(e) => setEventSearch(e.target.value)}
                                placeholder="Cari nama / kode event aktif..."
                                className="md:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-white px-2.5 py-1.5 text-xs"
                            />
                            <select
                                value={eventId}
                                onChange={(e) => onSelectEvent(Number(e.target.value))}
                                className="md:col-span-8 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 dark:text-white px-2.5 py-1.5 text-xs font-semibold"
                            >
                                <option value={0}>-- Pilih Event / Pameran Aktif (atau kosongkan untuk tanggal manual) --</option>
                                {filteredEvents.map((ev) => {
                                    const sDate = (ev.event_start_date ?? '').slice(0, 10);
                                    const eDate = (ev.event_end_date ?? '').slice(0, 10);
                                    const isOngoing = sDate <= todayWIB && eDate >= todayWIB;
                                    const tag = isOngoing ? '[BERJALAN]' : sDate > todayWIB ? '[AKAN DATANG]' : '[SELESAI]';
                                    return (
                                        <option key={ev.event_id} value={ev.event_id}>
                                            {tag} {ev.nama_event} ({ev.kode_event}) • {fmtShortIDDate(sDate)} s/d {fmtShortIDDate(eDate)}
                                        </option>
                                    );
                                })}
                            </select>
                        </div>

                        {selectedEvent && (
                            <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <div className="space-y-0.5">
                                    <div className="font-bold text-emerald-900 dark:text-emerald-200">
                                        {selectedEvent.nama_event}{' '}
                                        <span className="font-mono text-[10px] opacity-80">({selectedEvent.kode_event})</span>
                                    </div>
                                    <div className="text-emerald-800 dark:text-emerald-300">
                                        Periode Akses Kasir/Aplikasi:{' '}
                                        <strong>{fmtShortIDDate(selectedEvent.event_start_date)}</strong> s/d{' '}
                                        <strong>{fmtShortIDDate(selectedEvent.event_end_date)}</strong>
                                        {selectedEvent.is_all_day === false && selectedEvent.event_end_time
                                            ? ` (tutup pukul ${selectedEvent.event_end_time.slice(0, 5)} WIB)`
                                            : ' (s/d 23:59 WIB)'}
                                    </div>
                                </div>
                                <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                                    Auto-Nonaktif saat event berakhir/ditutup
                                </span>
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                                <span>Berlaku Sampai Tanggal *</span>
                                {selectedEvent && (
                                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                        Otomatis dari Event
                                    </span>
                                )}
                            </label>
                            <AppDateInput
                                required
                                readOnly={Boolean(selectedEvent)}
                                value={validUntil}
                                onChange={(val) => {
                                    if (!selectedEvent) onChangeValidUntil(val);
                                }}
                                className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                                    selectedEvent
                                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 cursor-not-allowed'
                                        : 'border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 dark:text-white'
                                }`}
                            />
                            {selectedEvent && (
                                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                                    Mulai akses: <b>{fmtShortIDDate(selectedEvent.event_start_date)}</b> • Berakhir:{' '}
                                    <b>{fmtShortIDDate(selectedEvent.event_end_date)}</b>.
                                </p>
                            )}
                        </div>

                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300">
                                Supervisor Penanggung Jawab (Karyawan)
                            </label>
                                                        <input
                                value={spvSearch}
                                onChange={(e) => setSpvSearch(e.target.value)}
                                placeholder="Cari nama / NIK SPV..."
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-1 text-xs"
                            />
                            <select
                                value={supervisorNik}
                                onChange={(e) => onChangeSupervisorNik(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-1.5 text-xs"
                            >
                                <option value="">-- Pilih Karyawan SPV ({filteredSupervisors.length} aktif) --</option>
                                {filteredSupervisors.map((emp) => (
                                    <option key={emp.customer_id} value={emp.kode_customer}>
                                        {emp.nama_customer} ({emp.kode_customer}){emp.remark ? ` — ${emp.remark}` : ''}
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
