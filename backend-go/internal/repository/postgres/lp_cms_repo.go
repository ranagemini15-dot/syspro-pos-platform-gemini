package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func defaultSyaamilHighlights() []domain.LPCMSHighlightItem {
	return []domain.LPCMSHighlightItem{
		{
			Icon:        "shield",
			Badge:       "SERTIFIKASI HALAL MUI",
			Title:       "Bahan Baku Kertas Halal & Suci",
			Description: "Menggunakan kertas khusus Al-Qur'an (QPP) bersertifikasi Halal MUI sehingga nyaman dibaca dan terjaga kesuciannya.",
		},
		{
			Icon:        "award",
			Badge:       "TASHIH 3 NEGARA",
			Title:       "Jaminan Tashih Resmi Internasional",
			Description: "Lulus pemeriksaan ketat Kementerian Agama RI, KDN Malaysia, dan Pusat Dakwah Islam Brunei Darussalam.",
		},
		{
			Icon:        "building",
			Badge:       "ADAB MEMULIAKAN MUSHAF",
			Title:       "Pabrik Percetakan Berstandar Masjid",
			Description: "Saksikan langsung proses cetak terintegrasi oleh karyawan yang senantiasa menjaga wudhu dan adab memuliakan Al-Qur'an.",
		},
		{
			Icon:        "book",
			Badge:       "EDUKASI & PELATIHAN",
			Title:       "Program Pelatihan Kequranan",
			Description: "Tersedia sesi pengenalan metode menghafal Tikrar, menulis mushaf, hingga wawasan sejarah penulisan Al-Qur'an.",
		},
	}
}

func defaultSyaamilAudiences() []string {
	return []string{
		"TK / PAUD", "SD / MI", "SMP / MTs", "SMA / MA",
		"Pondok Pesantren", "Mahasiswa", "Majelis Taklim", "Instansi & Komunitas",
	}
}

func defaultLPCMSConfig(tenantID *int64, slug string) domain.LPCMSConfig {
	if strings.TrimSpace(slug) == "" {
		slug = "wisata-quran"
	}
	return domain.LPCMSConfig{
		TenantID:             tenantID,
		Slug:                 slug,
		IsPublished:          true,
		ThemeAccent:          "syaamil",
		BrandName:            "Syaamil Quran",
		BrandTagline:         "Membumikan Al-Qur'an, Menghidupkan Sirah",
		MainWebsiteURL:       "https://www.syaamilquran.com/wisata-quran/",
		MainWebsiteLabel:     "syaamilquran.com",
		AnnouncementText:     "Destinasi Wisata Religi & Edukasi Percetakan Al-Qur'an Resmi di Kota Bandung • Tersedia Sesi Reguler & VIP",
		HeroBadge:            "WISATA EDUKASI & PERCETAKAN AL-QUR'AN SYAAMIL",
		HeroTitle:            "Rasakan Pengalaman Langsung Melihat Proses Pencetakan Mushaf Al-Qur'an",
		HeroSubtitle:         "Program kunjungan edukatif untuk sekolah, pesantren, majelis taklim, instansi, dan komunitas. Pilih tanggal & sesi secara real-time, dapatkan panduan interaktif, dan nikmati penawaran khusus rombongan.",
		HeroCTALabel:         "Pilih Tanggal & Reservasi",
		ShowPromoSection:     true,
		PromoSectionTitle:    "Promo Spesial & Penawaran Aktif",
		PromoSectionSubtitle: "Nikmati promo BOGO, diskon mushaf, dan penawaran khusus yang sedang berlangsung di galeri & toko resmi kami.",
		ShowUpcomingPromos:   true,
		ShowPackagesSection:  true,
		Stats: []domain.LPCMSStatItem{
			{Value: "500+", Label: "Lembaga & Sekolah Berkunjung"},
			{Value: "30–150", Label: "Peserta per Sesi Kunjungan"},
			{Value: "3 Negara", Label: "Jaminan Tashih Resmi"},
			{Value: "100%", Label: "Bahan Baku Halal MUI"},
		},
		Highlights:      defaultSyaamilHighlights(),
		TargetAudiences: defaultSyaamilAudiences(),
		Itinerary: []domain.LPCMSItineraryItem{
			{Step: 1, Title: "Penyambutan & Sejarah Al-Qur'an", Duration: "25 Menit", Description: "Check-in rombongan di lobi galeri, sambutan tim PIC Wisata Qur'an, dan edukasi sejarah penulisan wahyu."},
			{Step: 2, Title: "Kunjungan Creative Room & Quality Control", Duration: "30 Menit", Description: "Melihat proses perancangan layout, pemeriksaan khat, desain cover, dan standar tashih 3 negara."},
			{Step: 3, Title: "Tur Pabrik Percetakan Berstandar Masjid", Duration: "45 Menit", Description: "Menyaksikan langsung mesin cetak berteknologi tinggi, pelipatan, penjilidan, hingga finishing dengan adab mulia."},
			{Step: 4, Title: "Zona Interaktif, Galeri Mushaf & Foto Bersama", Duration: "40 Menit", Description: "Kesempatan memilih paket mushaf, memanfaatkan promo galeri/BOGO aktif, dan dokumentasi rombongan."},
		},
		Gallery:            []domain.LPCMSGalleryItem{},
		Testimonials:       []domain.LPCMSTestimonialItem{},
		FAQs:               []domain.LPCMSFAQItem{},
		LocationAddress:    "Jl. Babakansari I No. 71, Kel. Babakansari, Kec. Kiaracondong, Kota Bandung, Jawa Barat 40283",
		MapsURL:            "https://maps.google.com/?q=Syaamil+Quran+Bandung",
		CSWhatsApp:         "081122334455",
		CSPhone:            "(022) 720-8298",
		CSEmail:            "info@syaamilquran.com",
		CSOperationalHours: "Senin – Sabtu, 08:00 – 16:00 WIB",
		SocialLinks: domain.LPCMSSocialLinks{
			Website:   "https://www.syaamilquran.com",
			Instagram: "https://www.instagram.com/syaamil_quran",
			YouTube:   "https://www.youtube.com/@SyaamilQuranOfficial",
			Facebook:  "https://www.facebook.com/syaamilquran",
		},
		FooterDescription:       "Wisata Qur'an Syaamil Quran adalah program wisata religi & edukasi di bawah naungan PT Sygma Examedia Arkanleema untuk menumbuhkan kecintaan umat terhadap Al-Qur'an.",
		SEOTitle:                "Wisata Qur'an Syaamil Quran — Kalender & Reservasi Kunjungan Resmi",
		SEODescription:          "Jadwalkan kunjungan edukasi Wisata Qur'an ke pabrik percetakan Al-Qur'an Syaamil Quran Bandung. Cek kalender real-time, pilih sesi reguler atau VIP, dan reservasi online.",
		MinLeadDays:             1,
		MaxBusParkingPerDay:     3,
		AllowSelfReschedule:     true,
		RescheduleMinDaysBefore: 2,
		OperationalDays:         []string{"WED", "THU"},
		AllowVIPBooking:         true,
		VIPAllowedDays:          []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"},
		VIPMinParticipants:      10,
		VIPMaxParticipants:      150,
		VIPEarliestTime:         "08:00",
		VIPLatestTime:           "21:00",
		VIPDescription:          "Bebas tentukan hari (termasuk di luar hari reguler) & jam kunjungan (pagi, siang, atau malam) dengan fasilitas pendampingan khusus & pilihan paket VIP eksklusif.",
	}
}

func (r *BackofficeRepository) GetLPCMSConfig(ctx context.Context, tenantID int64, slug string) (*domain.LPCMSConfig, error) {
	if strings.TrimSpace(slug) == "" {
		slug = "wisata-quran"
	}
	tid := tenantID
	if tid <= 0 {
		if f := domain.EffectiveTenantFilter(ctx); f != nil && *f > 0 {
			tid = *f
		} else {
			tid = r.resolvePublicTenantID(ctx, 0)
		}
	}
	var tidPtr *int64
	if tid > 0 {
		t := tid
		tidPtr = &t
	}

	var cfg domain.LPCMSConfig
	var statsRaw, itinRaw, galRaw, testiRaw, faqRaw, opDaysRaw, vipDaysRaw []byte
	var highlightsRaw, audiencesRaw, socialRaw, visRaw, orderRaw []byte
	err := r.pool.QueryRow(ctx, `
		SELECT
			cms_id, tenant_id, slug, is_published, COALESCE(theme_accent, 'syaamil'),
			COALESCE(brand_logo_url, ''), COALESCE(secondary_logo_url, ''),
			COALESCE(brand_name, ''), COALESCE(brand_tagline, ''),
			COALESCE(main_website_url, ''), COALESCE(main_website_label, ''),
			COALESCE(announcement_text, ''),
			COALESCE(hero_badge, ''), COALESCE(hero_title, ''), COALESCE(hero_subtitle, ''),
			COALESCE(hero_image_url, ''), COALESCE(hero_video_url, ''), COALESCE(favicon_url, ''), COALESCE(hero_cta_label, ''),
			COALESCE(stats_json, '[]'::jsonb),
			COALESCE(highlights_json, '[]'::jsonb),
			COALESCE(target_audiences_json, '[]'::jsonb),
			COALESCE(show_promo_section, true), COALESCE(promo_section_title, ''), COALESCE(promo_section_subtitle, ''),
			COALESCE(show_upcoming_promos, true), COALESCE(show_packages_section, true),
			COALESCE(itinerary_json, '[]'::jsonb), COALESCE(gallery_json, '[]'::jsonb),
			COALESCE(testimonials_json, '[]'::jsonb), COALESCE(faq_json, '[]'::jsonb),
			COALESCE(location_address, ''), COALESCE(maps_url, ''), COALESCE(maps_embed_url, ''),
			COALESCE(cs_whatsapp, ''), COALESCE(cs_phone, ''), COALESCE(cs_email, ''), COALESCE(cs_operational_hours, ''),
			COALESCE(social_links_json, '{}'::jsonb),
			COALESCE(footer_description, ''),
			COALESCE(seo_title, ''), COALESCE(seo_description, ''), COALESCE(seo_og_image_url, ''),
			COALESCE(section_visibility_json, '{}'::jsonb),
			COALESCE(section_order_json, '[]'::jsonb),
			COALESCE(min_lead_days, 1), COALESCE(max_bus_parking_per_day, 3),
			COALESCE(allow_self_reschedule, true), COALESCE(reschedule_min_days_before, 2),
			COALESCE(operational_days, '["WED","THU"]'::jsonb),
			COALESCE(allow_vip_booking, true),
			COALESCE(vip_allowed_days, '["MON","TUE","WED","THU","FRI","SAT","SUN"]'::jsonb),
			COALESCE(vip_min_participants, 10),
			COALESCE(vip_max_participants, 150),
			COALESCE(vip_earliest_time, '08:00'),
			COALESCE(vip_latest_time, '21:00'),
			COALESCE(vip_description, ''),
			COALESCE(updated_by, ''), updated_at
		FROM public.t_lp_cms_config
		WHERE slug = $1 AND ($2 <= 0 OR tenant_id = $2 OR tenant_id IS NULL)
		ORDER BY CASE WHEN tenant_id = $2 THEN 0 ELSE 1 END, cms_id ASC
		LIMIT 1
	`, slug, tid).Scan(
		&cfg.CMSID, &cfg.TenantID, &cfg.Slug, &cfg.IsPublished, &cfg.ThemeAccent,
		&cfg.BrandLogoURL, &cfg.SecondaryLogoURL,
		&cfg.BrandName, &cfg.BrandTagline,
		&cfg.MainWebsiteURL, &cfg.MainWebsiteLabel,
		&cfg.AnnouncementText,
		&cfg.HeroBadge, &cfg.HeroTitle, &cfg.HeroSubtitle,
		&cfg.HeroImageURL, &cfg.HeroVideoURL, &cfg.FaviconURL, &cfg.HeroCTALabel,
		&statsRaw, &highlightsRaw, &audiencesRaw,
		&cfg.ShowPromoSection, &cfg.PromoSectionTitle, &cfg.PromoSectionSubtitle,
		&cfg.ShowUpcomingPromos, &cfg.ShowPackagesSection,
		&itinRaw, &galRaw, &testiRaw, &faqRaw,
		&cfg.LocationAddress, &cfg.MapsURL, &cfg.MapsEmbedURL,
		&cfg.CSWhatsApp, &cfg.CSPhone, &cfg.CSEmail, &cfg.CSOperationalHours,
		&socialRaw, &cfg.FooterDescription,
		&cfg.SEOTitle, &cfg.SEODescription, &cfg.SEOOGImageURL,
		&visRaw, &orderRaw,
		&cfg.MinLeadDays, &cfg.MaxBusParkingPerDay,
		&cfg.AllowSelfReschedule, &cfg.RescheduleMinDaysBefore,
		&opDaysRaw, &cfg.AllowVIPBooking, &vipDaysRaw,
		&cfg.VIPMinParticipants, &cfg.VIPMaxParticipants,
		&cfg.VIPEarliestTime, &cfg.VIPLatestTime, &cfg.VIPDescription,
		&cfg.UpdatedBy, &cfg.UpdatedAt,
	)
	if err != nil {
		if err == pgx.ErrNoRows {
			def := defaultLPCMSConfig(tidPtr, slug)
			return &def, nil
		}
		return nil, fmt.Errorf("get lp cms config: %w", err)
	}
	_ = json.Unmarshal(statsRaw, &cfg.Stats)
	_ = json.Unmarshal(highlightsRaw, &cfg.Highlights)
	_ = json.Unmarshal(audiencesRaw, &cfg.TargetAudiences)
	_ = json.Unmarshal(itinRaw, &cfg.Itinerary)
	_ = json.Unmarshal(galRaw, &cfg.Gallery)
	_ = json.Unmarshal(testiRaw, &cfg.Testimonials)
	_ = json.Unmarshal(faqRaw, &cfg.FAQs)
	_ = json.Unmarshal(socialRaw, &cfg.SocialLinks)
	_ = json.Unmarshal(visRaw, &cfg.SectionVisibility)
	_ = json.Unmarshal(orderRaw, &cfg.SectionOrder)
	_ = json.Unmarshal(opDaysRaw, &cfg.OperationalDays)
	_ = json.Unmarshal(vipDaysRaw, &cfg.VIPAllowedDays)
	if cfg.SectionVisibility == nil {
		cfg.SectionVisibility = map[string]bool{}
	}
	if cfg.SectionOrder == nil {
		cfg.SectionOrder = []string{}
	}
	if len(cfg.OperationalDays) == 0 {
		cfg.OperationalDays = []string{"WED", "THU"}
	}
	if len(cfg.VIPAllowedDays) == 0 {
		cfg.VIPAllowedDays = []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
	}
	if cfg.Stats == nil {
		cfg.Stats = []domain.LPCMSStatItem{}
	}
	if cfg.Highlights == nil {
		cfg.Highlights = []domain.LPCMSHighlightItem{}
	}
	if cfg.TargetAudiences == nil {
		cfg.TargetAudiences = []string{}
	}
	if cfg.Itinerary == nil {
		cfg.Itinerary = []domain.LPCMSItineraryItem{}
	}
	if cfg.Gallery == nil {
		cfg.Gallery = []domain.LPCMSGalleryItem{}
	}
	if cfg.Testimonials == nil {
		cfg.Testimonials = []domain.LPCMSTestimonialItem{}
	}
	if cfg.FAQs == nil {
		cfg.FAQs = []domain.LPCMSFAQItem{}
	}
	return &cfg, nil
}

func (r *BackofficeRepository) UpsertLPCMSConfig(ctx context.Context, slug string, in domain.LPCMSConfigUpsertInput, actor string) (*domain.LPCMSConfig, error) {
	if strings.TrimSpace(slug) == "" {
		slug = strings.TrimSpace(in.Slug)
	}
	if slug == "" {
		slug = "wisata-quran"
	}
	tid := int64(0)
	if wTid := domain.EffectiveTenantWriteID(ctx); wTid != nil && *wTid > 0 {
		tid = *wTid
	} else {
		tid = r.resolvePublicTenantID(ctx, 0)
	}
	var tidVal any
	if tid > 0 {
		tidVal = tid
	}

	accent := strings.ToLower(strings.TrimSpace(in.ThemeAccent))
	switch accent {
	case "syaamil", "emerald", "indigo", "amber", "teal", "blue":
	default:
		accent = "syaamil"
	}

	isPublished := true
	if in.IsPublished != nil {
		isPublished = *in.IsPublished
	}
	showPromo := true
	if in.ShowPromoSection != nil {
		showPromo = *in.ShowPromoSection
	}
	showUpcoming := true
	if in.ShowUpcomingPromos != nil {
		showUpcoming = *in.ShowUpcomingPromos
	}
	showPackages := true
	if in.ShowPackagesSection != nil {
		showPackages = *in.ShowPackagesSection
	}
	allowResched := true
	if in.AllowSelfReschedule != nil {
		allowResched = *in.AllowSelfReschedule
	}
	minLead := in.MinLeadDays
	if minLead < 0 {
		minLead = 0
	}
	maxBus := in.MaxBusParkingPerDay
	if maxBus <= 0 {
		maxBus = 3
	}
	reschedMinDays := in.RescheduleMinDaysBefore
	if reschedMinDays < 0 {
		reschedMinDays = 0
	}
	opDays := normalizeActiveDays(in.OperationalDays)
	if len(in.OperationalDays) == 0 {
		opDays = []string{"WED", "THU"}
	}
	opDaysJSON, _ := json.Marshal(opDays)

	allowVIP := true
	if in.AllowVIPBooking != nil {
		allowVIP = *in.AllowVIPBooking
	}
	vipDays := normalizeActiveDays(in.VIPAllowedDays)
	vipDaysJSON, _ := json.Marshal(vipDays)
	vipMinP := in.VIPMinParticipants
	if vipMinP <= 0 {
		vipMinP = 10
	}
	vipMaxP := in.VIPMaxParticipants
	if vipMaxP < vipMinP {
		vipMaxP = 150
	}
	vipEarliest := strings.TrimSpace(in.VIPEarliestTime)
	if vipEarliest == "" {
		vipEarliest = "08:00"
	}
	vipLatest := strings.TrimSpace(in.VIPLatestTime)
	if vipLatest == "" {
		vipLatest = "21:00"
	}
	vipDesc := strings.TrimSpace(in.VIPDescription)

	statsJSON, _ := json.Marshal(in.Stats)
	if in.Stats == nil {
		statsJSON = []byte("[]")
	}
	itinJSON, _ := json.Marshal(in.Itinerary)
	if in.Itinerary == nil {
		itinJSON = []byte("[]")
	}
	galJSON, _ := json.Marshal(in.Gallery)
	if in.Gallery == nil {
		galJSON = []byte("[]")
	}
	testiJSON, _ := json.Marshal(in.Testimonials)
	if in.Testimonials == nil {
		testiJSON = []byte("[]")
	}
	faqJSON, _ := json.Marshal(in.FAQs)
	if in.FAQs == nil {
		faqJSON = []byte("[]")
	}
	highlightsJSON, _ := json.Marshal(in.Highlights)
	if in.Highlights == nil {
		highlightsJSON = []byte("[]")
	}
	audiencesJSON, _ := json.Marshal(in.TargetAudiences)
	if in.TargetAudiences == nil {
		audiencesJSON = []byte("[]")
	}
	socialJSON, _ := json.Marshal(in.SocialLinks)
	if len(socialJSON) == 0 {
		socialJSON = []byte("{}")
	}
	visJSON, _ := json.Marshal(in.SectionVisibility)
	if in.SectionVisibility == nil || len(visJSON) == 0 {
		visJSON = []byte("{}")
	}
	orderJSON, _ := json.Marshal(in.SectionOrder)
	if in.SectionOrder == nil || len(orderJSON) == 0 {
		orderJSON = []byte("[]")
	}

	// Update existing row for tenant+slug or insert new
	var existingID int64
	_ = r.pool.QueryRow(ctx, `
		SELECT cms_id FROM public.t_lp_cms_config
		WHERE COALESCE(tenant_id, 0) = COALESCE($1::bigint, 0) AND slug = $2
		LIMIT 1
	`, tidVal, slug).Scan(&existingID)

	if existingID > 0 {
		if _, err := r.pool.Exec(ctx, `
			UPDATE public.t_lp_cms_config
			SET is_published = $2,
			    theme_accent = $3,
			    hero_badge = $4,
			    hero_title = $5,
			    hero_subtitle = $6,
			    hero_image_url = NULLIF($7, ''),
			    hero_video_url = NULLIF($8, ''),
			    hero_cta_label = $9,
			    stats_json = $10::jsonb,
			    show_promo_section = $11,
			    promo_section_title = $12,
			    promo_section_subtitle = $13,
			    show_upcoming_promos = $14,
			    show_packages_section = $15,
			    itinerary_json = $16::jsonb,
			    gallery_json = $17::jsonb,
			    testimonials_json = $18::jsonb,
			    faq_json = $19::jsonb,
			    location_address = $20,
			    maps_url = $21,
			    maps_embed_url = NULLIF($22, ''),
			    cs_whatsapp = $23,
			    cs_operational_hours = $24,
			    min_lead_days = $25,
			    max_bus_parking_per_day = $26,
			    allow_self_reschedule = $27,
			    reschedule_min_days_before = $28,
			    operational_days = $29::jsonb,
			    allow_vip_booking = $30,
			    vip_allowed_days = $31::jsonb,
			    vip_min_participants = $32,
			    vip_max_participants = $33,
			    vip_earliest_time = $34,
			    vip_latest_time = $35,
			    vip_description = $36,
			    favicon_url = NULLIF($37, ''),
			    brand_logo_url = NULLIF($38, ''),
			    secondary_logo_url = NULLIF($39, ''),
			    brand_name = NULLIF($40, ''),
			    brand_tagline = NULLIF($41, ''),
			    main_website_url = NULLIF($42, ''),
			    main_website_label = NULLIF($43, ''),
			    announcement_text = NULLIF($44, ''),
			    highlights_json = $45::jsonb,
			    target_audiences_json = $46::jsonb,
			    cs_phone = NULLIF($47, ''),
			    cs_email = NULLIF($48, ''),
			    social_links_json = $49::jsonb,
			    footer_description = NULLIF($50, ''),
			    seo_title = NULLIF($51, ''),
			    seo_description = NULLIF($52, ''),
			    seo_og_image_url = NULLIF($53, ''),
			    section_visibility_json = $54::jsonb,
			    section_order_json = $55::jsonb,
			    updated_by = $56,
			    updated_at = NOW()
			WHERE cms_id = $1
		`, existingID, isPublished, accent,
			truncateString(strings.TrimSpace(in.HeroBadge), 120),
			truncateString(strings.TrimSpace(in.HeroTitle), 220),
			strings.TrimSpace(in.HeroSubtitle),
			strings.TrimSpace(in.HeroImageURL),
			strings.TrimSpace(in.HeroVideoURL),
			truncateString(strings.TrimSpace(in.HeroCTALabel), 80),
			string(statsJSON),
			showPromo,
			truncateString(strings.TrimSpace(in.PromoSectionTitle), 180),
			strings.TrimSpace(in.PromoSectionSubtitle),
			showUpcoming, showPackages,
			string(itinJSON), string(galJSON), string(testiJSON), string(faqJSON),
			strings.TrimSpace(in.LocationAddress),
			strings.TrimSpace(in.MapsURL),
			strings.TrimSpace(in.MapsEmbedURL),
			truncateString(strings.TrimSpace(in.CSWhatsApp), 40),
			truncateString(strings.TrimSpace(in.CSOperationalHours), 140),
			minLead, maxBus, allowResched, reschedMinDays,
			string(opDaysJSON), allowVIP, string(vipDaysJSON),
			vipMinP, vipMaxP, truncateString(vipEarliest, 10), truncateString(vipLatest, 10), vipDesc,
			strings.TrimSpace(in.FaviconURL),
			strings.TrimSpace(in.BrandLogoURL),
			strings.TrimSpace(in.SecondaryLogoURL),
			truncateString(strings.TrimSpace(in.BrandName), 120),
			truncateString(strings.TrimSpace(in.BrandTagline), 200),
			strings.TrimSpace(in.MainWebsiteURL),
			truncateString(strings.TrimSpace(in.MainWebsiteLabel), 80),
			strings.TrimSpace(in.AnnouncementText),
			string(highlightsJSON),
			string(audiencesJSON),
			truncateString(strings.TrimSpace(in.CSPhone), 50),
			truncateString(strings.TrimSpace(in.CSEmail), 120),
			string(socialJSON),
			strings.TrimSpace(in.FooterDescription),
			truncateString(strings.TrimSpace(in.SEOTitle), 160),
			strings.TrimSpace(in.SEODescription),
			strings.TrimSpace(in.SEOOGImageURL),
			string(visJSON),
			string(orderJSON),
			truncateString(actor, 80),
		); err != nil {
			return nil, fmt.Errorf("update lp cms config: %w", err)
		}
	} else {
		if _, err := r.pool.Exec(ctx, `
			INSERT INTO public.t_lp_cms_config (
				tenant_id, slug, is_published, theme_accent,
				hero_badge, hero_title, hero_subtitle, hero_image_url, hero_video_url, hero_cta_label,
				stats_json, show_promo_section, promo_section_title, promo_section_subtitle,
				show_upcoming_promos, show_packages_section,
				itinerary_json, gallery_json, testimonials_json, faq_json,
				location_address, maps_url, maps_embed_url, cs_whatsapp, cs_operational_hours,
				min_lead_days, max_bus_parking_per_day, allow_self_reschedule, reschedule_min_days_before,
				operational_days, allow_vip_booking, vip_allowed_days,
				vip_min_participants, vip_max_participants, vip_earliest_time, vip_latest_time, vip_description,
				favicon_url,
				brand_logo_url, secondary_logo_url, brand_name, brand_tagline,
				main_website_url, main_website_label, announcement_text,
				highlights_json, target_audiences_json,
				cs_phone, cs_email, social_links_json, footer_description,
				seo_title, seo_description, seo_og_image_url, section_visibility_json, section_order_json,
				updated_by, updated_at
			)
			VALUES (
				$1, $2, $3, $4,
				$5, $6, $7, NULLIF($8, ''), NULLIF($9, ''), $10,
				$11::jsonb, $12, $13, $14,
				$15, $16,
				$17::jsonb, $18::jsonb, $19::jsonb, $20::jsonb,
				$21, $22, NULLIF($23, ''), $24, $25,
				$26, $27, $28, $29,
				$30::jsonb, $31, $32::jsonb,
				$33, $34, $35, $36, $37,
				NULLIF($38, ''),
				NULLIF($39, ''), NULLIF($40, ''), NULLIF($41, ''), NULLIF($42, ''),
				NULLIF($43, ''), NULLIF($44, ''), NULLIF($45, ''),
				$46::jsonb, $47::jsonb,
				NULLIF($48, ''), NULLIF($49, ''), $50::jsonb, NULLIF($51, ''),
				NULLIF($52, ''), NULLIF($53, ''), NULLIF($54, ''), $55::jsonb, $56::jsonb,
				$57, NOW()
			)
		`, tidVal, slug, isPublished, accent,
			truncateString(strings.TrimSpace(in.HeroBadge), 120),
			truncateString(strings.TrimSpace(in.HeroTitle), 220),
			strings.TrimSpace(in.HeroSubtitle),
			strings.TrimSpace(in.HeroImageURL),
			strings.TrimSpace(in.HeroVideoURL),
			truncateString(strings.TrimSpace(in.HeroCTALabel), 80),
			string(statsJSON),
			showPromo,
			truncateString(strings.TrimSpace(in.PromoSectionTitle), 180),
			strings.TrimSpace(in.PromoSectionSubtitle),
			showUpcoming, showPackages,
			string(itinJSON), string(galJSON), string(testiJSON), string(faqJSON),
			strings.TrimSpace(in.LocationAddress),
			strings.TrimSpace(in.MapsURL),
			strings.TrimSpace(in.MapsEmbedURL),
			truncateString(strings.TrimSpace(in.CSWhatsApp), 40),
			truncateString(strings.TrimSpace(in.CSOperationalHours), 140),
			minLead, maxBus, allowResched, reschedMinDays,
			string(opDaysJSON), allowVIP, string(vipDaysJSON),
			vipMinP, vipMaxP, truncateString(vipEarliest, 10), truncateString(vipLatest, 10), vipDesc,
			strings.TrimSpace(in.FaviconURL),
			strings.TrimSpace(in.BrandLogoURL),
			strings.TrimSpace(in.SecondaryLogoURL),
			truncateString(strings.TrimSpace(in.BrandName), 120),
			truncateString(strings.TrimSpace(in.BrandTagline), 200),
			strings.TrimSpace(in.MainWebsiteURL),
			truncateString(strings.TrimSpace(in.MainWebsiteLabel), 80),
			strings.TrimSpace(in.AnnouncementText),
			string(highlightsJSON),
			string(audiencesJSON),
			truncateString(strings.TrimSpace(in.CSPhone), 50),
			truncateString(strings.TrimSpace(in.CSEmail), 120),
			string(socialJSON),
			strings.TrimSpace(in.FooterDescription),
			truncateString(strings.TrimSpace(in.SEOTitle), 160),
			strings.TrimSpace(in.SEODescription),
			strings.TrimSpace(in.SEOOGImageURL),
			string(visJSON),
			string(orderJSON),
			truncateString(actor, 80),
		); err != nil {
			return nil, fmt.Errorf("insert lp cms config: %w", err)
		}
	}

	return r.GetLPCMSConfig(ctx, tid, slug)
}

func formatPromoBenefitSummary(benefitType, discountType string, discPct, discFixed, cashback, drVal float64, bogoName, discCode string) string {
	bt := strings.ToLower(strings.TrimSpace(benefitType))
	dt := strings.ToLower(strings.TrimSpace(discountType))
	switch {
	case bt == "bogo" || dt == "buy_x_get_y":
		if strings.TrimSpace(bogoName) != "" {
			return fmt.Sprintf("BOGO — Gratis %s", strings.TrimSpace(bogoName))
		}
		return "BOGO (Beli 1 Gratis 1 / Bonus Produk)"
	case bt == "cashback" && cashback > 0:
		return fmt.Sprintf("Cashback Rp %s", formatRupiahInt(cashback))
	case bt == "voucher":
		if strings.TrimSpace(discCode) != "" {
			return fmt.Sprintf("Voucher Kode: %s", strings.TrimSpace(discCode))
		}
		if discFixed > 0 {
			return fmt.Sprintf("Voucher Rp %s", formatRupiahInt(discFixed))
		}
		return "Voucher Promo Spesial"
	case bt == "free_shipping":
		return "Gratis Ongkir / Layanan Antar"
	case discPct > 0:
		return fmt.Sprintf("Diskon %.0f%%", discPct)
	case discFixed > 0:
		return fmt.Sprintf("Potongan Rp %s", formatRupiahInt(discFixed))
	case dt == "percentage" && drVal > 0:
		return fmt.Sprintf("Diskon %.0f%%", drVal)
	case dt == "fixed" && drVal > 0:
		return fmt.Sprintf("Potongan Rp %s", formatRupiahInt(drVal))
	default:
		return "Penawaran Khusus Galeri & Toko"
	}
}

// ListPublicPromotions returns ONLY opt-in published, active, non-employee promotions for the Public LP.
func (r *BackofficeRepository) ListPublicPromotions(ctx context.Context, includeUpcoming bool) ([]domain.PublicPromoHighlight, error) {
	todayWIB := time.Now().In(wibLocation).Format("2006-01-02")

	rows, err := r.pool.Query(ctx, `
		SELECT
			p.promotion_id,
			COALESCE(p.promotion_name, ''),
			COALESCE(pt.promotion_type_name, 'Promo Produk'),
			COALESCE(pb.benefit_type, 'discount'),
			COALESCE(dr.discount_type, ''),
			COALESCE(pb.discount_percentage, 0)::float8,
			COALESCE(pb.discount_fixed_amount, 0)::float8,
			COALESCE(pb.cashback_amount, 0)::float8,
			COALESCE(dr.discount_value, 0)::float8,
			COALESCE(bp.nama_produk, ''),
			COALESCE(dr.discount_code, ''),
			COALESCE(pb.min_purchase_amount, 0)::float8,
			COALESCE(NULLIF(BTRIM(p.public_badge), ''), UPPER(COALESCE(pb.benefit_type, 'PROMO'))),
			COALESCE(NULLIF(BTRIM(p.public_summary), ''), COALESCE(p.description, '')),
			COALESCE(p.public_banner_url, ''),
			COALESCE(NULLIF(BTRIM(p.public_cta_label), ''), 'Berlaku Saat Berkunjung'),
			COALESCE(TO_CHAR(p.start_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(p.end_date, 'YYYY-MM-DD'), ''),
			COALESCE(p.active_days, '["MON","TUE","WED","THU","FRI","SAT","SUN"]'::jsonb),
			COALESCE(TO_CHAR(p.start_time, 'HH24:MI'), ''),
			COALESCE(TO_CHAR(p.end_time, 'HH24:MI'), '')
		FROM public.t_promotion p
		LEFT JOIN public.t_promotion_type pt ON pt.promotion_type_id = p.promotion_type_id
		LEFT JOIN LATERAL (
			SELECT * FROM public.t_promotion_benefits b WHERE b.promotion_id = p.promotion_id ORDER BY b.benefit_id ASC LIMIT 1
		) pb ON true
		LEFT JOIN public.t_discount_rules dr ON dr.discount_id = pb.discount_id
		LEFT JOIN public.t_produk bp ON bp.kode_produk = pb.bogo_product_id
		WHERE COALESCE(p.is_deleted, false) = false
		  AND COALESCE(p.is_active, false) = true
		  AND COALESCE(p.is_public_published, false) = true
		  AND COALESCE(dr.is_employee_only, false) = false
		  AND LOWER(COALESCE(dr.customer_group, 'all')) <> 'employee'
		  AND (p.end_date IS NULL OR p.end_date >= $1::date)
		  AND ($2::boolean = true OR p.start_date <= $1::date)
		ORDER BY CASE WHEN p.start_date <= $1::date THEN 0 ELSE 1 END, p.start_date ASC, p.promotion_id DESC
		LIMIT 30
	`, todayWIB, includeUpcoming)
	if err != nil {
		return nil, fmt.Errorf("list public promotions: %w", err)
	}
	defer rows.Close()

	out := make([]domain.PublicPromoHighlight, 0)
	for rows.Next() {
		var it domain.PublicPromoHighlight
		var discType string
		var discPct, discFixed, cashback, drVal float64
		var activeDaysRaw []byte
		if err := rows.Scan(
			&it.PromotionID, &it.PromotionName, &it.PromotionTypeName,
			&it.BenefitType, &discType, &discPct, &discFixed, &cashback, &drVal,
			&it.BogoProductName, &it.DiscountCode, &it.MinPurchaseAmount,
			&it.PublicBadge, &it.PublicSummary, &it.PublicBannerURL, &it.PublicCTALabel,
			&it.StartDate, &it.EndDate, &activeDaysRaw, &it.StartTime, &it.EndTime,
		); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(activeDaysRaw, &it.ActiveDays)
		if len(it.ActiveDays) == 0 {
			it.ActiveDays = []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
		}
		it.IsEvergreen = it.EndDate == ""
		it.IsUpcoming = it.StartDate > todayWIB
		it.IsActiveToday = it.StartDate <= todayWIB && (it.EndDate == "" || it.EndDate >= todayWIB)
		it.BenefitSummary = formatPromoBenefitSummary(it.BenefitType, discType, discPct, discFixed, cashback, drVal, it.BogoProductName, it.DiscountCode)
		out = append(out, it)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// 2. Opt-in Diskon (t_discount_rules) dengan is_public_published = true (non-karyawan)
	if drRows, drErr := r.pool.Query(ctx, `
		SELECT
			dr.discount_id::bigint,
			COALESCE(dr.discount_name, ''),
			COALESCE(dr.discount_type, 'percentage'),
			COALESCE(dr.discount_value, 0)::float8,
			COALESCE(dr.discount_code, ''),
			COALESCE(dr.min_purchase_amount, 0)::float8,
			COALESCE(NULLIF(BTRIM(dr.public_badge), ''), 'DISKON SPESIAL'),
			COALESCE(NULLIF(BTRIM(dr.public_summary), ''), ''),
			COALESCE(dr.public_banner_url, ''),
			COALESCE(TO_CHAR(dr.discount_start_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(dr.discount_end_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(dr.discount_start_time, 'HH24:MI'), ''),
			COALESCE(TO_CHAR(dr.discount_end_time, 'HH24:MI'), '')
		FROM public.t_discount_rules dr
		WHERE `+sqlBoolExpr("dr.is_active")+`
		  AND COALESCE(dr.is_public_published, false) = true
		  AND COALESCE(dr.is_employee_only, false) = false
		  AND LOWER(COALESCE(dr.customer_group, 'all')) <> 'employee'
		  AND (dr.discount_end_date IS NULL OR dr.discount_end_date >= $1::date)
		  AND ($2::boolean = true OR dr.discount_start_date IS NULL OR dr.discount_start_date <= $1::date)
		ORDER BY COALESCE(dr.priority, 1) ASC, dr.discount_id DESC
		LIMIT 20
	`, todayWIB, includeUpcoming); drErr == nil {
		for drRows.Next() {
			var it domain.PublicPromoHighlight
			var discType string
			var drVal float64
			if drRows.Scan(
				&it.PromotionID, &it.PromotionName, &discType, &drVal,
				&it.DiscountCode, &it.MinPurchaseAmount,
				&it.PublicBadge, &it.PublicSummary, &it.PublicBannerURL,
				&it.StartDate, &it.EndDate, &it.StartTime, &it.EndTime,
			) == nil && strings.TrimSpace(it.PromotionName) != "" {
				it.PromotionID = 1000000 + it.PromotionID // unik di daftar publik agar tidak bentrok dengan promotion_id
				it.PromotionTypeName = "Diskon Spesial"
				it.BenefitType = "discount"
				it.PublicCTALabel = "Berlaku di Kasir"
				it.ActiveDays = []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
				it.IsEvergreen = it.EndDate == ""
				it.IsUpcoming = it.StartDate != "" && it.StartDate > todayWIB
				it.IsActiveToday = (it.StartDate == "" || it.StartDate <= todayWIB) && (it.EndDate == "" || it.EndDate >= todayWIB)
				it.BenefitSummary = formatPromoBenefitSummary("discount", discType, 0, 0, 0, drVal, "", it.DiscountCode)
				out = append(out, it)
			}
		}
		drRows.Close()
	}

	// 3. Opt-in Master Event (t_event) dengan is_public_published = true
	if evRows, evErr := r.pool.Query(ctx, `
		SELECT
			ev.event_id,
			COALESCE(ev.nama_event, ''),
			COALESCE(NULLIF(BTRIM(ev.public_badge), ''), 'EVENT & PAMERAN'),
			COALESCE(NULLIF(BTRIM(ev.public_summary), ''), COALESCE(ev.event_desc, '')),
			COALESCE(ev.public_banner_url, ''),
			COALESCE(TO_CHAR(ev.event_start_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(ev.event_end_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(ev.event_start_time, 'HH24:MI'), ''),
			COALESCE(TO_CHAR(ev.event_end_time, 'HH24:MI'), '')
		FROM public.t_event ev
		WHERE COALESCE(ev.is_active, true) = true
		  AND ev.event_closed_at IS NULL
		  AND COALESCE(ev.is_public_published, false) = true
		  AND COALESCE(ev.approval_status, 'APPROVED') = 'APPROVED'
		  AND (ev.event_end_date IS NULL OR ev.event_end_date >= $1::date)
		  AND ($2::boolean = true OR ev.event_start_date IS NULL OR ev.event_start_date <= $1::date)
		ORDER BY ev.event_start_date ASC NULLS LAST, ev.event_id DESC
		LIMIT 20
	`, todayWIB, includeUpcoming); evErr == nil {
		for evRows.Next() {
			var it domain.PublicPromoHighlight
			if evRows.Scan(
				&it.PromotionID, &it.PromotionName,
				&it.PublicBadge, &it.PublicSummary, &it.PublicBannerURL,
				&it.StartDate, &it.EndDate, &it.StartTime, &it.EndTime,
			) == nil && strings.TrimSpace(it.PromotionName) != "" {
				it.PromotionID = 2000000 + it.PromotionID
				it.PromotionTypeName = "Event & Pameran"
				it.BenefitType = "event"
				it.PublicCTALabel = "Kunjungi Event"
				it.ActiveDays = []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
				it.IsEvergreen = it.EndDate == ""
				it.IsUpcoming = it.StartDate != "" && it.StartDate > todayWIB
				it.IsActiveToday = (it.StartDate == "" || it.StartDate <= todayWIB) && (it.EndDate == "" || it.EndDate >= todayWIB)
				it.BenefitSummary = "Program & Event Spesial"
				out = append(out, it)
			}
		}
		evRows.Close()
	}

	return out, nil
}

// ListPromoCalendarItems loads all non-deleted promotions overlapping [dateFrom..dateTo] for the Backoffice Unified Calendar.
func (r *BackofficeRepository) ListPromoCalendarItems(ctx context.Context, dateFrom, dateTo string) ([]domain.PromoCalendarItem, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			p.promotion_id,
			COALESCE(p.promotion_name, ''),
			COALESCE(pt.promotion_type_name, 'Promo Produk'),
			COALESCE(pb.benefit_type, 'discount'),
			COALESCE(dr.discount_type, ''),
			COALESCE(pb.discount_percentage, 0)::float8,
			COALESCE(pb.discount_fixed_amount, 0)::float8,
			COALESCE(pb.cashback_amount, 0)::float8,
			COALESCE(dr.discount_value, 0)::float8,
			COALESCE(bp.nama_produk, ''),
			COALESCE(dr.discount_code, ''),
			COALESCE(TO_CHAR(p.start_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(p.end_date, 'YYYY-MM-DD'), ''),
			COALESCE(p.active_days, '["MON","TUE","WED","THU","FRI","SAT","SUN"]'::jsonb),
			COALESCE(TO_CHAR(p.start_time, 'HH24:MI'), ''),
			COALESCE(TO_CHAR(p.end_time, 'HH24:MI'), ''),
			COALESCE(p.is_active, false),
			COALESCE(p.is_public_published, false),
			(COALESCE(dr.is_employee_only, false) OR LOWER(COALESCE(dr.customer_group, 'all')) = 'employee'),
			COALESCE(p.public_badge, ''),
			COALESCE((
				SELECT ARRAY_AGG(DISTINCT COALESCE(NULLIF(BTRIM(ep.event_code), ''), e.kode_event))
				FROM public.t_event_promotion ep
				LEFT JOIN public.t_event e ON e.event_id = ep.event_id
				WHERE ep.promotion_id = p.promotion_id
				  AND COALESCE(NULLIF(BTRIM(ep.event_code), ''), e.kode_event) IS NOT NULL
			), ARRAY[]::varchar[])
		FROM public.t_promotion p
		LEFT JOIN public.t_promotion_type pt ON pt.promotion_type_id = p.promotion_type_id
		LEFT JOIN LATERAL (
			SELECT * FROM public.t_promotion_benefits b WHERE b.promotion_id = p.promotion_id ORDER BY b.benefit_id ASC LIMIT 1
		) pb ON true
		LEFT JOIN public.t_discount_rules dr ON dr.discount_id = pb.discount_id
		LEFT JOIN public.t_produk bp ON bp.kode_produk = pb.bogo_product_id
		WHERE COALESCE(p.is_deleted, false) = false
		  AND ($1 = '' OR p.end_date IS NULL OR p.end_date >= NULLIF($1, '')::date)
		  AND ($2 = '' OR p.start_date <= NULLIF($2, '')::date)
		ORDER BY p.is_active DESC, p.start_date ASC, p.promotion_id DESC
		LIMIT 150
	`, strings.TrimSpace(dateFrom), strings.TrimSpace(dateTo))
	if err != nil {
		return nil, fmt.Errorf("list promo calendar items: %w", err)
	}
	defer rows.Close()

	out := make([]domain.PromoCalendarItem, 0)
	for rows.Next() {
		var it domain.PromoCalendarItem
		var discType, bogoName string
		var discPct, discFixed, cashback, drVal float64
		var activeDaysRaw []byte
		if err := rows.Scan(
			&it.PromotionID, &it.PromotionName, &it.PromotionTypeName,
			&it.BenefitType, &discType, &discPct, &discFixed, &cashback, &drVal,
			&bogoName, &it.DiscountCode,
			&it.StartDate, &it.EndDate, &activeDaysRaw, &it.StartTime, &it.EndTime,
			&it.IsActive, &it.IsPublicPublished, &it.IsEmployeeOnly, &it.PublicBadge,
			&it.EventCodes,
		); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(activeDaysRaw, &it.ActiveDays)
		if len(it.ActiveDays) == 0 {
			it.ActiveDays = []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
		}
		it.IsEvergreen = it.EndDate == ""
		it.BenefitSummary = formatPromoBenefitSummary(it.BenefitType, discType, discPct, discFixed, cashback, drVal, bogoName, it.DiscountCode)
		out = append(out, it)
	}
	return out, rows.Err()
}
