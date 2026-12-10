package postgres

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"math"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

var (
	feedbackCRMSchemaOnce      sync.Once
	customerAcqSchemaOnce      sync.Once
	wisataCustomerBackfillOnce sync.Once
)

func (r *BackofficeRepository) ensureFeedbackCRMColumns(ctx context.Context) {
	feedbackCRMSchemaOnce.Do(func() {
		_, _ = r.pool.Exec(ctx, `
ALTER TABLE public.t_cfd_feedback
ADD COLUMN IF NOT EXISTS customer_name      VARCHAR(75),
ADD COLUMN IF NOT EXISTS customer_phone     VARCHAR(45),
ADD COLUMN IF NOT EXISTS customer_id        INTEGER,
ADD COLUMN IF NOT EXISTS membership_claimed BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS claimed_amount     NUMERIC(14,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS claimed_at         TIMESTAMPTZ
`)
	})
}

func ensureCustomerAcquisitionSchema(ctx context.Context, pool *pgxpool.Pool) {
	if pool == nil {
		return
	}
	customerAcqSchemaOnce.Do(func() {
		bgCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
		defer cancel()

		if _, err := pool.Exec(bgCtx, `
ALTER TABLE public.t_customer
ADD COLUMN IF NOT EXISTS acquisition_source VARCHAR(30)
`); err != nil {
			log.Printf("[CRM SCHEMA] Gagal menambahkan kolom acquisition_source di t_customer: %v", err)
			return
		}
		_, _ = pool.Exec(bgCtx, `
CREATE INDEX IF NOT EXISTS idx_t_customer_acquisition_source
ON public.t_customer (acquisition_source)
WHERE acquisition_source IS NOT NULL
`)
		_, _ = pool.Exec(bgCtx, `
UPDATE public.t_customer
SET acquisition_source = CASE
WHEN NULLIF(BTRIM(COALESCE(sync_source, '')), '') IS NOT NULL THEN 'HRIS_SYNC'
WHEN UPPER(BTRIM(COALESCE(remark, ''))) = 'LP_WISATA_QURAN'
  OR UPPER(BTRIM(COALESCE(created_by, ''))) = 'WISATA_LP'
  OR UPPER(BTRIM(COALESCE(kode_customer, ''))) LIKE 'WQ-%' THEN 'LP_WISATA_QURAN'
WHEN UPPER(BTRIM(COALESCE(remark, ''))) = 'LP_RATING_ERECEIPT'
  OR UPPER(BTRIM(COALESCE(created_by, ''))) = 'ERECEIPT_LP'
  OR UPPER(BTRIM(COALESCE(kode_customer, ''))) LIKE 'MBR-%' THEN 'LP_RATING_ERECEIPT'
ELSE acquisition_source
END
WHERE COALESCE(BTRIM(acquisition_source), '') = ''
`)
	})
}

func (r *BackofficeRepository) ensureWisataCustomersBackfilled(ctx context.Context) {
	ensureCustomerAcquisitionSchema(ctx, r.pool)
	wisataCustomerBackfillOnce.Do(func() {
		bgCtx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()

		type wqLead struct {
			tenantID    int64
			orgName     string
			contactName string
			originCity  string
			phone       string
		}
		rows, err := r.pool.Query(bgCtx, `
SELECT
COALESCE(tenant_id, 1),
COALESCE(visitor_org_name, ''),
COALESCE(visitor_contact_name, ''),
COALESCE(visitor_origin_city, ''),
COALESCE(visitor_phone, '')
FROM public.t_event
WHERE event_category = 'WISATA_QURAN'
  AND BTRIM(COALESCE(visitor_phone, '')) <> ''
ORDER BY event_id ASC
`)
		if err != nil {
			log.Printf("[WISATA CRM] Gagal membaca data backfill t_event: %v", err)
			return
		}
		leads := make([]wqLead, 0, 64)
		for rows.Next() {
			var l wqLead
			if sErr := rows.Scan(&l.tenantID, &l.orgName, &l.contactName, &l.originCity, &l.phone); sErr == nil {
				leads = append(leads, l)
			}
		}
		rows.Close()

		synced := 0
		for _, l := range leads {
			if syncWisataCustomerWithPool(bgCtx, r.pool, l.tenantID, l.orgName, l.contactName, l.originCity, l.phone) {
				synced++
			}
		}
		if synced > 0 {
			log.Printf("[WISATA CRM] Auto-backfill selesai: %d pendaftar Wisata Quran tercatat di public.t_customer.", synced)
		}
	})
}

func normalizeCRMPhonePair(raw string) (local08 string, intl62 string) {
	var b strings.Builder
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	d := b.String()
	if len(d) < 9 || len(d) > 16 {
		return "", ""
	}
	switch {
	case strings.HasPrefix(d, "62"):
		intl62 = d
		local08 = "0" + d[2:]
	case strings.HasPrefix(d, "0"):
		local08 = d
		intl62 = "62" + d[1:]
	case strings.HasPrefix(d, "8"):
		local08 = "0" + d
		intl62 = "62" + d
	default:
		local08 = d
		intl62 = d
	}
	return local08, intl62
}

func generateAutoCustomerCode(prefix string) string {
	var buf [3]byte
	_, _ = rand.Read(buf[:])
	suffix := strings.ToUpper(hex.EncodeToString(buf[:]))
	ym := time.Now().In(jakartaLoc()).Format("0601")
	return clampUTF8(fmt.Sprintf("%s-%s-%s", prefix, ym, suffix), 45)
}

func resolveDefaultTenantIDPool(ctx context.Context, pool *pgxpool.Pool, preferred int64) int64 {
	if preferred > 0 {
		return preferred
	}
	var tid int64
	if err := pool.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_tenant ORDER BY tenant_id ASC LIMIT 1`).Scan(&tid); err == nil && tid > 0 {
		return tid
	}
	return 1
}

func (r *BackofficeRepository) resolveCustomerMemberCardTx(
	ctx context.Context,
	tx pgx.Tx,
	customerID int64,
) (*domain.PublicMemberCardInfo, error) {
	var card domain.PublicMemberCardInfo
	err := tx.QueryRow(ctx, `
SELECT
c.customer_id,
COALESCE(BTRIM(c.kode_customer), ''),
COALESCE(BTRIM(c.nama_customer), ''),
COALESCE(BTRIM(c.telepon_customer), ''),
COALESCE(cm.membership_id, 0),
COALESCE(NULLIF(BTRIM(m.tier_code), ''), 'BASIC'),
COALESCE(NULLIF(BTRIM(m.membership_name), ''), 'Basic'),
COALESCE(NULLIF(BTRIM(m.badge_color), ''), 'slate'),
COALESCE(m.discount_percentage, 0)::float8,
COALESCE(m.cashback_percentage, 0)::float8,
COALESCE(cm.total_spent, 0)::float8,
COALESCE(cm.total_points, 0)::float8,
COALESCE(cm.cashback_balance, 0)::float8
FROM public.t_customer c
LEFT JOIN public.t_customer_membership cm ON cm.customer_id = c.customer_id
LEFT JOIN public.t_membership m ON m.membership_id = COALESCE(cm.membership_id, 0)
WHERE c.customer_id = $1
LIMIT 1
`, customerID).Scan(
		&card.CustomerID, &card.KodeCustomer, &card.NamaCustomer, &card.TeleponCustomer,
		&card.MembershipID, &card.TierCode, &card.MembershipName, &card.BadgeColor,
		&card.DiscountPercentage, &card.CashbackPercentage,
		&card.TotalSpent, &card.TotalPoints, &card.CashbackBalance,
	)
	if err != nil {
		return nil, err
	}

	var curOrder int
	_ = tx.QueryRow(ctx, `SELECT COALESCE(tier_order, 0) FROM public.t_membership WHERE membership_id = $1 LIMIT 1`, card.MembershipID).Scan(&curOrder)
	if card.MembershipID != 5 && !strings.EqualFold(card.TierCode, "EMPLOYEE") {
		var nextName string
		var nextMin float64
		if err := tx.QueryRow(ctx, `
SELECT COALESCE(membership_name, ''), COALESCE(min_spending, 0)::float8
FROM public.t_membership
WHERE COALESCE(is_active, true) = true
  AND COALESCE(auto_upgrade, true) = true
  AND membership_id <> 5
  AND UPPER(COALESCE(tier_code, '')) <> 'EMPLOYEE'
  AND COALESCE(tier_order, 0) > $1
ORDER BY COALESCE(tier_order, 0) ASC, COALESCE(min_spending, 0) ASC
LIMIT 1
`, curOrder).Scan(&nextName, &nextMin); err == nil && nextName != "" {
			card.NextTierName = nextName
			card.NextTierMinSpend = nextMin
			if nextMin > card.TotalSpent {
				card.NextTierGap = nextMin - card.TotalSpent
			}
		}
	}
	return &card, nil
}

// GetCustomerMemberCardByID fetches the digital member card for an existing customer ID (read-only).
func (r *BackofficeRepository) GetCustomerMemberCardByID(ctx context.Context, customerID int64) *domain.PublicMemberCardInfo {
	if customerID <= 0 {
		return nil
	}
	var out *domain.PublicMemberCardInfo
	_ = database.WithTx(ctx, r.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		card, err := r.resolveCustomerMemberCardTx(ctx, tx, customerID)
		if err == nil {
			out = card
		}
		return nil
	})
	return out
}

// ProcessFeedbackAutoMember registers or updates a customer as a loyalty member when they submit
// Name + WhatsApp on the E-Receipt & Rating portal, crediting receipt spending once and auto-upgrading their t_membership tier.
func (r *BackofficeRepository) ProcessFeedbackAutoMember(
	ctx context.Context,
	kodePenjualan string,
	rawName string,
	rawPhone string,
) (*domain.PublicMemberCardInfo, error) {
	r.ensureFeedbackCRMColumns(ctx)
	ensureCustomerAcquisitionSchema(ctx, r.pool)

	local08, intl62 := normalizeCRMPhonePair(rawPhone)
	cleanName := clampUTF8(rawName, 75)
	if local08 == "" {
		return nil, nil
	}

	kode := clampUTF8(kodePenjualan, 64)
	var saleGrandTotal float64
	var saleValid bool
	if kode != "" {
		var saleStatus string
		if err := r.pool.QueryRow(ctx, `
SELECT COALESCE(grand_total, 0)::float8, COALESCE(UPPER(BTRIM(status)), 'S')
FROM public.t_penjualan_master
WHERE kode_penjualan = $1
LIMIT 1
`, kode).Scan(&saleGrandTotal, &saleStatus); err == nil && saleStatus != "C" && saleGrandTotal > 0 {
			saleValid = true
		}
	}

	tenantID := resolveDefaultTenantIDPool(ctx, r.pool, 0)
	var card *domain.PublicMemberCardInfo
	var shouldSendWA bool

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var alreadyClaimed bool
		var fbID int64
		if kode != "" {
			_ = tx.QueryRow(ctx, `
SELECT id, COALESCE(membership_claimed, false)
FROM public.t_cfd_feedback
WHERE kode_penjualan = $1
FOR UPDATE
`, kode).Scan(&fbID, &alreadyClaimed)
		}

		var customerID int64
		var kodeCustomer, existingName, isEmployee, isMember string
		findErr := tx.QueryRow(ctx, `
SELECT customer_id,
       COALESCE(BTRIM(kode_customer), ''),
       COALESCE(BTRIM(nama_customer), ''),
       COALESCE(UPPER(BTRIM(is_employee::text)), 'N'),
       COALESCE(UPPER(BTRIM(is_member::text)), 'N')
FROM public.t_customer
WHERE REGEXP_REPLACE(COALESCE(telepon_customer, ''), '[^0-9]', '', 'g') IN ($1, $2)
ORDER BY
  CASE WHEN COALESCE(UPPER(BTRIM(is_employee::text)), 'N') = 'Y' THEN 0 ELSE 1 END,
  CASE WHEN COALESCE(UPPER(BTRIM(is_member::text)), 'N') = 'Y' THEN 0 ELSE 1 END,
  customer_id ASC
LIMIT 1
FOR UPDATE
`, local08, intl62).Scan(&customerID, &kodeCustomer, &existingName, &isEmployee, &isMember)

		isNewMember := false
		if errors.Is(findErr, pgx.ErrNoRows) {
			if cleanName == "" {
				cleanName = "Pelanggan " + local08[max(0, len(local08)-4):]
			}
			kodeCustomer = generateAutoCustomerCode("MBR")
			isEmployee = "N"
			isMember = "Y"
			isNewMember = true
			if err := tx.QueryRow(ctx, `
INSERT INTO public.t_customer (
tenant_id, kode_customer, nama_customer, telepon_customer,
is_employee, is_institution, is_member,
last_trans, remark, acquisition_source, created_by, created_at
)
VALUES ($1, $2, $3, $4, 'N', 'N', 'Y', CURRENT_DATE, 'LP_RATING_ERECEIPT', 'LP_RATING_ERECEIPT', 'ERECEIPT_LP', NOW())
RETURNING customer_id
`, tenantID, kodeCustomer, cleanName, local08).Scan(&customerID); err != nil {
				return fmt.Errorf("insert auto-member customer: %w", err)
			}
		} else if findErr != nil {
			return fmt.Errorf("lookup customer by phone: %w", findErr)
		} else {
			if isMember != "Y" {
				isNewMember = true
			}
			if cleanName == "" {
				cleanName = existingName
			}
			_, err := tx.Exec(ctx, `
UPDATE public.t_customer
SET is_member          = 'Y',
    nama_customer      = CASE WHEN BTRIM(COALESCE(nama_customer, '')) = '' AND $2 <> '' THEN $2 ELSE nama_customer END,
    telepon_customer   = CASE WHEN BTRIM(COALESCE(telepon_customer, '')) = '' THEN $3 ELSE telepon_customer END,
    acquisition_source = CASE
        WHEN NULLIF(BTRIM(COALESCE(sync_source, '')), '') IS NOT NULL THEN COALESCE(NULLIF(BTRIM(acquisition_source), ''), 'HRIS_SYNC')
        WHEN COALESCE(BTRIM(acquisition_source), '') = '' THEN 'LP_RATING_ERECEIPT'
        ELSE acquisition_source
    END,
    last_trans         = CURRENT_DATE,
    updated_by         = 'ERECEIPT_LP',
    updated_at         = NOW()
WHERE customer_id = $1
`, customerID, cleanName, local08)
			if err != nil {
				return fmt.Errorf("update auto-member customer: %w", err)
			}
		}

		if kode != "" && kodeCustomer != "" {
			_, _ = tx.Exec(ctx, `
UPDATE public.t_penjualan_master
SET cust_kode = $2
WHERE kode_penjualan = $1
  AND (
      cust_kode IS NULL
      OR BTRIM(cust_kode) = ''
      OR UPPER(BTRIM(cust_kode)) IN ('UMUM', 'WALKIN', 'WALK-IN', 'GUEST', 'CASH')
  )
`, kode, kodeCustomer)
		}

		var hasMembership bool
		var curMemID int64
		var curSpent, curPoints, curCashback float64
		if mErr := tx.QueryRow(ctx, `
SELECT membership_id, COALESCE(total_spent, 0)::float8, COALESCE(total_points, 0)::float8, COALESCE(cashback_balance, 0)::float8
FROM public.t_customer_membership
WHERE customer_id = $1
FOR UPDATE
`, customerID).Scan(&curMemID, &curSpent, &curPoints, &curCashback); mErr == nil {
			hasMembership = true
		}

		var curTierOrder int
		var curSpendPerPt, curCashbackPct float64
		var curPtEarned int
		if hasMembership {
			_ = tx.QueryRow(ctx, `
SELECT COALESCE(tier_order, 0), COALESCE(spend_per_point, 10000)::float8,
       COALESCE(point_earned, 1), COALESCE(cashback_percentage, 0)::float8
FROM public.t_membership
WHERE membership_id = $1
LIMIT 1
`, curMemID).Scan(&curTierOrder, &curSpendPerPt, &curPtEarned, &curCashbackPct)
		} else {
			_ = tx.QueryRow(ctx, `
SELECT membership_id, COALESCE(tier_order, 1), COALESCE(spend_per_point, 10000)::float8,
       COALESCE(point_earned, 1), COALESCE(cashback_percentage, 0)::float8
FROM public.t_membership
WHERE COALESCE(is_active, true) = true
  AND membership_id <> 5
  AND UPPER(COALESCE(tier_code, '')) <> 'EMPLOYEE'
ORDER BY COALESCE(tier_order, 0) ASC, membership_id ASC
LIMIT 1
`).Scan(&curMemID, &curTierOrder, &curSpendPerPt, &curPtEarned, &curCashbackPct)
		}

		newSpent := curSpent
		newPoints := curPoints
		newCashback := curCashback
		pointsNow := 0.0
		creditNow := !alreadyClaimed && saleValid
		if creditNow {
			newSpent += saleGrandTotal
			if isEmployee != "Y" && curMemID != 5 {
				if curSpendPerPt <= 0 {
					curSpendPerPt = 10000
				}
				if curPtEarned <= 0 {
					curPtEarned = 1
				}
				pointsNow = math.Floor(saleGrandTotal/curSpendPerPt) * float64(curPtEarned)
				newPoints += pointsNow
				if curCashbackPct > 0 {
					newCashback += math.Round((saleGrandTotal*curCashbackPct/100.0)*100) / 100
				}
			}
		}

		targetMemID := curMemID
		targetTierOrder := curTierOrder
		targetValidityDays := 0
		if isEmployee == "Y" || curMemID == 5 {
			targetMemID = 5
		} else {
			var candID int64
			var candOrder, candValidity int
			if err := tx.QueryRow(ctx, `
SELECT membership_id, COALESCE(tier_order, 0), COALESCE(validity_days, 0)
FROM public.t_membership
WHERE COALESCE(is_active, true) = true
  AND COALESCE(auto_upgrade, true) = true
  AND membership_id <> 5
  AND UPPER(COALESCE(tier_code, '')) <> 'EMPLOYEE'
  AND (
      COALESCE(min_spending, 0) <= $1
      OR (COALESCE(min_points, 0) > 0 AND COALESCE(min_points, 0) <= $2)
  )
ORDER BY COALESCE(tier_order, 0) DESC, COALESCE(min_spending, 0) DESC, membership_id DESC
LIMIT 1
`, newSpent, newPoints).Scan(&candID, &candOrder, &candValidity); err == nil {
				if !hasMembership || candOrder >= curTierOrder {
					targetMemID = candID
					targetTierOrder = candOrder
					targetValidityDays = candValidity
				}
			}
		}

		tierUpgraded := hasMembership && targetTierOrder > curTierOrder

		var expiresAt *time.Time
		if targetValidityDays > 0 {
			exp := time.Now().In(jakartaLoc()).AddDate(0, 0, targetValidityDays)
			expiresAt = &exp
		}

		if _, err := tx.Exec(ctx, `
INSERT INTO public.t_customer_membership (
customer_id, membership_id, joined_at, expires_at,
total_spent, total_points, cashback_balance, is_active,
created_at, created_by, updated_at, updated_by
)
VALUES ($1, $2, NOW(), $3, $4, $5, $6, TRUE, NOW(), 'ERECEIPT_LP', NOW(), 'ERECEIPT_LP')
ON CONFLICT (customer_id) DO UPDATE SET
membership_id    = EXCLUDED.membership_id,
expires_at       = COALESCE(EXCLUDED.expires_at, t_customer_membership.expires_at),
total_spent      = EXCLUDED.total_spent,
total_points     = EXCLUDED.total_points,
cashback_balance = EXCLUDED.cashback_balance,
is_active        = TRUE,
updated_at       = NOW(),
updated_by       = 'ERECEIPT_LP'
`, customerID, targetMemID, expiresAt, newSpent, newPoints, newCashback); err != nil {
			return fmt.Errorf("upsert t_customer_membership: %w", err)
		}

		if creditNow && pointsNow > 0 && kode != "" {
			_, _ = tx.Exec(ctx, `
INSERT INTO public.t_customer_loyalty_points (
customer_id, transaction_id, point_type, points, description, created_at, created_by, updated_at, updated_by
)
VALUES ($1, $2, 'earn', $3, 'Poin otomatis klaim E-Receipt & Rating', NOW(), 'ERECEIPT_LP', NOW(), 'ERECEIPT_LP')
`, fmt.Sprintf("%d", customerID), kode, pointsNow)
		}

		if fbID > 0 {
			_, _ = tx.Exec(ctx, `
UPDATE public.t_cfd_feedback
SET customer_name      = COALESCE(NULLIF($2, ''), customer_name),
    customer_phone     = COALESCE(NULLIF($3, ''), customer_phone),
    customer_id        = $4,
    membership_claimed = CASE WHEN $5 THEN TRUE ELSE membership_claimed END,
    claimed_amount     = CASE WHEN $5 THEN $6 ELSE claimed_amount END,
    claimed_at         = CASE WHEN $5 THEN NOW() ELSE claimed_at END
WHERE id = $1
`, fbID, cleanName, local08, customerID, creditNow, saleGrandTotal)
		}

		resolvedCard, err := r.resolveCustomerMemberCardTx(ctx, tx, customerID)
		if err != nil {
			return err
		}
		resolvedCard.PointsEarnedNow = pointsNow
		resolvedCard.IsNewMember = isNewMember
		resolvedCard.TierUpgraded = tierUpgraded
		resolvedCard.AlreadyClaimed = alreadyClaimed && !creditNow
		card = resolvedCard
		shouldSendWA = isNewMember || creditNow || tierUpgraded
		return nil
	})
	if err != nil {
		return nil, err
	}

	if card != nil && shouldSendWA && intl62 != "" {
		cardSnap := *card
		go func() {
			bgCtx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
			defer cancel()
			comm, cErr := r.GetCommunicationSettings(bgCtx)
			if cErr != nil || comm == nil || !strings.EqualFold(strings.TrimSpace(comm.WaSendMode), "gateway") {
				return
			}
			headline := "Selamat datang sebagai *Member Resmi Syaamil Store*!"
			if cardSnap.TierUpgraded {
				headline = fmt.Sprintf("Selamat! Level keanggotaan Anda naik ke *%s*!", cardSnap.MembershipName)
			} else if !cardSnap.IsNewMember {
				headline = "Terima kasih atas penilaian Anda! Transaksi Anda telah tercatat pada akun member."
			}
			lines := []string{
				"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
				fmt.Sprintf("Yth. *%s*,", cardSnap.NamaCustomer),
				"",
				headline,
				"",
				"*Kartu Member Digital Anda*",
				fmt.Sprintf("• *Kode Member:* %s", cardSnap.KodeCustomer),
				fmt.Sprintf("• *Level Tier:* %s", cardSnap.MembershipName),
				fmt.Sprintf("• *Benefit Diskon:* %.0f%% | *Cashback:* %.0f%%", cardSnap.DiscountPercentage, cardSnap.CashbackPercentage),
				fmt.Sprintf("• *Total Akumulasi Belanja:* Rp %s", formatRupiahInt(cardSnap.TotalSpent)),
				fmt.Sprintf("• *Total Poin Loyalty:* %.0f poin", cardSnap.TotalPoints),
			}
			if cardSnap.NextTierName != "" && cardSnap.NextTierGap > 0 {
				lines = append(lines, fmt.Sprintf("• *Target %s:* tambah belanja Rp %s lagi", cardSnap.NextTierName, formatRupiahInt(cardSnap.NextTierGap)))
			}
			lines = append(
				lines,
				"",
				"Cukup sebutkan *Nomor WA* Anda di kasir pada kunjungan berikutnya untuk menikmati diskon & pengumpulan poin otomatis.",
				"",
				"Ingin berkunjung bersama rombongan sekolah, majelis, atau instansi? Cek jadwal *Wisata Quran* di:",
				"https://syspropos.sygmacorp.com/wisata-quran",
				"",
				"Terima kasih,",
				"*Syaamil Store & Wisata Quran*",
			)
			if _, _, wErr := DispatchWhatsAppWithConfig(bgCtx, comm, intl62, strings.Join(lines, "\n"), ""); wErr != nil {
				log.Printf("[CRM WA] Gagal kirim WA Kartu Member ke %s: %v", intl62, wErr)
			} else {
				log.Printf("[CRM WA] Kartu Member (%s / %s) terkirim ke %s", cardSnap.KodeCustomer, cardSnap.MembershipName, intl62)
			}
		}()
		card.WANotified = true
	}

	return card, nil
}

func syncWisataCustomerWithPool(
	ctx context.Context,
	pool *pgxpool.Pool,
	tenantID int64,
	orgName string,
	contactName string,
	originCity string,
	rawPhone string,
) bool {
	if pool == nil {
		return false
	}
	local08, intl62 := normalizeCRMPhonePair(rawPhone)
	if local08 == "" {
		return false
	}

	cleanOrg := strings.TrimSpace(orgName)
	cleanContact := strings.TrimSpace(contactName)
	displayName := cleanContact
	if cleanOrg != "" && cleanContact != "" && !strings.EqualFold(cleanOrg, cleanContact) {
		displayName = cleanContact + " - " + cleanOrg
	} else if cleanOrg != "" {
		displayName = cleanOrg
	}
	displayName = clampUTF8(displayName, 75)
	if displayName == "" {
		displayName = "Tamu Wisata Quran"
	}
	cleanCity := clampUTF8(originCity, 200)
	effTenantID := resolveDefaultTenantIDPool(ctx, pool, tenantID)

	var existingID int64
	var existingName string
	err := pool.QueryRow(ctx, `
SELECT customer_id, COALESCE(BTRIM(nama_customer), '')
FROM public.t_customer
WHERE REGEXP_REPLACE(COALESCE(telepon_customer, ''), '[^0-9]', '', 'g') IN ($1, $2)
ORDER BY customer_id ASC
LIMIT 1
`, local08, intl62).Scan(&existingID, &existingName)

	if err == nil && existingID > 0 {
		_, _ = pool.Exec(ctx, `
UPDATE public.t_customer
SET last_trans         = CURRENT_DATE,
    alamat_customer    = CASE WHEN BTRIM(COALESCE(alamat_customer, '')) = '' AND $2 <> '' THEN $2 ELSE alamat_customer END,
    acquisition_source = CASE
        WHEN NULLIF(BTRIM(COALESCE(sync_source, '')), '') IS NOT NULL THEN COALESCE(NULLIF(BTRIM(acquisition_source), ''), 'HRIS_SYNC')
        WHEN COALESCE(BTRIM(acquisition_source), '') = '' THEN 'LP_WISATA_QURAN'
        ELSE acquisition_source
    END,
    updated_by         = 'WISATA_LP',
    updated_at         = NOW()
WHERE customer_id = $1
`, existingID, cleanCity)
		log.Printf("[WISATA CRM] Nomor %s sudah ada di t_customer (id=%d, nama=%s) - disinkronkan tanpa duplikasi.", local08, existingID, existingName)
		return false
	}

	kodeCust := generateAutoCustomerCode("WQ")
	isInst := "N"
	if cleanOrg != "" {
		isInst = "Y"
	}
	var newID int64
	if insErr := pool.QueryRow(ctx, `
INSERT INTO public.t_customer (
tenant_id, kode_customer, nama_customer, alamat_customer, telepon_customer,
is_employee, is_institution, is_member,
last_trans, remark, acquisition_source, created_by, created_at
)
VALUES ($1, $2, $3, NULLIF($4, ''), $5, 'N', $6, 'N', CURRENT_DATE, 'LP_WISATA_QURAN', 'LP_WISATA_QURAN', 'WISATA_LP', NOW())
RETURNING customer_id
`, effTenantID, kodeCust, displayName, cleanCity, local08, isInst).Scan(&newID); insErr != nil {
		log.Printf("[WISATA CRM] Gagal mencatat pelanggan otomatis dari LP Wisata Quran (%s): %v", local08, insErr)
		return false
	}
	log.Printf("[WISATA CRM] Pelanggan baru dicatat dari LP Wisata Quran: id=%d | %s (%s / %s)", newID, displayName, local08, kodeCust)
	return true
}

// SyncCustomerFromWisataBooking automatically records a Wisata Quran LP registrant's phone number into public.t_customer.
func (r *BackofficeRepository) SyncCustomerFromWisataBooking(
	ctx context.Context,
	tenantID int64,
	orgName string,
	contactName string,
	originCity string,
	rawPhone string,
) {
	ensureCustomerAcquisitionSchema(ctx, r.pool)
	syncWisataCustomerWithPool(ctx, r.pool, tenantID, orgName, contactName, originCity, rawPhone)
}
