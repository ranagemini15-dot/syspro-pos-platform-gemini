package domain

import "time"

const (
	EventCategoryWisataQuran = "WISATA_QURAN"
	EventCategoryKunjungan   = "KUNJUNGAN"
	EventCategoryPameran     = "PAMERAN"
	EventCategoryBazaar      = "BAZAAR"
	EventCategoryLainnya     = "LAINNYA"

	EventApprovalPending   = "PENDING_CONFIRMATION"
	EventApprovalApproved  = "APPROVED"
	EventApprovalRejected  = "REJECTED"
	EventApprovalCancelled = "CANCELLED"

	PublicSlotAvailable = "AVAILABLE"
	PublicSlotPending   = "PENDING_CONFIRMATION"
	PublicSlotLocked    = "LOCKED"
	PublicSlotBlackout  = "BLACKOUT"
	PublicSlotClosedDay = "CLOSED_DAY"

	BookingTierRegular = "REGULAR"
	BookingTierVIP     = "VIP"
)

type EventSlotTemplate struct {
	SlotID          int64    `json:"slot_id"`
	TenantID        *int64   `json:"tenant_id,omitempty"`
	EventCategory   string   `json:"event_category"`
	SlotCode        string   `json:"slot_code"`
	SlotLabel       string   `json:"slot_label"`
	SlotType        string   `json:"slot_type"` // REGULAR | NIGHT
	StartTime       string   `json:"start_time"`
	EndTime         string   `json:"end_time"`
	MinParticipants int      `json:"min_participants"`
	MaxParticipants int      `json:"max_participants"`
	ActiveDays      []string `json:"active_days"` // empty = inherits operational_days
	IsActive        bool     `json:"is_active"`
	SortOrder       int      `json:"sort_order"`
}

type EventSlotTemplateUpsertInput struct {
	SlotID          int64    `json:"slot_id"`
	EventCategory   string   `json:"event_category"`
	SlotCode        string   `json:"slot_code"`
	SlotLabel       string   `json:"slot_label" binding:"required"`
	SlotType        string   `json:"slot_type"`
	StartTime       string   `json:"start_time" binding:"required"`
	EndTime         string   `json:"end_time" binding:"required"`
	MinParticipants int      `json:"min_participants"`
	MaxParticipants int      `json:"max_participants"`
	ActiveDays      []string `json:"active_days"`
	IsActive        *bool    `json:"is_active"`
	SortOrder       int      `json:"sort_order"`
}

type EventPackageItem struct {
	PackageID            int64                 `json:"package_id"`
	TenantID             *int64                `json:"tenant_id,omitempty"`
	EventCategory        string                `json:"event_category"`
	PackageCode          string                `json:"package_code"`
	PackageName          string                `json:"package_name"`
	Description          string                `json:"description,omitempty"`
	PricePerPax          float64               `json:"price_per_pax"`
	PackageTier          string                `json:"package_tier"` // REGULAR | VIP | ALL
	IsAvailable          bool                  `json:"is_available"`
	IsActive             bool                  `json:"is_active"`
	SortOrder            int                   `json:"sort_order"`
	KodePaket            string                `json:"kode_paket,omitempty"`
	DefaultKodeCabang    string                `json:"default_kode_cabang,omitempty"`
	DefaultWarehouseID   *int64                `json:"default_warehouse_id,omitempty"`
	Items                []EventPackageSKUItem `json:"items,omitempty"`
	AvailablePaxCapacity *int                  `json:"available_pax_capacity,omitempty"`
}

type EventPackageUpsertInput struct {
	PackageID          int64                 `json:"package_id"`
	EventCategory      string                `json:"event_category"`
	PackageCode        string                `json:"package_code"`
	PackageName        string                `json:"package_name" binding:"required"`
	Description        string                `json:"description"`
	PricePerPax        float64               `json:"price_per_pax"`
	PackageTier        string                `json:"package_tier"`
	IsAvailable        *bool                 `json:"is_available"`
	IsActive           *bool                 `json:"is_active"`
	SortOrder          int                   `json:"sort_order"`
	KodePaket          string                `json:"kode_paket"`
	DefaultKodeCabang  string                `json:"default_kode_cabang"`
	DefaultWarehouseID *int64                `json:"default_warehouse_id"`
	Items              []EventPackageSKUItem `json:"items"`
}

type VisitorGroupCategory struct {
	CategoryID    int64  `json:"category_id"`
	TenantID      *int64 `json:"tenant_id,omitempty"`
	CategoryCode  string `json:"category_code"`
	CategoryName  string `json:"category_name"`
	CategoryGroup string `json:"category_group"` // PENDIDIKAN | KEAGAMAAN | KOMUNITAS_INSTANSI
	Description   string `json:"description,omitempty"`
	SortOrder     int    `json:"sort_order"`
	IsActive      bool   `json:"is_active"`
	VisitCount    int    `json:"visit_count"`
}

type VisitorGroupCategoryUpsertInput struct {
	CategoryID    int64  `json:"category_id"`
	CategoryCode  string `json:"category_code"`
	CategoryName  string `json:"category_name" binding:"required"`
	CategoryGroup string `json:"category_group"`
	Description   string `json:"description"`
	SortOrder     int    `json:"sort_order"`
	IsActive      *bool  `json:"is_active"`
}

type PublicCategoryVisitItem struct {
	EventID             int64  `json:"event_id"`
	VisitorOrgName      string `json:"visitor_org_name"`
	VisitorOriginCity   string `json:"visitor_origin_city,omitempty"`
	VisitDate           string `json:"visit_date"`
	SlotCode            string `json:"slot_code,omitempty"`
	StartTime           string `json:"start_time,omitempty"`
	EndTime             string `json:"end_time,omitempty"`
	VisitorCount        int    `json:"visitor_count"`
	VisitorCategoryName string `json:"visitor_category_name,omitempty"`
	BookingTier         string `json:"booking_tier"`
}

type EventVehicleItem struct {
	Type  string `json:"type"`
	Count int    `json:"count"`
}

type EventCalendarItem struct {
	EventID                  int64              `json:"event_id"`
	TenantID                 *int64             `json:"tenant_id,omitempty"`
	KodeEvent                string             `json:"kode_event"`
	BookingCode              string             `json:"booking_code,omitempty"`
	NamaEvent                string             `json:"nama_event"`
	EventCategory            string             `json:"event_category"`
	BookingTier              string             `json:"booking_tier"` // REGULAR | VIP
	EventDesc                string             `json:"event_desc,omitempty"`
	EventStartDate           string             `json:"event_start_date"`
	EventEndDate             string             `json:"event_end_date"`
	IsAllDay                 bool               `json:"is_all_day"`
	SlotCode                 string             `json:"slot_code,omitempty"`
	EventStartTime           string             `json:"event_start_time,omitempty"`
	EventEndTime             string             `json:"event_end_time,omitempty"`
	LocationName             string             `json:"location_name,omitempty"`
	VisitorCategoryID        *int64             `json:"visitor_category_id,omitempty"`
	VisitorCategoryName      string             `json:"visitor_category_name,omitempty"`
	VisitorOrgName           string             `json:"visitor_org_name,omitempty"`
	VisitorOriginCity        string             `json:"visitor_origin_city,omitempty"`
	VisitorContactName       string             `json:"visitor_contact_name,omitempty"`
	VisitorPhone             string             `json:"visitor_phone,omitempty"`
	VisitorEmail             string             `json:"visitor_email,omitempty"`
	VisitorCount             int                `json:"visitor_count"`
	VehicleType              string             `json:"vehicle_type,omitempty"`
	VehicleCount             int                `json:"vehicle_count"`
	VehicleBreakdown         []EventVehicleItem `json:"vehicle_breakdown,omitempty"`
	PackageCode              string             `json:"package_code,omitempty"`
	PackageName              string             `json:"package_name,omitempty"`
	PackagePricePerPax       float64            `json:"package_price_per_pax"`
	EstimatedPackageTotal    float64            `json:"estimated_package_total"`
	PaymentStatus            string             `json:"payment_status"`
	DPAmount                 float64            `json:"dp_amount"`
	PaidAmount               float64            `json:"paid_amount"`
	PaymentNotes             string             `json:"payment_notes,omitempty"`
	PaymentDeadlineAt        *time.Time         `json:"payment_deadline_at,omitempty"`
	PaymentTimerPaused       bool               `json:"payment_timer_paused"`
	PaymentTimerRemainingSec *int               `json:"payment_timer_remaining_sec,omitempty"`
	LastConfirmedAt          *time.Time         `json:"last_confirmed_at,omitempty"`
	StockReservationStatus   string             `json:"stock_reservation_status,omitempty"`
	PendingPaymentCount      int                `json:"pending_payment_count,omitempty"`
	ReferralSources          []string           `json:"referral_sources,omitempty"`
	DataConfirmed            bool               `json:"data_confirmed"`
	ApprovalStatus           string             `json:"approval_status"`
	IsPublicPublished        bool               `json:"is_public_published"`
	SourceChannel            string             `json:"source_channel"`
	IsActive                 bool               `json:"is_active"`
	EventStatus              string             `json:"event_status"`
	EventSalesID             *int64             `json:"event_sls_id,omitempty"`
	PICName                  string             `json:"pic_name,omitempty"`
	PICType                  string             `json:"pic_type,omitempty"`
	CommPercentage           float64            `json:"event_sls_comm_prctg"`
	ApprovedBy               string             `json:"approved_by,omitempty"`
	ApprovedAt               *time.Time         `json:"approved_at,omitempty"`
	ApprovalNotes            string             `json:"approval_notes,omitempty"`
	CancelReason             string             `json:"cancel_reason,omitempty"`
	WANotifiedAt             *time.Time         `json:"wa_notified_at,omitempty"`
	WANotificationStatus     string             `json:"wa_notification_status,omitempty"`
	RescheduleCount          int                `json:"reschedule_count"`
	RescheduledFromDate      string             `json:"rescheduled_from_date,omitempty"`
	RescheduledFromSlot      string             `json:"rescheduled_from_slot,omitempty"`
	RescheduleReason         string             `json:"reschedule_reason,omitempty"`
	RescheduleRequestedDate  string             `json:"reschedule_requested_date,omitempty"`
	RescheduleRequestedSlot  string             `json:"reschedule_requested_slot,omitempty"`
	RescheduleRequestStatus  string             `json:"reschedule_request_status,omitempty"`
	CheckedInAt              *time.Time         `json:"checked_in_at,omitempty"`
	CheckedInBy              string             `json:"checked_in_by,omitempty"`
	PromotionIDs             []int64            `json:"promotion_ids"`
	CreatedAt                *time.Time         `json:"created_at,omitempty"`
}

type EventCalendarUpsertInput struct {
	EventID            int64              `json:"event_id"`
	KodeEvent          string             `json:"kode_event"`
	NamaEvent          string             `json:"nama_event" binding:"required"`
	EventCategory      string             `json:"event_category" binding:"required"`
	BookingTier        string             `json:"booking_tier"`
	EventDesc          string             `json:"event_desc"`
	EventStartDate     string             `json:"event_start_date" binding:"required"`
	EventEndDate       string             `json:"event_end_date"`
	IsAllDay           *bool              `json:"is_all_day"`
	SlotCode           string             `json:"slot_code"`
	EventStartTime     string             `json:"event_start_time"`
	EventEndTime       string             `json:"event_end_time"`
	LocationName       string             `json:"location_name"`
	VisitorCategoryID  *int64             `json:"visitor_category_id"`
	VisitorOrgName     string             `json:"visitor_org_name"`
	VisitorOriginCity  string             `json:"visitor_origin_city"`
	VisitorContactName string             `json:"visitor_contact_name"`
	VisitorPhone       string             `json:"visitor_phone"`
	VisitorEmail       string             `json:"visitor_email"`
	VisitorCount       int                `json:"visitor_count"`
	VehicleType        string             `json:"vehicle_type"`
	VehicleCount       int                `json:"vehicle_count"`
	VehicleBreakdown   []EventVehicleItem `json:"vehicle_breakdown"`
	PackageCode        string             `json:"package_code"`
	PackageName        string             `json:"package_name"`
	PackagePricePerPax float64            `json:"package_price_per_pax"`
	ReferralSources    []string           `json:"referral_sources"`
	EventSalesID       *int64             `json:"event_sls_id"`
	CommPercentage     float64            `json:"event_sls_comm_prctg"`
	ApprovalStatus     string             `json:"approval_status"`
	IsPublicPublished  *bool              `json:"is_public_published"`
	PromotionIDs       []int64            `json:"promotion_ids,omitempty"`
}

type PublicCalendarSlotStatus struct {
	SlotCode        string `json:"slot_code"`
	SlotLabel       string `json:"slot_label"`
	StartTime       string `json:"start_time"`
	EndTime         string `json:"end_time"`
	MinParticipants int    `json:"min_participants"`
	MaxParticipants int    `json:"max_participants"`
	Status          string `json:"status"` // AVAILABLE | PENDING_CONFIRMATION | LOCKED | BLACKOUT
	PendingCount    int    `json:"pending_count"`
	LockedLabel     string `json:"locked_label,omitempty"`
	BlackoutReason  string `json:"blackout_reason,omitempty"`
}

type PublicCalendarDay struct {
	Date             string                     `json:"date"`
	DayCode          string                     `json:"day_code"`
	IsOperationalDay bool                       `json:"is_operational_day"`
	AllowVIPDay      bool                       `json:"allow_vip_day"`
	VIPBookedCount   int                        `json:"vip_booked_count,omitempty"`
	IsBlackoutDay    bool                       `json:"is_blackout_day,omitempty"`
	BlackoutReason   string                     `json:"blackout_reason,omitempty"`
	BookedBuses      int                        `json:"booked_buses,omitempty"`
	PromoBadges      []string                   `json:"promo_badges,omitempty"`
	Slots            []PublicCalendarSlotStatus `json:"slots"`
}

type PublicWisataQuranCalendarResult struct {
	TenantID           int64                  `json:"tenant_id"`
	Month              string                 `json:"month"`
	TodayWIB           string                 `json:"today_wib"`
	MinLeadDays        int                    `json:"min_lead_days"`
	MaxBusParking      int                    `json:"max_bus_parking_per_day"`
	OperationalDays    []string               `json:"operational_days"`
	AllowVIPBooking    bool                   `json:"allow_vip_booking"`
	VIPAllowedDays     []string               `json:"vip_allowed_days"`
	VIPMinParticipants int                    `json:"vip_min_participants"`
	VIPMaxParticipants int                    `json:"vip_max_participants"`
	VIPEarliestTime    string                 `json:"vip_earliest_time"`
	VIPLatestTime      string                 `json:"vip_latest_time"`
	VIPDescription     string                 `json:"vip_description,omitempty"`
	NextAvailableDate  string                 `json:"next_available_date,omitempty"`
	NextAvailableSlot  string                 `json:"next_available_slot,omitempty"`
	Slots              []EventSlotTemplate    `json:"slots"`
	Packages           []EventPackageItem     `json:"packages"`
	VisitorCategories  []VisitorGroupCategory `json:"visitor_categories"`
	Promotions         []PublicPromoHighlight `json:"promotions"`
	Days               []PublicCalendarDay    `json:"days"`
}

type PublicWisataQuranBookingInput struct {
	TenantID           int64              `json:"tenant_id"`
	BookingTier        string             `json:"booking_tier"` // REGULAR (default) | VIP
	VisitDate          string             `json:"visit_date" binding:"required"`
	SlotCode           string             `json:"slot_code"`         // required for REGULAR; optional (auto VIP_CUSTOM) for VIP
	CustomStartTime    string             `json:"custom_start_time"` // HH:MM for VIP
	CustomEndTime      string             `json:"custom_end_time"`   // HH:MM for VIP
	VisitorCategoryID  *int64             `json:"visitor_category_id"`
	VisitorOrgName     string             `json:"visitor_org_name" binding:"required"`
	VisitorOriginCity  string             `json:"visitor_origin_city" binding:"required"`
	VisitorContactName string             `json:"visitor_contact_name" binding:"required"`
	VisitorPhone       string             `json:"visitor_phone" binding:"required"`
	VisitorEmail       string             `json:"visitor_email" binding:"required"`
	VisitorCount       int                `json:"visitor_count" binding:"required,gt=0"`
	VehicleType        string             `json:"vehicle_type" binding:"required"`
	VehicleCount       int                `json:"vehicle_count" binding:"required,gt=0"`
	VehicleBreakdown   []EventVehicleItem `json:"vehicle_breakdown"`
	PackageCode        string             `json:"package_code"`
	ReferralSources    []string           `json:"referral_sources"`
	DataConfirmed      bool               `json:"data_confirmed"`
	Notes              string             `json:"notes"`
	PublicBaseURL      string             `json:"public_base_url,omitempty"`
}

type PublicBookingStatusResult struct {
	BookingCode              string                      `json:"booking_code"`
	BookingTier              string                      `json:"booking_tier"`
	NamaEvent                string                      `json:"nama_event"`
	VisitorCategoryID        *int64                      `json:"visitor_category_id,omitempty"`
	VisitorCategoryName      string                      `json:"visitor_category_name,omitempty"`
	VisitDate                string                      `json:"visit_date"`
	SlotCode                 string                      `json:"slot_code"`
	SlotLabel                string                      `json:"slot_label"`
	StartTime                string                      `json:"start_time"`
	EndTime                  string                      `json:"end_time"`
	VisitorOrgName           string                      `json:"visitor_org_name"`
	VisitorOriginCity        string                      `json:"visitor_origin_city,omitempty"`
	VisitorContactName       string                      `json:"visitor_contact_name"`
	VisitorEmail             string                      `json:"visitor_email,omitempty"`
	VisitorCount             int                         `json:"visitor_count"`
	VehicleType              string                      `json:"vehicle_type,omitempty"`
	VehicleCount             int                         `json:"vehicle_count"`
	VehicleBreakdown         []EventVehicleItem          `json:"vehicle_breakdown,omitempty"`
	PackageCode              string                      `json:"package_code,omitempty"`
	PackageName              string                      `json:"package_name,omitempty"`
	PackagePricePerPax       float64                     `json:"package_price_per_pax"`
	EstimatedPackageTotal    float64                     `json:"estimated_package_total"`
	PaymentStatus            string                      `json:"payment_status"`
	DPAmount                 float64                     `json:"dp_amount"`
	PaidAmount               float64                     `json:"paid_amount"`
	PaymentNotes             string                      `json:"payment_notes,omitempty"`
	PaymentDeadlineAt        *time.Time                  `json:"payment_deadline_at,omitempty"`
	PaymentTimerPaused       bool                        `json:"payment_timer_paused"`
	PaymentTimerRemainingSec *int                        `json:"payment_timer_remaining_sec,omitempty"`
	LastConfirmedAt          *time.Time                  `json:"last_confirmed_at,omitempty"`
	StockReservationStatus   string                      `json:"stock_reservation_status,omitempty"`
	PendingPaymentCount      int                         `json:"pending_payment_count,omitempty"`
	ReferralSources          []string                    `json:"referral_sources,omitempty"`
	ApprovalStatus           string                      `json:"approval_status"`
	StatusLabel              string                      `json:"status_label"`
	PICName                  string                      `json:"pic_name,omitempty"`
	ApprovedBy               string                      `json:"approved_by,omitempty"`
	ApprovedAt               *time.Time                  `json:"approved_at,omitempty"`
	ApprovalNotes            string                      `json:"approval_notes,omitempty"`
	CancelReason             string                      `json:"cancel_reason,omitempty"`
	RescheduleCount          int                         `json:"reschedule_count"`
	RescheduledFromDate      string                      `json:"rescheduled_from_date,omitempty"`
	RescheduledFromSlot      string                      `json:"rescheduled_from_slot,omitempty"`
	RescheduleReason         string                      `json:"reschedule_reason,omitempty"`
	RescheduleRequestedDate  string                      `json:"reschedule_requested_date,omitempty"`
	RescheduleRequestedSlot  string                      `json:"reschedule_requested_slot,omitempty"`
	RescheduleRequestStatus  string                      `json:"reschedule_request_status,omitempty"`
	CheckedInAt              *time.Time                  `json:"checked_in_at,omitempty"`
	HoldExpiresAt            *time.Time                  `json:"hold_expires_at,omitempty"`
	PaymentConfirmations     []EventPaymentConfirmation  `json:"payment_confirmations,omitempty"`
	BankAccounts             []PublicBankAccountOption   `json:"bank_accounts,omitempty"`
	StockReservations        []EventStockReservationItem `json:"stock_reservations,omitempty"`
	StatusURL                string                      `json:"status_url,omitempty"`
	WhatsAppStatus           string                      `json:"wa_status,omitempty"`
	WhatsAppDetail           string                      `json:"wa_detail,omitempty"`
	WhatsAppURL              string                      `json:"wa_url,omitempty"`
}

type EventApprovalDecisionInput struct {
	Action         string  `json:"action" binding:"required"` // APPROVE | REJECT | CANCEL | ASSIGN_PIC
	EventSalesID   *int64  `json:"event_sls_id"`
	CommPercentage float64 `json:"event_sls_comm_prctg"`
	LocationName   string  `json:"location_name"`
	Notes          string  `json:"notes"`
	SendWhatsApp   *bool   `json:"send_whatsapp"`
	PromotionIDs   []int64 `json:"promotion_ids,omitempty"`
}

type EventApprovalDecisionResult struct {
	Event           EventCalendarItem `json:"event"`
	WhatsAppStatus  string            `json:"wa_status"` // SENT_GATEWAY | MANUAL_LINK | SKIPPED | FAILED
	WhatsAppDetail  string            `json:"wa_detail"`
	WhatsAppURL     string            `json:"wa_url,omitempty"`
	WhatsAppMessage string            `json:"wa_message,omitempty"`
}
