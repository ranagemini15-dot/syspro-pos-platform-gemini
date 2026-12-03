import type { UserRole } from '../../types/pos';
import { boFetch } from './client';

export interface OrgTenantOption {
    tenant_id: number;
    tenant_code: string;
    tenant_name: string;
}

export interface OrgEntityOption {
    entity_id: number;
    tenant_id: number;
    entity_code: string;
    entity_name: string;
}

export interface OrgBranchOption {
    branch_id: number;
    entity_id: number;
    branch_code: string;
    branch_name: string;
}

export interface OrgOutletOption {
    outlet_id: number;
    branch_id: number;
    outlet_code: string;
    outlet_name: string;
}

export interface OrgHierarchyResult {
    tenants: OrgTenantOption[];
    entities: OrgEntityOption[];
    branches: OrgBranchOption[];
    outlets: OrgOutletOption[];
}

export interface UserScopeDetail {
    scope_id: number;
    user_id: number;
    tenant_id: number | null;
    tenant_name: string;
    entity_id: number | null;
    entity_name: string;
    branch_id: number | null;
    branch_name: string;
    outlet_id: number | null;
    outlet_name: string;
    role_id: number | null;
    role_name: string;
}

export interface UserScopeInput {
    tenant_id: number;
    entity_id: number | null;
    branch_id: number | null;
    outlet_id: number | null;
    role_id: number;
}

export type UserAccountType = 'EMPLOYEE' | 'OUTSOURCE' | 'SYSTEM';

export interface BackofficeUserRow {
    user_id: number;
    user_name: string;
    full_name: string | null;
    email: string | null;
    phone: string | null;
    active: boolean;
    user_type: UserAccountType;
    employee_nik?: string | null;
    valid_until?: string | null;
    supervisor_nik?: string | null;
    external_note?: string | null;
    is_expired?: boolean;
    role_id: number | null;
    role_name: string;
    user_scope_level: string | null;
    pin_code?: string | null;
    has_pin: boolean;
    scope_count: number;
    scope_summary?: string;
    branch_id: number | null;
    outlet_id: number | null;
    is_login?: boolean;
    last_login?: string | null;
    last_login_terminal: string | null;
}

export interface BackofficeMenuItem {
    menu_id: number;
    parent_id: number | null;
    parent_name?: string | null;
    menu_name: string;
    menu_caption?: string | null;
    menu_icon?: string | null;
    menu_url?: string | null;
    form_name?: string | null;
    web_route?: string;
    is_web_enabled?: boolean;
    menu_order: number;
    is_active: boolean;
    can_view: boolean;
    can_add: boolean;
    can_edit: boolean;
    can_delete: boolean;
}

export const usersOrgRbacApi = {
    orgHierarchy: () => boFetch<OrgHierarchyResult>('/api/v1/backoffice/org-hierarchy'),
    listUsers: () => boFetch<{ items: BackofficeUserRow[]; count: number }>('/api/v1/backoffice/users'),
    listUserScopes: (userId: number) =>
        boFetch<{ items: UserScopeDetail[]; count: number }>(`/api/v1/backoffice/users/${userId}/scopes`),
    upsertUser: (payload: {
        user_id?: number;
        user_name: string;
        full_name: string;
        email?: string;
        phone?: string;
        user_type?: UserAccountType;
        employee_nik?: string;
        valid_until?: string;
        supervisor_nik?: string;
        external_note?: string;
        password?: string;
        pin_code?: string;
        clear_pin?: boolean;
        role_id?: number | null;
        active: boolean;
        replace_scopes?: boolean;
        scopes?: UserScopeInput[];
    }) =>
        boFetch<BackofficeUserRow>('/api/v1/backoffice/users', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    setUserStatus: (userId: number, active: boolean) =>
        boFetch<{ user_id: number; active: boolean }>(`/api/v1/backoffice/users/${userId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ active }),
        }),
    resetUserCredentials: (
        userId: number,
        payload: { password?: string; pin_code?: string; clear_pin?: boolean },
    ) =>
        boFetch<{ user_id: number; has_pin: boolean }>(`/api/v1/backoffice/users/${userId}/reset-credentials`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    deleteUser: (userId: number) =>
        boFetch<{ deleted_user_id: number }>(`/api/v1/backoffice/users/${userId}`, { method: 'DELETE' }),

    // Dynamic t_menu navigation, frmMasterMenu, & frmSettingAkses
    navigationMenus: () => boFetch<{ items: BackofficeMenuItem[]; count: number }>('/api/v1/backoffice/menus/navigation'),
    listAllMenus: () => boFetch<{ items: BackofficeMenuItem[]; count: number }>('/api/v1/backoffice/menus'),
    upsertMenu: (payload: {
        menu_id?: number;
        parent_id: number | null;
        menu_name: string;
        form_name: string;
        menu_url?: string;
        web_route?: string;
        is_web_enabled?: boolean;
        menu_order: number;
        menu_icon?: string;
        is_active: boolean;
    }) => boFetch<BackofficeMenuItem>('/api/v1/backoffice/menus', { method: 'POST', body: JSON.stringify(payload) }),
    deleteMenu: (menuId: number) =>
        boFetch<{ deleted_menu_id: number }>(`/api/v1/backoffice/menus/${menuId}`, { method: 'DELETE' }),
    standardizeMenus: () =>
        boFetch<{ updated_count: number; message: string }>('/api/v1/backoffice/menus/standardize', {
            method: 'POST',
        }),

    getRoleMenuAccess: (roleId: number) =>
        boFetch<{ items: BackofficeMenuItem[]; count: number; role_id: number }>(`/api/v1/backoffice/roles/${roleId}/menus`),
    saveRoleMenuAccess: (
        roleId: number,
        items: Array<{ menu_id: number; can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean }>,
        portal?: { access_mode?: 'BOTH' | 'BACKOFFICE_ONLY' | 'CASHIER_ONLY'; default_landing?: 'POS' | 'BACKOFFICE' },
    ) =>
        boFetch<{ role_id: number; saved_count: number }>(`/api/v1/backoffice/roles/${roleId}/menus`, {
            method: 'PUT',
            body: JSON.stringify({
                items,
                access_mode: portal?.access_mode,
                default_landing: portal?.default_landing,
            }),
        }),

    // Company Setup (Tenant / Entity / Branch)
    upsertTenant: (payload: {
        tenant_id?: number;
        tenant_code: string;
        tenant_name: string;
        tenant_type?: string;
        base_currency_code?: string;
        brand_name?: string;
        legal_name?: string;
        is_active: boolean;
    }) => boFetch<OrgTenantOption>('/api/v1/backoffice/org/tenants', { method: 'POST', body: JSON.stringify(payload) }),
    upsertEntity: (payload: {
        entity_id?: number;
        tenant_id: number;
        entity_code: string;
        entity_name: string;
        legal_name?: string;
        npwp?: string;
        base_currency_code?: string;
        is_active: boolean;
    }) => boFetch<OrgEntityOption>('/api/v1/backoffice/org/entities', { method: 'POST', body: JSON.stringify(payload) }),
    upsertBranch: (payload: {
        branch_id?: number;
        entity_id: number;
        branch_code: string;
        branch_name: string;
        branch_type?: string;
        cost_center_code?: string;
        is_active: boolean;
    }) => boFetch<OrgBranchOption>('/api/v1/backoffice/org/branches', { method: 'POST', body: JSON.stringify(payload) }),

    changePassword: (payload: { old_password: string; new_password: string }) =>
        boFetch<{ status: string; message?: string }>('/api/v1/backoffice/change-password', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    changePin: (payload: { current_password: string; new_pin_code: string }) =>
        boFetch<{ status: string; message?: string }>('/api/v1/backoffice/change-pin', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    listRoles: () => boFetch<{ items: UserRole[]; count: number }>('/api/v1/backoffice/roles'),
    upsertRole: (payload: {
        role_id?: number;
        role_name: string;
        description?: string;
        access_mode?: 'BOTH' | 'BACKOFFICE_ONLY' | 'CASHIER_ONLY';
        default_landing?: 'POS' | 'BACKOFFICE';
        can_cancel_transaction: boolean;
        can_edit_transaction: boolean;
        can_give_discount: boolean;
        can_issue_refund: boolean;
        can_manage_inventory: boolean;
        can_manage_users: boolean;
        can_view_reports: boolean;
        can_override_price: boolean;
        can_process_membership: boolean;
        clone_menu_from_role_id?: number;
        menu_preset?: string;
    }) =>
        boFetch<UserRole>('/api/v1/backoffice/roles', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    deleteRole: (roleId: number) =>
        boFetch<{ deleted_role_id: number }>(`/api/v1/backoffice/roles/${roleId}`, { method: 'DELETE' }),
};