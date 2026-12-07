import { useMemo, useState, type FormEvent } from 'react';
import { Dices, Eye, EyeOff, Layers, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
    backofficeApi,
    type BackofficeUserRow,
    type EventItem,
    type OrgHierarchyResult,
    type UserAccountType,
} from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { ROLE_ID_ADMIN, ROLE_ID_CASHIER, ROLE_ID_DEVELOPER } from '../../../lib/roleAccess';
import type { Customer, UserRole } from '../../../types/pos';
import {
    generateRandomPin,
    getPasswordStrength,
    scopeLevelBadgeClass,
    type DraftScopeRow,
} from './usersRbacHelpers';
import { UserTrackSelectorCard } from './UserTrackSelectorCard';

function defaultOutsourceExpiry(): string {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
}

interface UserFormSectionProps {
    editingUser: BackofficeUserRow | null;
    initialScopes: DraftScopeRow[];
    allUsers: BackofficeUserRow[];
    activeEmployees: Customer[];
    activeEvents: EventItem[];
    manageableRoles: UserRole[];
    orgData?: OrgHierarchyResult;
    authUserId?: number;
    callerIsDeveloper: boolean;
    onCancel: () => void;
    onSaved: (message: string) => void;
    onError: (message: string | null) => void;
}

export function UserFormSection({
    editingUser,
    initialScopes,
    allUsers,
    activeEmployees,
    activeEvents,
    manageableRoles,
    orgData,
    authUserId,
    callerIsDeveloper,
    onCancel,
    onSaved,
    onError,
}: UserFormSectionProps) {
    const editingId = editingUser?.user_id ?? 0;
    const editingHasPin = Boolean(editingUser?.has_pin);
    const defaultRoleId =
        editingUser?.role_id ??
        manageableRoles.find((r) => r.role_id !== ROLE_ID_DEVELOPER)?.role_id ??
        manageableRoles[0]?.role_id ??
        0;

    const [userType, setUserType] = useState<UserAccountType>(
        editingUser?.user_type ?? 'EMPLOYEE',
    );
    const [employeeNik, setEmployeeNik] = useState(editingUser?.employee_nik ?? '');
    const [eventId, setEventId] = useState<number>(editingUser?.event_id ?? 0);
    const [validUntil, setValidUntil] = useState(editingUser?.valid_until ?? '');
    const [supervisorNik, setSupervisorNik] = useState(editingUser?.supervisor_nik ?? '');
    const [externalNote, setExternalNote] = useState(editingUser?.external_note ?? '');
    const [userName, setUserName] = useState(editingUser?.user_name ?? '');
    const [fullName, setFullName] = useState(editingUser ? editingUser.full_name ?? editingUser.user_name : '');
    const [email, setEmail] = useState(editingUser?.email ?? '');
    const [phone, setPhone] = useState(editingUser?.phone ?? '');
    const [pinCode, setPinCode] = useState('');
    const [clearPin, setClearPin] = useState(false);
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [active, setActive] = useState(editingUser ? editingUser.active : true);
    const [primaryRoleId, setPrimaryRoleId] = useState<number>(defaultRoleId);
    const [draftScopes, setDraftScopes] = useState<DraftScopeRow[]>(initialScopes);
    const [saving, setSaving] = useState(false);

    const selectableRoles = useMemo(() => {
        if (userType !== 'OUTSOURCE') return manageableRoles;
        return manageableRoles.filter(
            (r) => r.role_id !== ROLE_ID_ADMIN && r.role_id !== ROLE_ID_DEVELOPER,
        );
    }, [manageableRoles, userType]);

    const handleChangeUserType = (next: UserAccountType) => {
        setUserType(next);
        onError(null);
        if (next === 'OUTSOURCE') {
            if (eventId === 0 && activeEvents.length > 0) {
                const firstEv = activeEvents[0];
                setEventId(firstEv.event_id);
                const endDate = (firstEv.event_end_date ?? '').slice(0, 10);
                if (endDate) setValidUntil(endDate);
                if (!externalNote.trim()) {
                    setExternalNote(`Event: ${firstEv.nama_event}`.slice(0, 255));
                }
            } else if (!validUntil) {
                setValidUntil(defaultOutsourceExpiry());
            }
            if (primaryRoleId === ROLE_ID_ADMIN || primaryRoleId === ROLE_ID_DEVELOPER || primaryRoleId === 0) {
                const cashierRole =
                    manageableRoles.find((r) => r.role_id === ROLE_ID_CASHIER)?.role_id ??
                    manageableRoles.find((r) => r.role_id !== ROLE_ID_ADMIN && r.role_id !== ROLE_ID_DEVELOPER)?.role_id ??
                    0;
                setPrimaryRoleId(cashierRole);
                setPickRoleId(cashierRole);
            }
        } else {
            setEventId(0);
        }
    };

    const handleSelectEvent = (nextEventId: number) => {
        setEventId(nextEventId);
        if (nextEventId > 0) {
            const ev = activeEvents.find((item) => item.event_id === nextEventId);
            if (ev) {
                const endDate = (ev.event_end_date ?? '').slice(0, 10);
                if (endDate) setValidUntil(endDate);
                if (!externalNote.trim() || externalNote.startsWith('Event: ')) {
                    setExternalNote(`Event: ${ev.nama_event}`.slice(0, 255));
                }
            }
        }
    };

    const handleSelectEmployee = (emp: Customer) => {
        setEmployeeNik(emp.kode_customer);
        setFullName(emp.nama_customer.slice(0, 50));
        if (emp.telepon_customer) setPhone(emp.telepon_customer.slice(0, 15));
        if (editingId === 0 && !userName.trim()) {
            const firstToken = emp.nama_customer
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '.')
                .replace(/^\.+|\.+$/g, '')
                .split('.')[0];
            if (firstToken) setUserName(firstToken.slice(0, 30));
        }
    };

    // Cascading NullMeansAll Scope Picker State (0 = SEMUA / NULL)
    const [pickTenantId, setPickTenantId] = useState<number>(orgData?.tenants[0]?.tenant_id ?? 0);
    const [pickEntityId, setPickEntityId] = useState<number>(0);
    const [pickBranchId, setPickBranchId] = useState<number>(0);
    const [pickOutletId, setPickOutletId] = useState<number>(0);
    const [pickRoleId, setPickRoleId] = useState<number>(defaultRoleId);

    const filteredEntities = useMemo(
        () => (orgData?.entities ?? []).filter((e) => e.tenant_id === pickTenantId),
        [orgData?.entities, pickTenantId],
    );
    const filteredBranches = useMemo(
        () => (orgData?.branches ?? []).filter((b) => b.entity_id === pickEntityId),
        [orgData?.branches, pickEntityId],
    );
    const filteredOutlets = useMemo(
        () => (orgData?.outlets ?? []).filter((o) => o.branch_id === pickBranchId),
        [orgData?.outlets, pickBranchId],
    );

    const usernameIssue = useMemo(() => {
        if (editingId > 0 || !userName) return '';
        if (/\s/.test(userName)) return 'Username tidak boleh mengandung spasi.';
        if (allUsers.some((u) => u.user_name.toLowerCase() === userName.trim().toLowerCase())) {
            return `Username "${userName.trim()}" sudah dipakai user lain.`;
        }
        return '';
    }, [editingId, userName, allUsers]);

    const pwStrength = useMemo(() => getPasswordStrength(password), [password]);

    const derivedScopeLevel = useMemo(() => {
        if (draftScopes.length === 0) return 'OUTLET';
        const s0 = draftScopes[0];
        if (!s0.entity_id) return 'TENANT';
        if (!s0.branch_id) return 'ENTITY';
        if (!s0.outlet_id) return 'BRANCH';
        return 'OUTLET';
    }, [draftScopes]);

    const isEditingProtectedActive =
        editingId > 0 && (userName.toLowerCase() === 'admin' || authUserId === editingId);

    const handleAddScope = (useTenantWideDefault = false) => {
        const tenantId = useTenantWideDefault ? orgData?.tenants[0]?.tenant_id ?? pickTenantId : pickTenantId;
        const roleId = useTenantWideDefault ? primaryRoleId || pickRoleId : pickRoleId || primaryRoleId;
        if (!tenantId) {
            onError('Pilih Tenant (Holding) terlebih dahulu.');
            return;
        }
        if (!roleId) {
            onError('Pilih Role / Jabatan terlebih dahulu.');
            return;
        }

        const tenant = orgData?.tenants.find((t) => t.tenant_id === tenantId);
        const entity =
            !useTenantWideDefault && pickEntityId > 0
                ? filteredEntities.find((e) => e.entity_id === pickEntityId)
                : null;
        const branch =
            !useTenantWideDefault && pickEntityId > 0 && pickBranchId > 0
                ? filteredBranches.find((b) => b.branch_id === pickBranchId)
                : null;
        const outlet =
            !useTenantWideDefault && pickEntityId > 0 && pickBranchId > 0 && pickOutletId > 0
                ? filteredOutlets.find((o) => o.outlet_id === pickOutletId)
                : null;
        const role = manageableRoles.find((r) => r.role_id === roleId);

        const nextRow: DraftScopeRow = {
            tenant_id: tenantId,
            tenant_name: tenant?.tenant_name ?? `#${tenantId}`,
            entity_id: entity ? entity.entity_id : null,
            entity_name: entity ? entity.entity_name : '- SEMUA ENTITY -',
            branch_id: branch ? branch.branch_id : null,
            branch_name: branch ? branch.branch_name : '- SEMUA BRANCH -',
            outlet_id: outlet ? outlet.outlet_id : null,
            outlet_name: outlet ? outlet.outlet_name : '- SEMUA OUTLET -',
            role_id: roleId,
            role_name: role?.role_name ?? `#${roleId}`,
        };

        const isDup = draftScopes.some(
            (r) =>
                r.tenant_id === nextRow.tenant_id &&
                r.entity_id === nextRow.entity_id &&
                r.branch_id === nextRow.branch_id &&
                r.outlet_id === nextRow.outlet_id &&
                r.role_id === nextRow.role_id,
        );
        if (isDup) {
            onError('Scope wilayah dan jabatan tersebut sudah ada di daftar.');
            return;
        }

        onError(null);
        setDraftScopes((prev) => [...prev, nextRow]);
        if (!primaryRoleId) setPrimaryRoleId(roleId);
    };

    const handleSave = async (e: FormEvent) => {
        e.preventDefault();
        onError(null);

        if (usernameIssue) {
            onError(usernameIssue);
            return;
        }
        if (editingId === 0 && !password) {
            onError('Password wajib diisi untuk user baru.');
            return;
        }
        if (password && password.length < 4) {
            onError('Password minimal 4 karakter.');
            return;
        }
        if (password && password !== confirmPassword) {
            onError('Konfirmasi password tidak sama.');
            return;
        }
        if (!clearPin && pinCode && pinCode.length !== 6) {
            onError('PIN harus tepat 6 angka (atau kosongkan).');
            return;
        }

        if (userType === 'OUTSOURCE') {
            if (eventId === 0 && !validUntil) {
                onError('Akun Outsource / Pameran wajib memilih Event aktif atau mengisi tanggal kedaluwarsa.');
                return;
            }
            if (draftScopes.some((s) => !s.outlet_id)) {
                onError('Akun Outsource / Pameran wajib dikunci pada Outlet/Pameran spesifik (tidak boleh NullMeansAll).');
                return;
            }
        }

        setSaving(true);
        try {
            const effectiveRoleId = draftScopes[0]?.role_id || primaryRoleId || pickRoleId || null;
            await backofficeApi.upsertUser({
                user_id: editingId,
                user_name: userName.trim(),
                full_name: fullName.trim(),
                email: email.trim(),
                phone: phone.trim(),
                user_type: userType,
                employee_nik: userType === 'EMPLOYEE' ? employeeNik.trim() : '',
                event_id: userType === 'OUTSOURCE' && eventId > 0 ? eventId : null,
                valid_until: userType === 'OUTSOURCE' ? validUntil : '',
                supervisor_nik: userType === 'OUTSOURCE' ? supervisorNik.trim() : '',
                external_note: externalNote.trim(),
                password: password || undefined,
                pin_code: clearPin ? '' : pinCode.trim(),
                clear_pin: clearPin,
                role_id: effectiveRoleId,
                active,
                replace_scopes: true,
                scopes: draftScopes.map((s) => ({
                    tenant_id: s.tenant_id,
                    entity_id: s.entity_id,
                    branch_id: s.branch_id,
                    outlet_id: s.outlet_id,
                    role_id: s.role_id,
                })),
            });
            onSaved(`Data user "${userName.trim()}" (${userType}) dan ${draftScopes.length} scope hierarki berhasil disimpan.`);
        } catch (err) {
            onError(err instanceof APIError ? err.message : 'Gagal menyimpan user.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={handleSave} className="space-y-5">
            {/* Section 1: User Identity, Primary Role & Security */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-sm text-slate-900 dark:text-white">
                        {editingId > 0 ? `Edit User #${editingId} (${userName})` : 'Data Pengguna Baru'}
                    </h2>
                    <span
                        className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold ${scopeLevelBadgeClass(
                            derivedScopeLevel,
                        )}`}
                    >
                        Level Akses: {derivedScopeLevel}
                    </span>
                </div>

                <UserTrackSelectorCard
                    userType={userType}
                    employeeNik={employeeNik}
                    eventId={eventId}
                    validUntil={validUntil}
                    supervisorNik={supervisorNik}
                    externalNote={externalNote}
                    callerIsDeveloper={callerIsDeveloper}
                    activeEmployees={activeEmployees}
                    activeEvents={activeEvents}
                    isNewUser={editingId === 0}
                    onChangeUserType={handleChangeUserType}
                    onSelectEmployee={handleSelectEmployee}
                    onChangeEmployeeNik={setEmployeeNik}
                    onSelectEvent={handleSelectEvent}
                    onChangeValidUntil={setValidUntil}
                    onChangeSupervisorNik={setSupervisorNik}
                    onChangeExternalNote={setExternalNote}
                />

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Username *</label>
                        <input
                            required
                            disabled={editingId > 0}
                            maxLength={30}
                            value={userName}
                            onChange={(e) => setUserName(e.target.value.replace(/\s+/g, ''))}
                            placeholder={userType === 'OUTSOURCE' ? 'ext.ibf26.budi' : 'gudang01 / kasir01'}
                            className={`mt-1 w-full rounded-xl border px-3 py-2 bg-white dark:bg-slate-800 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800/60 ${usernameIssue ? 'border-rose-400 focus:ring-rose-500' : 'border-slate-300 dark:border-slate-700'
                                }`}
                        />
                        {usernameIssue && (
                            <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">{usernameIssue}</p>
                        )}
                    </div>

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Lengkap *</label>
                        <input
                            required
                            maxLength={50}
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Nama Lengkap Pengguna"
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                        />
                    </div>

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Role Utama *</label>
                        <select
                            required
                            value={primaryRoleId}
                            onChange={(e) => {
                                const nextRole = Number(e.target.value);
                                setPrimaryRoleId(nextRole);
                                setPickRoleId(nextRole);
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                        >
                            <option value={0}>-- Pilih Role Utama --</option>
                            {selectableRoles.map((r) => (
                                <option key={r.role_id} value={r.role_id}>
                                    {r.role_name} (#{r.role_id})
                                </option>
                            ))}
                        </select>
                        <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                            Otomatis diselaraskan dengan jabatan pada Scope pertama.
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Email</label>
                        <input
                            type="email"
                            maxLength={50}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="user@toko.id"
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                        />
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Telepon</label>
                        <input
                            maxLength={15}
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="0812..."
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                        />
                    </div>
                    <div>
                        <div className="flex items-center justify-between">
                            <label className="font-semibold text-slate-600 dark:text-slate-300">
                                PIN Login Cepat (6 Angka)
                            </label>
                            <button
                                type="button"
                                disabled={clearPin}
                                onClick={() => {
                                    setClearPin(false);
                                    setPinCode(generateRandomPin());
                                }}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-40"
                            >
                                <Dices className="h-3 w-3" /> Acak PIN
                            </button>
                        </div>
                        <input
                            maxLength={6}
                            disabled={clearPin}
                            inputMode="numeric"
                            value={pinCode}
                            onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder={editingHasPin ? '•••••• (kosong = pertahankan PIN lama)' : '123456 (opsional)'}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800/50 px-3 py-2 font-mono tracking-widest"
                        />
                        {editingId > 0 && editingHasPin && (
                            <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={clearPin}
                                    onChange={(e) => {
                                        setClearPin(e.target.checked);
                                        if (e.target.checked) setPinCode('');
                                    }}
                                    className="rounded border-rose-300 text-rose-600"
                                />
                                Hapus PIN tersimpan saat ini
                            </label>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            Password {editingId === 0 ? '*' : '(kosongkan jika tidak ubah)'}
                        </label>
                        <div className="relative mt-1">
                            <input
                                required={editingId === 0}
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Minimal 4 karakter"
                                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 pr-9"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                        {password && (
                            <div className="mt-1.5 flex items-center gap-2">
                                <div className="flex-1 grid grid-cols-4 gap-1 h-1.5">
                                    {[1, 2, 3, 4].map((step) => (
                                        <div
                                            key={step}
                                            className={`rounded-full ${step <= pwStrength.score ? pwStrength.color : 'bg-slate-200 dark:bg-slate-700'
                                                }`}
                                        />
                                    ))}
                                </div>
                                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                    {pwStrength.label}
                                </span>
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Konfirmasi Password</label>
                        <input
                            type={showPassword ? 'text' : 'password'}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Ulangi password"
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                        />
                        {confirmPassword && password !== confirmPassword && (
                            <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                                Konfirmasi password belum cocok.
                            </p>
                        )}
                    </div>
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={active}
                            disabled={isEditingProtectedActive}
                            onChange={(e) => setActive(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600 disabled:opacity-50"
                        />
                        Status User Aktif
                        {isEditingProtectedActive && (
                            <span className="text-[10px] font-normal text-slate-400">
                                (akun admin / akun sendiri tidak boleh dinonaktifkan)
                            </span>
                        )}
                    </label>
                </div>
            </div>

            {/* Section 2: Cascading NullMeansAll Scope Builder (frmMasterUser.vb Region 3) */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                            <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                            Akses Hierarki Wilayah Kerja (`t_user_scope` — NullMeansAll)
                        </h2>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Biarkan &quot;- SEMUA ... -&quot; (NULL) untuk memberi akses penuh ke seluruh cabang/outlet di bawah level tersebut.
                        </p>
                    </div>
                    {userType !== 'OUTSOURCE' && draftScopes.length === 0 && (orgData?.tenants?.length ?? 0) > 0 && (primaryRoleId > 0 || pickRoleId > 0) && (
                        <button
                            type="button"
                            onClick={() => handleAddScope(true)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold inline-flex items-center gap-1.5"
                        >
                            <Sparkles className="h-3.5 w-3.5" />
                            Auto-Tambah Scope Global Tenant
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">1. Tenant (Holding)</label>
                        <select
                            value={pickTenantId}
                            onChange={(e) => {
                                setPickTenantId(Number(e.target.value));
                                setPickEntityId(0);
                                setPickBranchId(0);
                                setPickOutletId(0);
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-2"
                        >
                            <option value={0}>-- Pilih Tenant --</option>
                            {(orgData?.tenants ?? []).map((t) => (
                                <option key={t.tenant_id} value={t.tenant_id}>
                                    {t.tenant_name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">2. Entity (Anak)</label>
                        <select
                            disabled={!pickTenantId}
                            value={pickEntityId}
                            onChange={(e) => {
                                setPickEntityId(Number(e.target.value));
                                setPickBranchId(0);
                                setPickOutletId(0);
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 px-2.5 py-2"
                        >
                            <option value={0}>- SEMUA ENTITY -</option>
                            {filteredEntities.map((ent) => (
                                <option key={ent.entity_id} value={ent.entity_id}>
                                    {ent.entity_name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">3. Branch (Cucu)</label>
                        <select
                            disabled={pickEntityId === 0}
                            value={pickBranchId}
                            onChange={(e) => {
                                setPickBranchId(Number(e.target.value));
                                setPickOutletId(0);
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 px-2.5 py-2"
                        >
                            <option value={0}>- SEMUA BRANCH -</option>
                            {filteredBranches.map((br) => (
                                <option key={br.branch_id} value={br.branch_id}>
                                    {br.branch_name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">4. Outlet (Cicit)</label>
                        <select
                            disabled={pickBranchId === 0}
                            value={pickOutletId}
                            onChange={(e) => setPickOutletId(Number(e.target.value))}
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 px-2.5 py-2"
                        >
                            <option value={0}>- SEMUA OUTLET -</option>
                            {filteredOutlets.map((o) => (
                                <option key={o.outlet_id} value={o.outlet_id}>
                                    {o.outlet_name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">5. Role / Jabatan</label>
                        <select
                            value={pickRoleId}
                            onChange={(e) => setPickRoleId(Number(e.target.value))}
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-2"
                        >
                            <option value={0}>-- Pilih Role --</option>
                            {manageableRoles.map((r) => (
                                <option key={r.role_id} value={r.role_id}>
                                    {r.role_name} (#{r.role_id})
                                </option>
                            ))}
                        </select>
                    </div>

                    <button
                        type="button"
                        onClick={() => handleAddScope(false)}
                        className="rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white py-2 px-3 font-bold flex items-center justify-center gap-1"
                    >
                        <Plus className="h-3.5 w-3.5" /> Tambah Scope
                    </button>
                </div>

                {/* Draft Scopes Table */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                            <tr>
                                <th className="py-2 pl-4 text-left">Tenant (Holding)</th>
                                <th className="py-2 text-left">Entity (Anak)</th>
                                <th className="py-2 text-left">Branch (Cucu)</th>
                                <th className="py-2 text-left">Outlet (Cicit)</th>
                                <th className="py-2 text-left">Jabatan</th>
                                <th className="py-2 pr-4 text-right">Hapus</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {draftScopes.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="py-5 text-center text-slate-400 dark:text-slate-500">
                                        Belum ada scope ditambahkan. Pilih Tenant &amp; Role lalu klik &quot;Tambah Scope&quot; atau
                                        &quot;Auto-Tambah Scope Global Tenant&quot;.
                                    </td>
                                </tr>
                            ) : (
                                draftScopes.map((sc, idx) => (
                                    <tr key={`${sc.tenant_id}-${sc.entity_id}-${sc.branch_id}-${sc.outlet_id}-${sc.role_id}-${idx}`}>
                                        <td className="py-2 pl-4 font-semibold text-slate-900 dark:text-white">{sc.tenant_name}</td>
                                        <td className="py-2 text-slate-700 dark:text-slate-300">{sc.entity_name}</td>
                                        <td className="py-2 text-slate-700 dark:text-slate-300">{sc.branch_name}</td>
                                        <td className="py-2 text-slate-700 dark:text-slate-300">{sc.outlet_name}</td>
                                        <td className="py-2 font-semibold text-indigo-700 dark:text-indigo-400">{sc.role_name}</td>
                                        <td className="py-2 pr-4 text-right">
                                            <button
                                                type="button"
                                                onClick={() => setDraftScopes((prev) => prev.filter((_, i) => i !== idx))}
                                                className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="flex justify-end gap-2.5 pt-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                        Batal
                    </button>
                    <button
                        type="submit"
                        disabled={saving || Boolean(usernameIssue)}
                        className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                    >
                        {saving ? 'Menyimpan Atomik...' : 'Simpan User & Scope'}
                    </button>
                </div>
            </div>
        </form>
    );
}
