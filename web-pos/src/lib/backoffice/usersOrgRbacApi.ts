import type { RoleAccessMode, RoleDefaultLanding, UserRole } from '../../types/pos';
import { boFetch } from './client';

export type OrgOwnerLevel = 'TENANT' | 'ENTITY' | 'BRANCH' | 'OUTLET';
export type OrgAddressType =
    | 'HEAD_OFFICE'
    | 'OPERATIONAL'
    | 'BILLING'
    | 'SHIPPING'
    | 'TAX_DOMICILE'
    | 'EVENT_VENUE';

export interface OrgAddressItem {
    address_id: number;
    tenant_id: number;
    owner_level: OrgOwnerLevel;
    owner_id: number;
    address_type: OrgAddressType;
    label: string;
    address_line1: string;
    address_line2?: string;
    kelurahan?: string;
    kecamatan?: string;
    city?: string;
    province?: string;
    postal_code?: string;
    country?: string;
    phone?: string;
    email?: string;
    pic_name?: string;
    maps_url?: string;
    latitude?: number | null;
    longitude?: number | null;
    is_primary: boolean;
    is_active: boolean;
}

export interface OrgTenantOption {
    tenant_id: number;
    tenant_code: string;
    tenant_name: string;
    tenant_type?: string;
    legal_name?: string;
    brand_name?: string;
    alamat?: string;
    kota?: string;
    provinsi?: string;
    kode_pos?: string;
    phone?: string;
    email?: string;
    website?: string;
    npwp?: string;
    default_timezone?: string;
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
    legal_name?: string;
    alamat?: string;
    kota?: string;
    provinsi?: string;
    kode_pos?: string;
    phone?: string;
    email?: string;
    website?: string;
    npwp?: string;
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
    nib?: string;
    is_pkp?: boolean;
    alamat?: string;
    kota?: string;
    provinsi?: string;
    kode_pos?: string;
    phone?: string;
    email?: string;
    website?: string;
    pic_name?: string;
    bank_name?: string;
    bank_account_no?: string;
    bank_account_holder?: string;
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
    alamat?: string;
    kota?: string;
    provinsi?: string;
    kode_pos?: string;
    phone?: string;
    email?: string;
    logo_url?: string;
    manager_name?: string;
    manager_phone?: string;
    timezone?: string;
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
    provinsi?: string;
    kode_pos?: string;
    phone?: string;
    email?: string;
    manager_name?: string;
    manager_phone?: string;
    operating_hours?: string;
    maps_url?: string;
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
    addresses?: OrgAddressItem[];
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
    event_id?: number | null;
    event_code?: string | null;
    event_name?: string | null;
    event_start_date?: string | null;
    event_end_date?: string | null;
    event_is_active?: boolean;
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
        event_id?: number | null;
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
        portal?: { access_mode?: RoleAccessMode; default_landing?: RoleDefaultLanding },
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
            legal_name?: string;
            alamat?: string;
            kota?: string;
            provinsi?: string;
            kode_pos?: string;
            phone?: string;
            email?: string;
            website?: string;
            npwp?: string;
            default_timezone?: string;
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
        alamat?: string;
        kota?: string;
        provinsi?: string;
        kode_pos?: string;
        phone?: string;
        email?: string;
        website?: string;
        npwp?: string;
        default_timezone?: string;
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
        nib?: string;
        is_pkp?: boolean;
        alamat?: string;
        kota?: string;
        provinsi?: string;
        kode_pos?: string;
        phone?: string;
        email?: string;
        website?: string;
        pic_name?: string;
        bank_name?: string;
        bank_account_no?: string;
        bank_account_holder?: string;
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
    uploadBranchLogo: (branchId: number, file: File) => {
        const fd = new FormData();
        fd.append('logo', file);
        return boFetch<{ branch_id: number; logo_url: string }>(`/api/v1/backoffice/org/branches/${branchId}/logo`, {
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
        alamat?: string;
        kota?: string;
        provinsi?: string;
        kode_pos?: string;
        phone?: string;
        email?: string;
        logo_url?: string;
        manager_name?: string;
        manager_phone?: string;
        timezone?: string;
        is_active: boolean;
    }) => boFetch<OrgBranchOption>('/api/v1/backoffice/org/branches', { method: 'POST', body: JSON.stringify(payload) }),

    listOrgAddresses: (params?: { owner_level?: OrgOwnerLevel; owner_id?: number }) => {
        const qs = new URLSearchParams();
        if (params?.owner_level) qs.set('owner_level', params.owner_level);
        if (params?.owner_id && params.owner_id > 0) qs.set('owner_id', String(params.owner_id));
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return boFetch<{ items: OrgAddressItem[]; count: number }>(`/api/v1/backoffice/org/addresses${suffix}`);
    },
    upsertOrgAddress: (payload: {
        address_id?: number;
        owner_level: OrgOwnerLevel;
        owner_id: number;
        address_type?: OrgAddressType;
        label?: string;
        address_line1: string;
        address_line2?: string;
        kelurahan?: string;
        kecamatan?: string;
        city?: string;
        province?: string;
        postal_code?: string;
        country?: string;
        phone?: string;
        email?: string;
        pic_name?: string;
        maps_url?: string;
        is_primary: boolean;
        is_active?: boolean;
    }) => boFetch<OrgAddressItem>('/api/v1/backoffice/org/addresses', { method: 'POST', body: JSON.stringify(payload) }),
    deleteOrgAddress: (addressId: number) =>
        boFetch<{ address_id: number; deleted: boolean }>(`/api/v1/backoffice/org/addresses/${addressId}`, {
            method: 'DELETE',
        }),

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
        access_mode?: RoleAccessMode;
        default_landing?: RoleDefaultLanding;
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