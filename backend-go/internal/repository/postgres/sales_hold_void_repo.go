package postgres

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// CreateHoldSale stores a draft/held transaction (status = 'H', payment_status = 'HOLD') without deducting stock.
func (r *SalesRepository) CreateHoldSale(ctx context.Context, params domain.SaveSaleParams) (*domain.SaleTransaction, error) {
	var held *domain.SaleTransaction

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		now := time.Now()
		invoiceNo, err := generateInvoiceNumberTx(ctx, tx, now)
		if err != nil {
			return err
		}

		pameranID, err := resolvePameranIDTx(ctx, tx, params.KodePameran, params.PameranID)
		if err != nil {
			return err
		}

		var kodePameranPtr *string
		if kp := strings.TrimSpace(params.KodePameran); kp != "" {
			kodePameranPtr = &kp
		}

		var penjualanID int64
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_penjualan_master (
				kode_penjualan,
				tanggal,
				kode_pameran,
				kode_sales_type,
				event_code,
				promo_code_id,
				cust_kode,
				cust_name,
				cust_phone,
				keterangan,
				status,
				total,
				diskon,
				grand_total,
				user_entry,
				waktu,
				uang,
				kembalian,
				payment_status,
				is_paid,
				paid_amount
			)
			VALUES (
				$1, $2::date, $3, $4, NULLIF($5, ''), $6,
				NULLIF($7, ''), NULLIF($8, ''), $9, NULLIF($10, ''),
				$11, $12, $13, $14, $15, $16, 0, 0, $17, false, 0
			)
			RETURNING penjualan_id
		`,
			invoiceNo,
			now,
			kodePameranPtr,
			params.KodeSalesType,
			strings.TrimSpace(params.EventCode),
			params.PromoCodeID,
			strings.TrimSpace(params.CustKode),
			truncateString(strings.TrimSpace(params.CustName), 50),
			parseDigitsInt64(params.CustPhone, 15),
			truncateString(strings.TrimSpace(params.Keterangan), 150),
			domain.SaleStatusHold,
			roundCurrency(params.Subtotal),
			roundCurrency(params.TotalDiscount),
			roundCurrency(params.GrandTotal),
			truncateString(params.CashierName, 50),
			now,
			domain.SalePaymentStatusHold,
		).Scan(&penjualanID); err != nil {
			return fmt.Errorf("insert held t_penjualan_master: %w", err)
		}

		cashierIDStr := truncateString(strconv.FormatInt(params.CashierUserID, 10), 15)
		pameranIDStr := ""
		if pameranID != nil {
			pameranIDStr = truncateString(strconv.FormatInt(*pameranID, 10), 10)
		}
		primaryPayMethod := normalizePaymentMethod(params.PaymentMethod)

		details := make([]domain.SaleDetail, 0, len(params.Items))
		for idx, item := range params.Items {
			seq := idx + 1
			discPct := clampPercent(item.DiskonPersen)
			taxAmt := nonNegative(item.TaxAmount)
			svcAmt := nonNegative(item.ServiceCharge)

			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_penjualan_detail (
					kode_penjualan, kode_produk, jumlah, diskon_persen, diskon_angka,
					harga, total, harga_net, seq, cashier_id, pameran_id, payment_method,
					device_id, tax_amount, service_charge, created_at, updated_at
				)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NULLIF($11, ''), $12, NULLIF($13, ''), $14, $15, $16, $16)
			`,
				invoiceNo,
				item.KodeProduk,
				item.Qty,
				discPct,
				roundCurrency(item.DiskonAngka),
				roundCurrency(item.Harga),
				roundCurrency(item.Total),
				roundCurrency(item.HargaNet),
				seq,
				cashierIDStr,
				pameranIDStr,
				primaryPayMethod,
				truncateString(strings.TrimSpace(params.DeviceID), 50),
				roundCurrency(taxAmt),
				roundCurrency(svcAmt),
				now,
			); err != nil {
				return fmt.Errorf("insert held t_penjualan_detail: %w", err)
			}

			details = append(details, domain.SaleDetail{
				KodePenjualan: invoiceNo,
				KodeProduk:    item.KodeProduk,
				NamaProduk:    item.NamaProduk,
				Jumlah:        item.Qty,
				DiskonPersen:  discPct,
				DiskonAngka:   roundCurrency(item.DiskonAngka),
				Harga:         roundCurrency(item.Harga),
				Total:         roundCurrency(item.Total),
				HargaNet:      roundCurrency(item.HargaNet),
				Seq:           seq,
				CashierID:     cashierIDStr,
				PameranID:     pameranIDStr,
				PaymentMethod: primaryPayMethod,
				TaxAmount:     roundCurrency(taxAmt),
				ServiceCharge: roundCurrency(svcAmt),
				CreatedAt:     now,
			})
		}

		held = &domain.SaleTransaction{
			Master: domain.SaleMaster{
				PenjualanID:   penjualanID,
				KodePenjualan: invoiceNo,
				Tanggal:       now,
				KodePameran:   kodePameranPtr,
				Status:        domain.SaleStatusHold,
				Total:         roundCurrency(params.Subtotal),
				Diskon:        roundCurrency(params.TotalDiscount),
				GrandTotal:    roundCurrency(params.GrandTotal),
				UserEntry:     params.CashierName,
				Waktu:         now,
				PaymentStatus: domain.SalePaymentStatusHold,
				IsPaid:        false,
			},
			Items: details,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return held, nil
}

// ListHeldSales lists held transactions (status = 'H') ready to be recalled by POS clients.
func (r *SalesRepository) ListHeldSales(ctx context.Context, kodePameran string, userEntry string, limit int) ([]domain.SaleTransaction, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}

	query := saleMasterSelectSQL("'H'", "'HOLD'") + `
		WHERE UPPER(COALESCE(status, '')) = 'H'
		  AND ($1 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($1))
		  AND ($2 = '' OR LOWER(COALESCE(user_entry, '')) = LOWER($2))
		ORDER BY waktu DESC, penjualan_id DESC
		LIMIT $3
	`

	rows, err := r.pool.Query(ctx, query, strings.TrimSpace(kodePameran), strings.TrimSpace(userEntry), limit)
	if err != nil {
		return nil, fmt.Errorf("list held sales: %w", err)
	}
	defer rows.Close()

	masters := make([]domain.SaleMaster, 0)
	for rows.Next() {
		m, err := scanSaleMaster(rows)
		if err != nil {
			return nil, fmt.Errorf("scan held sale master: %w", err)
		}
		masters = append(masters, m)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate held sales: %w", err)
	}

	results := make([]domain.SaleTransaction, 0, len(masters))
	for _, m := range masters {
		items, err := r.loadSaleDetails(ctx, r.pool, m.KodePenjualan)
		if err != nil {
			return nil, err
		}
		results = append(results, domain.SaleTransaction{
			Master: m,
			Items:  items,
		})
	}
	return results, nil
}

// VoidSale atomically cancels a transaction (status = 'C'), updates t_payment to 'cancelled',
// records cancellation audit in t_transaction_cancel, and rolls back stock in t_stok_lokasi + t_stok_histori.
func (r *SalesRepository) VoidSale(ctx context.Context, params domain.VoidSaleParams) (*domain.SaleTransaction, *domain.TransactionCancel, error) {
	var (
		voidedTx *domain.SaleTransaction
		cancel   *domain.TransactionCancel
	)

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		master, err := loadSaleMasterForUpdateTx(ctx, tx, params.KodePenjualan)
		if err != nil {
			return err
		}
		if strings.EqualFold(master.Status, domain.SaleStatusVoid) {
			return domain.ErrAlreadyVoided
		}

		prevStatus := strings.ToUpper(master.Status)
		now := time.Now()

		if _, err := tx.Exec(ctx, `
			UPDATE public.t_penjualan_master
			SET status = $2,
			    payment_status = $3,
			    is_paid = false,
			    pic_commission_status = CASE
			        WHEN pic_commission_settlement_id IS NULL THEN 'VOIDED'
			        ELSE pic_commission_status
			    END
			WHERE kode_penjualan = $1
		`, master.KodePenjualan, domain.SaleStatusVoid, domain.SalePaymentStatusVoid); err != nil {
			return fmt.Errorf("void t_penjualan_master: %w", err)
		}

		if _, err := tx.Exec(ctx, `
			UPDATE public.t_payment
			SET payment_status = $2,
			    updated_at = NOW()
			WHERE kode_penjualan = $1
		`, master.KodePenjualan, domain.PaymentRecordCancelled); err != nil {
			return fmt.Errorf("cancel t_payment: %w", err)
		}

		details, err := r.loadSaleDetails(ctx, tx, master.KodePenjualan)
		if err != nil {
			return err
		}

		kodePameran := ""
		if master.KodePameran != nil {
			kodePameran = strings.TrimSpace(*master.KodePameran)
		}
		branchCode := strings.TrimSpace(params.KodeCabang)
		if branchCode == "" {
			branchCode = kodePameran
		}

		if prevStatus == domain.SaleStatusNormal && branchCode != "" {
			for _, item := range details {
				if item.Jumlah > 0 {
					if err := adjustStockTx(ctx, tx, branchCode, kodePameran, master.KodePenjualan, item.KodeProduk, item.Jumlah, "Void Penjualan POS"); err != nil {
						return err
					}
				}
			}

			if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_void_sesi`); spErr == nil {
				// Kurangi total_penjualan_sistem pada shift OPEN milik kasir asli transaksi (bukan supervisor yang klik void)
				targetCashierID := strconv.FormatInt(params.ActorUserID, 10)
				var origCashierID string
				if err := tx.QueryRow(ctx, `
					SELECT COALESCE(NULLIF(BTRIM(cashier_id::text), ''), '')
					FROM public.t_payment
					WHERE kode_penjualan = $1
					LIMIT 1
				`, master.KodePenjualan).Scan(&origCashierID); err == nil && origCashierID != "" {
					targetCashierID = origCashierID
				} else if err := tx.QueryRow(ctx, `
					SELECT COALESCE(NULLIF(BTRIM(cashier_id::text), ''), '')
					FROM public.t_penjualan_detail
					WHERE kode_penjualan = $1
					LIMIT 1
				`, master.KodePenjualan).Scan(&origCashierID); err == nil && origCashierID != "" {
					targetCashierID = origCashierID
				}

				if _, uErr := tx.Exec(ctx, `
					UPDATE public.t_sesi_kasir
					SET total_penjualan_sistem = GREATEST(COALESCE(total_penjualan_sistem, 0) - $3, 0)
					WHERE id_sesi = (
						SELECT id_sesi
						FROM public.t_sesi_kasir
						WHERE BTRIM(user_id::text) = $1
						  AND LOWER(COALESCE(kode_cabang, '')) = LOWER($2)
						  AND UPPER(status_sesi) = 'OPEN'
						ORDER BY waktu_buka DESC, id_sesi DESC
						LIMIT 1
					)
				`, targetCashierID, branchCode, roundCurrency(master.GrandTotal)); uErr != nil {
					_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_void_sesi`)
				}
				_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_void_sesi`)
			}
		}

		pameranID, err := resolvePameranIDTx(ctx, tx, kodePameran, nil)
		if err != nil {
			return err
		}
		if pameranID != nil {
			approvedBy := truncateString(strings.TrimSpace(params.ApprovedBy), 15)
			var cancelID int64
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_transaction_cancel (
					kode_penjualan,
					user_id,
					pameran_id,
					cancel_reason,
					canceled_at,
					approved_by,
					approval_time,
					status,
					cancel_evidence,
					remarks
				)
				VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''), $5, 'approved', NULLIF($7, ''), NULLIF($8, ''))
				RETURNING cancel_id
			`,
				truncateString(master.KodePenjualan, 20),
				strconv.FormatInt(params.ActorUserID, 10),
				*pameranID,
				params.CancelReason,
				now,
				approvedBy,
				strings.TrimSpace(params.CancelEvidence),
				strings.TrimSpace(params.Remarks),
			).Scan(&cancelID); err != nil {
				return fmt.Errorf("insert t_transaction_cancel: %w", err)
			}

			var approvedPtr *string
			if approvedBy != "" {
				approvedPtr = &approvedBy
			}
			cancel = &domain.TransactionCancel{
				CancelID:      cancelID,
				KodePenjualan: master.KodePenjualan,
				UserID:        params.ActorUserID,
				PameranID:     *pameranID,
				CancelReason:  params.CancelReason,
				CanceledAt:    now,
				ApprovedBy:    approvedPtr,
				ApprovalTime:  &now,
				Status:        "approved",
			}
		}

		master.Status = domain.SaleStatusVoid
		master.PaymentStatus = domain.SalePaymentStatusVoid
		master.IsPaid = false

		payments, err := r.loadSalePayments(ctx, tx, master.KodePenjualan)
		if err != nil {
			return err
		}

		voidedTx = &domain.SaleTransaction{
			Master:   *master,
			Items:    details,
			Payments: payments,
		}
		return nil
	})
	if err != nil {
		return nil, nil, err
	}
	return voidedTx, cancel, nil
}
