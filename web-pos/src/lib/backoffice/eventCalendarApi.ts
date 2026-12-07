import { APIError } from '../api';
import { boFetch } from './client';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

export function resolvePublicMediaUrl(url?: string | null): string {
  const clean = (url ?? '').trim();
  if (!clean) return '';
  if (/^(https?:|data:|blob:)/i.test(clean)) return clean;
  if (clean.startsWith('/') && API_BASE) return `${API_BASE}${clean}`;
  return clean;
}

export type EventCategory = 'WISATA_QURAN' | 'KUNJUNGAN' | 'PAMERAN' | 'BAZAAR' | 'LAINNYA';
export type EventApprovalStatus =
  | 'PENDING_CONFIRMATION'
  | 'WAITING_PAYMENT'
  | 'PAYMENT_SUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

export interface EventPackageSKUItem {
  item_id?: number;
  kode_produk: string;
  nama_produk?: string;
  qty_per_pax: number;
  qty_fisik?: number;
  qty_booked?: number;
  qty_available?: number;
}

export interface EventStockReservationItem {
  reservation_id: number;
  event_id: number;
  booking_code?: string;
  kode_cabang: string;
  warehouse_id: number;
  kode_produk: string;
  nama_produk?: string;
  qty_reserved: number;
  status: 'SOFT_HOLD' | 'HARD_BOOKED' | 'FULFILLED' | 'RELEASED' | string;
  reserved_at: string;
  confirmed_at?: string | null;
  fulfilled_at?: string | null;
  released_at?: string | null;
  notes?: string;
}

export interface PublicBankAccountOption {
  bank_id: number;
  bank_code: string;
  bank_name: string;
  bank_branch?: string;
  bank_account_name: string;
  bank_account_number: string;
}

export interface EventPaymentConfirmation {
  confirmation_id: number;
  tenant_id: number;
  event_id: number;
  booking_code: string;
  payment_type: 'FULL' | 'DP' | 'SETTLEMENT' | string;
  payment_channel: string;
  amount: number;
  destination_bank_id?: number | null;
  destination_bank?: string;
  destination_account?: string;
  sender_bank?: string;
  sender_name: string;
  transfer_date: string;
  reference_no?: string;
  proof_file_url?: string;
  payer_notes?: string;
  verification_status: 'PENDING_FINANCE' | 'VERIFIED' | 'REJECTED' | string;
  verified_by?: string;
  verified_at?: string | null;
  bank_mutation_ref?: string;
  finance_notes?: string;
  rejection_reason?: string;
  submitted_at: string;
  nama_event?: string;
  visitor_org_name?: string;
  visitor_contact_name?: string;
  visitor_phone?: string;
  visit_date?: string;
  slot_code?: string;
  package_name?: string;
  visitor_count?: number;
  estimated_package_total?: number;
  event_paid_amount?: number;
  event_payment_status?: string;
  event_approval_status?: string;
  stock_reservation_status?: string;
  payment_deadline_at?: string | null;
  payment_timer_paused?: boolean;
}

export interface FinanceVerifyPaymentResult {
  confirmation: EventPaymentConfirmation;
  event: EventCalendarItem;
  wa_status: string;
  wa_detail: string;
  wa_url?: string;
  wa_message?: string;
}

export interface EventSlotTemplate {
  slot_id: number;
  tenant_id?: number | null;
  event_category: EventCategory | string;
  slot_code: string;
  slot_label: string;
  slot_type?: 'REGULAR' | 'NIGHT' | string;
  start_time: string;
  end_time: string;
  min_participants: number;
  max_participants: number;
  active_days?: string[];
  is_active: boolean;
  sort_order: number;
}

export interface EventPackageItem {
  package_id: number;
  tenant_id?: number | null;
  event_category: EventCategory | string;
  package_code: string;
  package_name: string;
  description?: string;
  price_per_pax: number;
  package_tier?: 'REGULAR' | 'VIP' | 'ALL' | string;
  is_available: boolean;
  is_active: boolean;
  sort_order: number;
  kode_paket?: string;
  default_kode_cabang?: string;
  default_warehouse_id?: number | null;
  items?: EventPackageSKUItem[];
  available_pax_capacity?: number | null;
}

export type VisitorCategoryGroup = 'PENDIDIKAN' | 'KEAGAMAAN' | 'KOMUNITAS_INSTANSI';

export interface VisitorGroupCategory {
  category_id: number;
  tenant_id?: number | null;
  category_code: string;
  category_name: string;
  category_group: VisitorCategoryGroup | string;
  description?: string;
  sort_order: number;
  is_active: boolean;
  visit_count: number;
}

export interface PublicCategoryVisitItem {
  event_id: number;
  visitor_org_name: string;
  visitor_origin_city?: string;
  visit_date: string;
  slot_code?: string;
  start_time?: string;
  end_time?: string;
  visitor_count: number;
  visitor_category_name?: string;
  booking_tier?: string;
}

export type LPSectionKey =
  | 'announcement'
  | 'hero'
  | 'stats'
  | 'highlights'
  | 'audiences'
  | 'promos'
  | 'packages'
  | 'itinerary'
  | 'gallery'
  | 'testimonials'
  | 'faq'
  | 'location'
  | 'footer';

export type LPReorderableSectionKey =
  | 'hero'
  | 'highlights'
  | 'audiences'
  | 'promos'
  | 'calendar'
  | 'packages'
  | 'itinerary'
  | 'gallery'
  | 'testimonials'
  | 'faq_location';

export const DEFAULT_LP_SECTION_ORDER: LPReorderableSectionKey[] = [
  'hero',
  'highlights',
  'audiences',
  'promos',
  'calendar',
  'packages',
  'itinerary',
  'gallery',
  'testimonials',
  'faq_location',
];

export function resolveLPSectionOrder(raw?: string[] | null): LPReorderableSectionKey[] {
  const validSet = new Set<string>(DEFAULT_LP_SECTION_ORDER);
  const out: LPReorderableSectionKey[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (validSet.has(item) && !out.includes(item as LPReorderableSectionKey)) {
        out.push(item as LPReorderableSectionKey);
      }
    }
  }
  for (const def of DEFAULT_LP_SECTION_ORDER) {
    if (!out.includes(def)) out.push(def);
  }
  return out;
}

export function isLPSectionVisible(cms: Partial<LPCMSConfig> | undefined | null, key: LPSectionKey): boolean {
  if (!cms) return true;
  if (key === 'promos' && cms.show_promo_section === false) return false;
  if (key === 'packages' && cms.show_packages_section === false) return false;
  const map = cms.section_visibility;
  if (map && typeof map[key] === 'boolean') return map[key];
  return true;
}

export interface EventCalendarItem {
  event_id: number;
  tenant_id?: number | null;
  kode_event: string;
  booking_code?: string;
  nama_event: string;
  event_category: EventCategory | string;
  booking_tier?: 'REGULAR' | 'VIP' | string;
  event_desc?: string;
  event_start_date: string;
  event_end_date: string;
  is_all_day: boolean;
  slot_code?: string;
  event_start_time?: string;
  event_end_time?: string;
  location_name?: string;
  visitor_category_id?: number | null;
  visitor_category_name?: string;
  visitor_org_name?: string;
  visitor_origin_city?: string;
  visitor_contact_name?: string;
  visitor_phone?: string;
  visitor_email?: string;
  visitor_count: number;
  vehicle_type?: string;
  vehicle_count: number;
  package_code?: string;
  package_name?: string;
  package_price_per_pax: number;
  estimated_package_total: number;
  payment_status?: 'UNPAID' | 'WAITING_VERIFICATION' | 'DP_PAID' | 'PAID' | string;
  dp_amount?: number;
  paid_amount?: number;
  payment_notes?: string;
  payment_deadline_at?: string | null;
  payment_timer_paused?: boolean;
  payment_timer_remaining_sec?: number | null;
  last_confirmed_at?: string | null;
  stock_reservation_status?: 'NONE' | 'SOFT_HOLD' | 'HARD_BOOKED' | 'FULFILLED' | 'RELEASED' | string;
  pending_payment_count?: number;
  referral_sources?: string[];
  data_confirmed?: boolean;
  approval_status: EventApprovalStatus | string;
  is_public_published: boolean;
  source_channel: string;
  is_active: boolean;
  event_status: string;
  event_sls_id?: number | null;
  pic_name?: string;
  pic_type?: string;
  event_sls_comm_prctg: number;
  approved_by?: string;
  approved_at?: string | null;
  approval_notes?: string;
  cancel_reason?: string;
  wa_notified_at?: string | null;
  wa_notification_status?: string;
  reschedule_count?: number;
  rescheduled_from_date?: string;
  rescheduled_from_slot?: string;
  reschedule_reason?: string;
  reschedule_requested_date?: string;
  reschedule_requested_slot?: string;
  reschedule_request_status?: string;
  checked_in_at?: string | null;
  checked_in_by?: string;
  promotion_ids?: number[];
  created_at?: string | null;
}

export interface LPCMSStatItem {
  value: string;
  label: string;
}

export interface LPCMSItineraryItem {
  step: number;
  title: string;
  duration: string;
  description: string;
}

export interface LPCMSGalleryItem {
  image_url: string;
  caption: string;
}

export interface LPCMSTestimonialItem {
  name: string;
  organization: string;
  quote: string;
  rating: number;
}

export interface LPCMSFAQItem {
  question: string;
  answer: string;
}

export interface LPCMSHighlightItem {
  icon: 'shield' | 'award' | 'building' | 'book' | 'users' | 'sparkles' | string;
  badge: string;
  title: string;
  description: string;
}

export interface LPCMSSocialLinks {
  website?: string;
  instagram?: string;
  youtube?: string;
  facebook?: string;
  tiktok?: string;
}

export interface LPCMSConfig {
  cms_id: number;
  tenant_id?: number | null;
  slug: string;
  is_published: boolean;
  theme_accent: 'syaamil' | 'emerald' | 'indigo' | 'amber' | 'teal' | 'blue' | string;
  brand_logo_url?: string;
  secondary_logo_url?: string;
  brand_name?: string;
  brand_tagline?: string;
  main_website_url?: string;
  main_website_label?: string;
  announcement_text?: string;
  hero_badge: string;
  hero_title: string;
  hero_subtitle: string;
  hero_image_url?: string;
  hero_video_url?: string;
  favicon_url?: string;
  hero_cta_label: string;
  stats: LPCMSStatItem[];
  highlights?: LPCMSHighlightItem[];
  target_audiences?: string[];
  show_promo_section: boolean;
  promo_section_title: string;
  promo_section_subtitle: string;
  show_upcoming_promos: boolean;
  show_packages_section: boolean;
  itinerary: LPCMSItineraryItem[];
  gallery: LPCMSGalleryItem[];
  testimonials: LPCMSTestimonialItem[];
  faqs: LPCMSFAQItem[];
  location_address: string;
  maps_url: string;
  maps_embed_url?: string;
  cs_whatsapp: string;
  cs_phone?: string;
  cs_email?: string;
  cs_operational_hours: string;
  social_links?: LPCMSSocialLinks;
  footer_description?: string;
  seo_title?: string;
  seo_description?: string;
  seo_og_image_url?: string;
  section_visibility?: Record<string, boolean>;
  section_order?: string[];
  min_lead_days: number;
  max_bus_parking_per_day: number;
  allow_self_reschedule: boolean;
  reschedule_min_days_before: number;
  operational_days?: string[];
  allow_vip_booking?: boolean;
  vip_allowed_days?: string[];
  vip_min_participants?: number;
  vip_max_participants?: number;
  vip_earliest_time?: string;
  vip_latest_time?: string;
  vip_description?: string;
  updated_by?: string;
  updated_at?: string | null;
}

export interface PublicPromoHighlight {
  promotion_id: number;
  promotion_name: string;
  promotion_type_name: string;
  benefit_type: string;
  benefit_summary: string;
  public_badge: string;
  public_summary: string;
  public_banner_url?: string;
  public_cta_label?: string;
  start_date: string;
  end_date?: string;
  is_evergreen: boolean;
  active_days: string[];
  start_time?: string;
  end_time?: string;
  discount_code?: string;
  bogo_product_name?: string;
  min_purchase_amount: number;
  is_active_today: boolean;
  is_upcoming: boolean;
}

export interface PromoCalendarItem {
  promotion_id: number;
  promotion_name: string;
  promotion_type_name: string;
  benefit_type: string;
  benefit_summary: string;
  start_date: string;
  end_date?: string;
  is_evergreen: boolean;
  active_days: string[];
  start_time?: string;
  end_time?: string;
  is_active: boolean;
  is_public_published: boolean;
  is_employee_only: boolean;
  public_badge?: string;
  discount_code?: string;
  event_codes?: string[];
}

export interface EventBlackoutDate {
  blackout_id: number;
  tenant_id?: number | null;
  event_category: string;
  blackout_date: string;
  slot_code?: string;
  reason: string;
  is_active: boolean;
  created_by?: string;
  created_at?: string | null;
}

export interface PublicCalendarSlotStatus {
  slot_code: string;
  slot_label: string;
  start_time: string;
  end_time: string;
  min_participants: number;
  max_participants: number;
  status: 'AVAILABLE' | 'PENDING_CONFIRMATION' | 'LOCKED' | 'BLACKOUT';
  pending_count: number;
  locked_label?: string;
  blackout_reason?: string;
}

export interface PublicCalendarDay {
  date: string;
  day_code?: string;
  is_operational_day?: boolean;
  allow_vip_day?: boolean;
  vip_booked_count?: number;
  is_blackout_day?: boolean;
  blackout_reason?: string;
  booked_buses?: number;
  promo_badges?: string[];
  slots: PublicCalendarSlotStatus[];
}

export interface PublicWisataQuranCalendarResult {
  tenant_id: number;
  month: string;
  today_wib: string;
  min_lead_days?: number;
  max_bus_parking_per_day?: number;
  operational_days?: string[];
  allow_vip_booking?: boolean;
  vip_allowed_days?: string[];
  vip_min_participants?: number;
  vip_max_participants?: number;
  vip_earliest_time?: string;
  vip_latest_time?: string;
  vip_description?: string;
  next_available_date?: string;
  next_available_slot?: string;
  slots: EventSlotTemplate[];
  packages: EventPackageItem[];
  visitor_categories?: VisitorGroupCategory[];
  promotions?: PublicPromoHighlight[];
  days: PublicCalendarDay[];
}

export interface PublicBookingStatusResult {
  booking_code: string;
  booking_tier?: 'REGULAR' | 'VIP' | string;
  nama_event: string;
  visitor_category_id?: number | null;
  visitor_category_name?: string;
  visit_date: string;
  slot_code: string;
  slot_label: string;
  start_time: string;
  end_time: string;
  visitor_org_name: string;
  visitor_origin_city?: string;
  visitor_contact_name: string;
  visitor_email?: string;
  visitor_count: number;
  vehicle_type?: string;
  vehicle_count: number;
  package_code?: string;
  package_name?: string;
  package_price_per_pax: number;
  estimated_package_total: number;
  payment_status?: 'UNPAID' | 'WAITING_VERIFICATION' | 'DP_PAID' | 'PAID' | string;
  dp_amount?: number;
  paid_amount?: number;
  payment_notes?: string;
  payment_deadline_at?: string | null;
  payment_timer_paused?: boolean;
  payment_timer_remaining_sec?: number | null;
  last_confirmed_at?: string | null;
  stock_reservation_status?: 'NONE' | 'SOFT_HOLD' | 'HARD_BOOKED' | 'FULFILLED' | 'RELEASED' | string;
  pending_payment_count?: number;
  referral_sources?: string[];
  approval_status: EventApprovalStatus | string;
  status_label: string;
  pic_name?: string;
  approved_by?: string;
  approved_at?: string | null;
  approval_notes?: string;
  cancel_reason?: string;
  reschedule_count?: number;
  rescheduled_from_date?: string;
  rescheduled_from_slot?: string;
  reschedule_reason?: string;
  reschedule_requested_date?: string;
  reschedule_requested_slot?: string;
  reschedule_request_status?: string;
  checked_in_at?: string | null;
  hold_expires_at?: string | null;
  payment_confirmations?: EventPaymentConfirmation[];
  bank_accounts?: PublicBankAccountOption[];
  stock_reservations?: EventStockReservationItem[];
  status_url?: string;
  wa_status?: 'SENT_GATEWAY' | 'MANUAL_LINK' | 'SKIPPED' | 'FAILED' | string;
  wa_detail?: string;
  wa_url?: string;
}

export interface EventApprovalDecisionResult {
  event: EventCalendarItem;
  wa_status: 'SENT_GATEWAY' | 'MANUAL_LINK' | 'SKIPPED' | 'FAILED' | string;
  wa_detail: string;
  wa_url?: string;
  wa_message?: string;
}

async function publicFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new APIError(
      res.status,
      String(json.error ?? 'API_ERROR'),
      String(json.message ?? `HTTP ${res.status}`),
    );
  }
  return (json.data ?? json) as T;
}

export const publicWisataQuranApi = {
  getCMS: (tenantId?: number, slug = 'wisata-quran') => {
    const qs = new URLSearchParams();
    qs.set('slug', slug);
    if (tenantId && tenantId > 0) qs.set('tenant_id', String(tenantId));
    return publicFetch<LPCMSConfig>(`/api/v1/public/wisata-quran/cms?${qs.toString()}`);
  },

  getPromotions: (includeUpcoming = true) =>
    publicFetch<{ items: PublicPromoHighlight[]; count: number }>(
      `/api/v1/public/wisata-quran/promotions?include_upcoming=${includeUpcoming ? 'true' : 'false'}`,
    ),

  getCalendar: (month?: string, tenantId?: number) => {
    const qs = new URLSearchParams();
    if (month) qs.set('month', month);
    if (tenantId && tenantId > 0) qs.set('tenant_id', String(tenantId));
    return publicFetch<PublicWisataQuranCalendarResult>(`/api/v1/public/wisata-quran/calendar?${qs.toString()}`);
  },

  getVisitorCategories: (tenantId?: number) => {
    const qs = new URLSearchParams();
    if (tenantId && tenantId > 0) qs.set('tenant_id', String(tenantId));
    return publicFetch<{ items: VisitorGroupCategory[]; count: number }>(
      `/api/v1/public/wisata-quran/visitor-categories?${qs.toString()}`,
    );
  },

  getVisitsByCategory: (categoryId: number, tenantId?: number) => {
    const qs = new URLSearchParams();
    if (tenantId && tenantId > 0) qs.set('tenant_id', String(tenantId));
    return publicFetch<{ items: PublicCategoryVisitItem[]; count: number }>(
      `/api/v1/public/wisata-quran/visitor-categories/${categoryId}/visits?${qs.toString()}`,
    );
  },

  submitBooking: (payload: {
    tenant_id?: number;
    booking_tier?: 'REGULAR' | 'VIP';
    visit_date: string;
    slot_code?: string;
    custom_start_time?: string;
    custom_end_time?: string;
    visitor_category_id?: number | null;
    visitor_org_name: string;
    visitor_origin_city: string;
    visitor_contact_name: string;
    visitor_phone: string;
    visitor_email: string;
    visitor_count: number;
    vehicle_type: string;
    vehicle_count: number;
    vehicle_breakdown?: { type: string; count: number }[];
    package_code: string;
    referral_sources: string[];
    data_confirmed: boolean;
    notes?: string;
    public_base_url?: string;
  }) =>
    publicFetch<PublicBookingStatusResult>('/api/v1/public/wisata-quran/bookings', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        public_base_url:
          payload.public_base_url || (typeof window !== 'undefined' ? window.location.origin : undefined),
      }),
    }),

  getBookingStatus: (bookingCode: string) =>
    publicFetch<PublicBookingStatusResult>(
      `/api/v1/public/wisata-quran/bookings/${encodeURIComponent(bookingCode.trim())}`,
    ),

  requestReschedule: (
    bookingCode: string,
    payload: {
      phone_last4: string;
      requested_date: string;
      requested_slot_code: string;
      reason?: string;
    },
  ) =>
    publicFetch<PublicBookingStatusResult>(
      `/api/v1/public/wisata-quran/bookings/${encodeURIComponent(bookingCode.trim())}/reschedule-request`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  uploadPaymentProof: async (bookingCode: string, file: File): Promise<{ proof_url: string }> => {
    const fd = new FormData();
    fd.append('proof', file);
    const res = await fetch(
      `${API_BASE}/api/v1/public/wisata-quran/bookings/${encodeURIComponent(bookingCode.trim())}/payment-proof`,
      { method: 'POST', body: fd },
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new APIError(
        res.status,
        String(json.error ?? 'UPLOAD_ERROR'),
        String(json.message ?? `HTTP ${res.status}`),
      );
    }
    return (json.data ?? json) as { proof_url: string };
  },

  submitPaymentConfirmation: (
    bookingCode: string,
    payload: {
      payment_type: 'FULL' | 'DP' | 'SETTLEMENT';
      payment_channel?: string;
      amount: number;
      destination_bank_id?: number | null;
      destination_bank?: string;
      destination_account?: string;
      sender_bank?: string;
      sender_name: string;
      transfer_date?: string;
      reference_no?: string;
      proof_file_url?: string;
      payer_notes?: string;
    },
  ) =>
    publicFetch<EventPaymentConfirmation>(
      `/api/v1/public/wisata-quran/bookings/${encodeURIComponent(bookingCode.trim())}/payment-confirmations`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
};

export const eventCalendarApi = {
  listEventCalendar: (params?: {
    month?: string;
    category?: string;
    approval_status?: string;
    pic_id?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.month) qs.set('month', params.month);
    if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
    if (params?.approval_status && params.approval_status !== 'ALL') {
      qs.set('approval_status', params.approval_status);
    }
    if (params?.pic_id && params.pic_id > 0) qs.set('pic_id', String(params.pic_id));
    return boFetch<{ items: EventCalendarItem[]; count: number }>(
      `/api/v1/backoffice/event-calendar?${qs.toString()}`,
    );
  },

  upsertEventCalendarItem: (payload: {
    event_id?: number;
    kode_event?: string;
    nama_event: string;
    event_category: EventCategory;
    booking_tier?: 'REGULAR' | 'VIP' | string;
    event_desc?: string;
    event_start_date: string;
    event_end_date?: string;
    is_all_day?: boolean;
    slot_code?: string;
    event_start_time?: string;
    event_end_time?: string;
    location_name?: string;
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
    referral_sources?: string[];
    event_sls_id?: number | null;
    event_sls_comm_prctg?: number;
    approval_status?: EventApprovalStatus;
    is_public_published?: boolean;
    promotion_ids?: number[];
  }) =>
    boFetch<EventCalendarItem>('/api/v1/backoffice/event-calendar', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  decideEventBooking: (
    eventId: number,
    payload: {
      action: 'APPROVE' | 'REJECT' | 'CANCEL' | 'ASSIGN_PIC';
      event_sls_id?: number | null;
      event_sls_comm_prctg?: number;
      location_name?: string;
      notes?: string;
      send_whatsapp?: boolean;
      promotion_ids?: number[];
    },
  ) =>
    boFetch<EventApprovalDecisionResult>(`/api/v1/backoffice/event-calendar/${eventId}/decision`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listEventSlots: (category = 'WISATA_QURAN') =>
    boFetch<{ items: EventSlotTemplate[]; count: number }>(
      `/api/v1/backoffice/event-calendar/slots?category=${encodeURIComponent(category)}`,
    ),

  upsertEventSlot: (payload: {
    slot_id?: number;
    event_category?: string;
    slot_code?: string;
    slot_label: string;
    slot_type?: 'REGULAR' | 'NIGHT' | string;
    start_time: string;
    end_time: string;
    min_participants?: number;
    max_participants: number;
    active_days?: string[];
    is_active?: boolean;
    sort_order?: number;
  }) =>
    boFetch<EventSlotTemplate>('/api/v1/backoffice/event-calendar/slots', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listEventPackages: (category = 'WISATA_QURAN') =>
    boFetch<{ items: EventPackageItem[]; count: number }>(
      `/api/v1/backoffice/event-calendar/packages?category=${encodeURIComponent(category)}`,
    ),

  upsertEventPackage: (payload: {
    package_id?: number;
    event_category?: string;
    package_code?: string;
    package_name: string;
    description?: string;
    price_per_pax: number;
    package_tier?: 'REGULAR' | 'VIP' | 'ALL' | string;
    is_available?: boolean;
    is_active?: boolean;
    sort_order?: number;
    kode_paket?: string;
    default_kode_cabang?: string;
    default_warehouse_id?: number | null;
    items?: { kode_produk: string; qty_per_pax: number }[];
  }) =>
    boFetch<EventPackageItem>('/api/v1/backoffice/event-calendar/packages', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listEventPayments: (params?: { status?: string; event_id?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.event_id && params.event_id > 0) qs.set('event_id', String(params.event_id));
    return boFetch<{ items: EventPaymentConfirmation[]; count: number }>(
      `/api/v1/backoffice/event-payments?${qs.toString()}`,
    );
  },

  verifyEventPayment: (
    confirmationId: number,
    payload: {
      action: 'APPROVE' | 'REJECT';
      bank_mutation_ref?: string;
      finance_notes?: string;
      rejection_reason?: string;
      send_whatsapp?: boolean;
    },
  ) =>
    boFetch<FinanceVerifyPaymentResult>(`/api/v1/backoffice/event-payments/${confirmationId}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listEventStockReservations: (eventId: number) =>
    boFetch<{ items: EventStockReservationItem[]; count: number }>(
      `/api/v1/backoffice/event-calendar/${eventId}/stock-reservations`,
    ),

  expireOverdueEvents: () =>
    boFetch<{ expired_count: number }>('/api/v1/backoffice/event-calendar/expire-overdue', {
      method: 'POST',
    }),

  listVisitorCategories: () =>
    boFetch<{ items: VisitorGroupCategory[]; count: number }>('/api/v1/backoffice/event-calendar/visitor-categories'),

  upsertVisitorCategory: (payload: {
    category_id?: number;
    category_code?: string;
    category_name: string;
    category_group?: VisitorCategoryGroup | string;
    description?: string;
    sort_order?: number;
    is_active?: boolean;
  }) =>
    boFetch<VisitorGroupCategory>('/api/v1/backoffice/event-calendar/visitor-categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listPromoCalendar: (month?: string) => {
    const qs = month ? `?month=${encodeURIComponent(month)}` : '';
    return boFetch<{ items: PromoCalendarItem[]; count: number }>(
      `/api/v1/backoffice/event-calendar/promotions${qs}`,
    );
  },

  listBlackouts: (params?: { month?: string; category?: string }) => {
    const qs = new URLSearchParams();
    if (params?.month) qs.set('month', params.month);
    if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
    return boFetch<{ items: EventBlackoutDate[]; count: number }>(
      `/api/v1/backoffice/event-calendar/blackouts?${qs.toString()}`,
    );
  },

  upsertBlackout: (payload: {
    blackout_id?: number;
    event_category?: string;
    blackout_date: string;
    slot_code?: string;
    reason: string;
    is_active?: boolean;
  }) =>
    boFetch<EventBlackoutDate>('/api/v1/backoffice/event-calendar/blackouts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteBlackout: (blackoutId: number) =>
    boFetch<{ deleted: boolean; blackout_id: number }>(
      `/api/v1/backoffice/event-calendar/blackouts/${blackoutId}`,
      { method: 'DELETE' },
    ),

  rescheduleEvent: (
    eventId: number,
    payload: {
      new_date: string;
      new_slot_code: string;
      reason?: string;
      send_whatsapp?: boolean;
    },
  ) =>
    boFetch<EventApprovalDecisionResult>(`/api/v1/backoffice/event-calendar/${eventId}/reschedule`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  checkInEvent: (eventId: number) =>
    boFetch<EventCalendarItem>(`/api/v1/backoffice/event-calendar/${eventId}/check-in`, {
      method: 'POST',
    }),

  sendReminderWA: (eventId: number) =>
    boFetch<EventApprovalDecisionResult>(`/api/v1/backoffice/event-calendar/${eventId}/reminder-wa`, {
      method: 'POST',
    }),

  getLPCMS: (slug = 'wisata-quran') =>
    boFetch<LPCMSConfig>(`/api/v1/backoffice/event-calendar/cms?slug=${encodeURIComponent(slug)}`),

  upsertLPCMS: (payload: Partial<LPCMSConfig> & { slug?: string }) =>
    boFetch<LPCMSConfig>('/api/v1/backoffice/event-calendar/cms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadLPCMSMedia: (file: File): Promise<{ media_url: string }> => {
    const fd = new FormData();
    fd.append('file', file);
    return boFetch<{ media_url: string }>('/api/v1/backoffice/event-calendar/cms/upload-media', {
      method: 'POST',
      body: fd,
    });
  },
};
