import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { backofficeApi, type BackofficeMenuItem } from '../lib/backofficeApi';
import { extractFormKey } from '../lib/menuRegistry';
import {
  ROLE_ID_ADMIN,
  ROLE_ID_CASHIER,
  ROLE_ID_DEVELOPER,
  ROLE_ID_SUPPLIER,
  resolveSessionRoleId,
} from '../lib/roleAccess';
import { useAuthStore } from '../store/authStore';

export interface ResolvedMenuAccess {
  formName: string;
  roleId: number;
  isDev: boolean;
  isAdmin: boolean;
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  isReadOnly: boolean;
  hasPermission: (permKey: string) => boolean;
  isLoading: boolean;
}

/**
 * Resolves live CRUD permissions (`can_view`, `can_add`, `can_edit`, `can_delete`) for a menu form_name
 * directly from the cached `['bo-nav-menus', roleId]` query (falling back to authStore.menus).
 * Mirrors backend `middleware.RequireMenuAccessLive` so UI buttons match API enforcement 100%.
 */
export function useMenuAccess(formName: string): ResolvedMenuAccess {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const authMenus = useAuthStore((s) => s.menus);

  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isDev = roleId === ROLE_ID_DEVELOPER;
  const isAdmin = roleId === ROLE_ID_ADMIN || isDev;

  const { data: navData, isLoading } = useQuery({
    queryKey: ['bo-nav-menus', roleId],
    queryFn: backofficeApi.navigationMenus,
    staleTime: 60_000,
    enabled: roleId > 0 && roleId !== ROLE_ID_SUPPLIER && !isDev,
  });

  return useMemo(() => {
    const hasPermission = (permKey: string): boolean => {
      if (isDev) return true;
      if (!role) return isAdmin;
      const val = (role as unknown as Record<string, unknown>)[permKey];
      return Boolean(val);
    };

    if (isDev) {
      return {
        formName,
        roleId,
        isDev: true,
        isAdmin: true,
        canView: true,
        canAdd: true,
        canEdit: true,
        canDelete: true,
        isReadOnly: false,
        hasPermission,
        isLoading: false,
      };
    }

    if (roleId <= 0 || roleId === ROLE_ID_CASHIER || roleId === ROLE_ID_SUPPLIER) {
      return {
        formName,
        roleId,
        isDev: false,
        isAdmin: false,
        canView: false,
        canAdd: false,
        canEdit: false,
        canDelete: false,
        isReadOnly: true,
        hasPermission,
        isLoading: false,
      };
    }

    const targetKey = formName.trim().toLowerCase();
    const list: Array<Pick<BackofficeMenuItem, 'menu_url' | 'form_name' | 'can_view' | 'can_add' | 'can_edit' | 'can_delete'>> =
      navData?.items && navData.items.length > 0 ? navData.items : authMenus ?? [];

    const matched = list.find((m) => extractFormKey(m.menu_url, m.form_name).toLowerCase() === targetKey);

    if (matched) {
      const canView = Boolean(matched.can_view);
      const canAdd = Boolean(matched.can_add);
      const canEdit = Boolean(matched.can_edit);
      const canDelete = Boolean(matched.can_delete);
      return {
        formName,
        roleId,
        isDev: false,
        isAdmin,
        canView,
        canAdd,
        canEdit,
        canDelete,
        isReadOnly: canView && !canAdd && !canEdit && !canDelete,
        hasPermission,
        isLoading,
      };
    }

    // Safe fallback when admin has no explicit row seeded yet (matches backend HasAnyMenuAccess)
    const fallbackAdmin = list.length === 0 && roleId === ROLE_ID_ADMIN;
    return {
      formName,
      roleId,
      isDev: false,
      isAdmin,
      canView: fallbackAdmin,
      canAdd: fallbackAdmin,
      canEdit: fallbackAdmin,
      canDelete: fallbackAdmin,
      isReadOnly: fallbackAdmin ? false : true,
      hasPermission,
      isLoading,
    };
  }, [formName, roleId, isDev, isAdmin, role, navData?.items, authMenus, isLoading]);
}
