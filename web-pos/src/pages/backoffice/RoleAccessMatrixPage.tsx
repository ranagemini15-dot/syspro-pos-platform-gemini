import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, RefreshCw, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { backofficeApi, type BackofficeMenuItem } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import {
  ROLE_ID_ADMIN,
  ROLE_ID_CASHIER,
  ROLE_ID_DEVELOPER,
  ROLE_ID_SUPPLIER,
  isDeveloperRole,
  resolveRoleAccessMode,
  resolveSessionRoleId,
} from '../../lib/roleAccess';
import { extractFormKey } from '../../lib/menuRegistry';
import { useAuthStore } from '../../store/authStore';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { ExportButtons } from '../../components/common/ExportButtons';
import type { RoleAccessMode, RoleDefaultLanding, UserRole } from '../../types/pos';
import {
  ROLE_MENU_PRESET_FORMS,
  ROLE_TEMPLATES,
  buildMatrixExportConfig,
  emptyRoleForm,
  getMenuRoleRestriction,
  type PermState,
  type RoleFormState,
} from '../../components/backoffice/rbac/roleAccessHelpers';
import { RolePortalModeCard } from '../../components/backoffice/rbac/RolePortalModeCard';
import { RoleMenuTreeMatrix } from '../../components/backoffice/rbac/RoleMenuTreeMatrix';
import { RoleEditorModal } from '../../components/backoffice/rbac/RoleEditorModal';

export function RoleAccessMatrixPage() {
  const queryClient = useQueryClient();
  const { user, role, scopes } = useAuthStore();
  const callerRoleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const callerIsDev = isDeveloperRole(callerRoleId);

  const [selectedRoleId, setSelectedRoleId] = useState<number>(0);
  const [portalMode, setPortalMode] = useState<RoleAccessMode>('BOTH');
  const [defaultLanding, setDefaultLanding] = useState<RoleDefaultLanding>('POS');
  const [perms, setPerms] = useState<Record<number, PermState>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleForm, setRoleForm] = useState<RoleFormState>(emptyRoleForm);
  const [roleSaving, setRoleSaving] = useState(false);

  const { data: rolesData, refetch: refetchRoles } = useQuery({
    queryKey: ['bo-roles'],
    queryFn: backofficeApi.listRoles,
  });

  const manageableRoles = useMemo(
    () => (rolesData?.items ?? []).filter((r) => callerIsDev || r.role_id !== ROLE_ID_DEVELOPER),
    [rolesData?.items, callerIsDev],
  );

  const activeRole: UserRole | undefined = useMemo(
    () => manageableRoles.find((r) => r.role_id === selectedRoleId),
    [manageableRoles, selectedRoleId],
  );

  const isCoreRole =
    selectedRoleId === ROLE_ID_ADMIN ||
    selectedRoleId === ROLE_ID_CASHIER ||
    selectedRoleId === ROLE_ID_SUPPLIER ||
    selectedRoleId === ROLE_ID_DEVELOPER;

  const isAdminOrDevTarget =
    selectedRoleId === ROLE_ID_ADMIN || selectedRoleId === ROLE_ID_DEVELOPER;

  useEffect(() => {
    if (selectedRoleId === 0 && manageableRoles.length > 0) {
      setSelectedRoleId(manageableRoles[0].role_id);
    } else if (
      selectedRoleId > 0 &&
      manageableRoles.length > 0 &&
      !manageableRoles.some((r) => r.role_id === selectedRoleId)
    ) {
      setSelectedRoleId(manageableRoles[0].role_id);
    }
  }, [manageableRoles, selectedRoleId]);

  useEffect(() => {
    if (!activeRole) return;
    const resolvedMode = resolveRoleAccessMode(activeRole.role_id, activeRole, 1);
    setPortalMode(resolvedMode);
    if (resolvedMode === 'BACKOFFICE_ONLY') {
      setDefaultLanding('BACKOFFICE');
    } else if (resolvedMode === 'CASHIER_ONLY') {
      setDefaultLanding('POS');
    } else {
      setDefaultLanding(activeRole.default_landing === 'BACKOFFICE' ? 'BACKOFFICE' : 'POS');
    }
  }, [activeRole]);

  const {
    data: matrixData,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['bo-role-menu-matrix', selectedRoleId],
    queryFn: () => backofficeApi.getRoleMenuAccess(selectedRoleId),
    enabled: selectedRoleId > 0,
  });

  const menus = matrixData?.items ?? [];

  useEffect(() => {
    const next: Record<number, PermState> = {};
    for (const m of menus) {
      const restricted = getMenuRoleRestriction(m, selectedRoleId) !== null;
      next[m.menu_id] = restricted
        ? { can_view: false, can_add: false, can_edit: false, can_delete: false }
        : {
          can_view: m.can_view,
          can_add: m.can_add,
          can_edit: m.can_edit,
          can_delete: m.can_delete,
        };
    }
    setPerms(next);
    setIsDirty(false);
  }, [menus, selectedRoleId]);

  const orderedTree = useMemo(() => {
    const byParent = new Map<number | null, BackofficeMenuItem[]>();
    for (const m of menus) {
      const key = m.parent_id ?? null;
      const arr = byParent.get(key) ?? [];
      arr.push(m);
      byParent.set(key, arr);
    }
    const result: Array<{ item: BackofficeMenuItem; depth: number }> = [];
    const walk = (parentId: number | null, depth: number) => {
      const list = byParent.get(parentId) ?? [];
      for (const item of list) {
        result.push({ item, depth });
        walk(item.menu_id, depth + 1);
      }
    };
    walk(null, 0);
    return result;
  }, [menus]);

  const menuById = useMemo(() => {
    const map = new Map<number, BackofficeMenuItem>();
    for (const m of menus) map.set(m.menu_id, m);
    return map;
  }, [menus]);

  const parentMap = useMemo(() => {
    const map = new Map<number, number | null>();
    for (const m of menus) map.set(m.menu_id, m.parent_id ?? null);
    return map;
  }, [menus]);

  const childrenMap = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const m of menus) {
      if (m.parent_id) {
        const list = map.get(m.parent_id) ?? [];
        list.push(m.menu_id);
        map.set(m.parent_id, list);
      }
    }
    return map;
  }, [menus]);

  const enableAncestorsView = (draft: Record<number, PermState>, menuId: number) => {
    let p = parentMap.get(menuId) ?? null;
    while (p) {
      const cur = draft[p] ?? { can_view: false, can_add: false, can_edit: false, can_delete: false };
      draft[p] = { ...cur, can_view: true };
      p = parentMap.get(p) ?? null;
    }
  };

  const applyRecursive = (draft: Record<number, PermState>, menuId: number, checked: boolean) => {
    const item = menuById.get(menuId);
    if (item && getMenuRoleRestriction(item, selectedRoleId) !== null) {
      draft[menuId] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
    } else {
      draft[menuId] = {
        can_view: checked,
        can_add: checked,
        can_edit: checked,
        can_delete: checked,
      };
    }
    for (const childId of childrenMap.get(menuId) ?? []) {
      applyRecursive(draft, childId, checked);
    }
  };

  const toggleRowAll = (menuId: number, checked: boolean) => {
    setIsDirty(true);
    setPerms((prev) => {
      const next = { ...prev };
      applyRecursive(next, menuId, checked);
      if (checked) enableAncestorsView(next, menuId);
      return next;
    });
  };

  const toggleCell = (menuId: number, field: keyof PermState, val: boolean) => {
    const item = menuById.get(menuId);
    if (item && getMenuRoleRestriction(item, selectedRoleId) !== null) return;

    setIsDirty(true);
    setPerms((prev) => {
      const next = { ...prev };
      const cur = next[menuId] ?? { can_view: false, can_add: false, can_edit: false, can_delete: false };
      if (field === 'can_view' && !val) {
        next[menuId] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
      } else if (field !== 'can_view' && val) {
        next[menuId] = { ...cur, [field]: true, can_view: true };
        enableAncestorsView(next, menuId);
      } else {
        next[menuId] = { ...cur, [field]: val };
        if (field === 'can_view' && val) enableAncestorsView(next, menuId);
      }
      return next;
    });
  };

  const applyBulkPreset = (mode: 'view' | 'all' | 'none') => {
    setIsDirty(true);
    const next: Record<number, PermState> = {};
    for (const m of menus) {
      if (getMenuRoleRestriction(m, selectedRoleId) !== null) {
        next[m.menu_id] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
        continue;
      }
      next[m.menu_id] = {
        can_view: mode !== 'none',
        can_add: mode === 'all',
        can_edit: mode === 'all',
        can_delete: mode === 'all',
      };
    }
    setPerms(next);
  };

  const applyRolePresetToMatrix = (presetKey: string) => {
    const spec = ROLE_MENU_PRESET_FORMS[presetKey];
    if (!spec) return;
    const allowSet = new Set(spec.forms.map((f) => f.toLowerCase()));
    const next: Record<number, PermState> = {};
    for (const m of menus) {
      if (getMenuRoleRestriction(m, selectedRoleId) !== null) {
        next[m.menu_id] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
        continue;
      }
      const fk = extractFormKey(m.menu_url, m.form_name).toLowerCase();
      if (fk && allowSet.has(fk)) {
        const isReadOnlyReport = fk.startsWith('frmreport') || fk === 'frmdashboard' || fk === 'frmhistorystok';
        next[m.menu_id] = {
          can_view: true,
          can_add: !isReadOnlyReport,
          can_edit: !isReadOnlyReport,
          can_delete: false,
        };
      } else {
        next[m.menu_id] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
      }
    }
    for (const m of menus) {
      if (next[m.menu_id]?.can_view) {
        enableAncestorsView(next, m.menu_id);
      }
    }
    setPerms(next);
    setIsDirty(true);
    setFeedback({
      type: 'ok',
      text: `Preset "${spec.label}" diterapkan ke draft matriks. Klik Simpan Matrix (Ctrl+S) untuk menyimpan.`,
    });
  };

  const handleSelectPortalMode = (nextMode: RoleAccessMode) => {
    if (isAdminOrDevTarget && nextMode === 'CASHIER_ONLY') return;
    if (selectedRoleId === ROLE_ID_CASHIER && nextMode === 'BACKOFFICE_ONLY') return;
    setPortalMode(nextMode);
    if (nextMode === 'BACKOFFICE_ONLY') setDefaultLanding('BACKOFFICE');
    if (nextMode === 'CASHIER_ONLY') setDefaultLanding('POS');
    if (selectedRoleId === ROLE_ID_CASHIER && nextMode === 'BOTH') setDefaultLanding('POS');
    setIsDirty(true);
  };

  const handleCopyFromRole = async (sourceRoleId: number) => {
    if (!sourceRoleId || sourceRoleId === selectedRoleId) return;
    try {
      const src = await backofficeApi.getRoleMenuAccess(sourceRoleId);
      const next: Record<number, PermState> = {};
      for (const m of src.items ?? []) {
        if (getMenuRoleRestriction(m, selectedRoleId) !== null) {
          next[m.menu_id] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
          continue;
        }
        next[m.menu_id] = {
          can_view: m.can_view,
          can_add: m.can_add,
          can_edit: m.can_edit,
          can_delete: m.can_delete,
        };
      }
      setPerms(next);
      setIsDirty(true);
      setFeedback({
        type: 'ok',
        text: 'Hak akses berhasil disalin ke draft. Klik Simpan Matrix (Ctrl+S) untuk menerapkan.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyalin hak akses role.' });
    }
  };

  const openCreateRoleModal = () => {
    setFeedback(null);
    const spvTpl = ROLE_TEMPLATES[0];
    setRoleForm({
      ...emptyRoleForm(),
      role_name: spvTpl.role_name,
      description: spvTpl.description,
      access_mode: spvTpl.access_mode,
      default_landing: spvTpl.default_landing,
      menu_preset: spvTpl.menu_preset,
      ...spvTpl.flags,
    });
    setRoleModalOpen(true);
  };

  const openEditRoleModal = () => {
    if (!activeRole) return;
    setFeedback(null);
    const resolvedMode = resolveRoleAccessMode(activeRole.role_id, activeRole, 1);
    setRoleForm({
      role_id: activeRole.role_id,
      role_name: activeRole.role_name,
      description: activeRole.description ?? '',
      access_mode: resolvedMode,
      default_landing:
        resolvedMode === 'BACKOFFICE_ONLY'
          ? 'BACKOFFICE'
          : resolvedMode === 'CASHIER_ONLY'
            ? 'POS'
            : activeRole.default_landing === 'BACKOFFICE'
              ? 'BACKOFFICE'
              : 'POS',
      can_cancel_transaction: activeRole.can_cancel_transaction,
      can_edit_transaction: activeRole.can_edit_transaction,
      can_give_discount: activeRole.can_give_discount,
      can_issue_refund: activeRole.can_issue_refund,
      can_manage_inventory: activeRole.can_manage_inventory,
      can_manage_users: activeRole.can_manage_users,
      can_view_reports: activeRole.can_view_reports,
      can_override_price: activeRole.can_override_price,
      can_process_membership: activeRole.can_process_membership,
      clone_menu_from_role_id: 0,
      menu_preset: '',
    });
    setRoleModalOpen(true);
  };

  const handleSaveRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!roleForm.role_name.trim()) {
      setFeedback({ type: 'err', text: 'Nama role wajib diisi.' });
      return;
    }
    setRoleSaving(true);
    setFeedback(null);
    try {
      const saved = await backofficeApi.upsertRole({
        role_id: roleForm.role_id || undefined,
        role_name: roleForm.role_name.trim(),
        description: roleForm.description.trim(),
        access_mode: roleForm.access_mode,
        default_landing: roleForm.default_landing,
        can_cancel_transaction: roleForm.can_cancel_transaction,
        can_edit_transaction: roleForm.can_edit_transaction,
        can_give_discount: roleForm.can_give_discount,
        can_issue_refund: roleForm.can_issue_refund,
        can_manage_inventory: roleForm.can_manage_inventory,
        can_manage_users: roleForm.can_manage_users,
        can_view_reports: roleForm.can_view_reports,
        can_override_price: roleForm.can_override_price,
        can_process_membership: roleForm.can_process_membership,
        clone_menu_from_role_id: roleForm.role_id === 0 ? roleForm.clone_menu_from_role_id : 0,
        menu_preset: roleForm.role_id === 0 && roleForm.clone_menu_from_role_id === 0 ? roleForm.menu_preset : '',
      });
      setRoleModalOpen(false);
      await refetchRoles();
      setSelectedRoleId(saved.role_id);
      if (role?.role_id === saved.role_id) {
        useAuthStore.setState({ role: saved });
      }
      void queryClient.invalidateQueries({ queryKey: ['bo-role-menu-matrix'] });
      void queryClient.invalidateQueries({ queryKey: ['bo-roles'] });
      void queryClient.invalidateQueries({ queryKey: ['bo-nav-menus'] });
      setFeedback({
        type: 'ok',
        text:
          roleForm.role_id > 0
            ? `Role "${saved.role_name}" (role_id: ${saved.role_id}) berhasil diperbarui.`
            : `Role baru "${saved.role_name}" (role_id: ${saved.role_id}) berhasil dibuat!`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan role.',
      });
    } finally {
      setRoleSaving(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!activeRole || isCoreRole) return;
    if (
      !window.confirm(
        `Hapus role "${activeRole.role_name}" (role_id: ${activeRole.role_id}) beserta matriks akses menunya?`,
      )
    ) {
      return;
    }
    setFeedback(null);
    try {
      await backofficeApi.deleteRole(activeRole.role_id);
      await refetchRoles();
      setSelectedRoleId(0);
      setFeedback({ type: 'ok', text: `Role "${activeRole.role_name}" berhasil dihapus.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus role.' });
    }
  };

  const handleSave = async () => {
    if (!selectedRoleId) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload = menus.map((m) => {
        if (getMenuRoleRestriction(m, selectedRoleId) !== null) {
          return { menu_id: m.menu_id, can_view: false, can_add: false, can_edit: false, can_delete: false };
        }
        const p = perms[m.menu_id] ?? { can_view: false, can_add: false, can_edit: false, can_delete: false };
        return {
          menu_id: m.menu_id,
          can_view: p.can_view || p.can_add || p.can_edit || p.can_delete,
          can_add: p.can_add,
          can_edit: p.can_edit,
          can_delete: p.can_delete,
        };
      });
      await backofficeApi.saveRoleMenuAccess(selectedRoleId, payload, {
        access_mode: portalMode,
        default_landing: defaultLanding,
      });
      setIsDirty(false);
      await refetchRoles();
      if (role && role.role_id === selectedRoleId) {
        useAuthStore.setState({
          role: { ...role, access_mode: portalMode, default_landing: defaultLanding },
        });
      }
      setFeedback({
        type: 'ok',
        text: `Mode akses (${portalMode}) & matriks menu untuk "${activeRole?.role_name ?? selectedRoleId}" berhasil disimpan. Sidebar, Tombol UI, dan Backend API langsung aktif real-time tanpa perlu logout.`,
      });
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ['bo-nav-menus'] });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan hak akses.' });
    } finally {
      setSaving(false);
    }
  };

  useFormShortcuts({
    onSave: () => {
      if (!roleModalOpen) void handleSave();
    },
  });

  const exportCfg = () =>
    buildMatrixExportConfig(
      activeRole?.role_name || `Role ${selectedRoleId}`,
      selectedRoleId,
      portalMode,
      orderedTree,
      perms,
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Setting Hak Akses &amp; Manajemen Role (frmSettingAkses)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Atur apakah role (misal <strong>Supervisor Toko</strong>, <strong>Gudang</strong>, Kasir) mengakses{' '}
            <strong>Backoffice &amp; Kasir POS</strong>, <strong>Backoffice Saja</strong>, atau{' '}
            <strong>Menu Kasir POS Saja</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedRoleId}
            onChange={(e) => setSelectedRoleId(Number(e.target.value))}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3.5 py-2 text-xs font-bold min-w-[210px]"
          >
            {manageableRoles.map((r) => (
              <option key={r.role_id} value={r.role_id}>
                {r.role_name} (role_id: {r.role_id})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openCreateRoleModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" />
            Buat Role Baru
          </button>

          {activeRole && (
            <button
              type="button"
              onClick={openEditRoleModal}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-2 text-xs font-semibold dark:text-slate-200"
              title="Edit nama, deskripsi, mode akses & izin operasional role ini"
            >
              <Pencil className="h-3.5 w-3.5 text-indigo-500" />
              Edit Role
            </button>
          )}

          {activeRole && !isCoreRole && (
            <button
              type="button"
              onClick={() => void handleDeleteRole()}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 px-3 py-2 text-xs font-semibold"
              title="Hapus role custom ini"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus
            </button>
          )}

          <ExportButtons
            disabled={orderedTree.length === 0}
            onExportExcel={() => exportToExcel(exportCfg())}
            onExportPdf={() => exportToPDF(exportCfg())}
          />
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={saving || !selectedRoleId}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-bold shadow-sm"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Menyimpan...' : isDirty ? 'Simpan Perubahan* (Ctrl+S)' : 'Simpan Matrix (Ctrl+S)'}
          </button>
        </div>
      </div>

      {activeRole && (
        <RolePortalModeCard
          activeRole={activeRole}
          portalMode={portalMode}
          defaultLanding={defaultLanding}
          isAdminOrDevTarget={isAdminOrDevTarget}
          onSelectPortalMode={handleSelectPortalMode}
          onChangeDefaultLanding={(landing) => {
            setDefaultLanding(landing);
            setIsDirty(true);
          }}
          onOpenEditRole={openEditRoleModal}
        />
      )}

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
            }`}
        >
          {feedback.text}
        </div>
      )}

      <RoleMenuTreeMatrix
        activeRole={activeRole}
        selectedRoleId={selectedRoleId}
        manageableRoles={manageableRoles}
        orderedTree={orderedTree}
        perms={perms}
        isLoading={isLoading}
        isMatrixLockedByCashierMode={portalMode === 'CASHIER_ONLY'}
        onEnableBothPortalMode={() => handleSelectPortalMode('BOTH')}
        onApplyBulkPreset={applyBulkPreset}
        onApplyRolePreset={applyRolePresetToMatrix}
        onCopyFromRole={(srcRoleId) => void handleCopyFromRole(srcRoleId)}
        onToggleRowAll={toggleRowAll}
        onToggleCell={toggleCell}
      />

      {roleModalOpen && (
        <RoleEditorModal
          roleForm={roleForm}
          roleSaving={roleSaving}
          manageableRoles={manageableRoles}
          setRoleForm={setRoleForm}
          onSubmit={handleSaveRole}
          onClose={() => setRoleModalOpen(false)}
        />
      )}
    </div>
  );
}