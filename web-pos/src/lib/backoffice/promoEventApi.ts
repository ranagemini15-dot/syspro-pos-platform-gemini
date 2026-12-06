import { boFetch } from './client';

export type Tier2TriggerType =
    | 'none'
    | 'qty_exceeds'
    | 'qty_history_quota'
    | 'amount_lte'
    | 'amount_gt';

export type Tier2ApplyMode = 'slab' | 'override';

export interface DiscountRuleItem {
    discount_id: number;
    discount_name: string;
    discount_type: string; // percentage, fixed, buy_x_get_y, bulk_discount
    promotion_id?: number | null;
    event_id?: number | null;
    discount_value: number;
    secondary_discount_value: number;
    max_discount_amount: number;
    min_purchase_amount: number;
    min_quantity: number;
    max_quantity?: number | null;
    applies_to: string; // all, product, category, invoice
    target_id: string | null;
    is_employee_only: boolean;
    is_first_purchase?: boolean;
    discount_code: string | null;
    usage_limit?: number | null;
    used_count?: number;
    customer_group: string; // all, member, silver, gold, platinum, employee, institution
    discount_day?: string;
    is_stackable?: boolean;
    priority?: number;
    is_active?: boolean;
    discount_start_date?: string | null;
    discount_end_date?: string | null;
    discount_start_time?: string | null;
    discount_end_time?: string | null;
    excluded_targets?: string[];
    tier2_trigger_type?: Tier2TriggerType | string;
    tier2_trigger_value?: number;
    tier2_apply_mode?: Tier2ApplyMode | string;
    is_public_published?: boolean;
    show_on_cfd?: boolean;
    public_badge?: string | null;
    public_summary?: string | null;
    public_banner_url?: string | null;
}

export interface EventItem {
    event_id: number;
    kode_event: string;
    booking_code?: string | null;
    nama_event: string;
    event_category?: string;
    booking_tier?: string | null;
    source_channel?: string | null;
    approval_status?: string | null;
    slot_code?: string | null;
    location_name?: string | null;
    event_desc?: string | null;
    event_start_date?: string | null;
    event_end_date?: string | null;
    is_all_day?: boolean;
    event_start_time?: string | null;
    event_end_time?: string | null;
    event_closed_at?: string | null;
    is_active?: boolean;
    is_current_event: boolean;
    is_ongoing?: boolean;
    is_live_now?: boolean;
    event_status: string;
    cancel_reason?: string | null;
    event_sls_id?: number | null;
    pic_name?: string | null;
    pic_type?: string | null;
    event_sls_comm_prctg: number;
    promotion_ids?: number[];
    visitor_category_id?: number | null;
    visitor_category_name?: string | null;
    visitor_org_name?: string | null;
    visitor_origin_city?: string | null;
    visitor_contact_name?: string | null;
    visitor_phone?: string | null;
    visitor_email?: string | null;
    visitor_count?: number;
    vehicle_type?: string | null;
    vehicle_count?: number;
    vehicle_breakdown?: { type: string; count: number }[];
    package_code?: string | null;
    package_name?: string | null;
    estimated_package_total?: number;
    approved_by?: string | null;
    approval_notes?: string | null;
    checked_in_at?: string | null;
    is_public_published?: boolean;
    show_on_cfd?: boolean;
    public_badge?: string | null;
    public_summary?: string | null;
    public_banner_url?: string | null;
}

export interface PromotionTypeOption {
    promotion_type_id: number;
    promotion_type_name: string;
}

export interface PromotionProgramRow {
    promotion_id: number;
    promotion_name: string;
    description?: string | null;
    promotion_type_id: number;
    promotion_type_name: string;
    start_date: string;
    end_date?: string | null; // kosong / null = evergreen
    active_days?: string[];
    start_time?: string | null;
    end_time?: string | null;
    is_active: boolean;
    print_di_nota: boolean;
    benefit_type: string;
    discount_id?: number | null;
    discount_name?: string | null;
    discount_percentage: number;
    discount_fixed_amount: number;
    cashback_amount: number;
    bogo_product_id?: string | null;
    bogo_product_name?: string | null;
    min_purchase_amount: number;
    max_discount_amount: number;
    remarks?: string | null;
    product_ids: string[];
    customer_targets: string[];
    location_codes: string[];
    event_codes: string[];
    is_public_published?: boolean;
    show_on_cfd?: boolean;
    public_badge?: string | null;
    public_summary?: string | null;
    public_banner_url?: string | null;
    public_cta_label?: string | null;
}

export const promoEventApi = {
    listPromos: () => boFetch<{ items: DiscountRuleItem[]; count: number }>('/api/v1/backoffice/promos'),
    createPromo: (payload: {
        discount_id?: number;
        discount_name: string;
        discount_type: string;
        discount_value: number;
        secondary_discount_value?: number;
        max_discount_amount?: number;
        min_purchase_amount?: number;
        min_quantity?: number;
        max_quantity?: number | null;
        applies_to?: string;
        target_id?: string;
        is_employee_only?: boolean;
        is_first_purchase?: boolean;
        discount_code?: string;
        usage_limit?: number | null;
        customer_group?: string;
        discount_day?: string;
        is_stackable?: boolean;
        priority?: number;
        discount_start_date?: string;
        discount_end_date?: string;
        discount_start_time?: string;
        discount_end_time?: string;
        excluded_targets?: string[];
        tier2_trigger_type?: Tier2TriggerType;
        tier2_trigger_value?: number;
        tier2_apply_mode?: Tier2ApplyMode;
        is_active: boolean;
        is_public_published?: boolean;
        show_on_cfd?: boolean;
        public_badge?: string;
        public_summary?: string;
        public_banner_url?: string;
    }) =>
        boFetch<DiscountRuleItem>('/api/v1/backoffice/promos', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    togglePromo: (discountId: number, active: boolean) =>
        boFetch<{ discount_id: number; active: boolean }>(`/api/v1/backoffice/promos/${discountId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ active }),
        }),

    listPromotionPrograms: () =>
        boFetch<{ items: PromotionProgramRow[]; count: number; types: PromotionTypeOption[] }>(
            '/api/v1/backoffice/promotion-programs',
        ),
    upsertPromotionProgram: (payload: {
        promotion_id?: number;
        promotion_name: string;
        description?: string;
        promotion_type_id: number;
        start_date: string;
        end_date?: string;
        active_days?: string[];
        start_time?: string;
        end_time?: string;
        is_active: boolean;
        print_di_nota: boolean;
        benefit_type: string;
        discount_id?: number | null;
        discount_percentage: number;
        discount_fixed_amount: number;
        cashback_amount: number;
        bogo_product_id?: string;
        min_purchase_amount: number;
        max_discount_amount: number;
        remarks?: string;
        product_ids: string[];
        customer_targets: string[];
        location_codes: string[];
        event_codes: string[];
        is_public_published?: boolean;
        show_on_cfd?: boolean;
        public_badge?: string;
        public_summary?: string;
        public_banner_url?: string;
        public_cta_label?: string;
    }) =>
        boFetch<PromotionProgramRow>('/api/v1/backoffice/promotion-programs', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    setPromotionProgramStatus: (promotionId: number, isActive: boolean) =>
        boFetch<{ promotion_id: number; is_active: boolean }>(
            `/api/v1/backoffice/promotion-programs/${promotionId}/status`,
            { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) },
        ),

    listEvents: (params?: { ongoing?: boolean }) => {
        const qs = params?.ongoing ? '?ongoing=true' : '';
        return boFetch<{ items: EventItem[]; count: number }>(`/api/v1/backoffice/events${qs}`);
    },
    createEvent: (payload: {
        event_id?: number;
        kode_event?: string;
        nama_event: string;
        event_category?: string;
        booking_tier?: 'REGULAR' | 'VIP' | string;
        slot_code?: string;
        location_name?: string;
        event_desc?: string;
        event_start_date?: string;
        event_end_date?: string;
        is_all_day?: boolean;
        event_start_time?: string;
        event_end_time?: string;
        event_sls_id?: number | null;
        is_active?: boolean;
        is_current_event: boolean;
        event_status?: string;
        cancel_reason?: string;
        event_sls_comm_prctg?: number;
        promotion_ids?: number[];
        visitor_category_id?: number | null;
        visitor_org_name?: string;
        visitor_origin_city?: string;
        visitor_contact_name?: string;
        visitor_phone?: string;
        visitor_email?: string;
        visitor_count?: number;
        vehicle_type?: string;
        vehicle_count?: number;
        vehicle_breakdown?: { type: string; count: number }[];
        package_code?: string;
        package_name?: string;
        package_price_per_pax?: number;
        is_public_published?: boolean;
        show_on_cfd?: boolean;
        public_badge?: string;
        public_summary?: string;
        public_banner_url?: string;
    }) =>
        boFetch<EventItem>('/api/v1/backoffice/events', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    setEventStatus: (eventId: number, payload: { is_active: boolean; cancel_reason?: string }) =>
        boFetch<{ event_id: number; is_active: boolean }>(`/api/v1/backoffice/events/${eventId}/status`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        }),
};