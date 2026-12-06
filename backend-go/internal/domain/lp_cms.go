package domain

import "time"

type LPCMSStatItem struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

type LPCMSItineraryItem struct {
	Step        int    `json:"step"`
	Title       string `json:"title"`
	Duration    string `json:"duration"`
	Description string `json:"description"`
}

type LPCMSGalleryItem struct {
	ImageURL string `json:"image_url"`
	Caption  string `json:"caption"`
}

type LPCMSTestimonialItem struct {
	Name         string `json:"name"`
	Organization string `json:"organization"`
	Quote        string `json:"quote"`
	Rating       int    `json:"rating"`
}

type LPCMSFAQItem struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

type LPCMSHighlightItem struct {
	Icon        string `json:"icon"`  // shield, award, book, users, sparkles, building
	Badge       string `json:"badge"` // e.g. "SERTIFIKASI HALAL MUI"
	Title       string `json:"title"`
	Description string `json:"description"`
}

type LPCMSSocialLinks struct {
	Website   string `json:"website,omitempty"`
	Instagram string `json:"instagram,omitempty"`
	YouTube   string `json:"youtube,omitempty"`
	Facebook  string `json:"facebook,omitempty"`
	TikTok    string `json:"tiktok,omitempty"`
}

type LPCMSConfig struct {
	CMSID                   int64                  `json:"cms_id"`
	TenantID                *int64                 `json:"tenant_id,omitempty"`
	Slug                    string                 `json:"slug"`
	IsPublished             bool                   `json:"is_published"`
	ThemeAccent             string                 `json:"theme_accent"`
	BrandLogoURL            string                 `json:"brand_logo_url,omitempty"`
	SecondaryLogoURL        string                 `json:"secondary_logo_url,omitempty"`
	BrandName               string                 `json:"brand_name,omitempty"`
	BrandTagline            string                 `json:"brand_tagline,omitempty"`
	MainWebsiteURL          string                 `json:"main_website_url,omitempty"`
	MainWebsiteLabel        string                 `json:"main_website_label,omitempty"`
	AnnouncementText        string                 `json:"announcement_text,omitempty"`
	HeroBadge               string                 `json:"hero_badge"`
	HeroTitle               string                 `json:"hero_title"`
	HeroSubtitle            string                 `json:"hero_subtitle"`
	HeroImageURL            string                 `json:"hero_image_url,omitempty"`
	HeroVideoURL            string                 `json:"hero_video_url,omitempty"`
	FaviconURL              string                 `json:"favicon_url,omitempty"`
	HeroCTALabel            string                 `json:"hero_cta_label"`
	Stats                   []LPCMSStatItem        `json:"stats"`
	Highlights              []LPCMSHighlightItem   `json:"highlights"`
	TargetAudiences         []string               `json:"target_audiences"`
	ShowPromoSection        bool                   `json:"show_promo_section"`
	PromoSectionTitle       string                 `json:"promo_section_title"`
	PromoSectionSubtitle    string                 `json:"promo_section_subtitle"`
	ShowUpcomingPromos      bool                   `json:"show_upcoming_promos"`
	ShowPackagesSection     bool                   `json:"show_packages_section"`
	Itinerary               []LPCMSItineraryItem   `json:"itinerary"`
	Gallery                 []LPCMSGalleryItem     `json:"gallery"`
	Testimonials            []LPCMSTestimonialItem `json:"testimonials"`
	FAQs                    []LPCMSFAQItem         `json:"faqs"`
	LocationAddress         string                 `json:"location_address"`
	MapsURL                 string                 `json:"maps_url"`
	MapsEmbedURL            string                 `json:"maps_embed_url,omitempty"`
	CSWhatsApp              string                 `json:"cs_whatsapp"`
	CSPhone                 string                 `json:"cs_phone,omitempty"`
	CSEmail                 string                 `json:"cs_email,omitempty"`
	CSOperationalHours      string                 `json:"cs_operational_hours"`
	SocialLinks             LPCMSSocialLinks       `json:"social_links"`
	FooterDescription       string                 `json:"footer_description,omitempty"`
	SEOTitle                string                 `json:"seo_title,omitempty"`
	SEODescription          string                 `json:"seo_description,omitempty"`
	SEOOGImageURL           string                 `json:"seo_og_image_url,omitempty"`
	SectionVisibility       map[string]bool        `json:"section_visibility,omitempty"`
	SectionOrder            []string               `json:"section_order,omitempty"`
	MinLeadDays             int                    `json:"min_lead_days"`
	MaxBusParkingPerDay     int                    `json:"max_bus_parking_per_day"`
	AllowSelfReschedule     bool                   `json:"allow_self_reschedule"`
	RescheduleMinDaysBefore int                    `json:"reschedule_min_days_before"`
	OperationalDays         []string               `json:"operational_days"`
	AllowVIPBooking         bool                   `json:"allow_vip_booking"`
	VIPAllowedDays          []string               `json:"vip_allowed_days"`
	VIPMinParticipants      int                    `json:"vip_min_participants"`
	VIPMaxParticipants      int                    `json:"vip_max_participants"`
	VIPEarliestTime         string                 `json:"vip_earliest_time"`
	VIPLatestTime           string                 `json:"vip_latest_time"`
	VIPDescription          string                 `json:"vip_description"`
	UpdatedBy               string                 `json:"updated_by,omitempty"`
	UpdatedAt               *time.Time             `json:"updated_at,omitempty"`
}

type LPCMSConfigUpsertInput struct {
	Slug                    string                 `json:"slug"`
	IsPublished             *bool                  `json:"is_published"`
	ThemeAccent             string                 `json:"theme_accent"`
	BrandLogoURL            string                 `json:"brand_logo_url"`
	SecondaryLogoURL        string                 `json:"secondary_logo_url"`
	BrandName               string                 `json:"brand_name"`
	BrandTagline            string                 `json:"brand_tagline"`
	MainWebsiteURL          string                 `json:"main_website_url"`
	MainWebsiteLabel        string                 `json:"main_website_label"`
	AnnouncementText        string                 `json:"announcement_text"`
	HeroBadge               string                 `json:"hero_badge"`
	HeroTitle               string                 `json:"hero_title"`
	HeroSubtitle            string                 `json:"hero_subtitle"`
	HeroImageURL            string                 `json:"hero_image_url"`
	HeroVideoURL            string                 `json:"hero_video_url"`
	FaviconURL              string                 `json:"favicon_url"`
	HeroCTALabel            string                 `json:"hero_cta_label"`
	Stats                   []LPCMSStatItem        `json:"stats"`
	Highlights              []LPCMSHighlightItem   `json:"highlights"`
	TargetAudiences         []string               `json:"target_audiences"`
	ShowPromoSection        *bool                  `json:"show_promo_section"`
	PromoSectionTitle       string                 `json:"promo_section_title"`
	PromoSectionSubtitle    string                 `json:"promo_section_subtitle"`
	ShowUpcomingPromos      *bool                  `json:"show_upcoming_promos"`
	ShowPackagesSection     *bool                  `json:"show_packages_section"`
	Itinerary               []LPCMSItineraryItem   `json:"itinerary"`
	Gallery                 []LPCMSGalleryItem     `json:"gallery"`
	Testimonials            []LPCMSTestimonialItem `json:"testimonials"`
	FAQs                    []LPCMSFAQItem         `json:"faqs"`
	LocationAddress         string                 `json:"location_address"`
	MapsURL                 string                 `json:"maps_url"`
	MapsEmbedURL            string                 `json:"maps_embed_url"`
	CSWhatsApp              string                 `json:"cs_whatsapp"`
	CSPhone                 string                 `json:"cs_phone"`
	CSEmail                 string                 `json:"cs_email"`
	CSOperationalHours      string                 `json:"cs_operational_hours"`
	SocialLinks             LPCMSSocialLinks       `json:"social_links"`
	FooterDescription       string                 `json:"footer_description"`
	SEOTitle                string                 `json:"seo_title"`
	SEODescription          string                 `json:"seo_description"`
	SEOOGImageURL           string                 `json:"seo_og_image_url"`
	SectionVisibility       map[string]bool        `json:"section_visibility"`
	SectionOrder            []string               `json:"section_order"`
	MinLeadDays             int                    `json:"min_lead_days"`
	MaxBusParkingPerDay     int                    `json:"max_bus_parking_per_day"`
	AllowSelfReschedule     *bool                  `json:"allow_self_reschedule"`
	RescheduleMinDaysBefore int                    `json:"reschedule_min_days_before"`
	OperationalDays         []string               `json:"operational_days"`
	AllowVIPBooking         *bool                  `json:"allow_vip_booking"`
	VIPAllowedDays          []string               `json:"vip_allowed_days"`
	VIPMinParticipants      int                    `json:"vip_min_participants"`
	VIPMaxParticipants      int                    `json:"vip_max_participants"`
	VIPEarliestTime         string                 `json:"vip_earliest_time"`
	VIPLatestTime           string                 `json:"vip_latest_time"`
	VIPDescription          string                 `json:"vip_description"`
}

type PublicPromoHighlight struct {
	PromotionID       int64    `json:"promotion_id"`
	PromotionName     string   `json:"promotion_name"`
	PromotionTypeName string   `json:"promotion_type_name"`
	BenefitType       string   `json:"benefit_type"` // discount, bogo, cashback, voucher, free_shipping
	BenefitSummary    string   `json:"benefit_summary"`
	PublicBadge       string   `json:"public_badge"`
	PublicSummary     string   `json:"public_summary"`
	PublicBannerURL   string   `json:"public_banner_url,omitempty"`
	PublicCTALabel    string   `json:"public_cta_label,omitempty"`
	StartDate         string   `json:"start_date"`
	EndDate           string   `json:"end_date,omitempty"`
	IsEvergreen       bool     `json:"is_evergreen"`
	ActiveDays        []string `json:"active_days"`
	StartTime         string   `json:"start_time,omitempty"`
	EndTime           string   `json:"end_time,omitempty"`
	DiscountCode      string   `json:"discount_code,omitempty"`
	BogoProductName   string   `json:"bogo_product_name,omitempty"`
	MinPurchaseAmount float64  `json:"min_purchase_amount"`
	IsActiveToday     bool     `json:"is_active_today"`
	IsUpcoming        bool     `json:"is_upcoming"`
}

type PromoCalendarItem struct {
	PromotionID       int64    `json:"promotion_id"`
	PromotionName     string   `json:"promotion_name"`
	PromotionTypeName string   `json:"promotion_type_name"`
	BenefitType       string   `json:"benefit_type"`
	BenefitSummary    string   `json:"benefit_summary"`
	StartDate         string   `json:"start_date"`
	EndDate           string   `json:"end_date,omitempty"`
	IsEvergreen       bool     `json:"is_evergreen"`
	ActiveDays        []string `json:"active_days"`
	StartTime         string   `json:"start_time,omitempty"`
	EndTime           string   `json:"end_time,omitempty"`
	IsActive          bool     `json:"is_active"`
	IsPublicPublished bool     `json:"is_public_published"`
	IsEmployeeOnly    bool     `json:"is_employee_only"`
	PublicBadge       string   `json:"public_badge,omitempty"`
	DiscountCode      string   `json:"discount_code,omitempty"`
	EventCodes        []string `json:"event_codes,omitempty"`
}

type EventBlackoutDate struct {
	BlackoutID    int64      `json:"blackout_id"`
	TenantID      *int64     `json:"tenant_id,omitempty"`
	EventCategory string     `json:"event_category"`
	BlackoutDate  string     `json:"blackout_date"`
	SlotCode      string     `json:"slot_code,omitempty"`
	Reason        string     `json:"reason"`
	IsActive      bool       `json:"is_active"`
	CreatedBy     string     `json:"created_by,omitempty"`
	CreatedAt     *time.Time `json:"created_at,omitempty"`
}

type EventBlackoutDateUpsertInput struct {
	BlackoutID    int64  `json:"blackout_id"`
	EventCategory string `json:"event_category"`
	BlackoutDate  string `json:"blackout_date" binding:"required"`
	SlotCode      string `json:"slot_code"`
	Reason        string `json:"reason" binding:"required"`
	IsActive      *bool  `json:"is_active"`
}

type EventRescheduleInput struct {
	NewDate      string `json:"new_date" binding:"required"`
	NewSlotCode  string `json:"new_slot_code" binding:"required"`
	Reason       string `json:"reason"`
	SendWhatsApp *bool  `json:"send_whatsapp"`
}

type PublicRescheduleRequestInput struct {
	PhoneLast4        string `json:"phone_last4" binding:"required"`
	RequestedDate     string `json:"requested_date" binding:"required"`
	RequestedSlotCode string `json:"requested_slot_code" binding:"required"`
	Reason            string `json:"reason"`
}
