package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type resolvedPackageSKU struct {
	KodeProduk  string
	QtyNeeded   int
	KodeCabang  string
	WarehouseID int64
}

// resolveEventPackageSKUsTx resolves all SKU components & quantities needed for an event's chosen package.
// Priority: 1) t_event_package_item (direct SKU mapping per pax), 2) t_paket_detail via t_event_package.kode_paket.
func resolveEventPackageSKUsTx(ctx context.Context, tx pgx.Tx, eventID int64) (tenantID, entityID, branchID, outletID int64, bookingCode string, skus []resolvedPackageSKU, err error) {
	var pkgCode, evCat string
	var visitorCount int
	var defCabang string
	var defWh int64
	var pkgID int64
	var kodePaket string

	if err = tx.QueryRow(ctx, `
		SELECT
			COALESCE(e.tenant_id, 1),
			COALESCE(e.entity_id, 1),
			COALESCE(e.branch_id, 1),
			COALESCE(e.outlet_id, 1),
			COALESCE(e.booking_code, e.kode_event, ''),
			COALESCE(e.package_code, ''),
			COALESCE(e.event_category, 'WISATA_QURAN'),
			COALESCE(e.visitor_count, 0),
			COALESCE(p.package_id, 0),
			COALESCE(p.kode_paket, ''),
			COALESCE(NULLIF(BTRIM(p.default_kode_cabang), ''), 'PMR-007'),
			COALESCE(p.default_warehouse_id, 1)
		FROM public.t_event e
		LEFT JOIN public.t_event_package p
			ON UPPER(BTRIM(p.package_code)) = UPPER(BTRIM(COALESCE(e.package_code, '')))
		   AND COALESCE(p.event_category, 'WISATA_QURAN') = COALESCE(e.event_category, 'WISATA_QURAN')
		   AND (p.tenant_id IS NULL OR p.tenant_id = COALESCE(e.tenant_id, 1))
		WHERE e.event_id = $1
		LIMIT 1
	`, eventID).Scan(
		&tenantID, &entityID, &branchID, &outletID, &bookingCode,
		&pkgCode, &evCat, &visitorCount, &pkgID, &kodePaket, &defCabang, &defWh,
	); err != nil {
		return 0, 0, 0, 0, "", nil, err
	}

	if strings.TrimSpace(pkgCode) == "" || visitorCount <= 0 || pkgID == 0 {
		return tenantID, entityID, branchID, outletID, bookingCode, nil, nil
	}

	// 1. Direct SKU items from t_event_package_item
	rows, err := tx.Query(ctx, `
		SELECT BTRIM(kode_produk), COALESCE(qty_per_pax, 1)::float8
		FROM public.t_event_package_item
		WHERE package_id = $1
		ORDER BY item_id ASC
	`, pkgID)
	if err != nil {
		return tenantID, entityID, branchID, outletID, bookingCode, nil, fmt.Errorf("load t_event_package_item: %w", err)
	}
	for rows.Next() {
		var kp string
		var qtyPerPax float64
		if scanErr := rows.Scan(&kp, &qtyPerPax); scanErr != nil {
			rows.Close()
			return tenantID, entityID, branchID, outletID, bookingCode, nil, scanErr
		}
		qty := int(math.Ceil(qtyPerPax * float64(visitorCount)))
		if kp != "" && qty > 0 {
			skus = append(skus, resolvedPackageSKU{
				KodeProduk:  kp,
				QtyNeeded:   qty,
				KodeCabang:  defCabang,
				WarehouseID: defWh,
			})
		}
	}
	rows.Close()

	// 2. Fallback to t_paket_detail when kode_paket is linked and no direct items exist
	if len(skus) == 0 && strings.TrimSpace(kodePaket) != "" {
		pRows, pErr := tx.Query(ctx, `
			SELECT BTRIM(kode_produk), COALESCE(jumlah, 1)::float8
			FROM public.t_paket_detail
			WHERE UPPER(BTRIM(kode_paket)) = UPPER(BTRIM($1))
			ORDER BY COALESCE(seq, 0) ASC
		`, kodePaket)
		if pErr != nil {
			return tenantID, entityID, branchID, outletID, bookingCode, nil, fmt.Errorf("load t_paket_detail: %w", pErr)
		}
		for pRows.Next() {
			var kp string
			var qtyPerPax float64
			if scanErr := pRows.Scan(&kp, &qtyPerPax); scanErr != nil {
				pRows.Close()
				return tenantID, entityID, branchID, outletID, bookingCode, nil, scanErr
			}
			qty := int(math.Ceil(qtyPerPax * float64(visitorCount)))
			if kp != "" && qty > 0 {
				skus = append(skus, resolvedPackageSKU{
					KodeProduk:  kp,
					QtyNeeded:   qty,
					KodeCabang:  defCabang,
					WarehouseID: defWh,
				})
			}
		}
		pRows.Close()
	}

	return tenantID, entityID, branchID, outletID, bookingCode, skus, nil
}

// reserveEventPackageStockTx soft-books (or hard-books) package SKUs into t_stok_lokasi.qty_booked
// and t_inv_stock_on_hand.qty_reserved. Idempotent: skips if active reservation already exists.
func reserveEventPackageStockTx(ctx context.Context, tx pgx.Tx, eventID int64, targetStatus, actor, notes string) (string, error) {
	if targetStatus != domain.EventStockResHardBooked {
		targetStatus = domain.EventStockResSoftHold
	}
	var existingActive int
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM public.t_event_stock_reservation
		WHERE event_id = $1 AND status IN ('SOFT_HOLD', 'HARD_BOOKED', 'FULFILLED')
	`, eventID).Scan(&existingActive); err != nil {
		return domain.EventStockResNone, err
	}
	if existingActive > 0 {
		if targetStatus == domain.EventStockResHardBooked {
			return promoteEventStockToHardBookedTx(ctx, tx, eventID, actor)
		}
		var curStatus string
		_ = tx.QueryRow(ctx, `SELECT COALESCE(stock_reservation_status, 'SOFT_HOLD') FROM public.t_event WHERE event_id = $1`, eventID).Scan(&curStatus)
		return curStatus, nil
	}

	tenantID, entityID, branchID, outletID, bookingCode, skus, err := resolveEventPackageSKUsTx(ctx, tx, eventID)
	if err != nil {
		return domain.EventStockResNone, err
	}
	if len(skus) == 0 {
		return domain.EventStockResNone, nil
	}

	for _, s := range skus {
		// Ensure row exists in t_stok_lokasi and lock it FOR UPDATE
		var qtyFisik, qtyBooked int
		err := tx.QueryRow(ctx, `
			SELECT COALESCE(qty_fisik, 0), COALESCE(qty_booked, 0)
			FROM public.t_stok_lokasi
			WHERE kode_cabang = $1 AND kode_produk = $2
			FOR UPDATE
		`, s.KodeCabang, s.KodeProduk).Scan(&qtyFisik, &qtyBooked)
		if errors.Is(err, pgx.ErrNoRows) {
			if _, insErr := tx.Exec(ctx, `
				INSERT INTO public.t_stok_lokasi (
					kode_cabang, kode_produk, qty_fisik, qty_booked,
					tenant_id, entity_id, branch_id, outlet_id, warehouse_id
				) VALUES ($1, $2, 0, $3, $4, $5, $6, $7, $8)
				ON CONFLICT (kode_cabang, kode_produk) DO UPDATE SET
					qty_booked = COALESCE(t_stok_lokasi.qty_booked, 0) + EXCLUDED.qty_booked
			`, s.KodeCabang, s.KodeProduk, s.QtyNeeded, tenantID, entityID, branchID, outletID, s.WarehouseID); insErr != nil {
				return domain.EventStockResNone, fmt.Errorf("book t_stok_lokasi (%s): %w", s.KodeProduk, insErr)
			}
		} else if err != nil {
			return domain.EventStockResNone, fmt.Errorf("lock t_stok_lokasi (%s): %w", s.KodeProduk, err)
		} else {
			if _, updErr := tx.Exec(ctx, `
				UPDATE public.t_stok_lokasi
				SET qty_booked = COALESCE(qty_booked, 0) + $3
				WHERE kode_cabang = $1 AND kode_produk = $2
			`, s.KodeCabang, s.KodeProduk, s.QtyNeeded); updErr != nil {
				return domain.EventStockResNone, fmt.Errorf("update qty_booked (%s): %w", s.KodeProduk, updErr)
			}
		}

		// Sync WMS t_inv_stock_on_hand.qty_reserved
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_inv_stock_on_hand
			SET qty_reserved = COALESCE(qty_reserved, 0) + $3,
			    updated_at   = NOW()
			WHERE stock_id = (
				SELECT stock_id FROM public.t_inv_stock_on_hand
				WHERE warehouse_id = $1 AND kode_produk = $2
				ORDER BY stock_id ASC LIMIT 1
			)
		`, s.WarehouseID, s.KodeProduk, float64(s.QtyNeeded))

		var confirmedAt any
		if targetStatus == domain.EventStockResHardBooked {
			confirmedAt = time.Now()
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_event_stock_reservation (
				tenant_id, entity_id, branch_id, outlet_id, warehouse_id, kode_cabang,
				event_id, booking_code, kode_produk, qty_reserved, status,
				reserved_at, confirmed_at, notes, updated_by, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),$12,$13,$14,NOW())
		`, tenantID, entityID, branchID, outletID, s.WarehouseID, s.KodeCabang,
			eventID, bookingCode, s.KodeProduk, s.QtyNeeded, targetStatus,
			confirmedAt, notes, truncateString(actor, 60)); err != nil {
			return domain.EventStockResNone, fmt.Errorf("insert t_event_stock_reservation: %w", err)
		}
	}

	if _, err := tx.Exec(ctx, `
		UPDATE public.t_event
		SET stock_reservation_status = $2, updated_at = NOW()
		WHERE event_id = $1
	`, eventID, targetStatus); err != nil {
		return domain.EventStockResNone, err
	}
	return targetStatus, nil
}

// promoteEventStockToHardBookedTx upgrades SOFT_HOLD -> HARD_BOOKED without double-counting qty_booked.
func promoteEventStockToHardBookedTx(ctx context.Context, tx pgx.Tx, eventID int64, actor string) (string, error) {
	tag, err := tx.Exec(ctx, `
		UPDATE public.t_event_stock_reservation
		SET status       = 'HARD_BOOKED',
		    confirmed_at = COALESCE(confirmed_at, NOW()),
		    notes        = COALESCE(notes, '') || ' [Hard-Booked setelah verifikasi Finance]',
		    updated_by   = $2,
		    updated_at   = NOW()
		WHERE event_id = $1 AND status = 'SOFT_HOLD'
	`, eventID, truncateString(actor, 60))
	if err != nil {
		return domain.EventStockResNone, err
	}
	if tag.RowsAffected() > 0 {
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_event
			SET stock_reservation_status = 'HARD_BOOKED', updated_at = NOW()
			WHERE event_id = $1
		`, eventID)
		return domain.EventStockResHardBooked, nil
	}

	var alreadyHard int
	_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_event_stock_reservation WHERE event_id = $1 AND status IN ('HARD_BOOKED', 'FULFILLED')`, eventID).Scan(&alreadyHard)
	if alreadyHard > 0 {
		var cur string
		_ = tx.QueryRow(ctx, `SELECT COALESCE(stock_reservation_status, 'HARD_BOOKED') FROM public.t_event WHERE event_id = $1`, eventID).Scan(&cur)
		return cur, nil
	}

	// If no SOFT_HOLD existed yet (e.g. legacy event), create HARD_BOOKED directly
	return reserveEventPackageStockTx(ctx, tx, eventID, domain.EventStockResHardBooked, actor, "Hard-Book otomatis saat verifikasi pembayaran Finance")
}

// releaseEventPackageStockTx releases all active SOFT_HOLD / HARD_BOOKED reservations back to available stock.
func releaseEventPackageStockTx(ctx context.Context, tx pgx.Tx, eventID int64, actor, reason string) error {
	rows, err := tx.Query(ctx, `
		SELECT reservation_id, kode_cabang, warehouse_id, kode_produk, qty_reserved
		FROM public.t_event_stock_reservation
		WHERE event_id = $1 AND status IN ('SOFT_HOLD', 'HARD_BOOKED')
		FOR UPDATE
	`, eventID)
	if err != nil {
		return err
	}
	type resRow struct {
		id         int64
		kodeCabang string
		whID       int64
		kodeProduk string
		qty        int
	}
	var list []resRow
	for rows.Next() {
		var it resRow
		if err := rows.Scan(&it.id, &it.kodeCabang, &it.whID, &it.kodeProduk, &it.qty); err != nil {
			rows.Close()
			return err
		}
		list = append(list, it)
	}
	rows.Close()

	if len(list) == 0 {
		return nil
	}

	for _, it := range list {
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_stok_lokasi
			SET qty_booked = GREATEST(0, COALESCE(qty_booked, 0) - $3)
			WHERE kode_cabang = $1 AND kode_produk = $2
		`, it.kodeCabang, it.kodeProduk, it.qty)

		_, _ = tx.Exec(ctx, `
			UPDATE public.t_inv_stock_on_hand
			SET qty_reserved = GREATEST(0, COALESCE(qty_reserved, 0) - $3),
			    updated_at   = NOW()
			WHERE stock_id = (
				SELECT stock_id FROM public.t_inv_stock_on_hand
				WHERE warehouse_id = $1 AND kode_produk = $2
				ORDER BY stock_id ASC LIMIT 1
			)
		`, it.whID, it.kodeProduk, float64(it.qty))

		_, err = tx.Exec(ctx, `
			UPDATE public.t_event_stock_reservation
			SET status      = 'RELEASED',
			    released_at = NOW(),
			    notes       = COALESCE(NULLIF($2, ''), notes),
			    updated_by  = $3,
			    updated_at  = NOW()
			WHERE reservation_id = $1
		`, it.id, reason, truncateString(actor, 60))
		if err != nil {
			return err
		}
	}

	_, err = tx.Exec(ctx, `
		UPDATE public.t_event
		SET stock_reservation_status = 'RELEASED', updated_at = NOW()
		WHERE event_id = $1
	`, eventID)
	return err
}

// fulfillEventPackageStockTx converts SOFT_HOLD / HARD_BOOKED stock into physical stock deduction on Check-In.
func fulfillEventPackageStockTx(ctx context.Context, tx pgx.Tx, eventID int64, actor string) error {
	rows, err := tx.Query(ctx, `
		SELECT reservation_id, tenant_id, entity_id, branch_id, outlet_id, warehouse_id, kode_cabang, COALESCE(booking_code, ''), kode_produk, qty_reserved
		FROM public.t_event_stock_reservation
		WHERE event_id = $1 AND status IN ('SOFT_HOLD', 'HARD_BOOKED')
		FOR UPDATE
	`, eventID)
	if err != nil {
		return err
	}
	type resRow struct {
		id, tid, eid, bid, oid, whID int64
		kodeCabang, bookingCode      string
		kodeProduk                   string
		qty                          int
	}
	var list []resRow
	for rows.Next() {
		var it resRow
		if err := rows.Scan(&it.id, &it.tid, &it.eid, &it.bid, &it.oid, &it.whID, &it.kodeCabang, &it.bookingCode, &it.kodeProduk, &it.qty); err != nil {
			rows.Close()
			return err
		}
		list = append(list, it)
	}
	rows.Close()
	if len(list) == 0 {
		return nil
	}

	for _, it := range list {
		// Release booked qty AND deduct physical qty atomically
		_, err = tx.Exec(ctx, `
			UPDATE public.t_stok_lokasi
			SET qty_booked = GREATEST(0, COALESCE(qty_booked, 0) - $3),
			    qty_fisik  = GREATEST(0, COALESCE(qty_fisik, 0) - $3)
			WHERE kode_cabang = $1 AND kode_produk = $2
		`, it.kodeCabang, it.kodeProduk, it.qty)
		if err != nil {
			return err
		}

		// Sync WMS t_inv_stock_on_hand
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_inv_stock_on_hand
			SET qty_reserved = GREATEST(0, COALESCE(qty_reserved, 0) - $3),
			    qty_on_hand  = GREATEST(0, COALESCE(qty_on_hand, 0) - $3),
			    updated_at   = NOW()
			WHERE stock_id = (
				SELECT stock_id FROM public.t_inv_stock_on_hand
				WHERE warehouse_id = $1 AND kode_produk = $2
				ORDER BY stock_id ASC LIMIT 1
			)
		`, it.whID, it.kodeProduk, float64(it.qty))

		// Record official OUT stock movement in t_stok_histori
		refNo := it.bookingCode
		if refNo == "" {
			refNo = fmt.Sprintf("EVT-%d", eventID)
		}
		_, _ = tx.Exec(ctx, `
			INSERT INTO public.t_stok_histori (
				histori_oid, tanggal, no_transaksi, kode_pameran,
				tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				kode_produk, jumlah, keterangan
			) VALUES (gen_random_uuid(), NOW(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		`, refNo, it.kodeCabang, it.tid, it.eid, it.bid, it.oid, it.whID,
			it.kodeProduk, -float64(it.qty), truncateString("Serah Terima Paket Wisata Quran ("+refNo+")", 150))

		_, err = tx.Exec(ctx, `
			UPDATE public.t_event_stock_reservation
			SET status       = 'FULFILLED',
			    fulfilled_at = NOW(),
			    updated_by   = $2,
			    updated_at   = NOW()
			WHERE reservation_id = $1
		`, it.id, truncateString(actor, 60))
		if err != nil {
			return err
		}
	}

	_, err = tx.Exec(ctx, `
		UPDATE public.t_event
		SET stock_reservation_status = 'FULFILLED', updated_at = NOW()
		WHERE event_id = $1
	`, eventID)
	return err
}

// ExpireOverdueEventBookings automatically cancels WAITING_PAYMENT bookings past their 24-hour
// deadline (when NOT paused waiting for Finance review) and releases all soft-booked stock.
func (r *BackofficeRepository) ExpireOverdueEventBookings(ctx context.Context) (int, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT event_id, COALESCE(booking_code, kode_event, ''), COALESCE(nama_event, '')
		FROM public.t_event
		WHERE approval_status = 'WAITING_PAYMENT'
		  AND COALESCE(payment_timer_paused, FALSE) = FALSE
		  AND payment_deadline_at IS NOT NULL
		  AND payment_deadline_at <= NOW()
		LIMIT 50
	`)
	if err != nil {
		return 0, err
	}
	type expTarget struct {
		id   int64
		code string
		name string
	}
	var targets []expTarget
	for rows.Next() {
		var t expTarget
		if rows.Scan(&t.id, &t.code, &t.name) == nil {
			targets = append(targets, t)
		}
	}
	rows.Close()

	expiredCount := 0
	for _, t := range targets {
		err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
			tag, uErr := tx.Exec(ctx, `
				UPDATE public.t_event
				SET approval_status            = 'CANCELLED',
				    is_active                  = FALSE,
				    is_current_event           = FALSE,
				    event_status               = 'Kedaluwarsa (24 Jam)',
				    event_closed_at            = NOW(),
				    payment_deadline_at        = NULL,
				    payment_timer_paused       = FALSE,
				    payment_timer_remaining_sec= 0,
				    hold_expires_at            = NULL,
				    cancel_reason              = 'Dibatalkan otomatis oleh sistem: melewati batas waktu 24 jam tanpa konfirmasi pembayaran.',
				    updated_by                 = 'system-auto-expire',
				    updated_at                 = NOW()
				WHERE event_id = $1
				  AND approval_status = 'WAITING_PAYMENT'
				  AND COALESCE(payment_timer_paused, FALSE) = FALSE
				  AND payment_deadline_at IS NOT NULL
				  AND payment_deadline_at <= NOW()
			`, t.id)
			if uErr != nil {
				return uErr
			}
			if tag.RowsAffected() == 0 {
				return nil
			}
			if relErr := releaseEventPackageStockTx(ctx, tx, t.id, "system-auto-expire", "Auto-release stok karena batas bayar 24 jam terlampaui"); relErr != nil {
				return relErr
			}
			expiredCount++
			return nil
		})
		if err == nil {
			r.RecordAuditLog(ctx, "system-auto-expire", "AUTO_EXPIRE_EVENT", "t_event", fmt.Sprintf("%d", t.id), nil, map[string]any{
				"booking_code": t.code,
				"reason":       "24h_payment_deadline_exceeded",
			}, "", fmt.Sprintf("Auto-batal reservasi %s (%s) > 24 jam tanpa konfirmasi pembayaran", t.code, t.name))
		}
	}
	return expiredCount, nil
}

// ListPublicTenantBankAccounts returns active destination bank accounts for customer transfer.
func (r *BackofficeRepository) ListPublicTenantBankAccounts(ctx context.Context, tenantID int64) ([]domain.PublicBankAccountOption, error) {
	if tenantID <= 0 {
		tenantID = r.resolvePublicTenantID(ctx, 0)
	}
	rows, err := r.pool.Query(ctx, `
		SELECT
			bank_id,
			COALESCE(bank_code, ''),
			COALESCE(bank_name, ''),
			COALESCE(bank_branch, ''),
			COALESCE(bank_account_name, ''),
			COALESCE(bank_account_number, '')
		FROM public.t_bank
		WHERE COALESCE(tenant_id, $1) = $1
		  AND UPPER(COALESCE(status_aktif, 'Y')) = 'Y'
		  AND NULLIF(BTRIM(COALESCE(bank_account_number, '')), '') IS NOT NULL
		ORDER BY bank_id ASC
	`, tenantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.PublicBankAccountOption, 0)
	for rows.Next() {
		var b domain.PublicBankAccountOption
		if err := rows.Scan(&b.BankID, &b.BankCode, &b.BankName, &b.BankBranch, &b.BankAccountName, &b.BankAccountNumber); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

// ListEventStockReservations returns SKU-level booked/fulfilled/released stock rows for an event.
func (r *BackofficeRepository) ListEventStockReservations(ctx context.Context, eventID int64) ([]domain.EventStockReservationItem, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			sr.reservation_id, sr.event_id, COALESCE(sr.booking_code, ''),
			sr.kode_cabang, sr.warehouse_id, sr.kode_produk,
			COALESCE(p.nama_produk, sr.kode_produk),
			sr.qty_reserved, sr.status, sr.reserved_at,
			sr.confirmed_at, sr.fulfilled_at, sr.released_at, COALESCE(sr.notes, '')
		FROM public.t_event_stock_reservation sr
		LEFT JOIN public.t_produk p ON p.kode_produk = sr.kode_produk
		WHERE sr.event_id = $1
		  AND ($2::bigint IS NULL OR sr.tenant_id = $2)
		ORDER BY sr.reservation_id ASC
	`, eventID, domain.EffectiveTenantFilter(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.EventStockReservationItem, 0)
	for rows.Next() {
		var it domain.EventStockReservationItem
		if err := rows.Scan(
			&it.ReservationID, &it.EventID, &it.BookingCode,
			&it.KodeCabang, &it.WarehouseID, &it.KodeProduk, &it.NamaProduk,
			&it.QtyReserved, &it.Status, &it.ReservedAt,
			&it.ConfirmedAt, &it.FulfilledAt, &it.ReleasedAt, &it.Notes,
		); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

// ListEventPaymentConfirmations lists payment confirmations for Finance Back Office queue or a specific event.
func (r *BackofficeRepository) ListEventPaymentConfirmations(ctx context.Context, statusFilter string, eventID int64) ([]domain.EventPaymentConfirmation, error) {
	_, _ = r.ExpireOverdueEventBookings(ctx)
	st := strings.ToUpper(strings.TrimSpace(statusFilter))
	if st == "ALL" {
		st = ""
	}
	rows, err := r.pool.Query(ctx, `
		SELECT
			pc.confirmation_id, pc.tenant_id, pc.event_id, pc.booking_code,
			pc.payment_type, pc.payment_channel, pc.amount::float8,
			pc.destination_bank_id, COALESCE(pc.destination_bank, ''), COALESCE(pc.destination_account, ''),
			COALESCE(pc.sender_bank, ''), pc.sender_name,
			COALESCE(TO_CHAR(pc.transfer_date, 'YYYY-MM-DD'), ''),
			COALESCE(pc.reference_no, ''), COALESCE(pc.proof_file_url, ''), COALESCE(pc.payer_notes, ''),
			pc.verification_status, COALESCE(pc.verified_by, ''), pc.verified_at,
			COALESCE(pc.bank_mutation_ref, ''), COALESCE(pc.finance_notes, ''), COALESCE(pc.rejection_reason, ''),
			pc.submitted_at,
			COALESCE(e.nama_event, ''),
			COALESCE(e.visitor_org_name, ''),
			COALESCE(e.visitor_contact_name, ''),
			COALESCE(e.visitor_phone, ''),
			COALESCE(TO_CHAR(e.event_start_date, 'YYYY-MM-DD'), ''),
			COALESCE(e.slot_code, ''),
			COALESCE(e.package_name, ''),
			COALESCE(e.visitor_count, 0),
			COALESCE(e.estimated_package_total, 0)::float8,
			COALESCE(e.paid_amount, 0)::float8,
			COALESCE(e.payment_status, 'UNPAID'),
			COALESCE(e.approval_status, 'PENDING_CONFIRMATION'),
			COALESCE(e.stock_reservation_status, 'NONE'),
			e.payment_deadline_at,
			COALESCE(e.payment_timer_paused, FALSE)
		FROM public.t_event_payment_confirmation pc
		JOIN public.t_event e ON e.event_id = pc.event_id
		WHERE ($1::bigint IS NULL OR pc.tenant_id = $1)
		  AND ($2 = '' OR UPPER(pc.verification_status) = $2)
		  AND ($3::bigint <= 0 OR pc.event_id = $3)
		ORDER BY
			CASE WHEN pc.verification_status = 'PENDING_FINANCE' THEN 0 ELSE 1 END,
			pc.submitted_at DESC
		LIMIT 300
	`, domain.EffectiveTenantFilter(ctx), st, eventID)
	if err != nil {
		return nil, fmt.Errorf("list event payment confirmations: %w", err)
	}
	defer rows.Close()
	items := make([]domain.EventPaymentConfirmation, 0)
	for rows.Next() {
		var it domain.EventPaymentConfirmation
		if err := rows.Scan(
			&it.ConfirmationID, &it.TenantID, &it.EventID, &it.BookingCode,
			&it.PaymentType, &it.PaymentChannel, &it.Amount,
			&it.DestinationBankID, &it.DestinationBank, &it.DestinationAccount,
			&it.SenderBank, &it.SenderName, &it.TransferDate,
			&it.ReferenceNo, &it.ProofFileURL, &it.PayerNotes,
			&it.VerificationStatus, &it.VerifiedBy, &it.VerifiedAt,
			&it.BankMutationRef, &it.FinanceNotes, &it.RejectionReason,
			&it.SubmittedAt,
			&it.NamaEvent, &it.VisitorOrgName, &it.VisitorContactName, &it.VisitorPhone,
			&it.VisitDate, &it.SlotCode, &it.PackageName, &it.VisitorCount,
			&it.EstimatedPackageTotal, &it.EventPaidAmount, &it.EventPaymentStatus,
			&it.EventApprovalStatus, &it.StockReservationStatus,
			&it.PaymentDeadlineAt, &it.PaymentTimerPaused,
		); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	return items, rows.Err()
}

// SubmitPublicEventPaymentConfirmation handles customer payment confirmation (DP / FULL / SETTLEMENT)
// and PAUSES the 24-hour auto-cancel countdown while Finance reviews the transfer proof.
func (r *BackofficeRepository) SubmitPublicEventPaymentConfirmation(
	ctx context.Context,
	bookingCode string,
	in domain.PublicSubmitEventPaymentInput,
	clientIP string,
) (*domain.EventPaymentConfirmation, error) {
	code := strings.ToUpper(strings.TrimSpace(bookingCode))
	if code == "" {
		return nil, fmt.Errorf("%w: kode booking wajib diisi", domain.ErrInvalidInput)
	}
	// Run lazy auto-expire check first so overdue bookings cannot submit
	_, _ = r.ExpireOverdueEventBookings(ctx)

	payType := strings.ToUpper(strings.TrimSpace(in.PaymentType))
	switch payType {
	case domain.EventPaymentTypeFull, domain.EventPaymentTypeDP, domain.EventPaymentTypeSettlement:
	default:
		return nil, fmt.Errorf("%w: payment_type harus FULL, DP, atau SETTLEMENT", domain.ErrInvalidInput)
	}
	channel := strings.ToUpper(strings.TrimSpace(in.PaymentChannel))
	if channel == "" {
		channel = "BANK_TRANSFER"
	}
	senderName := strings.TrimSpace(in.SenderName)
	if senderName == "" {
		return nil, fmt.Errorf("%w: nama pengirim wajib diisi", domain.ErrInvalidInput)
	}
	if in.Amount <= 0 {
		return nil, fmt.Errorf("%w: nominal transfer harus lebih dari 0", domain.ErrInvalidInput)
	}
	transferDate := strings.TrimSpace(in.TransferDate)
	if transferDate == "" {
		transferDate = time.Now().In(jakartaLoc()).Format("2006-01-02")
	}

	var created domain.EventPaymentConfirmation
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var evID, tid, eid int64
		var approvalStatus, payStatus string
		var estTotal, paidAmt float64
		var deadline *time.Time
		if err := tx.QueryRow(ctx, `
			SELECT
				event_id, COALESCE(tenant_id, 1), COALESCE(entity_id, 1),
				COALESCE(approval_status, 'PENDING_CONFIRMATION'),
				COALESCE(payment_status, 'UNPAID'),
				COALESCE(estimated_package_total, 0)::float8,
				COALESCE(paid_amount, 0)::float8,
				payment_deadline_at
			FROM public.t_event
			WHERE UPPER(BTRIM(COALESCE(booking_code, ''))) = $1
			FOR UPDATE
		`, code).Scan(&evID, &tid, &eid, &approvalStatus, &payStatus, &estTotal, &paidAmt, &deadline); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}

		// Guard status: only WAITING_PAYMENT, PAYMENT_SUBMITTED, or APPROVED with DP_PAID (for settlement)
		canSubmit := approvalStatus == domain.EventApprovalWaitingPayment ||
			approvalStatus == domain.EventApprovalPaymentSubmitted ||
			(approvalStatus == domain.EventApprovalApproved && payStatus != "PAID")
		if !canSubmit {
			return &domain.ShiftCloseGuardError{
				Code:    "BOOKING_NOT_PAYABLE",
				Message: fmt.Sprintf("Reservasi %s berstatus %s sehingga tidak dapat menerima konfirmasi pembayaran saat ini.", code, approvalStatus),
			}
		}

		// Resolve destination bank label if destination_bank_id provided
		destBank := strings.TrimSpace(in.DestinationBank)
		destAcc := strings.TrimSpace(in.DestinationAccount)
		if in.DestinationBankID != nil && *in.DestinationBankID > 0 {
			var bn, ban, bac string
			if err := tx.QueryRow(ctx, `
				SELECT COALESCE(bank_name, ''), COALESCE(bank_account_name, ''), COALESCE(bank_account_number, '')
				FROM public.t_bank WHERE bank_id = $1
			`, *in.DestinationBankID).Scan(&bn, &ban, &bac); err == nil {
				if destBank == "" {
					destBank = strings.TrimSpace(bn + " a.n. " + ban)
				}
				if destAcc == "" {
					destAcc = bac
				}
			}
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_event_payment_confirmation (
				tenant_id, entity_id, event_id, booking_code,
				payment_type, payment_channel, amount,
				destination_bank_id, destination_bank, destination_account,
				sender_bank, sender_name, transfer_date, reference_no,
				proof_file_url, payer_notes, verification_status, submitted_ip, submitted_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''),NULLIF($10,''),NULLIF($11,''),$12,$13::date,NULLIF($14,''),NULLIF($15,''),NULLIF($16,''),'PENDING_FINANCE',NULLIF($17,''),NOW())
			RETURNING confirmation_id, tenant_id, event_id, booking_code, payment_type, payment_channel, amount::float8,
			          destination_bank_id, COALESCE(destination_bank,''), COALESCE(destination_account,''),
			          COALESCE(sender_bank,''), sender_name, TO_CHAR(transfer_date,'YYYY-MM-DD'),
			          COALESCE(reference_no,''), COALESCE(proof_file_url,''), COALESCE(payer_notes,''),
			          verification_status, submitted_at
		`, tid, eid, evID, code, payType, channel, roundCurrency(in.Amount),
			in.DestinationBankID, destBank, destAcc,
			strings.TrimSpace(in.SenderBank), senderName, transferDate, strings.TrimSpace(in.ReferenceNo),
			strings.TrimSpace(in.ProofFileURL), strings.TrimSpace(in.PayerNotes), truncateString(clientIP, 64),
		).Scan(
			&created.ConfirmationID, &created.TenantID, &created.EventID, &created.BookingCode,
			&created.PaymentType, &created.PaymentChannel, &created.Amount,
			&created.DestinationBankID, &created.DestinationBank, &created.DestinationAccount,
			&created.SenderBank, &created.SenderName, &created.TransferDate,
			&created.ReferenceNo, &created.ProofFileURL, &created.PayerNotes,
			&created.VerificationStatus, &created.SubmittedAt,
		); err != nil {
			return fmt.Errorf("insert t_event_payment_confirmation: %w", err)
		}

		// PAUSE the 24-hour auto-cancel countdown while Finance reviews!
		if approvalStatus == domain.EventApprovalWaitingPayment || approvalStatus == domain.EventApprovalPaymentSubmitted {
			var remainingSec *int
			if deadline != nil {
				sec := int(time.Until(*deadline).Seconds())
				if sec < 0 {
					sec = 0
				}
				remainingSec = &sec
			}
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_event
				SET approval_status             = 'PAYMENT_SUBMITTED',
				    payment_status              = 'WAITING_VERIFICATION',
				    payment_timer_paused        = TRUE,
				    payment_timer_remaining_sec = COALESCE($2, payment_timer_remaining_sec),
				    payment_deadline_at         = NULL,
				    event_status                = 'Menunggu Verifikasi Keuangan',
				    updated_at                  = NOW()
				WHERE event_id = $1
			`, evID, remainingSec); err != nil {
				return fmt.Errorf("pause event payment timer: %w", err)
			}
		} else if approvalStatus == domain.EventApprovalApproved {
			// Settlement submitted on an already-confirmed DP booking
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_event
				SET payment_status = 'WAITING_VERIFICATION',
				    updated_at     = NOW()
				WHERE event_id = $1
			`, evID)
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	r.RecordAuditLog(ctx, senderName, "SUBMIT_EVENT_PAYMENT", "t_event_payment_confirmation", fmt.Sprintf("%d", created.ConfirmationID), nil, map[string]any{
		"booking_code": code,
		"payment_type": payType,
		"amount":       created.Amount,
	}, clientIP, fmt.Sprintf("Konfirmasi pembayaran %s Rp %.0f untuk reservasi %s (timer 24 jam di-pause)", payType, created.Amount, code))

	return &created, nil
}

// VerifyEventPaymentConfirmation lets Finance (role 6) or Admin (role 1/99) approve or reject a transfer confirmation.
func (r *BackofficeRepository) VerifyEventPaymentConfirmation(
	ctx context.Context,
	confirmationID int64,
	in domain.FinanceVerifyEventPaymentInput,
	actor string,
) (*domain.FinanceVerifyEventPaymentResult, error) {
	action := strings.ToUpper(strings.TrimSpace(in.Action))
	if action != "APPROVE" && action != "REJECT" {
		return nil, fmt.Errorf("%w: action harus APPROVE atau REJECT", domain.ErrInvalidInput)
	}
	if action == "REJECT" && strings.TrimSpace(in.RejectionReason) == "" {
		return nil, fmt.Errorf("%w: alasan penolakan wajib diisi", domain.ErrInvalidInput)
	}

	tenantFilter := domain.EffectiveTenantFilter(ctx)
	var eventID int64
	var waAction string

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var curVerifyStatus, payType, bookingCode string
		var amount float64
		if err := tx.QueryRow(ctx, `
			SELECT event_id, booking_code, payment_type, amount::float8, verification_status
			FROM public.t_event_payment_confirmation
			WHERE confirmation_id = $1
			  AND ($2::bigint IS NULL OR tenant_id = $2)
			FOR UPDATE
		`, confirmationID, tenantFilter).Scan(&eventID, &bookingCode, &payType, &amount, &curVerifyStatus); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if curVerifyStatus != domain.EventPayVerifyPending {
			return &domain.ShiftCloseGuardError{
				Code:    "PAYMENT_ALREADY_VERIFIED",
				Message: fmt.Sprintf("Konfirmasi pembayaran #%d sudah diproses sebelumnya (%s).", confirmationID, curVerifyStatus),
			}
		}

		// Lock parent event row
		var estTotal float64
		var curApproval string
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(estimated_package_total, 0)::float8, COALESCE(approval_status, 'WAITING_PAYMENT')
			FROM public.t_event WHERE event_id = $1 FOR UPDATE
		`, eventID).Scan(&estTotal, &curApproval); err != nil {
			return err
		}

		if action == "APPROVE" {
			waAction = "PAYMENT_VERIFIED"
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_event_payment_confirmation
				SET verification_status = 'VERIFIED',
				    verified_by         = $2,
				    verified_at         = NOW(),
				    bank_mutation_ref   = NULLIF($3, ''),
				    finance_notes       = NULLIF($4, ''),
				    updated_at          = NOW()
				WHERE confirmation_id = $1
			`, confirmationID, truncateString(actor, 80), strings.TrimSpace(in.BankMutationRef), strings.TrimSpace(in.FinanceNotes)); err != nil {
				return err
			}

			// Recompute verified totals atomically
			var totalVerified, totalDP float64
			_ = tx.QueryRow(ctx, `
				SELECT
					COALESCE(SUM(amount), 0)::float8,
					COALESCE(SUM(CASE WHEN payment_type = 'DP' THEN amount ELSE 0 END), 0)::float8
				FROM public.t_event_payment_confirmation
				WHERE event_id = $1 AND verification_status = 'VERIFIED'
			`, eventID).Scan(&totalVerified, &totalDP)

			nextPayStatus := "DP_PAID"
			if estTotal <= 0 || totalVerified >= estTotal {
				nextPayStatus = "PAID"
			}
			if totalDP == 0 && nextPayStatus == "DP_PAID" {
				totalDP = totalVerified
			}

			if _, err := tx.Exec(ctx, `
				UPDATE public.t_event
				SET approval_status             = 'APPROVED',
				    is_active                   = TRUE,
				    is_current_event            = TRUE,
				    event_status                = 'Aktif',
				    payment_status              = $2,
				    dp_amount                   = $3,
				    paid_amount                 = $4,
				    payment_notes               = COALESCE(NULLIF($5, ''), payment_notes),
				    payment_deadline_at         = NULL,
				    payment_timer_paused        = FALSE,
				    payment_timer_remaining_sec = NULL,
				    hold_expires_at             = NULL,
				    last_confirmed_at           = NOW(),
				    updated_by                  = $6,
				    updated_at                  = NOW()
				WHERE event_id = $1
			`, eventID, nextPayStatus, roundCurrency(totalDP), roundCurrency(totalVerified),
				strings.TrimSpace(in.FinanceNotes), truncateString(actor, 50)); err != nil {
				return fmt.Errorf("update event after finance verify: %w", err)
			}

			// Promote SOFT_HOLD -> HARD_BOOKED permanently!
			if _, err := promoteEventStockToHardBookedTx(ctx, tx, eventID, actor); err != nil {
				return fmt.Errorf("promote event stock reservation: %w", err)
			}
		} else {
			waAction = "PAYMENT_REJECTED"
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_event_payment_confirmation
				SET verification_status = 'REJECTED',
				    verified_by         = $2,
				    verified_at         = NOW(),
				    rejection_reason    = $3,
				    finance_notes       = NULLIF($4, ''),
				    updated_at          = NOW()
				WHERE confirmation_id = $1
			`, confirmationID, truncateString(actor, 80), strings.TrimSpace(in.RejectionReason), strings.TrimSpace(in.FinanceNotes)); err != nil {
				return err
			}

			var verifiedSum float64
			var otherPending int
			_ = tx.QueryRow(ctx, `
				SELECT
					COALESCE(SUM(CASE WHEN verification_status = 'VERIFIED' THEN amount ELSE 0 END), 0)::float8,
					COUNT(*) FILTER (WHERE verification_status = 'PENDING_FINANCE')
				FROM public.t_event_payment_confirmation
				WHERE event_id = $1
			`, eventID).Scan(&verifiedSum, &otherPending)

			if verifiedSum > 0 {
				// Already has verified DP; restore DP_PAID without risking cancellation
				nextPay := "DP_PAID"
				if otherPending > 0 {
					nextPay = domain.EventPaymentWaitingVerification
				}
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_event
					SET payment_status = $2, updated_by = $3, updated_at = NOW()
					WHERE event_id = $1
				`, eventID, nextPay, truncateString(actor, 50))
			} else if otherPending == 0 {
				// No verified payment yet: return to WAITING_PAYMENT with fresh 24-hour window from last confirmation
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_event
					SET approval_status             = 'WAITING_PAYMENT',
					    payment_status              = 'UNPAID',
					    event_status                = 'Menunggu Pembayaran',
					    payment_timer_paused        = FALSE,
					    payment_deadline_at         = NOW() + INTERVAL '24 hours',
					    payment_timer_remaining_sec = NULL,
					    last_confirmed_at           = NOW(),
					    updated_by                  = $2,
					    updated_at                  = NOW()
					WHERE event_id = $1
				`, eventID, truncateString(actor, 50))
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	confs, _ := r.ListEventPaymentConfirmations(ctx, "", eventID)
	var updatedConf domain.EventPaymentConfirmation
	for i := range confs {
		if confs[i].ConfirmationID == confirmationID {
			updatedConf = confs[i]
			break
		}
	}

	ev, err := r.getEventCalendarItemByID(ctx, eventID)
	if err != nil {
		return nil, err
	}

	shouldSendWA := true
	if in.SendWhatsApp != nil {
		shouldSendWA = *in.SendWhatsApp
	}
	waStatus, waDetail, waURL, waMsg := "SKIPPED", "Pengiriman WhatsApp dilewati.", "", ""
	if shouldSendWA && strings.TrimSpace(ev.VisitorPhone) != "" {
		statusURL := buildPublicReservationStatusURL(r.resolvePublicAppBaseURL(ctx, ""), ev.BookingCode)
		waStatus, waDetail, waURL, waMsg = r.dispatchEventWhatsApp(ctx, *ev, waAction, statusURL)
	}

	r.RecordAuditLog(ctx, actor, "FINANCE_"+action+"_PAYMENT", "t_event_payment_confirmation", fmt.Sprintf("%d", confirmationID), nil, map[string]any{
		"event_id":     eventID,
		"booking_code": ev.BookingCode,
		"action":       action,
		"paid_amount":  ev.PaidAmount,
		"pay_status":   ev.PaymentStatus,
	}, "", fmt.Sprintf("Keuangan %s bukti bayar #%d (%s)", action, confirmationID, ev.BookingCode))

	return &domain.FinanceVerifyEventPaymentResult{
		Confirmation:    updatedConf,
		Event:           *ev,
		WhatsAppStatus:  waStatus,
		WhatsAppDetail:  waDetail,
		WhatsAppURL:     waURL,
		WhatsAppMessage: waMsg,
	}, nil
}

func jakartaLoc() *time.Location {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		return time.FixedZone("WIB", 7*3600)
	}
	return loc
}
