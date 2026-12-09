import type { PaymentRuleCondition } from '../../types/pos';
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
    applies_to: string; // all, product, category, classification, classification_category, invoice
    target_id: string | null;
    target_classifications?: string[];
    target_categories?: string[];
    target_product_codes?: string[];
    is_employee_only: boolean;
    is_first_purchase?: boolean;
    discount_code: string | null;
    usage_limit?: number | null;
    used_count?: number;
    max_total_redemptions?: number | null;
    used_redemptions?: number;
    max_per_customer?: number | null;
    max_budget_amount?: number | null;
    used_budget_amount?: number;
    min_margin_pct?: number | null;
    outlet_codes?: string[];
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
  allowed_payment_rules?: PaymentRuleCondition[];
  excluded_payment_methods?: string[];
  payment_match_mode?: 'FULL' | 'PROPORTIONAL';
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
    payment_status?: 'UNPAID' | 'DP_PAID' | 'PAID' | string;
    dp_amount?: number;
    paid_amount?: number;
    payment_notes?: string | null;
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
        target_classifications?: string[];
        target_categories?: string[];
        target_product_codes?: string[];
        is_employee_only?: boolean;
        is_first_purchase?: boolean;
        discount_code?: string;
        usage_limit?: number | null;
        max_total_redemptions?: number | null;
        max_per_customer?: number | null;
        max_budget_amount?: number | null;
        min_margin_pct?: number | null;
        outlet_codes?: string[];
        customer_group?: string;
        discount_day?: string;
        is_stackable?: boolean;
        priority?: number;
        discount_start_date?: string;
        discount_end_date?: string;
        discount_start_time?: string;
        discount_end_time?: string;
        excluded_targets?: string[];
  allowed_payment_rules?: PaymentRuleCondition[];
  excluded_payment_methods?: string[];
  payment_match_mode?: 'FULL' | 'PROPORTIONAL';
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
    updateEventPayment: (
        eventId: number,
        payload: {
            payment_status: 'UNPAID' | 'DP_PAID' | 'PAID';
            dp_amount: number;
            paid_amount: number;
            payment_notes?: string;
        },
    ) =>
        boFetch<{ event_id: number; payment_status: string; dp_amount: number; paid_amount: number }>(
            `/api/v1/backoffice/events/${eventId}/payment`,
            { method: 'PATCH', body: JSON.stringify(payload) },
        ),
    simulatePromoCart: (payload: {
        kode_pameran?: string;
        kode_cabang?: string;
        cust_kode?: string;
        is_employee?: boolean;
        event_code?: string;
        promo_code?: string;
        items: { kode_produk: string; qty: number }[];
    }) =>
        boFetch<PromoSimulateResult>('/api/v1/backoffice/promos/simulate', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    getPromoEventAnalytics: (params?: { date_from?: string; date_to?: string }) => {
        const qs = new URLSearchParams();
        if (params?.date_from) qs.set('date_from', params.date_from);
        if (params?.date_to) qs.set('date_to', params.date_to);
        return boFetch<PromoEventAnalyticsResult>(`/api/v1/backoffice/promos/analytics?${qs.toString()}`);
    },
    listPromoVouchers: (params?: { batch_code?: string; status?: string; event_id?: number }) => {
        const qs = new URLSearchParams();
        if (params?.batch_code) qs.set('batch_code', params.batch_code);
        if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
        if (params?.event_id && params.event_id > 0) qs.set('event_id', String(params.event_id));
        return boFetch<{ items: PromoVoucherItem[]; count: number }>(
            `/api/v1/backoffice/promos/vouchers?${qs.toString()}`,
        );
    },
    generatePromoVoucherBatch: (payload: {
        batch_name: string;
        prefix?: string;
        quantity: number;
        discount_id?: number | null;
        promotion_id?: number | null;
        event_id?: number | null;
        discount_type: 'percentage' | 'fixed';
        discount_value: number;
        max_discount_amount?: number;
        min_purchase_amount?: number;
        max_uses?: number;
        expires_at?: string;
        recipient_name?: string;
    }) =>
        boFetch<{ batch_code: string; items: PromoVoucherItem[]; count: number }>(
            '/api/v1/backoffice/promos/vouchers/batch',
            { method: 'POST', body: JSON.stringify(payload) },
        ),
    revokePromoVoucher: (voucherId: number) =>
        boFetch<{ voucher_id: number; status: string }>(
            `/api/v1/backoffice/promos/vouchers/${voucherId}/revoke`,
            { method: 'PATCH' },
        ),
};

export interface PromoVoucherItem {
    voucher_id: number;
    tenant_id: number;
    voucher_code: string;
    batch_code: string;
    batch_name: string;
    discount_id?: number | null;
    promotion_id?: number | null;
    event_id?: number | null;
    event_name?: string;
    discount_type: 'percentage' | 'fixed' | string;
    discount_value: number;
    max_discount_amount: number;
    min_purchase_amount: number;
    max_uses: number;
    used_count: number;
    expires_at?: string | null;
    recipient_name?: string;
    status: 'ACTIVE' | 'REDEEMED' | 'REVOKED' | 'EXPIRED' | string;
    redeemed_at?: string | null;
    redeemed_by?: string;
    redeemed_invoice?: string;
    created_by?: string;
    created_at: string;
}

export interface PromoSimulateMarginLine {
    kode_produk: string;
    nama_produk: string;
    qty: number;
    gross_unit_price: number;
    net_unit_price: number;
    unit_hpp: number;
    line_net_total: number;
    line_hpp_total: number;
    margin_amount: number;
    margin_pct: number;
    below_hpp: boolean;
}

export interface PromoSimulateResult {
    reprice: {
        items: {
            seq: number;
            kode_produk: string;
            nama_produk: string;
            qty: number;
            harga: number;
            diskon_persen: number;
            diskon_angka: number;
            harga_net: number;
            total: number;
            is_promo_bonus?: boolean;
            promo_label?: string;
            discount_source?: string;
        }[];
        applied_promo_code?: string;
        subtotal: number;
        item_discount_total: number;
        cart_discount_total: number;
        total_discount: number;
        grand_total: number;
        alerts?: { type: string; title: string; message: string; kode_produk?: string }[];
        applied_discounts?: {
            apply_stage: string;
            priority: number;
            discount_name: string;
            base_amount: number;
            discount_amount: number;
            kode_produk?: string;
        }[];
    };
    margin_lines: PromoSimulateMarginLine[];
    total_hpp: number;
    total_net_revenue: number;
    total_margin: number;
    overall_margin_pct: number;
    has_below_hpp_line: boolean;
}

export interface EventROIRow {
    event_id: number;
    kode_event: string;
    nama_event: string;
    event_category: string;
    booking_tier: string;
    visitor_category_name: string;
    event_start_date: string;
    visitor_count: number;
    estimated_package_total: number;
    actual_transactions: number;
    actual_revenue: number;
    actual_discount: number;
    spend_per_pax: number;
    commission_pct: number;
    estimated_commission: number;
    payment_status: string;
    dp_amount: number;
    paid_amount: number;
    payment_notes: string;
}

export interface TierROISummary {
    booking_tier: string;
    event_count: number;
    total_pax: number;
    estimated_total: number;
    actual_tx_count: number;
    actual_revenue: number;
    avg_per_event: number;
}

export interface CategoryROISummary {
    category_id: number;
    category_code: string;
    category_name: string;
    category_group: string;
    visit_count: number;
    regular_count: number;
    vip_count: number;
    total_pax: number;
    actual_revenue: number;
}

export interface DiscountBudgetRow {
    discount_id: number;
    discount_name: string;
    discount_type: string;
    discount_value: number;
    is_active: boolean;
    max_total_redemptions?: number | null;
    used_redemptions: number;
    max_budget_amount?: number | null;
    used_budget_amount: number;
    min_margin_pct?: number | null;
    utilization_pct: number;
}

export interface UpcomingVisitReminder {
    event_id: number;
    kode_event: string;
    nama_event: string;
    booking_tier: string;
    event_start_date: string;
    days_until: number;
    slot_code: string;
    start_time: string;
    end_time: string;
    visitor_org_name: string;
    visitor_category_name: string;
    visitor_contact_name: string;
    visitor_phone: string;
    visitor_count: number;
    vehicle_type: string;
    vehicle_count: number;
    estimated_package_total: number;
    payment_status: string;
    paid_amount: number;
    wa_notified: boolean;
}

export interface PromoEventAnalyticsResult {
    date_from: string;
    date_to: string;
    total_event_revenue: number;
    total_discount_subsidy: number;
    total_transactions: number;
    promo_roi_ratio: number;
    total_estimated_package: number;
    total_paid_package: number;
    active_voucher_count: number;
    redeemed_voucher_count: number;
    tier_summaries: TierROISummary[];
    category_summaries: CategoryROISummary[];
    top_events: EventROIRow[];
    discount_budgets: DiscountBudgetRow[];
    upcoming_reminders: UpcomingVisitReminder[];
}