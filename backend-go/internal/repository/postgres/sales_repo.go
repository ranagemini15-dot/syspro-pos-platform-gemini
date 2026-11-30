package postgres

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type SalesRepository struct {
	pool *pgxpool.Pool
}

func NewSalesRepository(pool *pgxpool.Pool) *SalesRepository {
	return &SalesRepository{pool: pool}
}

// CreateFinalSale persists a completed POS sale atomically inside a single PostgreSQL transaction:
// 1. Atomic invoice number PJL-yyMMxxxxx (advisory lock per month)
// 2. Insert t_penjualan_master (incl. rounding_amount) + t_penjualan_detail + t_payment
// 3. Record multi-layer discount audit log (t_penjualan_discount_log) & increment used_count
// 4. Deduct stock in t_stok_lokasi (FOR UPDATE) & record audit trail in t_stok_histori
// 5. Accrue/redeem CRM loyalty points & cashback (lowercase point_type: 'earn'/'redeem')
// 6. Increment active OPEN cashier session total_penjualan_sistem in t_sesi_kasir (when present)
func (r *SalesRepository) CreateFinalSale(ctx context.Context, params domain.SaveSaleParams) (*domain.SaleTransaction, error) {
	if key := strings.TrimSpace(params.IdempotencyKey); key != "" {
		var existingCode string
		err := r.pool.QueryRow(ctx, `
			SELECT kode_penjualan
			FROM public.t_penjualan_master
			WHERE idempotency_key = $1
			LIMIT 1
		`, key).Scan(&existingCode)
		if err == nil && existingCode != "" {
			return r.GetSaleByCode(ctx, existingCode)
		}
	}

	var created *domain.SaleTransaction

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

		custPhoneNum := parseDigitsInt64(params.CustPhone, 15)
		rekeningNum := parseDigitsInt64(params.NomorRekening, 16)

		var qrisPayloadPtr *string
		var qrisCreatedAt *time.Time
		if strings.TrimSpace(params.QRISPayload) != "" {
			q := strings.TrimSpace(params.QRISPayload)
			qrisPayloadPtr = &q
			qrisCreatedAt = &now
		}

		var kodePameranPtr *string
		if kp := strings.TrimSpace(params.KodePameran); kp != "" {
			kodePameranPtr = &kp
		}

		primaryPayMethod := normalizePaymentMethod(params.PaymentMethod)
		resolvedKodePayment := params.KodePayment
		if resolvedKodePayment == nil {
			resolvedKodePayment = resolveLookupPaymentIDTx(ctx, tx, primaryPayMethod)
		}

		masterQuery := `
			INSERT INTO public.t_penjualan_master (
				kode_penjualan,
				tanggal,
				kode_pameran,
				kode_sales_type,
				event_code,
				promo_code_id,
				pic_event_id,
				cust_kode,
				cust_name,
				cust_phone,
				kode_payment,
				nama_bank,
				nomor_rekening,
				keterangan,
				status,
				total,
				diskon,
				rounding_amount,
				grand_total,
				user_entry,
				waktu,
				uang,
				kembalian,
				qris_payload,
				qris_created_at,
				payment_status,
				is_paid,
				paid_amount,
				paid_at
			)
			VALUES (
				$1, $2::date, $3, $4, NULLIF($5, ''), $6, $7,
				NULLIF($8, ''), NULLIF($9, ''), $10, $11, NULLIF($12, ''), $13, NULLIF($14, ''),
				$15, $16, $17, $18, $19, $20, $21, $22, $23,
				$24, $25, $26, true, $27, $28
			)
			RETURNING penjualan_id
		`
		// Snapshot PIC Event & nominal komisi saat transaksi final (mencegah perubahan histori jika rate di t_event berubah)
		if strings.TrimSpace(params.EventCode) != "" {
			if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_pic_commission`); spErr == nil {
				_, cErr := tx.Exec(ctx, `
					WITH calc AS (
						SELECT
							m0.kode_penjualan,
							COALESCE(m0.pic_event_id, ev.event_sls_id) AS resolved_pic_id,
							COALESCE(NULLIF(ev.event_sls_comm_prctg, 0), s.default_commission_pct, 0)::numeric(5,2) AS resolved_pct,
							ROUND(
								(COALESCE(m0.grand_total, 0) * (COALESCE(NULLIF(ev.event_sls_comm_prctg, 0), s.default_commission_pct, 0) / 100.0))::numeric,
								2
							) AS resolved_amt
						FROM public.t_penjualan_master m0
						INNER JOIN public.t_event ev
							ON LOWER(BTRIM(ev.kode_event)) = LOWER(BTRIM(m0.event_code))
						LEFT JOIN public.t_sales s
							ON s.sales_id = COALESCE(m0.pic_event_id, ev.event_sls_id)
						WHERE m0.kode_penjualan = $1
						  AND NULLIF(BTRIM(COALESCE(m0.event_code, '')), '') IS NOT NULL
					)
					UPDATE public.t_penjualan_master m
					SET
						pic_event_id          = calc.resolved_pic_id,
						pic_commission_pct    = calc.resolved_pct,
						pic_commission_amount = calc.resolved_amt,
						pic_commission_status = 'UNPAID'
					FROM calc
					WHERE m.kode_penjualan = calc.kode_penjualan
				`, invoiceNo)
				if cErr != nil {
					_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_pic_commission`)
				}
				_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_pic_commission`)
			}
		}

		var penjualanID int64
		if err := tx.QueryRow(ctx, masterQuery,
			invoiceNo,
			now,
			kodePameranPtr,
			params.KodeSalesType,
			strings.TrimSpace(params.EventCode),
			params.PromoCodeID,
			params.PicEventID,
			strings.TrimSpace(params.CustKode),
			truncateString(strings.TrimSpace(params.CustName), 50),
			custPhoneNum,
			resolvedKodePayment,
			truncateString(strings.TrimSpace(params.NamaBank), 32),
			rekeningNum,
			truncateString(strings.TrimSpace(params.Keterangan), 150),
			domain.SaleStatusNormal,
			roundCurrency(params.Subtotal),
			roundCurrency(params.TotalDiscount),
			roundCurrency(params.RoundingAmount),
			roundCurrency(params.GrandTotal),
			truncateString(params.CashierName, 50),
			now,
			roundCurrency(params.Uang),
			roundCurrency(params.Kembalian),
			qrisPayloadPtr,
			qrisCreatedAt,
			domain.SalePaymentStatusPaid,
			roundCurrency(params.GrandTotal),
			now,
		).Scan(&penjualanID); err != nil {
			return fmt.Errorf("insert t_penjualan_master: %w", err)
		}

		if key := strings.TrimSpace(params.IdempotencyKey); key != "" {
			if _, err := tx.Exec(ctx, `SAVEPOINT sp_idemp`); err == nil {
				if _, uErr := tx.Exec(ctx, `UPDATE public.t_penjualan_master SET idempotency_key = $2 WHERE kode_penjualan = $1`, invoiceNo, key); uErr != nil {
					_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_idemp`)
				}
				_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_idemp`)
			}
		}

		cashierIDStr := truncateString(strconv.FormatInt(params.CashierUserID, 10), 15)
		pameranIDStr := ""
		if pameranID != nil {
			pameranIDStr = truncateString(strconv.FormatInt(*pameranID, 10), 10)
		}
		branchCode := strings.TrimSpace(params.KodeCabang)
		if branchCode == "" {
			branchCode = strings.TrimSpace(params.KodePameran)
		}

		details := make([]domain.SaleDetail, 0, len(params.Items))
		for idx, item := range params.Items {
			seq := idx + 1
			discPct := clampPercent(item.DiskonPersen)
			taxAmt := nonNegative(item.TaxAmount)
			svcAmt := nonNegative(item.ServiceCharge)

			_, err := tx.Exec(ctx, `
				INSERT INTO public.t_penjualan_detail (
					kode_penjualan,
					kode_produk,
					jumlah,
					diskon_persen,
					diskon_angka,
					harga,
					total,
					harga_net,
					seq,
					cashier_id,
					pameran_id,
					payment_method,
					device_id,
					tax_amount,
					service_charge,
					created_at,
					updated_at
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
			)
			if err != nil {
				return fmt.Errorf("insert t_penjualan_detail seq %d (%s): %w", seq, item.KodeProduk, err)
			}

			var devPtr *string
			if d := strings.TrimSpace(params.DeviceID); d != "" {
				devPtr = &d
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
				DeviceID:      devPtr,
				TaxAmount:     roundCurrency(taxAmt),
				ServiceCharge: roundCurrency(svcAmt),
				CreatedAt:     now,
			})

			if branchCode != "" && item.Qty > 0 {
				if err := adjustStockTx(ctx, tx, branchCode, params.KodePameran, invoiceNo, item.KodeProduk, -item.Qty, "Penjualan POS"); err != nil {
					return err
				}
			}
		}

		payments := make([]domain.SalePayment, 0, len(params.Payments))
		if pameranID != nil {
			legs := params.Payments
			if len(legs) == 0 {
				legs = []domain.SalePaymentInput{{
					PaymentMethod: primaryPayMethod,
					Amount:        roundCurrency(params.GrandTotal),
				}}
			}
			for _, leg := range legs {
				method := normalizePaymentMethod(leg.PaymentMethod)
				var payID int64
				if err := tx.QueryRow(ctx, `
					INSERT INTO public.t_payment (
						kode_penjualan,
						payment_method,
						amount,
						payment_status,
						cashier_id,
						pameran_id,
						device_id,
						transaction_time,
						created_at,
						updated_at
					)
					VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, ''), $8, $8, $8)
					RETURNING payment_id
				`,
					invoiceNo,
					method,
					nonNegative(roundCurrency(leg.Amount)),
					domain.PaymentRecordCompleted,
					strconv.FormatInt(params.CashierUserID, 10),
					*pameranID,
					truncateString(strings.TrimSpace(params.DeviceID), 50),
					now,
				).Scan(&payID); err != nil {
					return fmt.Errorf("insert t_payment: %w", err)
				}

				var devPtr *string
				if d := strings.TrimSpace(params.DeviceID); d != "" {
					devPtr = &d
				}
				payments = append(payments, domain.SalePayment{
					PaymentID:       payID,
					KodePenjualan:   invoiceNo,
					PaymentMethod:   method,
					Amount:          nonNegative(roundCurrency(leg.Amount)),
					PaymentStatus:   domain.PaymentRecordCompleted,
					CashierID:       params.CashierUserID,
					PameranID:       *pameranID,
					DeviceID:        devPtr,
					TransactionTime: now,
				})
			}
		}

		// Audit multi-layer diskon (t_penjualan_discount_log) & increment t_discount_rules.used_count
		if len(params.AppliedDiscounts) > 0 {
			if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_disc_log`); spErr == nil {
				discOK := true
				usedRuleSet := make(map[int64]struct{})
				for _, dl := range params.AppliedDiscounts {
					stage := strings.ToUpper(strings.TrimSpace(dl.ApplyStage))
					if stage != "INVOICE" {
						stage = "ITEM"
					}
					prio := dl.Priority
					if prio <= 0 {
						prio = 1
					}
					if _, lErr := tx.Exec(ctx, `
						INSERT INTO public.t_penjualan_discount_log (
							kode_penjualan, seq_item, kode_produk, apply_stage, priority,
							discount_id, promotion_id, event_id,
							discount_name, base_amount, discount_amount
						)
						VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
					`,
						invoiceNo,
						dl.SeqItem,
						dl.KodeProduk,
						stage,
						prio,
						dl.DiscountID,
						dl.PromotionID,
						dl.EventID,
						truncateString(strings.TrimSpace(dl.DiscountName), 150),
						roundCurrency(dl.BaseAmount),
						roundCurrency(dl.DiscountAmount),
					); lErr != nil {
						discOK = false
						break
					}
					if dl.DiscountID != nil && *dl.DiscountID > 0 {
						usedRuleSet[*dl.DiscountID] = struct{}{}
					}
				}
				if discOK && len(usedRuleSet) > 0 {
					ruleIDs := make([]int64, 0, len(usedRuleSet))
					for rid := range usedRuleSet {
						ruleIDs = append(ruleIDs, rid)
					}
					if _, uErr := tx.Exec(ctx, `
						UPDATE public.t_discount_rules
						SET used_count = COALESCE(used_count, 0) + 1,
						    updated_at = NOW()
						WHERE discount_id = ANY($1::bigint[])
					`, ruleIDs); uErr != nil {
						discOK = false
					}
				}
				if !discOK {
					_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_disc_log`)
				}
				_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_disc_log`)
			}
		}

		// Optional CRM Loyalty Accrual, Point/Cashback Redemption, & Auto-Upgrade Tier
		custCodeClean := strings.TrimSpace(params.CustKode)
		if custCodeClean != "" && custCodeClean != "0.00.0000" {
			if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_crm_loyalty`); spErr == nil {
				crmOK := true
				earnedPoints := float64(int(roundCurrency(params.GrandTotal) / 10000))
				var custID int64
				if cErr := tx.QueryRow(ctx, `
					UPDATE public.t_customer
					SET last_trans = $2::date, updated_at = NOW()
					WHERE LOWER(kode_customer) = LOWER($1)
					RETURNING customer_id
				`, custCodeClean, now).Scan(&custID); cErr != nil {
					crmOK = false
				} else if custID > 0 {
					var cbPct float64
					if err := tx.QueryRow(ctx, `
						SELECT COALESCE(m.cashback_percentage, 0)::float8
						FROM public.t_customer_membership cm
						LEFT JOIN public.t_membership m ON m.membership_id = cm.membership_id
						WHERE cm.customer_id = $1
						LIMIT 1
					`, custID).Scan(&cbPct); err != nil && !errors.Is(err, pgx.ErrNoRows) {
						crmOK = false
					}

					if crmOK {
						earnedCashback := roundCurrency(roundCurrency(params.GrandTotal) * (cbPct / 100.0))
						var newSpent, newPoints float64
						var curMemID int64
						mErr := tx.QueryRow(ctx, `
							UPDATE public.t_customer_membership
							SET total_spent = COALESCE(total_spent, 0) + $2,
							    total_points = GREATEST(0, COALESCE(total_points, 0) - $3 + $4),
							    cashback_balance = GREATEST(0, COALESCE(cashback_balance, 0) - $5 + $6),
							    updated_at = NOW(),
							    updated_by = $7
							WHERE customer_id = $1
							RETURNING COALESCE(membership_id, 0), COALESCE(total_spent, 0)::float8, COALESCE(total_points, 0)::float8
						`, custID, roundCurrency(params.GrandTotal), params.RedeemPoints, earnedPoints, params.RedeemCashback, earnedCashback, truncateString(params.CashierName, 50)).Scan(&curMemID, &newSpent, &newPoints)
						if errors.Is(mErr, pgx.ErrNoRows) {
							var defaultMemID int64
							if dErr := tx.QueryRow(ctx, `SELECT membership_id FROM public.t_membership ORDER BY membership_id ASC LIMIT 1`).Scan(&defaultMemID); dErr == nil {
								if _, insErr := tx.Exec(ctx, `
									INSERT INTO public.t_customer_membership (
										customer_id, membership_id, joined_at, total_spent, total_points, cashback_balance, is_active, created_at, created_by
									)
									VALUES ($1, $2, NOW(), $3, $4, $5, true, NOW(), $6)
								`, custID, defaultMemID, roundCurrency(params.GrandTotal), earnedPoints, earnedCashback, truncateString(params.CashierName, 50)); insErr != nil {
									crmOK = false
								} else {
									curMemID = defaultMemID
									newSpent = roundCurrency(params.GrandTotal)
									newPoints = earnedPoints
								}
							}
						} else if mErr != nil {
							crmOK = false
						}

						if crmOK && curMemID >= 0 && curMemID <= 3 {
							var targetTier int64
							tErr := tx.QueryRow(ctx, `
								SELECT membership_id
								FROM public.t_membership
								WHERE membership_id BETWEEN 0 AND 3
								  AND (
									(COALESCE(min_points, 0) > 0 AND $1 >= COALESCE(min_points, 0))
									OR (COALESCE(min_spending, 0) > 0 AND $2 >= COALESCE(min_spending, 0))
								  )
								ORDER BY membership_id DESC
								LIMIT 1
							`, newPoints, newSpent).Scan(&targetTier)
							if tErr == nil && targetTier > curMemID {
								if _, upErr := tx.Exec(ctx, `
									UPDATE public.t_customer_membership
									SET membership_id = $2, updated_at = NOW(), updated_by = $3
									WHERE customer_id = $1
								`, custID, targetTier, truncateString(params.CashierName, 50)); upErr != nil {
									crmOK = false
								}
							} else if tErr != nil && !errors.Is(tErr, pgx.ErrNoRows) {
								crmOK = false
							}
						}

						if crmOK && params.RedeemPoints > 0 {
							if _, lErr := tx.Exec(ctx, `
								INSERT INTO public.t_customer_loyalty_points (
									point_id, customer_id, transaction_id, point_type, points, description, created_at, created_by
								)
								VALUES ((SELECT COALESCE(MAX(point_id), 0) + 1 FROM public.t_customer_loyalty_points), $1, $2, 'redeem', $3, $4, NOW(), $5)
							`, strconv.FormatInt(custID, 10), invoiceNo, -params.RedeemPoints, "Penukaran poin POS "+invoiceNo, truncateString(params.CashierName, 50)); lErr != nil {
								crmOK = false
							}
						}
						if crmOK && earnedPoints > 0 {
							if _, lErr := tx.Exec(ctx, `
								INSERT INTO public.t_customer_loyalty_points (
									point_id, customer_id, transaction_id, point_type, points, description, created_at, created_by
								)
								VALUES ((SELECT COALESCE(MAX(point_id), 0) + 1 FROM public.t_customer_loyalty_points), $1, $2, 'earn', $3, $4, NOW(), $5)
							`, strconv.FormatInt(custID, 10), invoiceNo, earnedPoints, "Poin belanja POS "+invoiceNo, truncateString(params.CashierName, 50)); lErr != nil {
								crmOK = false
							}
						}
					}
				}
				if !crmOK {
					_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_crm_loyalty`)
				}
				_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_crm_loyalty`)
			}
		}

		// Update active OPEN cashier session total_penjualan_sistem when present.
		if branchCode != "" {
			if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_sesi_update`); spErr == nil {
				if _, uErr := tx.Exec(ctx, `
					UPDATE public.t_sesi_kasir
					SET total_penjualan_sistem = COALESCE(total_penjualan_sistem, 0) + $3
					WHERE id_sesi = (
						SELECT id_sesi
						FROM public.t_sesi_kasir
						WHERE user_id = $1
						  AND kode_cabang = $2
						  AND UPPER(status_sesi) = 'OPEN'
						ORDER BY waktu_buka DESC, id_sesi DESC
						LIMIT 1
					)
				`, strconv.FormatInt(params.CashierUserID, 10), branchCode, roundCurrency(params.GrandTotal)); uErr != nil {
					_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_sesi_update`)
				}
				_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_sesi_update`)
			}
		}

		created = &domain.SaleTransaction{
			Master: domain.SaleMaster{
				PenjualanID:    penjualanID,
				KodePenjualan:  invoiceNo,
				Tanggal:        now,
				KodePameran:    kodePameranPtr,
				KodeSalesType:  params.KodeSalesType,
				Status:         domain.SaleStatusNormal,
				Total:          roundCurrency(params.Subtotal),
				Diskon:         roundCurrency(params.TotalDiscount),
				RoundingAmount: roundCurrency(params.RoundingAmount),
				GrandTotal:     roundCurrency(params.GrandTotal),
				UserEntry:      params.CashierName,
				Waktu:          now,
				Uang:           roundCurrency(params.Uang),
				Kembalian:      roundCurrency(params.Kembalian),
				QRISPayload:    qrisPayloadPtr,
				PaymentStatus:  domain.SalePaymentStatusPaid,
				IsPaid:         true,
				PaidAmount:     roundCurrency(params.GrandTotal),
				PaidAt:         &now,
			},
			Items:            details,
			Payments:         payments,
			AppliedDiscounts: params.AppliedDiscounts,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return created, nil
}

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

	const query = `
		SELECT
			penjualan_id,
			kode_penjualan,
			COALESCE(tanggal, CURRENT_DATE),
			kode_pameran,
			kode_sales_type,
			event_code,
			promo_code_id,
			pic_event_id,
			cust_kode,
			cust_name,
			cust_phone::text,
			kode_payment,
			nama_bank,
			nomor_rekening::text,
			keterangan,
			COALESCE(status, 'H'),
			COALESCE(total, 0)::float8,
			COALESCE(diskon, 0)::float8,
			COALESCE(rounding_amount, 0)::float8,
			COALESCE(grand_total, 0)::float8,
			COALESCE(user_entry, ''),
			COALESCE(waktu, NOW()),
			COALESCE(uang, 0)::float8,
			COALESCE(kembalian, 0)::float8,
			qris_payload,
			COALESCE(payment_status, 'HOLD'),
			COALESCE(is_paid, false),
			COALESCE(paid_amount, 0)::float8,
			paid_at
		FROM public.t_penjualan_master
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
			    is_paid = false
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
				if _, uErr := tx.Exec(ctx, `
					UPDATE public.t_sesi_kasir
					SET total_penjualan_sistem = GREATEST(COALESCE(total_penjualan_sistem, 0) - $3, 0)
					WHERE id_sesi = (
						SELECT id_sesi
						FROM public.t_sesi_kasir
						WHERE user_id = $1
						  AND kode_cabang = $2
						  AND UPPER(status_sesi) = 'OPEN'
						ORDER BY waktu_buka DESC, id_sesi DESC
						LIMIT 1
					)
				`, strconv.FormatInt(params.ActorUserID, 10), branchCode, roundCurrency(master.GrandTotal)); uErr != nil {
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

// GetSaleByCode fetches master, line items, payments, and multi-layer discount audit logs for receipt rendering or lookup.
func (r *SalesRepository) GetSaleByCode(ctx context.Context, kodePenjualan string) (*domain.SaleTransaction, error) {
	code := strings.TrimSpace(kodePenjualan)
	if code == "" {
		return nil, domain.ErrNotFound
	}

	const query = `
		SELECT
			penjualan_id,
			kode_penjualan,
			COALESCE(tanggal, CURRENT_DATE),
			kode_pameran,
			kode_sales_type,
			event_code,
			promo_code_id,
			pic_event_id,
			cust_kode,
			cust_name,
			cust_phone::text,
			kode_payment,
			nama_bank,
			nomor_rekening::text,
			keterangan,
			COALESCE(status, 'N'),
			COALESCE(total, 0)::float8,
			COALESCE(diskon, 0)::float8,
			COALESCE(rounding_amount, 0)::float8,
			COALESCE(grand_total, 0)::float8,
			COALESCE(user_entry, ''),
			COALESCE(waktu, NOW()),
			COALESCE(uang, 0)::float8,
			COALESCE(kembalian, 0)::float8,
			qris_payload,
			COALESCE(payment_status, 'OPEN'),
			COALESCE(is_paid, false),
			COALESCE(paid_amount, 0)::float8,
			paid_at
		FROM public.t_penjualan_master
		WHERE kode_penjualan = $1
		LIMIT 1
	`

	master, err := scanSaleMaster(r.pool.QueryRow(ctx, query, code))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("get sale master: %w", err)
	}

	items, err := r.loadSaleDetails(ctx, r.pool, master.KodePenjualan)
	if err != nil {
		return nil, err
	}
	payments, err := r.loadSalePayments(ctx, r.pool, master.KodePenjualan)
	if err != nil {
		return nil, err
	}
	appliedDiscounts := r.loadSaleDiscountLogs(ctx, master.KodePenjualan)

	return &domain.SaleTransaction{
		Master:           master,
		Items:            items,
		Payments:         payments,
		AppliedDiscounts: appliedDiscounts,
	}, nil
}

type queryExecutor interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func (r *SalesRepository) loadSaleDiscountLogs(ctx context.Context, kodePenjualan string) []domain.AppliedDiscountLog {
	rows, err := r.pool.Query(ctx, `
		SELECT
			seq_item,
			kode_produk,
			COALESCE(apply_stage, 'ITEM'),
			COALESCE(priority, 1),
			discount_id,
			promotion_id,
			event_id,
			COALESCE(discount_name, ''),
			COALESCE(base_amount, 0)::float8,
			COALESCE(discount_amount, 0)::float8
		FROM public.t_penjualan_discount_log
		WHERE kode_penjualan = $1
		ORDER BY apply_stage ASC, priority ASC, id ASC
	`, kodePenjualan)
	if err != nil {
		return nil
	}
	defer rows.Close()

	logs := make([]domain.AppliedDiscountLog, 0)
	for rows.Next() {
		var dl domain.AppliedDiscountLog
		if err := rows.Scan(
			&dl.SeqItem,
			&dl.KodeProduk,
			&dl.ApplyStage,
			&dl.Priority,
			&dl.DiscountID,
			&dl.PromotionID,
			&dl.EventID,
			&dl.DiscountName,
			&dl.BaseAmount,
			&dl.DiscountAmount,
		); err != nil {
			return logs
		}
		logs = append(logs, dl)
	}
	return logs
}

func (r *SalesRepository) loadSaleDetails(ctx context.Context, exec queryExecutor, kodePenjualan string) ([]domain.SaleDetail, error) {
	const query = `
		SELECT
			d.kode_penjualan,
			d.kode_produk,
			COALESCE(p.nama_produk, d.kode_produk),
			COALESCE(d.jumlah, 0)::float8,
			COALESCE(d.diskon_persen, 0)::float8,
			COALESCE(d.diskon_angka, 0)::float8,
			COALESCE(d.harga, 0)::float8,
			COALESCE(d.total, 0)::float8,
			COALESCE(d.harga_net, 0)::float8,
			COALESCE(d.seq, 0),
			COALESCE(d.cashier_id, ''),
			COALESCE(d.pameran_id, ''),
			COALESCE(d.payment_method, 'cash'),
			d.device_id,
			COALESCE(d.tax_amount, 0)::float8,
			COALESCE(d.service_charge, 0)::float8,
			COALESCE(d.created_at, NOW())
		FROM public.t_penjualan_detail d
		LEFT JOIN public.t_produk p ON p.kode_produk = d.kode_produk
		WHERE d.kode_penjualan = $1
		ORDER BY COALESCE(d.seq, 0) ASC, d.kode_produk ASC
	`

	rows, err := exec.Query(ctx, query, kodePenjualan)
	if err != nil {
		return nil, fmt.Errorf("load sale details: %w", err)
	}
	defer rows.Close()

	items := make([]domain.SaleDetail, 0)
	for rows.Next() {
		var d domain.SaleDetail
		if err := rows.Scan(
			&d.KodePenjualan,
			&d.KodeProduk,
			&d.NamaProduk,
			&d.Jumlah,
			&d.DiskonPersen,
			&d.DiskonAngka,
			&d.Harga,
			&d.Total,
			&d.HargaNet,
			&d.Seq,
			&d.CashierID,
			&d.PameranID,
			&d.PaymentMethod,
			&d.DeviceID,
			&d.TaxAmount,
			&d.ServiceCharge,
			&d.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan sale detail: %w", err)
		}
		items = append(items, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate sale details: %w", err)
	}
	return items, nil
}

func (r *SalesRepository) loadSalePayments(ctx context.Context, exec queryExecutor, kodePenjualan string) ([]domain.SalePayment, error) {
	query := fmt.Sprintf(`
		SELECT
			payment_id,
			kode_penjualan,
			payment_method,
			COALESCE(amount, 0)::float8,
			payment_status,
			%s,
			pameran_id,
			device_id,
			COALESCE(transaction_time, NOW())
		FROM public.t_payment
		WHERE kode_penjualan = $1
		ORDER BY payment_id ASC
	`, sqlInt64Expr("cashier_id"))

	rows, err := exec.Query(ctx, query, kodePenjualan)
	if err != nil {
		return nil, fmt.Errorf("load sale payments: %w", err)
	}
	defer rows.Close()

	payments := make([]domain.SalePayment, 0)
	for rows.Next() {
		var p domain.SalePayment
		if err := rows.Scan(
			&p.PaymentID,
			&p.KodePenjualan,
			&p.PaymentMethod,
			&p.Amount,
			&p.PaymentStatus,
			&p.CashierID,
			&p.PameranID,
			&p.DeviceID,
			&p.TransactionTime,
		); err != nil {
			return nil, fmt.Errorf("scan sale payment: %w", err)
		}
		payments = append(payments, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate sale payments: %w", err)
	}
	return payments, nil
}

func loadSaleMasterForUpdateTx(ctx context.Context, tx pgx.Tx, kodePenjualan string) (*domain.SaleMaster, error) {
	const query = `
		SELECT
			penjualan_id,
			kode_penjualan,
			COALESCE(tanggal, CURRENT_DATE),
			kode_pameran,
			kode_sales_type,
			event_code,
			promo_code_id,
			pic_event_id,
			cust_kode,
			cust_name,
			cust_phone::text,
			kode_payment,
			nama_bank,
			nomor_rekening::text,
			keterangan,
			COALESCE(status, 'N'),
			COALESCE(total, 0)::float8,
			COALESCE(diskon, 0)::float8,
			COALESCE(rounding_amount, 0)::float8,
			COALESCE(grand_total, 0)::float8,
			COALESCE(user_entry, ''),
			COALESCE(waktu, NOW()),
			COALESCE(uang, 0)::float8,
			COALESCE(kembalian, 0)::float8,
			qris_payload,
			COALESCE(payment_status, 'OPEN'),
			COALESCE(is_paid, false),
			COALESCE(paid_amount, 0)::float8,
			paid_at
		FROM public.t_penjualan_master
		WHERE kode_penjualan = $1
		FOR UPDATE
	`
	m, err := scanSaleMaster(tx.QueryRow(ctx, query, strings.TrimSpace(kodePenjualan)))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("lock sale master: %w", err)
	}
	return &m, nil
}

func scanSaleMaster(scanner interface{ Scan(dest ...any) error }) (domain.SaleMaster, error) {
	var m domain.SaleMaster
	err := scanner.Scan(
		&m.PenjualanID,
		&m.KodePenjualan,
		&m.Tanggal,
		&m.KodePameran,
		&m.KodeSalesType,
		&m.EventCode,
		&m.PromoCodeID,
		&m.PicEventID,
		&m.CustKode,
		&m.CustName,
		&m.CustPhone,
		&m.KodePayment,
		&m.NamaBank,
		&m.NomorRekening,
		&m.Keterangan,
		&m.Status,
		&m.Total,
		&m.Diskon,
		&m.RoundingAmount,
		&m.GrandTotal,
		&m.UserEntry,
		&m.Waktu,
		&m.Uang,
		&m.Kembalian,
		&m.QRISPayload,
		&m.PaymentStatus,
		&m.IsPaid,
		&m.PaidAmount,
		&m.PaidAt,
	)
	if err != nil {
		return domain.SaleMaster{}, err
	}
	return m, nil
}

func generateInvoiceNumberTx(ctx context.Context, tx pgx.Tx, now time.Time) (string, error) {
	prefix := fmt.Sprintf("PJL-%s", now.Format("0601"))
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, "syspro_"+prefix); err != nil {
		return "", fmt.Errorf("acquire invoice lock: %w", err)
	}

	var maxCode *string
	err := tx.QueryRow(ctx, `
		SELECT MAX(kode_penjualan)
		FROM public.t_penjualan_master
		WHERE kode_penjualan LIKE $1
	`, prefix+"%").Scan(&maxCode)
	if err != nil {
		return "", fmt.Errorf("query max kode_penjualan: %w", err)
	}

	nextSeq := int64(1)
	if maxCode != nil && strings.HasPrefix(*maxCode, prefix) {
		suffix := strings.TrimPrefix(*maxCode, prefix)
		if parsed, parseErr := strconv.ParseInt(suffix, 10, 64); parseErr == nil && parsed >= 0 {
			nextSeq = parsed + 1
		}
	}

	return fmt.Sprintf("%s%05d", prefix, nextSeq), nil
}

func resolvePameranIDTx(ctx context.Context, tx pgx.Tx, kodePameran string, fallback *int64) (*int64, error) {
	if fallback != nil && *fallback > 0 {
		return fallback, nil
	}
	kp := strings.TrimSpace(kodePameran)
	if kp == "" {
		return nil, nil
	}

	var pid *int64
	err := tx.QueryRow(ctx, `SELECT pameran_id FROM public.t_pameran WHERE LOWER(kode_pameran) = LOWER($1) LIMIT 1`, kp).Scan(&pid)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("resolve pameran_id: %w", err)
	}
	return pid, nil
}

func adjustStockTx(ctx context.Context, tx pgx.Tx, kodeCabang, kodePameran, noTransaksi, kodeProduk string, delta float64, keterangan string) error {
	deltaInt := int(delta)

	var currentQty int
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(qty_fisik, 0)
		FROM public.t_stok_lokasi
		WHERE kode_cabang = $1 AND kode_produk = $2
		FOR UPDATE
	`, kodeCabang, kodeProduk).Scan(&currentQty)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			if _, insErr := tx.Exec(ctx, `
				INSERT INTO public.t_stok_lokasi (kode_cabang, kode_produk, qty_fisik, qty_booked)
				VALUES ($1, $2, $3, 0)
			`, kodeCabang, kodeProduk, deltaInt); insErr != nil {
				return fmt.Errorf("insert t_stok_lokasi (%s/%s): %w", kodeCabang, kodeProduk, insErr)
			}
		} else {
			return fmt.Errorf("lock t_stok_lokasi (%s/%s): %w", kodeCabang, kodeProduk, err)
		}
	} else {
		if _, updErr := tx.Exec(ctx, `
			UPDATE public.t_stok_lokasi
			SET qty_fisik = COALESCE(qty_fisik, 0) + $3
			WHERE kode_cabang = $1 AND kode_produk = $2
		`, kodeCabang, kodeProduk, deltaInt); updErr != nil {
			return fmt.Errorf("update t_stok_lokasi (%s/%s): %w", kodeCabang, kodeProduk, updErr)
		}
	}

	historiOID := newUUIDv4()
	if _, err := tx.Exec(ctx, `
		INSERT INTO public.t_stok_histori (
			histori_oid,
			tanggal,
			no_transaksi,
			kode_pameran,
			kode_produk,
			jumlah,
			keterangan
		)
		VALUES ($1::uuid, NOW(), $2, NULLIF($3, ''), $4, $5, $6)
	`, historiOID, noTransaksi, strings.TrimSpace(kodePameran), kodeProduk, delta, truncateString(keterangan, 100)); err != nil {
		return fmt.Errorf("insert t_stok_histori (%s): %w", kodeProduk, err)
	}

	return nil
}

func normalizePaymentMethod(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	switch s {
	case "cash", "tunai", "01":
		return domain.PaymentMethodCash
	case "credit_card", "credit", "kartu_kredit", "kredit", "cc", "02":
		return domain.PaymentMethodCreditCard
	case "debit_card", "debit", "kartu_debit", "03":
		return domain.PaymentMethodDebitCard
	case "qris", "06":
		return domain.PaymentMethodQRIS
	case "ewallet", "e-wallet", "gopay", "ovo", "dana", "shopeepay":
		return domain.PaymentMethodEWallet
	case "transfer", "bank_transfer", "va", "05":
		return domain.PaymentMethodTransfer
	case "deduksi", "potong_gaji", "potong gaji", "payroll", "salary_deduction", "kasbon", "04":
		return domain.PaymentMethodDeduksi
	default:
		if strings.Contains(s, "deduksi") || strings.Contains(s, "potong") || strings.Contains(s, "gaji") {
			return domain.PaymentMethodDeduksi
		}
		if strings.Contains(s, "qris") {
			return domain.PaymentMethodQRIS
		}
		if strings.Contains(s, "debit") {
			return domain.PaymentMethodDebitCard
		}
		if strings.Contains(s, "credit") || strings.Contains(s, "kredit") {
			return domain.PaymentMethodCreditCard
		}
		if strings.Contains(s, "transfer") {
			return domain.PaymentMethodTransfer
		}
		if strings.Contains(s, "wallet") {
			return domain.PaymentMethodEWallet
		}
		return domain.PaymentMethodCash
	}
}

func resolveLookupPaymentIDTx(ctx context.Context, tx pgx.Tx, normalizedMethod string) *int {
	var id int
	err := tx.QueryRow(ctx, `
		SELECT lookup_id
		FROM public.t_lookup
		WHERE category = 'payment_method'
		  AND LOWER(BTRIM(COALESCE(lookup_code, ''))) = LOWER($1)
		ORDER BY lookup_id ASC
		LIMIT 1
	`, normalizedMethod).Scan(&id)
	if err == nil && id > 0 {
		return &id
	}
	return nil
}

func parseDigitsInt64(raw string, maxDigits int) *int64 {
	var b strings.Builder
	for _, r := range raw {
		if unicode.IsDigit(r) {
			b.WriteRune(r)
			if b.Len() >= maxDigits {
				break
			}
		}
	}
	if b.Len() == 0 {
		return nil
	}
	v, err := strconv.ParseInt(b.String(), 10, 64)
	if err != nil {
		return nil
	}
	return &v
}

func truncateString(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen]
}

func clampPercent(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

func nonNegative(v float64) float64 {
	if v < 0 {
		return 0
	}
	return v
}

func newUUIDv4() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}
