package postgres

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// CreateFinalSale persists a completed POS sale atomically inside a single PostgreSQL transaction:
// 1. Atomic invoice number PJL-yyMMxxxxx (advisory lock per month)
// 2. Insert t_penjualan_master (incl. rounding_amount) + snapshot PIC Event commission + t_penjualan_detail + t_payment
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

		resolvedLookupID, primaryPayMethod := resolveLookupPaymentTx(ctx, tx, params.PaymentMethod)
		resolvedKodePayment := params.KodePayment
		if resolvedKodePayment == nil {
			resolvedKodePayment = resolvedLookupID
		}

		const masterQuery = `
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

		// Stamp (tenant_id, entity_id, branch_id, outlet_id) hierarchy snapshot from SSOT t_org_outlet (fallback JWT tenant_id)
		{
			var snapTenantID, snapEntityID, snapBranchID, snapOutletID *int64
			if tw := domain.EffectiveTenantWriteID(ctx); tw != nil && *tw > 0 {
				v := *tw
				snapTenantID = &v
			}
			lookupCode := strings.TrimSpace(params.KodePameran)
			if lookupCode == "" {
				lookupCode = strings.TrimSpace(params.KodeCabang)
			}
			if lookupCode != "" {
				var oTenant, oEntity, oBranch, oOutlet int64
				if err := tx.QueryRow(ctx, `
					SELECT COALESCE(o.tenant_id, 0), COALESCE(o.entity_id, b.entity_id, 0), COALESCE(o.branch_id, 0), o.outlet_id
					FROM public.t_org_outlet o
					LEFT JOIN public.t_org_branch b ON b.branch_id = o.branch_id
					WHERE LOWER(BTRIM(o.outlet_code)) = LOWER(BTRIM($1))
					LIMIT 1
				`, lookupCode).Scan(&oTenant, &oEntity, &oBranch, &oOutlet); err == nil {
					if oTenant > 0 {
						snapTenantID = &oTenant
					}
					if oEntity > 0 {
						snapEntityID = &oEntity
					}
					if oBranch > 0 {
						snapBranchID = &oBranch
					}
					if oOutlet > 0 {
						snapOutletID = &oOutlet
					}
				}
			}
			if snapTenantID != nil || snapOutletID != nil {
				if _, err := tx.Exec(ctx, `SAVEPOINT sp_sale_org_snap`); err == nil {
					if _, uErr := tx.Exec(ctx, `
						UPDATE public.t_penjualan_master
						SET tenant_id = COALESCE($2, tenant_id),
						    entity_id = COALESCE($3, entity_id),
						    branch_id = COALESCE($4, branch_id),
						    outlet_id = COALESCE($5, outlet_id)
						WHERE kode_penjualan = $1
					`, invoiceNo, snapTenantID, snapEntityID, snapBranchID, snapOutletID); uErr != nil {
						_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_sale_org_snap`)
					}
					_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_sale_org_snap`)
				}
			}
		}

		// Snapshot PIC Event & nominal komisi setelah master tersimpan agar histori tidak bergeser
		if strings.TrimSpace(params.EventCode) != "" {
			snapshotPicCommissionTx(ctx, tx, invoiceNo)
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

			hppSnapshot := item.HPPSnapshot
			if hppSnapshot <= 0 {
				_ = tx.QueryRow(ctx, `
SELECT COALESCE(hpp, 0)::float8
FROM public.t_produk
WHERE LOWER(BTRIM(kode_produk)) = LOWER($1)
LIMIT 1
`, item.KodeProduk).Scan(&hppSnapshot)
			}

			var compReasonPtr, costBearerPtr, compApprovedPtr, compNotePtr *string
			if item.IsComplimentary {
				if v := strings.ToUpper(strings.TrimSpace(item.ComplimentaryReason)); v != "" {
					compReasonPtr = &v
				}
				if v := strings.ToUpper(strings.TrimSpace(item.CostBearer)); v != "" {
					costBearerPtr = &v
				}
				if v := strings.TrimSpace(item.ComplimentaryApprovedBy); v != "" {
					compApprovedPtr = &v
				}
				if v := strings.TrimSpace(item.ComplimentaryNote); v != "" {
					compNotePtr = &v
				}
			}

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
is_complimentary,
complimentary_reason,
cost_bearer,
complimentary_approved_by,
complimentary_note,
hpp_snapshot,
created_at,
updated_at
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NULLIF($11, ''), $12, NULLIF($13, ''), $14, $15, $16, $17, $18, $19, $20, $21, $22, $22)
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
				item.IsComplimentary,
				compReasonPtr,
				costBearerPtr,
				compApprovedPtr,
				compNotePtr,
				roundCurrency(hppSnapshot),
				now,
			)
			if err != nil {
				return fmt.Errorf("insert t_penjualan_detail seq %d (%s): %w", seq, item.KodeProduk, err)
			}
			if _, snapErr := tx.Exec(ctx, `
UPDATE public.t_penjualan_detail d
SET product_line_code = COALESCE(NULLIF(BTRIM(p.product_line_code), ''), 'PL_CONSIGNMENT')
FROM public.t_produk p
WHERE d.kode_penjualan = $1
  AND d.kode_produk = $2
  AND p.kode_produk = d.kode_produk
  AND NULLIF(BTRIM(COALESCE(d.product_line_code, '')), '') IS NULL
`, invoiceNo, item.KodeProduk); snapErr != nil {
				return fmt.Errorf("snapshot product_line_code: %w", snapErr)
			}
			if err := persistSaleDetailBundleMetaTx(ctx, tx, invoiceNo, seq, item); err != nil {
				return err
			}

			var devPtr *string
			if d := strings.TrimSpace(params.DeviceID); d != "" {
				devPtr = &d
			}
			details = append(details, domain.SaleDetail{
				IsBundleParent:          item.IsBundleParent,
				IsBundleChild:           item.IsBundleChild,
				BundleCode:              strPtrNonEmpty(item.BundleCode),
				BundleParentSeq:         item.BundleParentSeq,
				AllocatedRevenue:        roundCurrency(item.AllocatedRevenue),
				KodePenjualan:           invoiceNo,
				KodeProduk:              item.KodeProduk,
				NamaProduk:              item.NamaProduk,
				Jumlah:                  item.Qty,
				DiskonPersen:            discPct,
				DiskonAngka:             roundCurrency(item.DiskonAngka),
				Harga:                   roundCurrency(item.Harga),
				Total:                   roundCurrency(item.Total),
				HargaNet:                roundCurrency(item.HargaNet),
				IsComplimentary:         item.IsComplimentary,
				ComplimentaryReason:     compReasonPtr,
				CostBearer:              costBearerPtr,
				ComplimentaryApprovedBy: compApprovedPtr,
				ComplimentaryNote:       compNotePtr,
				HPPSnapshot:             roundCurrency(hppSnapshot),
				Seq:                     seq,
				CashierID:               cashierIDStr,
				PameranID:               pameranIDStr,
				PaymentMethod:           primaryPayMethod,
				DeviceID:                devPtr,
				TaxAmount:               roundCurrency(taxAmt),
				ServiceCharge:           roundCurrency(svcAmt),
				CreatedAt:               now,
			})

			stockNote := "Penjualan POS"
			if item.IsComplimentary {
				stockNote = giTruncateString(
					fmt.Sprintf("[HADIAH/FREE GIFT: %s | %s] Approved: %s",
						strings.ToUpper(item.ComplimentaryReason),
						strings.ToUpper(item.CostBearer),
						strings.TrimSpace(item.ComplimentaryApprovedBy),
					),
					180,
				)
				recordGoodsIssueAuditTx(ctx, tx, invoiceNo, "POS_COMPLIMENTARY_ITEM", params.CashierName,
					fmt.Sprintf("SKU %s x%.0f | %s | Bearer=%s | ApprovedBy=%s",
						item.KodeProduk, item.Qty, item.ComplimentaryReason, item.CostBearer, item.ComplimentaryApprovedBy))
			}
			if branchCode != "" && item.Qty > 0 && shouldDeductSaleItemStock(item) {
				if err := adjustStockTx(ctx, tx, branchCode, params.KodePameran, invoiceNo, item.KodeProduk, -item.Qty, stockNote); err != nil {
					return err
				}
			}
		}

		payments := make([]domain.SalePayment, 0, len(params.Payments))
		if pameranID != nil {
			resolvedMethodCache := map[string]string{
				normalizePaymentMethod(params.PaymentMethod): primaryPayMethod,
			}
			legs := params.Payments
			if len(legs) == 0 {
				legs = []domain.SalePaymentInput{{
					PaymentMethod: primaryPayMethod,
					Amount:        roundCurrency(params.GrandTotal),
				}}
			}
			for _, leg := range legs {
				canonicalMethod := normalizePaymentMethod(leg.PaymentMethod)
				method, ok := resolvedMethodCache[canonicalMethod]
				if !ok {
					_, method = resolveLookupPaymentTx(ctx, tx, canonicalMethod)
					resolvedMethodCache[canonicalMethod] = method
				}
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

		if len(params.AppliedDiscounts) > 0 {
			recordDiscountLogsTx(ctx, tx, invoiceNo, params.AppliedDiscounts)
		}
		if len(params.AppliedDiscounts) > 0 || strings.TrimSpace(params.PromoCode) != "" {
			consumeDiscountBudgetsAndVouchersTx(ctx, tx, invoiceNo, params.CashierName, params.PromoCode, params.AppliedDiscounts)
		}

		custCodeClean := strings.TrimSpace(params.CustKode)
		if custCodeClean != "" && custCodeClean != "0.00.0000" {
			applyCrmLoyaltyTx(ctx, tx, invoiceNo, custCodeClean, params, now)
		}

		if branchCode != "" {
			incrementOpenCashierSessionTx(ctx, tx, params.CashierUserID, branchCode, params.GrandTotal)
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

func snapshotPicCommissionTx(ctx context.Context, tx pgx.Tx, invoiceNo string) {
	if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_pic_commission`); spErr != nil {
		return
	}
	// Aturan Komisi Lintas-Supplier vs Omzet Sendiri:
	// - Jika PIC memiliki origin_supplier_code (mis. SMA) dan produk berasal dari supplier yang SAMA (SMA):
	//   masuk pic_own_omzet (omzet dia sendiri, komisi = Rp 0).
	// - Jika origin_supplier_code kosong ATAU produk berasal dari supplier BERBEDA (mis. SALES SMA jual barang SDI):
	//   masuk pic_commissionable_omzet dan dikalikan % komisi.
	_, cErr := tx.Exec(ctx, `
		WITH line_split AS (
			SELECT
				m0.kode_penjualan,
				COALESCE(m0.pic_event_id, ev.event_sls_id) AS resolved_pic_id,
				COALESCE(NULLIF(ev.event_sls_comm_prctg, 0), s.default_commission_pct, 0)::numeric(5,2) AS resolved_pct,
				COALESCE(m0.grand_total, 0)::numeric(18,2) AS grand_total,
				COALESCE(SUM(COALESCE(d.total, 0)), 0)::numeric(18,2) AS detail_sum,
				COALESCE(SUM(
					CASE
						WHEN NULLIF(UPPER(BTRIM(COALESCE(s.origin_supplier_code, ''))), '') IS NOT NULL
						 AND UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER(BTRIM(COALESCE(s.origin_supplier_code, '')))
						THEN COALESCE(d.total, 0)
						ELSE 0
					END
				), 0)::numeric(18,2) AS raw_own,
				COALESCE(SUM(
					CASE
						WHEN NULLIF(UPPER(BTRIM(COALESCE(s.origin_supplier_code, ''))), '') IS NULL
						  OR UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) <> UPPER(BTRIM(COALESCE(s.origin_supplier_code, '')))
						THEN COALESCE(d.total, 0)
						ELSE 0
					END
				), 0)::numeric(18,2) AS raw_comm
			FROM public.t_penjualan_master m0
			INNER JOIN public.t_event ev
				ON LOWER(BTRIM(ev.kode_event)) = LOWER(BTRIM(m0.event_code))
			LEFT JOIN public.t_sales s
				ON s.sales_id = COALESCE(m0.pic_event_id, ev.event_sls_id)
			LEFT JOIN public.t_penjualan_detail d
				ON d.kode_penjualan = m0.kode_penjualan
			LEFT JOIN public.t_produk p
				ON p.kode_produk = d.kode_produk
			WHERE m0.kode_penjualan = $1
			  AND NULLIF(BTRIM(COALESCE(m0.event_code, '')), '') IS NOT NULL
			GROUP BY m0.kode_penjualan, m0.pic_event_id, ev.event_sls_id, ev.event_sls_comm_prctg, s.default_commission_pct, m0.grand_total
		),
		calc AS (
			SELECT
				kode_penjualan,
				resolved_pic_id,
				resolved_pct,
				CASE
					WHEN detail_sum > 0 THEN ROUND((grand_total * (raw_own / detail_sum))::numeric, 2)
					ELSE 0
				END AS own_omzet,
				CASE
					WHEN detail_sum > 0 THEN ROUND((grand_total * (raw_comm / detail_sum))::numeric, 2)
					ELSE grand_total
				END AS comm_omzet
			FROM line_split
		)
		UPDATE public.t_penjualan_master m
		SET
			pic_event_id             = calc.resolved_pic_id,
			pic_own_omzet            = calc.own_omzet,
			pic_commissionable_omzet = calc.comm_omzet,
			pic_commission_pct       = calc.resolved_pct,
			pic_commission_amount    = ROUND((calc.comm_omzet * (calc.resolved_pct / 100.0))::numeric, 2),
			pic_commission_status    = CASE WHEN calc.comm_omzet > 0 AND calc.resolved_pct > 0 THEN 'UNPAID' ELSE 'NONE' END
		FROM calc
		WHERE m.kode_penjualan = calc.kode_penjualan
	`, invoiceNo)
	if cErr != nil {
		_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_pic_commission`)
	}
	_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_pic_commission`)
}

func recordDiscountLogsTx(ctx context.Context, tx pgx.Tx, invoiceNo string, logs []domain.AppliedDiscountLog) {
	if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_disc_log`); spErr != nil {
		return
	}
	discOK := true
	usedRuleSet := make(map[int64]struct{})
	for _, dl := range logs {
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

func applyCrmLoyaltyTx(ctx context.Context, tx pgx.Tx, invoiceNo, custCodeClean string, params domain.SaveSaleParams, now time.Time) {
	if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_crm_loyalty`); spErr != nil {
		return
	}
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
		var spendPerPt float64
		var ptEarned int
		var curAutoUpgrade bool
		if err := tx.QueryRow(ctx, `
			SELECT
				COALESCE(m.cashback_percentage, 0)::float8,
				COALESCE(m.spend_per_point, 0)::float8,
				COALESCE(m.point_earned, 0),
				COALESCE(m.auto_upgrade, true)
			FROM public.t_customer_membership cm
			LEFT JOIN public.t_membership m ON m.membership_id = cm.membership_id
			WHERE cm.customer_id = $1
			LIMIT 1
		`, custID).Scan(&cbPct, &spendPerPt, &ptEarned, &curAutoUpgrade); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			crmOK = false
		}
		if spendPerPt > 0 && ptEarned > 0 {
			earnedPoints = float64(int(roundCurrency(params.GrandTotal)/spendPerPt) * ptEarned)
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
				if dErr := tx.QueryRow(ctx, `
					SELECT membership_id
					FROM public.t_membership
					WHERE COALESCE(is_active, true) = true
					  AND COALESCE(auto_upgrade, true) = true
					ORDER BY COALESCE(tier_order, membership_id) ASC, membership_id ASC
					LIMIT 1
				`).Scan(&defaultMemID); dErr == nil {
					if _, insErr := tx.Exec(ctx, `
						INSERT INTO public.t_customer_membership (
							customer_id, membership_id, joined_at, total_spent, total_points, cashback_balance, is_active, created_at, created_by
						)
						VALUES ($1, $2, NOW(), $3, $4, $5, true, NOW(), $6)
					`, custID, defaultMemID, roundCurrency(params.GrandTotal), earnedPoints, earnedCashback, truncateString(params.CashierName, 50)); insErr != nil {
						crmOK = false
					} else {
						curMemID = defaultMemID
						curAutoUpgrade = true
						newSpent = roundCurrency(params.GrandTotal)
						newPoints = earnedPoints
					}
				}
			} else if mErr != nil {
				crmOK = false
			}

			if crmOK && curAutoUpgrade {
				var targetTier int64
				var targetOrder, curOrder int
				_ = tx.QueryRow(ctx, `SELECT COALESCE(tier_order, membership_id) FROM public.t_membership WHERE membership_id = $1`, curMemID).Scan(&curOrder)
				tErr := tx.QueryRow(ctx, `
					SELECT membership_id, COALESCE(tier_order, membership_id)
					FROM public.t_membership
					WHERE COALESCE(is_active, true) = true
					  AND COALESCE(auto_upgrade, true) = true
					  AND (
						(COALESCE(min_points, 0) > 0 AND $1 >= COALESCE(min_points, 0))
						OR (COALESCE(min_spending, 0) > 0 AND $2 >= COALESCE(min_spending, 0))
					  )
					ORDER BY COALESCE(tier_order, membership_id) DESC, COALESCE(min_spending, 0) DESC
					LIMIT 1
				`, newPoints, newSpent).Scan(&targetTier, &targetOrder)
				if tErr == nil && targetOrder > curOrder {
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

func incrementOpenCashierSessionTx(ctx context.Context, tx pgx.Tx, cashierUserID int64, branchCode string, grandTotal float64) {
	if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_sesi_update`); spErr != nil {
		return
	}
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
	`, strconv.FormatInt(cashierUserID, 10), branchCode, roundCurrency(grandTotal)); uErr != nil {
		_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_sesi_update`)
	}
	_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_sesi_update`)
}

// consumeDiscountBudgetsAndVouchersTx atomically updates t_discount_rules.used_redemptions,
// used_budget_amount, and redeems any single-use batch voucher in public.t_promo_voucher.
func consumeDiscountBudgetsAndVouchersTx(
	ctx context.Context,
	tx pgx.Tx,
	invoiceNo string,
	cashierName string,
	promoCode string,
	logs []domain.AppliedDiscountLog,
) {
	if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_promo_budget_voucher`); spErr != nil {
		return
	}
	ok := true
	seenRule := make(map[int64]float64)
	for _, lg := range logs {
		if lg.DiscountID != nil && *lg.DiscountID > 0 {
			seenRule[*lg.DiscountID] += nonNegative(roundCurrency(lg.DiscountAmount))
		}
	}
	for discID, amt := range seenRule {
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_discount_rules
			SET used_redemptions   = COALESCE(used_redemptions, 0) + 1,
			    used_count         = COALESCE(used_count, 0) + 1,
			    used_budget_amount = COALESCE(used_budget_amount, 0) + $2,
			    updated_at         = NOW()
			WHERE discount_id = $1
		`, discID, amt); err != nil {
			ok = false
			break
		}
	}
	if ok && strings.TrimSpace(promoCode) != "" {
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_promo_voucher
			SET used_count       = COALESCE(used_count, 0) + 1,
			    status           = CASE WHEN COALESCE(used_count, 0) + 1 >= COALESCE(max_uses, 1) THEN 'REDEEMED' ELSE status END,
			    redeemed_at      = NOW(),
			    redeemed_by      = $2,
			    redeemed_invoice = $3,
			    updated_at       = NOW()
			WHERE UPPER(BTRIM(voucher_code)) = UPPER(BTRIM($1))
			  AND status = 'ACTIVE'
		`, promoCode, truncateString(cashierName, 60), truncateString(invoiceNo, 60)); err != nil {
			ok = false
		}
	}
	if !ok {
		_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_promo_budget_voucher`)
	}
	_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_promo_budget_voucher`)
}
