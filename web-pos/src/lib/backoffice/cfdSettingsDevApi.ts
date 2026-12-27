import { syncRegionalFromPOSSettings } from '../regional';
import type { CommunicationSettingsConfig, HardwareSettingConfig, POSSettingsConfig } from '../api';
import { boFetch } from './client';

export interface TerminalRow {
    terminal_id: number;
    terminal_code: string;
    terminal_name: string;
    outlet_id?: number | null;
    machine_name?: string | null;
    ip_address?: string | null;
    is_active: boolean;
}

export interface CFDAdRow {
    id: number;
    slot_name: string;
    target_level: string;
    target_id: string;
    media_url: string;
    is_active: boolean;
    show_idle: boolean;
    show_side: boolean;
    file_name: string;
    sort_order?: number;
    start_date?: string;
    end_date?: string;
    start_time?: string;
    end_time?: string;
}

export interface CFDUpsellItem {
    kode_produk: string;
    nama_produk: string;
    harga: number;
    image_url: string;
    promo_badge: string;
}

export interface CFDFeedbackRow {
    id: number;
    kode_penjualan: string;
    terminal_id: string;
    rating: number;
    comment: string;
    created_at: string;
}

export interface CFDFeedbackSummary {
    average_rating: number;
    total_count: number;
    items: CFDFeedbackRow[];
}

export interface CFDTickerRow {
    id: number;
    message: string;
    target_level: string;
    target_id: string;
    is_active: boolean;
}

export interface BroadcastMsgRow {
    id: number;
    target_level: string;
    target_id: string;
    message_text: string;
    start_time: string;
    end_time: string;
    is_active: boolean;
}

export type CFDLayoutMode = 'split_right' | 'split_left' | 'cinema_full' | 'spotlight_center';
export type CFDOrnamentType = 'none' | 'crescent' | 'ketupat' | 'flag' | 'stars';

export interface CFDTemplateRow {
    id: number;
    template_code: string;
    template_name: string;
    category: string;
    layout_mode: CFDLayoutMode;
    bg_from: string;
    bg_via: string;
    bg_to: string;
    accent_color: string;
    ornament: CFDOrnamentType;
    greeting_badge: string;
    headline: string;
    subheadline: string;
    ticker_override: string;
    show_clock: boolean;
    show_promos: boolean;
    show_broadcast: boolean;
    show_payment_badges: boolean;
    show_ticker: boolean;
    is_default: boolean;
    is_active: boolean;
}

export interface CFDTemplateScheduleRow {
    id: number;
    template_id: number;
    template_name?: string;
    template_code?: string;
    layout_mode?: CFDLayoutMode;
    accent_color?: string;
    schedule_name: string;
    start_date: string;
    end_date: string;
    start_time?: string;
    end_time?: string;
    repeat_yearly: boolean;
    priority: number;
    is_active: boolean;
}

export interface CFDPromoShowcaseItem {
    source_type: 'PROMO' | 'DISCOUNT' | 'EVENT' | string;
    source_id: number;
    title: string;
    badge: string;
    summary: string;
    benefit_summary: string;
    banner_url: string;
    period_text: string;
    cta_label: string;
}

export interface CFDSignagePayload {
    ads: CFDAdRow[];
    tickers: CFDTickerRow[];
    broadcasts: BroadcastMsgRow[];
    store_name?: string;
    store_address?: string;
    logo_url?: string;
    idle_interval_sec?: number;
    active_promos?: string[];
    promo_showcases?: CFDPromoShowcaseItem[];
    show_thankyou_qr?: boolean;
    feedback_base_url?: string;
    upsell_products?: CFDUpsellItem[];
    active_template?: CFDTemplateRow | null;
    active_schedule_name?: string;
    templates?: CFDTemplateRow[];
    schedules?: CFDTemplateScheduleRow[];
}

export interface AuditLogRow {
    log_id: number;
    user_id: string;
    action_type: string;
    table_name: string;
    record_id: string;
    action_timestamp: string;
    old_value: string;
    new_value: string;
    ip_address: string;
    device_info: string;
    notes: string;
}

export interface SystemLogRow {
    log_id: number;
    log_time: string;
    username: string;
    machine_name?: string;
    module_name: string;
    event_category: string;
    description: string;
    error_message?: string;
    stack_trace?: string;
    app_version?: string;
    reference_id?: number | null;
}

export interface SystemLogSummary {
    total_in_range: number;
    total_all_rows: number;
    error_count: number;
    warning_count: number;
    transaction_count: number;
    auth_security_count: number;
    table_size_pretty: string;
    db_active_connections: number;
    indexes_count: number;
    categories: Array<{ category: string; count: number }>;
}

export interface SystemLogListResult {
    items: SystemLogRow[];
    count: number;
    summary?: SystemLogSummary;
}

export interface AppVersionRow {
    id: number;
    version_number: string;
    version_code?: number | null;
    download_url: string;
    release_note: string;
    is_mandatory: boolean;
    is_active: boolean;
    release_date: string;
    created_by: string;
}

export interface QueryConsoleResult {
    mode: 'READ' | 'WRITE';
    columns: string[];
    rows: unknown[][];
    row_count: number;
    truncated: boolean;
    affected_rows: number;
    duration_ms: number;
    command_tag: string;
}

export interface TableRowCount {
    table_name: string;
    exists: boolean;
    row_count: number;
}

export interface ResetTransactionsPreview {
    transaction_tables: TableRowCount[];
    protected_tables: TableRowCount[];
}

export const cfdSettingsDevApi = {
    listTerminals: () => boFetch<{ items: TerminalRow[]; count: number }>('/api/v1/backoffice/terminals'),
    upsertTerminal: (payload: {
        terminal_id?: number;
        terminal_code?: string;
        terminal_name: string;
        outlet_id: number;
        machine_name?: string;
        ip_address?: string;
        mac_address?: string;
        is_active: boolean;
    }) =>
        boFetch<TerminalRow>('/api/v1/backoffice/terminals', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    setTerminalStatus: (terminalId: number, isActive: boolean) =>
        boFetch<{ terminal_id: number; is_active: boolean }>(`/api/v1/backoffice/terminals/${terminalId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ is_active: isActive }),
        }),

    listSystemLogs: (params?: {
        start_date?: string;
        end_date?: string;
        category?: string;
        module?: string;
        search?: string;
        limit?: number;
    }) => {
        const qs = new URLSearchParams();
        if (params?.start_date) qs.set('start_date', params.start_date);
        if (params?.end_date) qs.set('end_date', params.end_date);
        if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
        if (params?.module) qs.set('module', params.module);
        if (params?.search) qs.set('search', params.search);
        if (params?.limit) qs.set('limit', String(params.limit));
        const q = qs.toString();
        return boFetch<SystemLogListResult>(`/api/v1/backoffice/system-logs${q ? `?${q}` : ''}`);
    },
    purgeSystemLogs: (opts: { all?: boolean; older_than_days?: number }) => {
        const qs = new URLSearchParams();
        if (opts.all) qs.set('all', 'true');
        if (opts.older_than_days) qs.set('older_than_days', String(opts.older_than_days));
        return boFetch<{ deleted_rows: number; purge_all: boolean; older_than_days: number }>(
            `/api/v1/backoffice/system-logs?${qs.toString()}`,
            { method: 'DELETE' },
        );
    },
    emitTestSystemLog: (kind: 'info' | 'error' = 'info') =>
        boFetch<{ ok: boolean; message: string }>('/api/v1/backoffice/system-logs/test', {
            method: 'POST',
            body: JSON.stringify({ kind }),
        }),

    // Smart CFD Signage, Broadcasts, & Enterprise Audit Trail
    manageCFDSignage: () => boFetch<CFDSignagePayload>('/api/v1/backoffice/cfd'),
    uploadCFDMedia: (file: File) => {
        const fd = new FormData();
        fd.append('media', file);
        return boFetch<{ media_url: string; file_name: string; media_type: 'image' | 'video' }>(
            '/api/v1/backoffice/cfd/media',
            { method: 'POST', body: fd },
        );
    },
    upsertCFDAd: (payload: Partial<CFDAdRow> & { slot_name: string; media_url: string }) =>
        boFetch<CFDAdRow>('/api/v1/backoffice/cfd/ads', { method: 'POST', body: JSON.stringify(payload) }),
    reorderCFDAds: (orderedIds: number[]) =>
        boFetch<{ reordered: number }>('/api/v1/backoffice/cfd/ads/reorder', {
            method: 'PUT',
            body: JSON.stringify({ ordered_ids: orderedIds }),
        }),
    deleteCFDAd: (id: number) =>
        boFetch<{ deleted_id: number }>(`/api/v1/backoffice/cfd/ads/${id}`, { method: 'DELETE' }),
    saveCFDPrefs: (payload: { idle_interval_sec: number; show_thankyou_qr: boolean; feedback_base_url: string }) =>
        boFetch<{ idle_interval_sec: number; show_thankyou_qr: boolean; feedback_base_url: string }>(
            '/api/v1/backoffice/cfd/prefs',
            { method: 'PUT', body: JSON.stringify(payload) },
        ),
    listCFDFeedback: (limit = 50) => boFetch<CFDFeedbackSummary>(`/api/v1/backoffice/cfd/feedback?limit=${limit}`),
    listCFDTemplates: () => boFetch<{ items: CFDTemplateRow[]; count: number }>('/api/v1/backoffice/cfd/templates'),
    upsertCFDTemplate: (payload: Partial<CFDTemplateRow> & { template_name: string }) =>
        boFetch<CFDTemplateRow>('/api/v1/backoffice/cfd/templates', { method: 'POST', body: JSON.stringify(payload) }),
    setDefaultCFDTemplate: (id: number) =>
        boFetch<{ default_template_id: number }>(`/api/v1/backoffice/cfd/templates/${id}/default`, { method: 'PUT' }),
    deleteCFDTemplate: (id: number) =>
        boFetch<{ deleted_id: number }>(`/api/v1/backoffice/cfd/templates/${id}`, { method: 'DELETE' }),
    listCFDTemplateSchedules: () =>
        boFetch<{ items: CFDTemplateScheduleRow[]; count: number }>('/api/v1/backoffice/cfd/schedules'),
    upsertCFDTemplateSchedule: (
        payload: Partial<CFDTemplateScheduleRow> & {
            template_id: number;
            schedule_name: string;
            start_date: string;
            end_date: string;
        },
    ) =>
        boFetch<CFDTemplateScheduleRow>('/api/v1/backoffice/cfd/schedules', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    deleteCFDTemplateSchedule: (id: number) =>
        boFetch<{ deleted_id: number }>(`/api/v1/backoffice/cfd/schedules/${id}`, { method: 'DELETE' }),
    sendDisplayCommand: (terminalId: string, command: 'CLOSE_DISPLAY' | 'REFRESH_SIGNAGE') =>
        boFetch<{ terminal_id: string; command: string; clients: number }>(
            `/api/v1/pos/display/${encodeURIComponent(terminalId)}/command`,
            { method: 'POST', body: JSON.stringify({ command }) },
        ),
    upsertCFDTicker: (payload: {
        id?: number;
        message: string;
        target_level?: string;
        target_id?: string;
        is_active: boolean;
    }) => boFetch<CFDTickerRow>('/api/v1/backoffice/cfd/tickers', { method: 'POST', body: JSON.stringify(payload) }),
    deleteCFDTicker: (id: number) =>
        boFetch<{ deleted_id: number }>(`/api/v1/backoffice/cfd/tickers/${id}`, { method: 'DELETE' }),
    upsertBroadcastMsg: (payload: {
        id?: number;
        message_text: string;
        target_level?: string;
        target_id?: string;
        is_active: boolean;
    }) => boFetch<BroadcastMsgRow>('/api/v1/backoffice/broadcasts', { method: 'POST', body: JSON.stringify(payload) }),
    deleteBroadcastMsg: (id: number) =>
        boFetch<{ deleted_id: number }>(`/api/v1/backoffice/broadcasts/${id}`, { method: 'DELETE' }),
    listAuditLogs: (params?: { table_name?: string; action_type?: string; limit?: number }) => {
        const qs = new URLSearchParams();
        if (params?.table_name) qs.set('table_name', params.table_name);
        if (params?.action_type) qs.set('action_type', params.action_type);
        if (params?.limit) qs.set('limit', String(params.limit));
        return boFetch<{ items: AuditLogRow[]; count: number }>(`/api/v1/backoffice/audit-logs?${qs.toString()}`);
    },

    // POS, Hardware & Communication Settings
    getPOSSettings: async () => { const cfg = await boFetch<POSSettingsConfig>('/api/v1/backoffice/pos-settings'); syncRegionalFromPOSSettings(cfg); return cfg; },
    savePOSSettings: async (payload: POSSettingsConfig) => { const saved = await boFetch<POSSettingsConfig>('/api/v1/backoffice/pos-settings', { method: 'POST', body: JSON.stringify(payload) }); syncRegionalFromPOSSettings(saved); return saved; },
    listHardwareSettings: () =>
        boFetch<{ items: HardwareSettingConfig[]; count: number }>('/api/v1/backoffice/hardware-settings'),
    saveHardwareSetting: (
        payload: Omit<HardwareSettingConfig, 'setting_id' | 'updated_at' | 'updated_by'> & { setting_id?: number },
    ) =>
        boFetch<HardwareSettingConfig>('/api/v1/backoffice/hardware-settings', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    uploadReceiptLogo: (file: File) => {
        const fd = new FormData();
        fd.append('logo', file);
        return boFetch<{ logo_url: string }>('/api/v1/backoffice/hardware-settings/logo', {
            method: 'POST',
            body: fd,
        });
    },
    listSystemPrinters: () =>
        boFetch<{ printers: string[]; count: number; os: string }>('/api/v1/backoffice/hardware-settings/printers'),
    getCommunicationSettings: () => boFetch<CommunicationSettingsConfig>('/api/v1/backoffice/communication-settings'),
    saveCommunicationSettings: (payload: CommunicationSettingsConfig) =>
        boFetch<CommunicationSettingsConfig>('/api/v1/backoffice/communication-settings', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    testCommunicationEmail: (payload: {
        smtp_host: string;
        smtp_port: number;
        smtp_user: string;
        smtp_pass: string;
        sender_name: string;
        to_email?: string;
    }) =>
        boFetch<{ status: string; to: string }>('/api/v1/backoffice/communication-settings/test-email', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
  testCommunicationWhatsApp: (payload: {
    wa_api_url: string;
    wa_api_token: string;
    wa_default_number: string;
    wa_auth_mode?: 'crm_gateway' | 'evolution' | 'waha' | 'raw' | 'bearer' | 'x-api-key' | 'body';
    wa_session_name?: string;
    to_phone?: string;
    message?: string;
  }) =>
    boFetch<{ status: string; to: string; http_status: number; gateway_response?: string }>(
      '/api/v1/backoffice/communication-settings/test-whatsapp',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

    // Super Admin Console (strictly role_id = 99, porting frmMDI.vb #Region "9. Developer Tools")
    listAppVersions: () =>
        boFetch<{ items: AppVersionRow[]; count: number }>('/api/v1/backoffice/dev/app-versions'),
    createAppVersion: (payload: {
        version_number: string;
        version_code?: number | null;
        download_url: string;
        release_note?: string;
        is_mandatory: boolean;
        is_active?: boolean;
    }) =>
        boFetch<AppVersionRow>('/api/v1/backoffice/dev/app-versions', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    updateAppVersionFlags: (id: number, payload: { is_active?: boolean; is_mandatory?: boolean }) =>
        boFetch<{ id: number; updated: boolean }>(`/api/v1/backoffice/dev/app-versions/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        }),
    executeQueryConsole: (payload: { sql: string; allow_write?: boolean; max_rows?: number }) =>
        boFetch<QueryConsoleResult>('/api/v1/backoffice/dev/query-console', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    previewResetTransactions: () =>
        boFetch<ResetTransactionsPreview>('/api/v1/backoffice/dev/reset-transactions/preview'),
    resetTransactions: (payload: { password: string; confirm_phrase: string }) =>
        boFetch<{ truncated_tables: string[]; message: string }>('/api/v1/backoffice/dev/reset-transactions', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
};
