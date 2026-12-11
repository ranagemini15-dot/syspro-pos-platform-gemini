package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type GoodsIssueRepository struct {
	pool *pgxpool.Pool
}

func NewGoodsIssueRepository(pool *pgxpool.Pool) *GoodsIssueRepository {
	return &GoodsIssueRepository{pool: pool}
}

func giTruncateString(s string, maxLen int) string {
	s = strings.TrimSpace(s)
	r := []rune(s)
	if len(r) <= maxLen {
		return s
	}
	return string(r[:maxLen])
}

func generateGoodsIssueNumberTx(ctx context.Context, tx pgx.Tx, now time.Time) (string, error) {
	yymm := now.Format("0601")
	prefix := fmt.Sprintf("ISS-%s-", yymm)

	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, "goods_issue_"+yymm); err != nil {
		return "", fmt.Errorf("lock goods issue sequence: %w", err)
	}

	var maxSeq int
	err := tx.QueryRow(ctx, `
SELECT COALESCE(
MAX(NULLIF(REGEXP_REPLACE(SUBSTRING(no_issue FROM $2), '[^0-9]', '', 'g'), '')::int),
0
)
FROM public.t_goods_issue_master
WHERE no_issue LIKE $1
`, prefix+"%", len(prefix)+1).Scan(&maxSeq)
	if err != nil {
		return "", fmt.Errorf("read goods issue sequence: %w", err)
	}

	return fmt.Sprintf("%s%05d", prefix, maxSeq+1), nil
}

func (r *GoodsIssueRepository) CreateDraft(
	ctx context.Context,
	tenantID int64,
	actor string,
	in domain.GoodsIssueCreateInput,
) (*domain.GoodsIssue, error) {
	if tenantID <= 0 {
		tenantID = 1
	}

	kodePameran := strings.TrimSpace(in.KodePameran)
	kodeCabang := strings.TrimSpace(in.KodeCabang)
	if kodeCabang == "" {
		kodeCabang = kodePameran
	}
	issueType := strings.ToUpper(strings.TrimSpace(in.IssueType))
	costBearer := strings.ToUpper(strings.TrimSpace(in.CostBearer))

	docTime := time.Now()
	if rawDate := strings.TrimSpace(in.Tanggal); rawDate != "" {
		if parsed, err := time.Parse("2006-01-02", rawDate); err == nil {
			docTime = time.Date(parsed.Year(), parsed.Month(), parsed.Day(), docTime.Hour(), docTime.Minute(), docTime.Second(), 0, docTime.Location())
		}
	}

	var createdID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var giLookupCount int
		if err := tx.QueryRow(ctx, `
SELECT COUNT(*)
FROM public.t_lookup
WHERE LOWER(category) = 'gi_reason'
  AND COALESCE(is_active, TRUE) = TRUE
`).Scan(&giLookupCount); err == nil && giLookupCount > 0 {
			var isValidReason bool
			if err := tx.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1
FROM public.t_lookup
WHERE LOWER(category) = 'gi_reason'
  AND COALESCE(is_active, TRUE) = TRUE
  AND (UPPER(COALESCE(extra_value, '')) = $1 OR UPPER(lookup_code) = $1)
)
`, issueType).Scan(&isValidReason); err == nil && !isValidReason {
				return fmt.Errorf("%w: jenis pengeluaran %q belum terdaftar atau tidak aktif di Master Kode & Lookup (GI_REASON)", domain.ErrInvalidInput, issueType)
			}
		}

		noIssue, err := generateGoodsIssueNumberTx(ctx, tx, docTime)
		if err != nil {
			return err
		}

		type resolvedItem struct {
			Seq         int
			KodeProduk  string
			NamaProduk  string
			Satuan      *string
			Qty         float64
			RetailPrice float64
			HPPUnit     float64
			TotalHPP    float64
			KodeSuplier *string
			ItemNote    string
		}

		resolved := make([]resolvedItem, 0, len(in.Items))
		var totalQty, totalHPP, totalRetail float64

		for idx, it := range in.Items {
			sku := strings.TrimSpace(it.KodeProduk)
			if sku == "" || it.Qty <= 0 {
				return fmt.Errorf("%w: kode_produk dan qty > 0 wajib diisi pada baris %d", domain.ErrInvalidInput, idx+1)
			}

			var namaProduk string
			var satuan, kodeSuplier *string
			var harga, hpp float64
			err := tx.QueryRow(ctx, `
SELECT
COALESCE(NULLIF(BTRIM(nama_produk), ''), kode_produk),
NULLIF(BTRIM(satuan), ''),
COALESCE(harga, 0)::float8,
COALESCE(hpp, 0)::float8,
NULLIF(BTRIM(kode_suplier), '')
FROM public.t_produk
WHERE LOWER(BTRIM(kode_produk)) = LOWER($1)
LIMIT 1
`, sku).Scan(&namaProduk, &satuan, &harga, &hpp, &kodeSuplier)
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("%w: produk %s tidak ditemukan di master produk", domain.ErrInvalidInput, sku)
				}
				return fmt.Errorf("lookup produk %s: %w", sku, err)
			}

			lineHPP := math.Round(it.Qty*hpp*100) / 100
			lineRetail := math.Round(it.Qty*harga*100) / 100

			totalQty += it.Qty
			totalHPP += lineHPP
			totalRetail += lineRetail

			resolved = append(resolved, resolvedItem{
				Seq:         idx + 1,
				KodeProduk:  sku,
				NamaProduk:  namaProduk,
				Satuan:      satuan,
				Qty:         it.Qty,
				RetailPrice: harga,
				HPPUnit:     hpp,
				TotalHPP:    lineHPP,
				KodeSuplier: kodeSuplier,
				ItemNote:    strings.TrimSpace(it.ItemNote),
			})
		}

		err = tx.QueryRow(ctx, `
INSERT INTO public.t_goods_issue_master (
tenant_id, no_issue, tanggal, kode_pameran, kode_cabang, warehouse_id,
issue_type, recipient_name, recipient_org, cost_center, event_code,
cost_bearer, status, total_qty, total_hpp, total_retail_ref,
notes, created_by, created_at, updated_at
)
VALUES (
$1, $2, $3, $4, $5, $6,
$7, $8, NULLIF($9, ''), $10, NULLIF($11, ''),
$12, $13, $14, $15, $16,
NULLIF($17, ''), $18, NOW(), NOW()
)
RETURNING issue_id
`,
			tenantID, noIssue, docTime, kodePameran, kodeCabang, in.WarehouseID,
			issueType, giTruncateString(in.RecipientName, 150),
			giTruncateString(in.RecipientOrg, 150),
			giTruncateString(in.CostCenter, 100),
			giTruncateString(in.EventCode, 50),
			costBearer, domain.GoodsIssueStatusDraft,
			totalQty, math.Round(totalHPP*100)/100, math.Round(totalRetail*100)/100,
			strings.TrimSpace(in.Notes), giTruncateString(actor, 64),
		).Scan(&createdID)
		if err != nil {
			return fmt.Errorf("insert t_goods_issue_master: %w", err)
		}

		for _, item := range resolved {
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_goods_issue_detail (
issue_id, seq, kode_produk, nama_produk, satuan,
qty, harga_retail_ref, hpp_unit, total_hpp,
kode_suplier, item_note
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NULLIF($11, ''))
`,
				createdID, item.Seq, item.KodeProduk, item.NamaProduk, item.Satuan,
				item.Qty, item.RetailPrice, item.HPPUnit, item.TotalHPP,
				item.KodeSuplier, item.ItemNote,
			); err != nil {
				return fmt.Errorf("insert t_goods_issue_detail seq %d: %w", item.Seq, err)
			}
		}

		recordGoodsIssueAuditTx(ctx, tx, noIssue, "GOODS_ISSUE_DRAFT", actor,
			fmt.Sprintf("Draft %s (%s | %s) untuk %s, total %.0f pcs", noIssue, issueType, costBearer, in.RecipientName, totalQty))
		return nil
	})
	if err != nil {
		return nil, err
	}

	return r.GetByID(ctx, &tenantID, createdID)
}

func (r *GoodsIssueRepository) List(ctx context.Context, filter domain.GoodsIssueListFilter) ([]domain.GoodsIssue, error) {
	limit := filter.Limit
	if limit <= 0 || limit > 300 {
		limit = 150
	}

	like := "%" + strings.TrimSpace(filter.Search) + "%"
	rows, err := r.pool.Query(ctx, `
SELECT
issue_id, tenant_id, no_issue, tanggal, kode_pameran, kode_cabang, warehouse_id,
issue_type, recipient_name, recipient_org, cost_center, event_code,
cost_bearer, status, total_qty::float8, total_hpp::float8, total_retail_ref::float8,
notes, created_by, created_at, approved_by, approved_at, voided_by, voided_at, void_reason
FROM public.t_goods_issue_master
WHERE ($1::bigint IS NULL OR tenant_id = $1)
  AND ($2 = '' OR (tanggal AT TIME ZONE 'Asia/Jakarta')::date >= $2::date)
  AND ($3 = '' OR (tanggal AT TIME ZONE 'Asia/Jakarta')::date <= $3::date)
  AND ($4 = '' OR LOWER(kode_pameran) = LOWER($4))
  AND ($5 = '' OR UPPER(status) = UPPER($5))
  AND ($6 = '' OR UPPER(issue_type) = UPPER($6))
  AND ($7 = '' OR UPPER(cost_bearer) = UPPER($7))
  AND ($8 = '' OR no_issue ILIKE $9 OR recipient_name ILIKE $9 OR COALESCE(recipient_org, '') ILIKE $9 OR cost_center ILIKE $9)
ORDER BY tanggal DESC, issue_id DESC
LIMIT $10
`,
		filter.TenantID,
		strings.TrimSpace(filter.StartDate),
		strings.TrimSpace(filter.EndDate),
		strings.TrimSpace(filter.KodePameran),
		strings.TrimSpace(filter.Status),
		strings.TrimSpace(filter.IssueType),
		strings.TrimSpace(filter.CostBearer),
		strings.TrimSpace(filter.Search),
		like,
		limit,
	)
	if err != nil {
		return nil, fmt.Errorf("list goods issues: %w", err)
	}
	defer rows.Close()

	items := make([]domain.GoodsIssue, 0)
	for rows.Next() {
		var gi domain.GoodsIssue
		if err := rows.Scan(
			&gi.IssueID, &gi.TenantID, &gi.NoIssue, &gi.Tanggal, &gi.KodePameran, &gi.KodeCabang, &gi.WarehouseID,
			&gi.IssueType, &gi.RecipientName, &gi.RecipientOrg, &gi.CostCenter, &gi.EventCode,
			&gi.CostBearer, &gi.Status, &gi.TotalQty, &gi.TotalHPP, &gi.TotalRetailRef,
			&gi.Notes, &gi.CreatedBy, &gi.CreatedAt, &gi.ApprovedBy, &gi.ApprovedAt,
			&gi.VoidedBy, &gi.VoidedAt, &gi.VoidReason,
		); err != nil {
			return nil, err
		}
		items = append(items, gi)
	}
	return items, rows.Err()
}

func (r *GoodsIssueRepository) GetByID(ctx context.Context, tenantID *int64, issueID int64) (*domain.GoodsIssue, error) {
	var gi domain.GoodsIssue
	err := r.pool.QueryRow(ctx, `
SELECT
issue_id, tenant_id, no_issue, tanggal, kode_pameran, kode_cabang, warehouse_id,
issue_type, recipient_name, recipient_org, cost_center, event_code,
cost_bearer, status, total_qty::float8, total_hpp::float8, total_retail_ref::float8,
notes, created_by, created_at, approved_by, approved_at, voided_by, voided_at, void_reason
FROM public.t_goods_issue_master
WHERE issue_id = $1
  AND ($2::bigint IS NULL OR tenant_id = $2)
LIMIT 1
`, issueID, tenantID).Scan(
		&gi.IssueID, &gi.TenantID, &gi.NoIssue, &gi.Tanggal, &gi.KodePameran, &gi.KodeCabang, &gi.WarehouseID,
		&gi.IssueType, &gi.RecipientName, &gi.RecipientOrg, &gi.CostCenter, &gi.EventCode,
		&gi.CostBearer, &gi.Status, &gi.TotalQty, &gi.TotalHPP, &gi.TotalRetailRef,
		&gi.Notes, &gi.CreatedBy, &gi.CreatedAt, &gi.ApprovedBy, &gi.ApprovedAt,
		&gi.VoidedBy, &gi.VoidedAt, &gi.VoidReason,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("get goods issue %d: %w", issueID, err)
	}

	rows, err := r.pool.Query(ctx, `
SELECT
detail_id, issue_id, seq, kode_produk, nama_produk, satuan,
qty::float8, harga_retail_ref::float8, hpp_unit::float8, total_hpp::float8,
kode_suplier, supplier_settlement_id, item_note
FROM public.t_goods_issue_detail
WHERE issue_id = $1
ORDER BY seq ASC, detail_id ASC
`, issueID)
	if err != nil {
		return nil, fmt.Errorf("list goods issue items: %w", err)
	}
	defer rows.Close()

	gi.Items = make([]domain.GoodsIssueItem, 0)
	for rows.Next() {
		var it domain.GoodsIssueItem
		if err := rows.Scan(
			&it.DetailID, &it.IssueID, &it.Seq, &it.KodeProduk, &it.NamaProduk, &it.Satuan,
			&it.Qty, &it.HargaRetailRef, &it.HPPUnit, &it.TotalHPP,
			&it.KodeSuplier, &it.SupplierSettlementID, &it.ItemNote,
		); err != nil {
			return nil, err
		}
		gi.Items = append(gi.Items, it)
	}
	return &gi, rows.Err()
}

func (r *GoodsIssueRepository) Approve(ctx context.Context, tenantID *int64, issueID int64, approvedBy string) (*domain.GoodsIssue, error) {
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var noIssue, kodePameran, kodeCabang, issueType, costBearer, recipientName, status string
		err := tx.QueryRow(ctx, `
SELECT no_issue, kode_pameran, kode_cabang, issue_type, cost_bearer, recipient_name, status
FROM public.t_goods_issue_master
WHERE issue_id = $1
  AND ($2::bigint IS NULL OR tenant_id = $2)
FOR UPDATE
`, issueID, tenantID).Scan(&noIssue, &kodePameran, &kodeCabang, &issueType, &costBearer, &recipientName, &status)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status != domain.GoodsIssueStatusDraft {
			return fmt.Errorf("%w: dokumen %s berstatus %s (hanya DRAFT yang dapat disetujui)", domain.ErrInvalidInput, noIssue, status)
		}

		items, err := fetchGoodsIssueLinesTx(ctx, tx, issueID)
		if err != nil {
			return err
		}
		if len(items) == 0 {
			return fmt.Errorf("%w: dokumen %s tidak memiliki item barang", domain.ErrInvalidInput, noIssue)
		}

		branchCode := strings.TrimSpace(kodeCabang)
		if branchCode == "" {
			branchCode = strings.TrimSpace(kodePameran)
		}

		ket := giTruncateString(fmt.Sprintf("[GOODS ISSUE: %s | %s] %s", issueType, costBearer, recipientName), 180)
		for _, it := range items {
			if err := deductOrRestoreGoodsIssueStockTx(ctx, tx, branchCode, kodePameran, noIssue, it.KodeProduk, it.NamaProduk, -it.Qty, ket); err != nil {
				return err
			}
		}

		if _, err := tx.Exec(ctx, `
UPDATE public.t_goods_issue_master
SET status = $2,
    approved_by = $3,
    approved_at = NOW(),
    updated_at = NOW()
WHERE issue_id = $1
`, issueID, domain.GoodsIssueStatusApproved, giTruncateString(approvedBy, 64)); err != nil {
			return fmt.Errorf("approve goods issue master: %w", err)
		}

		recordGoodsIssueAuditTx(ctx, tx, noIssue, "GOODS_ISSUE_APPROVED", approvedBy,
			fmt.Sprintf("Approved %s (%s | %s) untuk %s", noIssue, issueType, costBearer, recipientName))
		return nil
	})
	if err != nil {
		return nil, err
	}

	return r.GetByID(ctx, tenantID, issueID)
}

func (r *GoodsIssueRepository) Void(ctx context.Context, tenantID *int64, issueID int64, voidedBy, reason string) (*domain.GoodsIssue, error) {
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var noIssue, kodePameran, kodeCabang, issueType, costBearer, status string
		err := tx.QueryRow(ctx, `
SELECT no_issue, kode_pameran, kode_cabang, issue_type, cost_bearer, status
FROM public.t_goods_issue_master
WHERE issue_id = $1
  AND ($2::bigint IS NULL OR tenant_id = $2)
FOR UPDATE
`, issueID, tenantID).Scan(&noIssue, &kodePameran, &kodeCabang, &issueType, &costBearer, &status)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status == domain.GoodsIssueStatusVoided {
			return fmt.Errorf("%w: dokumen %s sudah dibatalkan (VOIDED)", domain.ErrInvalidInput, noIssue)
		}

		if status == domain.GoodsIssueStatusApproved {
			var lockedCount int
			if err := tx.QueryRow(ctx, `
SELECT COUNT(*)
FROM public.t_goods_issue_detail
WHERE issue_id = $1 AND supplier_settlement_id IS NOT NULL
`, issueID).Scan(&lockedCount); err == nil && lockedCount > 0 {
				return fmt.Errorf("%w: dokumen %s sudah masuk Closing Supplier dan tidak dapat di-void", domain.ErrForbidden, noIssue)
			}

			items, err := fetchGoodsIssueLinesTx(ctx, tx, issueID)
			if err != nil {
				return err
			}
			branchCode := strings.TrimSpace(kodeCabang)
			if branchCode == "" {
				branchCode = strings.TrimSpace(kodePameran)
			}
			ket := giTruncateString(fmt.Sprintf("[VOID GOODS ISSUE: %s] %s", issueType, reason), 180)
			for _, it := range items {
				if err := deductOrRestoreGoodsIssueStockTx(ctx, tx, branchCode, kodePameran, noIssue, it.KodeProduk, it.NamaProduk, +it.Qty, ket); err != nil {
					return err
				}
			}
		}

		if _, err := tx.Exec(ctx, `
UPDATE public.t_goods_issue_master
SET status = $2,
    voided_by = $3,
    voided_at = NOW(),
    void_reason = $4,
    updated_at = NOW()
WHERE issue_id = $1
`, issueID, domain.GoodsIssueStatusVoided, giTruncateString(voidedBy, 64), strings.TrimSpace(reason)); err != nil {
			return fmt.Errorf("void goods issue master: %w", err)
		}

		recordGoodsIssueAuditTx(ctx, tx, noIssue, "GOODS_ISSUE_VOIDED", voidedBy,
			fmt.Sprintf("Void %s (%s | %s): %s", noIssue, issueType, costBearer, reason))
		return nil
	})
	if err != nil {
		return nil, err
	}

	return r.GetByID(ctx, tenantID, issueID)
}

// ListApprovedForSalesGrid menggabungkan rincian pengeluaran barang ber-omzet Rp 0
// dari 2 jalur resmi: (1) Goods Issue SCM (APPROVED) dan (2) Hadiah Kasir POS (is_complimentary = TRUE)
// agar seluruh Reason Code, Qty Hadiah, dan Beban HPP tampil terpadu di Laporan Penjualan.
func (r *GoodsIssueRepository) ListApprovedForSalesGrid(
	ctx context.Context,
	tenantID *int64,
	startDate, endDate, kodePameran string,
) ([]domain.GoodsIssueSalesGridRow, float64, error) {
	rows, err := r.pool.Query(ctx, `
WITH unified_gifts AS (
-- Sumber 1: Pengeluaran Non-Penjualan Backoffice/SCM (Goods Issue APPROVED)
SELECT
'SCM_GOODS_ISSUE'::text AS source,
m.issue_id::bigint AS issue_id,
m.no_issue::text AS no_issue,
COALESCE(TO_CHAR(m.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI'), '') AS tanggal,
COALESCE(NULLIF(BTRIM(m.kode_pameran), ''), 'STORE') AS kode_pameran,
COALESCE(NULLIF(BTRIM(m.issue_type), ''), 'SPONSORSHIP') AS issue_type,
'Hadiah/Sponsor'::text AS payment_type,
UPPER(COALESCE(NULLIF(BTRIM(m.cost_bearer), ''), 'INTERNAL')) AS cost_bearer,
COALESCE(NULLIF(BTRIM(m.recipient_name), ''), '-') AS recipient_name,
COALESCE(NULLIF(BTRIM(m.cost_center), ''), 'SCM') AS cost_center,
d.kode_produk::text AS kode_produk,
COALESCE(NULLIF(BTRIM(d.nama_produk), ''), d.kode_produk)::text AS nama_produk,
COALESCE(d.qty, 0)::float8 AS qty,
COALESCE(d.hpp_unit, 0)::float8 AS hpp_unit,
COALESCE(d.total_hpp, 0)::float8 AS total_hpp,
COALESCE(d.harga_retail_ref, 0)::float8 AS harga_retail_ref,
COALESCE(NULLIF(BTRIM(m.approved_by), ''), '') AS approved_by,
m.tanggal AS sort_ts,
d.seq AS sort_seq
FROM public.t_goods_issue_master m
INNER JOIN public.t_goods_issue_detail d ON d.issue_id = m.issue_id
WHERE m.status = 'APPROVED'
  AND ($1::bigint IS NULL OR m.tenant_id = $1)
  AND ($2 = '' OR (m.tanggal AT TIME ZONE 'Asia/Jakarta')::date >= $2::date)
  AND ($3 = '' OR (m.tanggal AT TIME ZONE 'Asia/Jakarta')::date <= $3::date)
  AND ($4 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($4))

UNION ALL

-- Sumber 2: Hadiah di Meja Kasir POS (Complimentary / Free Gift)
SELECT
'POS_COMPLIMENTARY'::text AS source,
0::bigint AS issue_id,
m.kode_penjualan::text AS no_issue,
COALESCE(
TO_CHAR(COALESCE(m.waktu, m.tanggal::timestamptz, NOW()) AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI'),
COALESCE(TO_CHAR(m.tanggal, 'YYYY-MM-DD'), '')
) AS tanggal,
COALESCE(NULLIF(BTRIM(m.kode_pameran), ''), 'STORE') AS kode_pameran,
UPPER(COALESCE(NULLIF(BTRIM(d.complimentary_reason), ''), 'HADIAH_EVENT')) AS issue_type,
'Hadiah Kasir'::text AS payment_type,
UPPER(COALESCE(NULLIF(BTRIM(d.cost_bearer), ''), 'INTERNAL')) AS cost_bearer,
COALESCE(NULLIF(BTRIM(m.cust_name), ''), 'Pelanggan Umum') AS recipient_name,
('Kasir: ' || COALESCE(NULLIF(BTRIM(m.user_entry), ''), 'POS'))::text AS cost_center,
d.kode_produk::text AS kode_produk,
COALESCE(NULLIF(BTRIM(p.nama_produk), ''), d.kode_produk)::text AS nama_produk,
COALESCE(d.jumlah, 0)::float8 AS qty,
COALESCE(NULLIF(d.hpp_snapshot, 0), p.hpp, 0)::float8 AS hpp_unit,
(COALESCE(d.jumlah, 0) * COALESCE(NULLIF(d.hpp_snapshot, 0), p.hpp, 0))::float8 AS total_hpp,
COALESCE(NULLIF(d.harga, 0), p.harga, 0)::float8 AS harga_retail_ref,
COALESCE(NULLIF(BTRIM(d.complimentary_approved_by), ''), '') AS approved_by,
COALESCE(m.waktu, m.tanggal::timestamptz, NOW()) AS sort_ts,
COALESCE(d.seq, 0) AS sort_seq
FROM public.t_penjualan_detail d
INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
LEFT JOIN public.t_produk p ON p.kode_produk = d.kode_produk
WHERE COALESCE(d.is_complimentary, FALSE) = TRUE
  AND UPPER(COALESCE(m.status, 'N')) = 'N'
  AND ($1::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $1)
  AND ($2 = '' OR COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) >= $2::date)
  AND ($3 = '' OR COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) <= $3::date)
  AND ($4 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($4))
)
SELECT
source, issue_id, no_issue, tanggal, kode_pameran,
issue_type, payment_type, cost_bearer, recipient_name, cost_center,
kode_produk, nama_produk, qty, hpp_unit, total_hpp, harga_retail_ref, approved_by
FROM unified_gifts
ORDER BY sort_ts DESC, no_issue DESC, sort_seq ASC
`, tenantID, strings.TrimSpace(startDate), strings.TrimSpace(endDate), strings.TrimSpace(kodePameran))
	if err != nil {
		return nil, 0, fmt.Errorf("list unified gifts for sales grid: %w", err)
	}
	defer rows.Close()

	out := make([]domain.GoodsIssueSalesGridRow, 0)
	var internalPromoHPPTotal float64
	for rows.Next() {
		var row domain.GoodsIssueSalesGridRow
		row.Omzet = 0
		if err := rows.Scan(
			&row.Source, &row.IssueID, &row.NoIssue, &row.Tanggal, &row.KodePameran,
			&row.IssueType, &row.PaymentType, &row.CostBearer, &row.RecipientName, &row.CostCenter,
			&row.KodeProduk, &row.NamaProduk, &row.Qty, &row.HPPUnit,
			&row.TotalHPP, &row.HargaRetailRef, &row.ApprovedBy,
		); err != nil {
			return nil, 0, err
		}
		if strings.EqualFold(row.CostBearer, domain.CostBearerInternal) {
			internalPromoHPPTotal += row.TotalHPP
		}
		out = append(out, row)
	}
	return out, math.Round(internalPromoHPPTotal*100) / 100, rows.Err()
}

type goodsIssueLine struct {
	DetailID   int64
	KodeProduk string
	NamaProduk string
	Qty        float64
}

func fetchGoodsIssueLinesTx(ctx context.Context, tx pgx.Tx, issueID int64) ([]goodsIssueLine, error) {
	rows, err := tx.Query(ctx, `
SELECT detail_id, kode_produk, nama_produk, qty::float8
FROM public.t_goods_issue_detail
WHERE issue_id = $1
ORDER BY seq ASC, detail_id ASC
`, issueID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]goodsIssueLine, 0)
	for rows.Next() {
		var l goodsIssueLine
		if err := rows.Scan(&l.DetailID, &l.KodeProduk, &l.NamaProduk, &l.Qty); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

func deductOrRestoreGoodsIssueStockTx(
	ctx context.Context,
	tx pgx.Tx,
	kodeCabang, kodePameran, noIssue, kodeProduk, namaProduk string,
	delta float64,
	keterangan string,
) error {
	var qtyFisik, qtyBooked float64
	err := tx.QueryRow(ctx, `
SELECT COALESCE(qty_fisik, 0)::float8, COALESCE(qty_booked, 0)::float8
FROM public.t_stok_lokasi
WHERE LOWER(kode_cabang) = LOWER($1)
  AND LOWER(kode_produk) = LOWER($2)
FOR UPDATE
`, kodeCabang, kodeProduk).Scan(&qtyFisik, &qtyBooked)

	if err == nil {
		available := qtyFisik - qtyBooked
		if delta < 0 && available < math.Abs(delta) {
			return fmt.Errorf("%w: stok %s (%s) di %s tidak mencukupi (tersedia %.0f, dibutuhkan %.0f)",
				domain.ErrInvalidInput, kodeProduk, namaProduk, kodeCabang, available, math.Abs(delta))
		}
		if _, uErr := tx.Exec(ctx, `
UPDATE public.t_stok_lokasi
SET qty_fisik = COALESCE(qty_fisik, 0) + $3,
    updated_at = NOW()
WHERE LOWER(kode_cabang) = LOWER($1)
  AND LOWER(kode_produk) = LOWER($2)
`, kodeCabang, kodeProduk, delta); uErr != nil {
			return fmt.Errorf("update t_stok_lokasi (%s): %w", kodeProduk, uErr)
		}
	} else if errors.Is(err, pgx.ErrNoRows) {
		var qtyPameran float64
		pErr := tx.QueryRow(ctx, `
SELECT COALESCE(jumlah, 0)::float8
FROM public.t_stok_pameran
WHERE LOWER(COALESCE(kode_pameran, '')) = LOWER($1)
  AND LOWER(kode_barang) = LOWER($2)
FOR UPDATE
`, kodePameran, kodeProduk).Scan(&qtyPameran)
		if pErr != nil {
			return fmt.Errorf("%w: stok produk %s (%s) di lokasi %s tidak ditemukan",
				domain.ErrInvalidInput, kodeProduk, namaProduk, kodePameran)
		}
		if delta < 0 && qtyPameran < math.Abs(delta) {
			return fmt.Errorf("%w: stok pameran %s (%s) tidak mencukupi (tersedia %.0f, dibutuhkan %.0f)",
				domain.ErrInvalidInput, kodeProduk, namaProduk, qtyPameran, math.Abs(delta))
		}
		if _, uErr := tx.Exec(ctx, `
UPDATE public.t_stok_pameran
SET jumlah = COALESCE(jumlah, 0) + $3
WHERE LOWER(COALESCE(kode_pameran, '')) = LOWER($1)
  AND LOWER(kode_barang) = LOWER($2)
`, kodePameran, kodeProduk, delta); uErr != nil {
			return fmt.Errorf("update t_stok_pameran (%s): %w", kodeProduk, uErr)
		}
	} else {
		return fmt.Errorf("lock t_stok_lokasi (%s): %w", kodeProduk, err)
	}

	if _, hErr := tx.Exec(ctx, `
INSERT INTO public.t_stok_histori (tanggal, no_transaksi, kode_pameran, kode_produk, jumlah, keterangan)
VALUES (NOW() AT TIME ZONE 'Asia/Jakarta', $1, $2, $3, $4, $5)
`, noIssue, kodePameran, kodeProduk, delta, keterangan); hErr != nil {
		return fmt.Errorf("insert t_stok_histori (%s): %w", kodeProduk, hErr)
	}
	return nil
}

func recordGoodsIssueAuditTx(ctx context.Context, tx pgx.Tx, recordID, action, actor, notes string) {
	if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_gi_audit`); spErr != nil {
		return
	}
	_, err := tx.Exec(ctx, `
INSERT INTO public.t_system_log (log_time, username, module_name, event_category, event_description)
VALUES (NOW(), $1, 'SCM_GOODS_ISSUE', $2, $3)
`, giTruncateString(actor, 50), giTruncateString(action, 50), giTruncateString(recordID+" - "+notes, 450))
	if err != nil {
		_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_gi_audit`)
	}
	_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_gi_audit`)
}
