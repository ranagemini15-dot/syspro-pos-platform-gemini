package postgres

import (
	"context"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

// ListEventBillingCandidates mengembalikan daftar booking/event beserta rincian paket
// (qty pax x harga paket & paket bundling t_paket) serta posisi Down Payment (DP) terverifikasi
// dan saldo GL 2202.01 terbuka untuk ditarik ke AR Invoice B2B.
func (r *AccountingRepository) ListEventBillingCandidates(
	ctx context.Context,
	tenantID *int64,
	entityID int64,
	search string,
	limit int,
) ([]domain.FinEventBillingCandidate, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	if limit <= 0 || limit > 200 {
		limit = 80
	}
	q := strings.TrimSpace(search)

	rows, err := r.pool.Query(ctx, `
SELECT
e.event_id::bigint,
COALESCE(BTRIM(e.kode_event), ''),
COALESCE(BTRIM(e.booking_code), ''),
COALESCE(BTRIM(e.nama_event), ''),
COALESCE(BTRIM(e.event_category), ''),
COALESCE(TO_CHAR(e.event_start_date, 'YYYY-MM-DD'), ''),
COALESCE(TO_CHAR(e.event_end_date, 'YYYY-MM-DD'), ''),
COALESCE(NULLIF(BTRIM(c.kode_customer), ''), NULLIF(BTRIM(e.event_cst_code), ''), NULLIF(BTRIM(e.booking_code), ''), BTRIM(e.kode_event)) AS cust_code,
COALESCE(NULLIF(BTRIM(c.nama_customer), ''), NULLIF(BTRIM(e.visitor_org_name), ''), NULLIF(BTRIM(e.visitor_contact_name), ''), BTRIM(e.nama_event)) AS cust_name,
COALESCE(e.visitor_count, 0),
COALESCE(BTRIM(e.package_code), ''),
COALESCE(BTRIM(e.package_name), ''),
COALESCE(e.package_price_per_pax, 0)::float8,
COALESCE(e.estimated_package_total, 0)::float8,
COALESCE(BTRIM(e.payment_status), 'UNPAID'),
COALESCE(e.dp_amount, 0)::float8,
COALESCE(e.paid_amount, 0)::float8,
COALESCE((
SELECT SUM(pc.amount)::float8
FROM public.t_event_payment_confirmation pc
WHERE pc.event_id = e.event_id
  AND UPPER(COALESCE(pc.verification_status, '')) IN ('VERIFIED', 'APPROVED')
), 0)::float8 AS verified_dp_conf,
COALESCE((
SELECT SUM(oi.remaining_amount)::float8
FROM public.t_acc_open_item oi
WHERE oi.entity_id = $1
  AND oi.item_category = 'EVENT_DP'
  AND oi.status IN ('OPEN', 'PARTIAL')
  AND (
      (COALESCE(BTRIM(e.booking_code), '') <> '' AND (UPPER(oi.source_doc_no) = UPPER(BTRIM(e.booking_code)) OR UPPER(oi.partner_id) = UPPER(BTRIM(e.booking_code))))
      OR (COALESCE(BTRIM(e.kode_event), '') <> '' AND (UPPER(oi.source_doc_no) = UPPER(BTRIM(e.kode_event)) OR UPPER(oi.partner_id) = UPPER(BTRIM(e.kode_event))))
      OR oi.source_doc_no ILIKE ('%' || COALESCE(NULLIF(BTRIM(e.booking_code), ''), BTRIM(e.kode_event)) || '%')
      OR oi.source_doc_no IN (
          SELECT 'EVTDP-' || pc2.confirmation_id::text
          FROM public.t_event_payment_confirmation pc2
          WHERE pc2.event_id = e.event_id
      )
  )
), 0)::float8 AS gl_open_dp,
COALESCE((
SELECT SUM(inv.total_base)::float8
FROM public.t_fin_ar_invoice inv
WHERE inv.entity_id = $1
  AND inv.status <> 'VOIDED'
  AND (
      inv.event_id = e.event_id
      OR (COALESCE(BTRIM(e.kode_event), '') <> '' AND UPPER(COALESCE(inv.event_code, '')) = UPPER(BTRIM(e.kode_event)))
      OR (COALESCE(BTRIM(e.booking_code), '') <> '' AND UPPER(COALESCE(inv.booking_code, '')) = UPPER(BTRIM(e.booking_code)))
  )
), 0)::float8 AS already_billed,
COALESCE((
SELECT SUM(inv.dp_applied_base)::float8
FROM public.t_fin_ar_invoice inv
WHERE inv.entity_id = $1
  AND inv.status <> 'VOIDED'
  AND (
      inv.event_id = e.event_id
      OR (COALESCE(BTRIM(e.kode_event), '') <> '' AND UPPER(COALESCE(inv.event_code, '')) = UPPER(BTRIM(e.kode_event)))
      OR (COALESCE(BTRIM(e.booking_code), '') <> '' AND UPPER(COALESCE(inv.booking_code, '')) = UPPER(BTRIM(e.booking_code)))
  )
), 0)::float8 AS already_dp_offset
FROM public.t_event e
LEFT JOIN public.t_customer c ON c.customer_id = e.event_cst_id
WHERE (e.tenant_id IS NULL OR e.tenant_id = $2)
  AND (e.entity_id IS NULL OR e.entity_id = $1)
  AND `+sqlEventActiveOrUpcomingCond("e")+`
  AND ($3 = ''
       OR e.kode_event ILIKE '%' || $3 || '%'
       OR COALESCE(e.booking_code, '') ILIKE '%' || $3 || '%'
       OR COALESCE(e.nama_event, '') ILIKE '%' || $3 || '%'
       OR COALESCE(e.visitor_org_name, '') ILIKE '%' || $3 || '%'
       OR COALESCE(c.nama_customer, '') ILIKE '%' || $3 || '%')
ORDER BY
         CASE WHEN (e.event_start_date IS NULL OR e.event_start_date <= `+sqlLocalDateWIB+`) THEN 0 ELSE 1 END ASC,
         e.event_start_date ASC NULLS LAST,
         e.event_id DESC
LIMIT $4
`, entID, tID, q, limit)
	if err != nil {
		return nil, fmt.Errorf("list event billing candidates: %w", err)
	}
	defer rows.Close()

	type paketRow struct {
		kode, nama, kodeEvent string
		netPrice              float64
	}
	paketList := make([]paketRow, 0)
	if pRows, pErr := r.pool.Query(ctx, `
SELECT COALESCE(BTRIM(kode_paket), ''), COALESCE(BTRIM(nama_paket), ''),
       COALESCE(BTRIM(kode_event), ''),
       GREATEST(0, COALESCE(harga_paket, 0) - COALESCE(diskon_paket, 0))::float8
FROM public.t_paket
ORDER BY kode_paket ASC
`); pErr == nil {
		for pRows.Next() {
			var pk paketRow
			if pRows.Scan(&pk.kode, &pk.nama, &pk.kodeEvent, &pk.netPrice) == nil && pk.kode != "" {
				paketList = append(paketList, pk)
			}
		}
		pRows.Close()
	}

	out := make([]domain.FinEventBillingCandidate, 0)
	for rows.Next() {
		var c domain.FinEventBillingCandidate
		var verifiedConf, alreadyDPOffset float64
		if err := rows.Scan(
			&c.EventID, &c.KodeEvent, &c.BookingCode, &c.NamaEvent, &c.EventCategory,
			&c.EventStartDate, &c.EventEndDate,
			&c.CustomerCode, &c.CustomerName, &c.VisitorCount,
			&c.PackageCode, &c.PackageName, &c.PackagePricePerPax, &c.EstimatedPackageTotal,
			&c.PaymentStatus, &c.DPAmount, &c.PaidAmount,
			&verifiedConf, &c.GLOpenDPAmount, &c.AlreadyBilledBase, &alreadyDPOffset,
		); err != nil {
			return nil, err
		}

		rawVerified := verifiedConf
		if rawVerified <= 0 && (strings.EqualFold(c.PaymentStatus, "DP_PAID") || strings.EqualFold(c.PaymentStatus, "PAID")) {
			rawVerified = math.Max(c.PaidAmount, c.DPAmount)
		}
		c.VerifiedDPAmount = accRound2(math.Max(0, rawVerified-alreadyDPOffset))
		c.GLOpenDPAmount = accRound2(math.Max(0, c.GLOpenDPAmount))
		c.PendingGLDPAmount = accRound2(math.Max(0, c.VerifiedDPAmount-c.GLOpenDPAmount))
		c.AlreadyBilledBase = accRound2(c.AlreadyBilledBase)
		c.SuggestedLines = make([]domain.FinEventBillingLinePreview, 0)

		addedPkgCodes := map[string]bool{}
		if c.EstimatedPackageTotal > 0 || (c.VisitorCount > 0 && c.PackagePricePerPax > 0) {
			qty := float64(c.VisitorCount)
			unitPrice := c.PackagePricePerPax
			lineTotal := c.EstimatedPackageTotal
			if qty <= 0 {
				qty = 1
			}
			if unitPrice <= 0 && lineTotal > 0 {
				unitPrice = accRound2(lineTotal / qty)
			}
			if lineTotal <= 0 {
				lineTotal = accRound2(qty * unitPrice)
			}
			pkgLabel := c.PackageName
			if pkgLabel == "" {
				pkgLabel = c.PackageCode
			}
			if pkgLabel == "" {
				pkgLabel = "Paket Event " + c.NamaEvent
			}
			c.SuggestedLines = append(c.SuggestedLines, domain.FinEventBillingLinePreview{
				Source:      "EVENT_BOOKING",
				PackageCode: c.PackageCode,
				ItemDesc:    fmt.Sprintf("%s (%s)", pkgLabel, c.NamaEvent),
				Qty:         qty,
				UnitPrice:   accRound2(unitPrice),
				LineTotal:   accRound2(lineTotal),
			})
			if c.PackageCode != "" {
				addedPkgCodes[strings.ToUpper(c.PackageCode)] = true
			}
		}

		for _, pk := range paketList {
			kUp := strings.ToUpper(pk.kode)
			if addedPkgCodes[kUp] {
				continue
			}
			matchByEvent := c.KodeEvent != "" && strings.EqualFold(pk.kodeEvent, c.KodeEvent)
			matchByPkg := c.PackageCode != "" && strings.EqualFold(pk.kode, c.PackageCode)
			if !matchByEvent && !matchByPkg {
				continue
			}
			if pk.netPrice <= 0 {
				continue
			}
			qty := float64(c.VisitorCount)
			if qty <= 0 {
				qty = 1
			}
			c.SuggestedLines = append(c.SuggestedLines, domain.FinEventBillingLinePreview{
				Source:      "T_PAKET",
				PackageCode: pk.kode,
				ItemDesc:    fmt.Sprintf("Paket %s — %s", pk.kode, pk.nama),
				Qty:         qty,
				UnitPrice:   accRound2(pk.netPrice),
				LineTotal:   accRound2(qty * pk.netPrice),
			})
			addedPkgCodes[kUp] = true
		}

		out = append(out, c)
	}
	return out, rows.Err()
}
