import type { UserRole } from '../../types/pos';
import { boFetch } from './client';

export interface OrgTenantOption {
    tenant_id: number;
    tenant_code: string;
    tenant_name: string;
    tenant_type?: string;
    legal_name?: string;
    brand_name?: string;
    base_currency_code?: string;
    is_active?: boolean;
    logo_url?: string;
    app_title?: string;
    app_subtitle?: string;
    default_theme_mode?: string;
    default_theme_preset?: string;
    primary_color?: string;
}

export interface TenantBranding {
    tenant_id: number;
    tenant_code: string;
    tenant_name: string;
    brand_name: string;
    app_title: string;
    app_subtitle: string;
    logo_url: string;
    default_theme_mode: 'light' | 'dark' | 'system';
    default_theme_preset: string;
    primary_color?: string;
}

export interface OrgEntityOption {
    entity_id: number;
    tenant_id: number;
    entity_code: string;
    entity_name: string;
    legal_name?: string;
    npwp?: string;
    alamat?: string;
    phone?: string;
    logo_url?: string;
    base_currency_code?: string;
    is_active?: boolean;
}

export interface OrgBranchOption {
    branch_id: number;
    tenant_id?: number;
    entity_id: number;
    branch_code: string;
    branch_name: string;
    branch_type?: string;
    cost_center_code?: string;
    is_active?: boolean;
}

export interface OrgOutletOption {
    outlet_id: number;
    tenant_id?: number;
    entity_id?: number;
    branch_id: number;
    default_warehouse_id?: number | null;
    default_warehouse_code?: string;
    outlet_code: string;
    outlet_name: string;
    outlet_type?: string;
    alamat?: string;
    kota?: string;
    phone?: string;
    logo_url?: string;
    is_active?: boolean;
    is_pkp?: boolean;
    tax_rate?: number;
    service_charge_rate?: number;
    rounding_mode?: string;
    rounding_value?: number;
    is_tax_included?: boolean;
    is_current_event?: boolean;
    receipt_header?: string;
    receipt_header_2?: string;
    receipt_footer?: string;
    receipt_footer_2?: string;
    use_sesi_kasir?: boolean;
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

    // Company Setup (Tenant / Entity / Branch) & Tenant Branding
    getPublicBranding: async (params?: { tenant_id?: number; tenant_code?: string }): Promise<TenantBranding> => {
        const qs = new URLSearchParams();
        if (params?.tenant_id) qs.set('tenant_id', String(params.tenant_id));
        if (params?.tenant_code) qs.set('tenant_code', params.tenant_code);
        const res = await fetch(`/api/v1/branding${qs.toString() ? `?${qs.toString()}` : ''}`);
        if (!res.ok) throw new Error('Gagal memuat branding tenant');
        const body = (await res.json()) as { data?: TenantBranding } & TenantBranding;
        return body.data ?? body;
    },
    getSessionBranding: () => boFetch<TenantBranding>('/api/v1/pos/branding'),
    updateTenantBranding: (
        tenantId: number,
        payload: {
            brand_name?: string;
            app_title?: string;
            app_subtitle?: string;
            logo_url?: string;
            default_theme_mode?: string;
            default_theme_preset?: string;
            primary_color?: string;
        },
    ) =>
        boFetch<TenantBranding>(`/api/v1/backoffice/org/tenants/${tenantId}/branding`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),
    uploadTenantLogo: (tenantId: number, file: File) => {
        const fd = new FormData();
        fd.append('logo', file);
        return boFetch<TenantBranding>(`/api/v1/backoffice/org/tenants/${tenantId}/logo`, {
            method: 'POST',
            body: fd,
        });
    },
    upsertTenant: (payload: {
        tenant_id?: number;
        tenant_code: string;
        tenant_name: string;
        tenant_type?: string;
        base_currency_code?: string;
        brand_name?: string;
        legal_name?: string;
        is_active: boolean;
        logo_url?: string;
        app_title?: string;
        app_subtitle?: string;
        default_theme_mode?: string;
        default_theme_preset?: string;
        primary_color?: string;
    }) => boFetch<OrgTenantOption>('/api/v1/backoffice/org/tenants', { method: 'POST', body: JSON.stringify(payload) }),
    upsertEntity: (payload: {
        entity_id?: number;
        tenant_id: number;
        entity_code: string;
        entity_name: string;
        legal_name?: string;
        npwp?: string;
        alamat?: string;
        phone?: string;
        logo_url?: string;
        base_currency_code?: string;
        is_active: boolean;
    }) => boFetch<OrgEntityOption>('/api/v1/backoffice/org/entities', { method: 'POST', body: JSON.stringify(payload) }),
    uploadEntityLogo: (entityId: number, file: File) => {
        const fd = new FormData();
        fd.append('logo', file);
        return boFetch<{ entity_id: number; logo_url: string }>(`/api/v1/backoffice/org/entities/${entityId}/logo`, {
            method: 'POST',
            body: fd,
        });
    },
    uploadOutletLogo: (outletId: number, file: File) => {
        const fd = new FormData();
        fd.append('logo', file);
        return boFetch<{ outlet_id: number; logo_url: string }>(`/api/v1/backoffice/outlets/${outletId}/logo`, {
            method: 'POST',
            body: fd,
        });
    },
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