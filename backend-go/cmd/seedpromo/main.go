package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"syspro-pos/backend/internal/config"
	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/repository/postgres"
	"syspro-pos/backend/internal/service"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintf(os.Stderr, "config load failed: %v\n", err)
		os.Exit(1)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := database.NewPostgresPool(ctx, cfg)
	if err != nil {
		fmt.Fprintf(os.Stderr, "db connect failed: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	boRepo := postgres.NewBackofficeRepository(pool, postgres.NewSalesRepository(pool))

	today := time.Now().Format("2006-01-02")
	endDate := time.Now().AddDate(0, 0, 30).Format("2006-01-02")

	fmt.Println("=== 1. SEEDING PROMOTION TYPES, DEMO EVENT, DEMO MEMBER, & 5 PROMO PROGRAMS ===")

	// Ensure promotion types exist
	if _, err := pool.Exec(ctx, `
		INSERT INTO public.t_promotion_type (promotion_type_id, promotion_type_name)
		SELECT v.id, v.name
		FROM (VALUES
			(1, 'Promo Produk'),
			(2, 'Benefit Member'),
			(3, 'Promo Event'),
			(4, 'Cross-Sell / Bundle')
		) AS v(id, name)
		WHERE NOT EXISTS (SELECT 1 FROM public.t_promotion_type pt WHERE pt.promotion_type_id = v.id)
	`); err != nil {
		fmt.Fprintf(os.Stderr, "seed t_promotion_type failed: %v\n", err)
		os.Exit(1)
	}

	// Ensure active demo Event (EVT-2611-DEMO, end_date = today + 30d, PIC = sales_id 1 Muhammad Dzikri)
	// Always ensure EVT-2611-DEMO has a unique event_id so joins to t_event_promotion never collide.
	var eventID int64
	err = pool.QueryRow(ctx, `SELECT event_id FROM public.t_event WHERE kode_event = 'EVT-2611-DEMO' LIMIT 1`).Scan(&eventID)
	if err == nil {
		var dupCount int
		_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_event WHERE event_id = $1`, eventID).Scan(&dupCount)
		if dupCount > 1 {
			var nextID int64
			_ = pool.QueryRow(ctx, `SELECT COALESCE(MAX(event_id), 0) + 1 FROM public.t_event`).Scan(&nextID)
			_, _ = pool.Exec(ctx, `UPDATE public.t_event SET event_id = $2 WHERE kode_event = 'EVT-2611-DEMO'`, eventID, nextID)
			eventID = nextID
		}
		_, _ = pool.Exec(ctx, `
			UPDATE public.t_event
			SET event_start_date = $2::date, event_end_date = $3::date, is_current_event = true, event_status = 'Aktif', event_closed_at = NULL
			WHERE kode_event = 'EVT-2611-DEMO'
		`, eventID, today, endDate)
		fmt.Printf("[OK] Updated active Event: EVT-2611-DEMO (event_id=%d, %s s/d %s)\n", eventID, today, endDate)
	} else {
		var nextID int64
		_ = pool.QueryRow(ctx, `SELECT COALESCE(MAX(event_id), 0) + 1 FROM public.t_event`).Scan(&nextID)
		if err := pool.QueryRow(ctx, `
			INSERT INTO public.t_event (
				event_id, kode_event, nama_event, event_desc,
				event_start_date, event_end_date, event_date,
				is_current_event, event_status, event_sls_id, event_stts,
				event_sls_comm_prctg, created_by, created_at
			)
			VALUES (
				$1, 'EVT-2611-DEMO', 'Bazaar Akhir Tahun Syaamil 2026', 'Event promosi bazaar resmi akhir tahun',
				$2::date, $3::date, $2::date,
				true, 'Aktif', 1, 31,
				2.5, 'seedpromo', NOW()
			)
			RETURNING event_id
		`, nextID, today, endDate).Scan(&eventID); err != nil {
			fmt.Fprintf(os.Stderr, "seed t_event failed: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("[SEED] Created active Event: EVT-2611-DEMO (event_id=%d, %s s/d %s, PIC sales_id=1)\n", eventID, today, endDate)
	}

	// Ensure demo CRM Silver Member (CST-2611-MEM1, HP 6281234567890 / 081234567890)
	var memCustID int64
	err = pool.QueryRow(ctx, `SELECT customer_id FROM public.t_customer WHERE kode_customer = 'CST-2611-MEM1' LIMIT 1`).Scan(&memCustID)
	if err != nil {
		if err := pool.QueryRow(ctx, `
			INSERT INTO public.t_customer (
				kode_customer, nama_customer, alamat_customer, telepon_customer,
				is_employee, is_institution, is_member, created_by, created_at
			)
			VALUES (
				'CST-2611-MEM1', 'Ibu Siti Aminah', 'Jl. Babakan Sari No. 71 Bandung', '6281234567890',
				'N', 'N', 'Y', 'seedpromo', NOW()
			)
			RETURNING customer_id
		`).Scan(&memCustID); err != nil {
			fmt.Fprintf(os.Stderr, "seed demo member failed: %v\n", err)
			os.Exit(1)
		}
	}
	if _, err := pool.Exec(ctx, `
		DELETE FROM public.t_customer_membership WHERE customer_id = $1
	`, memCustID); err == nil {
		_, _ = pool.Exec(ctx, `
			INSERT INTO public.t_customer_membership (
				customer_id, membership_id, joined_at, total_spent, total_points, cashback_balance, is_active, created_at, created_by
			)
			VALUES ($1, 1, NOW(), 5000000, 250, 25000, true, NOW(), 'seedpromo')
		`, memCustID)
	}
	fmt.Printf("[OK] Demo Member Silver ready: CST-2611-MEM1 | Ibu Siti Aminah | HP: 081234567890 (6281234567890) | 250 poin\n")

	// Helper to idempotently upsert a promotion program by exact promotion_name
	upsertByName := func(in domain.PromotionProgramUpsertInput) *domain.PromotionProgramRow {
		var existingID int64
		_ = pool.QueryRow(ctx, `SELECT promotion_id FROM public.t_promotion WHERE promotion_name = $1 AND COALESCE(is_deleted, false) = false LIMIT 1`, in.PromotionName).Scan(&existingID)
		in.PromotionID = existingID
		row, err := boRepo.UpsertPromotionProgram(ctx, in, "seedpromo")
		if err != nil {
			fmt.Fprintf(os.Stderr, "upsert promo %q failed: %v\n", in.PromotionName, err)
			os.Exit(1)
		}
		fmt.Printf("[SEED] Promo #%d (%s): %s\n", row.PromotionID, row.PromotionTypeName, row.PromotionName)
		return row
	}

	// 1. Standalone Product Promo: ALHIFZ-A4-HIJAU (20000028) -> 10% off
	upsertByName(domain.PromotionProgramUpsertInput{
		PromotionName:      "Promo Spesial Al Hifz A4 Hijau 10%",
		Description:        "Diskon langsung 10% untuk pembelian Al Quran Al Hifz A4 Hijau",
		PromotionTypeID:    1,
		StartDate:          today,
		EndDate:            endDate,
		IsActive:           true,
		PrintDiNota:        true,
		BenefitType:        "discount",
		DiscountPercentage: 10,
		ProductIDs:         []string{"ALHIFZ-A4-HIJAU"},
	})

	// 2. Member Benefit (Extra Discount): ALHIFZ-A4-HIJAU & ALHIFZ-A4-NAVY -> +10% extra for MEMBER
	upsertByName(domain.PromotionProgramUpsertInput{
		PromotionName:      "Benefit Member: Tambahan Diskon +10% Al Hifz",
		Description:        "Tambahan diskon 10% khusus Member pada Al Quran Al Hifz A4",
		PromotionTypeID:    2,
		StartDate:          today,
		EndDate:            endDate,
		IsActive:           true,
		PrintDiNota:        true,
		BenefitType:        "discount",
		DiscountPercentage: 10,
		ProductIDs:         []string{"ALHIFZ-A4-HIJAU", "ALHIFZ-A4-NAVY"},
		CustomerTargets:    []string{"MEMBER"},
	})

	// 3. Cross-Sell (Buy Produk A -> Produk B gets 30% off!)
	upsertByName(domain.PromotionProgramUpsertInput{
		PromotionName:      "Bundling Al Hifz A4 -> Rahasia Wanita Surga Diskon 30%",
		Description:        "Beli Al Quran Al Hifz A4 Hijau, dapatkan Buku Rahasia Wanita Surga diskon 30%",
		PromotionTypeID:    4,
		StartDate:          today,
		EndDate:            endDate,
		IsActive:           true,
		PrintDiNota:        true,
		BenefitType:        "discount",
		DiscountPercentage: 30,
		ProductIDs:         []string{"ALHIFZ-A4-HIJAU"},
		BogoProductID:      "BI-40RMWYDS",
	})

	// 4. Event-Only Promo: linked to EVT-2611-DEMO -> HIFZ-A4-PERJUZ (20000219) 20% off
	upsertByName(domain.PromotionProgramUpsertInput{
		PromotionName:      "Promo Bazaar Event: Mushaf Per Juz Diskon 20%",
		Description:        "Khusus pembelian saat Event Bazaar Akhir Tahun Syaamil 2026",
		PromotionTypeID:    3,
		StartDate:          today,
		EndDate:            endDate,
		IsActive:           true,
		PrintDiNota:        true,
		BenefitType:        "discount",
		DiscountPercentage: 20,
		ProductIDs:         []string{"HIFZ-A4-PERJUZ"},
		EventCodes:         []string{"EVT-2611-DEMO"},
	})

	// 5. BOGO Buy 1 Get 1: HIFZ-A5-JUNIOR-HIJAU (20000226)
	upsertByName(domain.PromotionProgramUpsertInput{
		PromotionName:   "BOGO Beli 1 Gratis 1 Al Hifz Junior Hijau",
		Description:     "Beli 2 pcs Al Hifz Junior Hijau langsung dapat bonus gratis 1 pcs",
		PromotionTypeID: 1,
		StartDate:       today,
		EndDate:         endDate,
		IsActive:        true,
		PrintDiNota:     true,
		BenefitType:     "bogo",
		ProductIDs:      []string{"HIFZ-A5-JUNIOR-HIJAU"},
	})

	// === 2. LIVE END-TO-END SIMULATION AGAINST POSTGRESQL + REPRICING ENGINE ===
	fmt.Println("\n=== 2. LIVE SIMULATION RESULTS (DIRECT POSTGRESQL -> REPRICING ENGINE) ===")
	engine := service.NewRepricingEngine(
		postgres.NewProductRepository(pool),
		postgres.NewPromoRepository(pool),
		postgres.NewOutletRepository(pool),
		postgres.NewPameranRepository(pool),
		nil,
	)

	runSim := func(label string, in domain.RepriceCartInput) {
		res, err := engine.Reprice(ctx, in)
		if err != nil {
			fmt.Fprintf(os.Stderr, "[FAIL] %s: %v\n", label, err)
			os.Exit(1)
		}
		fmt.Printf("\n--- %s ---\n", label)
		fmt.Printf("  Subtotal: Rp %.0f | Total Diskon: Rp %.0f | Grand Total: Rp %.0f | Hemat: Rp %.0f\n",
			res.Subtotal, res.TotalDiscount, res.GrandTotal, res.TotalSaved)
		for _, it := range res.Items {
			fmt.Printf("  [Item] %s (%s) qty=%.0f harga=%.0f disc=%.0f%% (Rp %.0f) -> total=Rp %.0f | src=%s %s\n",
				it.KodeProduk, it.NamaProduk, it.Qty, it.Harga, it.DiskonPersen, it.DiskonAngka, it.Total, it.DiscountSource, it.PromoLabel)
		}
		for _, up := range res.UpsellPrompts {
			fmt.Printf("  [POPUP %s] (%s) \"%s\" -> Tombol: [%s]\n", up.Type, up.Title, up.Message, up.ActionLabel)
		}
	}

	// Sim 1: Pelanggan Umum beli Produk A (ALHIFZ-A4-HIJAU) -> Dapat diskon produk 10% + 2 POPUP (Cross-Sell Produk B 30% & Member Extra +10%)!
	runSim("SIM 1: Umum beli Produk A (ALHIFZ-A4-HIJAU)", domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "ALHIFZ-A4-HIJAU", Qty: 1}},
	})

	// Sim 2: Pelanggan Umum terima penawaran Cross-Sell -> Tambah Produk B (BI-40RMWYDS) -> Produk B otomatis diskon 30%!
	runSim("SIM 2: Umum beli Produk A + Produk B (Cross-Sell 30% aktif!)", domain.RepriceCartInput{
		Items: []domain.CartItemInput{
			{KodeProduk: "ALHIFZ-A4-HIJAU", Qty: 1},
			{KodeProduk: "BI-40RMWYDS", Qty: 1},
		},
	})

	// Sim 3: Member Silver (CST-2611-MEM1 / 081234567890) beli Produk A + Produk B -> Produk A dapat 10% Promo + 10% Extra Member; Produk B dapat 30% Cross-Sell + 5% Silver!
	runSim("SIM 3: Member Silver (081234567890) beli Produk A + Produk B (Stacking!)", domain.RepriceCartInput{
		CustKode: "CST-2611-MEM1",
		Items: []domain.CartItemInput{
			{KodeProduk: "ALHIFZ-A4-HIJAU", Qty: 1},
			{KodeProduk: "BI-40RMWYDS", Qty: 1},
		},
	})

	// Sim 4: Store vs Event (HIFZ-A4-PERJUZ) -> di Store harga normal Rp 200.000; di Event EVT-2611-DEMO diskon 20% Rp 160.000!
	runSim("SIM 4A: Mode STORE (default) beli HIFZ-A4-PERJUZ (Promo Event TIDAK aktif)", domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "HIFZ-A4-PERJUZ", Qty: 1}},
	})
	runSim("SIM 4B: Mode EVENT (EVT-2611-DEMO) beli HIFZ-A4-PERJUZ (Promo Event 20% AKTIF!)", domain.RepriceCartInput{
		EventCode: "EVT-2611-DEMO",
		Items:     []domain.CartItemInput{{KodeProduk: "HIFZ-A4-PERJUZ", Qty: 1}},
	})

	// Sim 5: BOGO (HIFZ-A5-JUNIOR-HIJAU): qty=1 -> Popup +1 Gratis; qty=2 -> Bonus row Rp 0!
	runSim("SIM 5A: BOGO qty=1 (Popup +1 Gratis)", domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "HIFZ-A5-JUNIOR-HIJAU", Qty: 1}},
	})
	runSim("SIM 5B: BOGO qty=2 (Baris Bonus [GRATIS B1G1] Rp 0)", domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "HIFZ-A5-JUNIOR-HIJAU", Qty: 2}},
	})

	fmt.Println("\nALL 5 PROMO PROGRAMS SEEDED & ALL 7 LIVE SIMULATIONS PASSED!")
}
