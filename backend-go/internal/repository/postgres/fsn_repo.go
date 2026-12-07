package postgres

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// buildFSNKeywordRegex turns comma-separated keywords into a safe PostgreSQL case-insensitive regex.
func buildFSNKeywordRegex(raw string) string {
	parts := strings.Split(raw, ",")
	cleaned := make([]string, 0, len(parts))
	seen := make(map[string]struct{}, len(parts))
	for _, p := range parts {
		t := strings.TrimSpace(p)
		if t == "" {
			continue
		}
		k := strings.ToLower(t)
		if _, ok := seen[k]; ok {
			continue
		}
		seen[k] = struct{}{}
		cleaned = append(cleaned, regexp.QuoteMeta(t))
	}
	if len(cleaned) == 0 {
		return ""
	}
	return "(" + strings.Join(cleaned, "|") + ")"
}

// parseFSNCodePrefixes splits comma-separated product code prefixes (uppercase, deduplicated).
func parseFSNCodePrefixes(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	seen := make(map[string]struct{}, len(parts))
	for _, p := range parts {
		t := strings.ToUpper(strings.TrimSpace(p))
		if t == "" {
			continue
		}
		if _, ok := seen[t]; ok {
			continue
		}
		seen[t] = struct{}{}
		out = append(out, t)
	}
	return out
}

func fsnOrderIndex(cls string) int {
	switch cls {
	case domain.StockClassFastMoving:
		return 1
	case domain.StockClassRegular:
		return 2
	case domain.StockClassSlowMoving:
		return 3
	case domain.StockClassDeadStock:
		return 4
	case domain.StockClassNewArrival:
		return 5
	case domain.StockClassLimitedEdition:
		return 6
	default:
		return 9
	}
}

func sortFSNBuckets(m map[string]*domain.FSNClassBucket) []domain.FSNClassBucket {
	order := []string{
		domain.StockClassFastMoving,
		domain.StockClassRegular,
		domain.StockClassSlowMoving,
		domain.StockClassDeadStock,
		domain.StockClassNewArrival,
		domain.StockClassLimitedEdition,
	}
	out := make([]domain.FSNClassBucket, 0, len(order))
	for _, cls := range order {
		if b, ok := m[cls]; ok {
			out = append(out, *b)
		} else {
			out = append(out, domain.FSNClassBucket{Classification: cls})
		}
	}
	return out
}

func (r *BackofficeRepository) loadFSNConfigRow(ctx context.Context, tenantID int64) (domain.FSNConfig, error) {
	if tenantID <= 0 {
		tenantID = 1
	}
	cfg := domain.DefaultFSNConfig(tenantID)
	err := r.pool.QueryRow(ctx, `
		SELECT
			config_id, tenant_id,
			short_window_days, long_window_days, new_arrival_days,
			fast_min_qty_short::float8, fast_min_qty_freq::float8, fast_min_tx_short,
			fast_min_qty_long::float8, fast_min_active_months, fast_min_qty_recent::float8,
			regular_min_qty_short::float8, regular_min_tx_short,
			regular_min_qty_long::float8, regular_min_active_months,
			COALESCE(limited_keywords, ''),
			COALESCE(new_arrival_code_prefixes, ''),
			COALESCE(respect_manual_lock, true),
			last_recalibrated_at, last_recalibrated_by,
			updated_at, updated_by
		FROM public.t_fsn_config
		WHERE tenant_id = $1
		LIMIT 1
	`, tenantID).Scan(
		&cfg.ConfigID, &cfg.TenantID,
		&cfg.ShortWindowDays, &cfg.LongWindowDays, &cfg.NewArrivalDays,
		&cfg.FastMinQtyShort, &cfg.FastMinQtyFreq, &cfg.FastMinTxShort,
		&cfg.FastMinQtyLong, &cfg.FastMinActiveMonths, &cfg.FastMinQtyRecent,
		&cfg.RegularMinQtyShort, &cfg.RegularMinTxShort,
		&cfg.RegularMinQtyLong, &cfg.RegularMinActiveMonths,
		&cfg.LimitedKeywords, &cfg.NewArrivalCodePrefixes,
		&cfg.RespectManualLock,
		&cfg.LastRecalibratedAt, &cfg.LastRecalibratedBy,
		&cfg.UpdatedAt, &cfg.UpdatedBy,
	)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return cfg, fmt.Errorf("load t_fsn_config: %w", err)
	}
	cfg.Normalize()
	return cfg, nil
}

// GetFSNConfig returns the tenant's dynamic FSN config alongside the live classification summary.
func (r *BackofficeRepository) GetFSNConfig(ctx context.Context) (*domain.FSNConfigResponse, error) {
	tenantID := effectiveWriteTenantID(ctx)
	cfg, err := r.loadFSNConfigRow(ctx, tenantID)
	if err != nil {
		return nil, err
	}

	preview, err := r.RecalculateFSN(ctx, domain.FSNRecalculateInput{
		DryRun: true,
		Config: &cfg,
	}, "preview")
	if err != nil {
		return nil, err
	}

	totalLocked := 0
	for _, b := range preview.BeforeSummary {
		totalLocked += b.LockedCount
	}

	return &domain.FSNConfigResponse{
		Config:          cfg,
		CurrentSummary:  preview.BeforeSummary,
		TotalSKUs:       preview.TotalSKUs,
		TotalLockedSKUs: totalLocked,
		ReferenceDate:   preview.ReferenceDate,
	}, nil
}

// SaveFSNConfig persists tenant-scoped FSN thresholds.
func (r *BackofficeRepository) SaveFSNConfig(ctx context.Context, cfg domain.FSNConfig, actor string) (*domain.FSNConfig, error) {
	tenantID := effectiveWriteTenantID(ctx)
	cfg.TenantID = tenantID
	cfg.Normalize()

	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_fsn_config (
			tenant_id,
			short_window_days, long_window_days, new_arrival_days,
			fast_min_qty_short, fast_min_qty_freq, fast_min_tx_short,
			fast_min_qty_long, fast_min_active_months, fast_min_qty_recent,
			regular_min_qty_short, regular_min_tx_short,
			regular_min_qty_long, regular_min_active_months,
			limited_keywords, new_arrival_code_prefixes,
			respect_manual_lock, updated_at, updated_by
		)
		VALUES (
			$1,
			$2, $3, $4,
			$5, $6, $7,
			$8, $9, $10,
			$11, $12,
			$13, $14,
			$15, $16,
			$17, NOW(), $18
		)
		ON CONFLICT (tenant_id) DO UPDATE SET
			short_window_days         = EXCLUDED.short_window_days,
			long_window_days          = EXCLUDED.long_window_days,
			new_arrival_days          = EXCLUDED.new_arrival_days,
			fast_min_qty_short        = EXCLUDED.fast_min_qty_short,
			fast_min_qty_freq         = EXCLUDED.fast_min_qty_freq,
			fast_min_tx_short         = EXCLUDED.fast_min_tx_short,
			fast_min_qty_long         = EXCLUDED.fast_min_qty_long,
			fast_min_active_months    = EXCLUDED.fast_min_active_months,
			fast_min_qty_recent       = EXCLUDED.fast_min_qty_recent,
			regular_min_qty_short     = EXCLUDED.regular_min_qty_short,
			regular_min_tx_short      = EXCLUDED.regular_min_tx_short,
			regular_min_qty_long      = EXCLUDED.regular_min_qty_long,
			regular_min_active_months = EXCLUDED.regular_min_active_months,
			limited_keywords          = EXCLUDED.limited_keywords,
			new_arrival_code_prefixes = EXCLUDED.new_arrival_code_prefixes,
			respect_manual_lock       = EXCLUDED.respect_manual_lock,
			updated_at                = NOW(),
			updated_by                = EXCLUDED.updated_by
		RETURNING config_id, updated_at
	`,
		tenantID,
		cfg.ShortWindowDays, cfg.LongWindowDays, cfg.NewArrivalDays,
		cfg.FastMinQtyShort, cfg.FastMinQtyFreq, cfg.FastMinTxShort,
		cfg.FastMinQtyLong, cfg.FastMinActiveMonths, cfg.FastMinQtyRecent,
		cfg.RegularMinQtyShort, cfg.RegularMinTxShort,
		cfg.RegularMinQtyLong, cfg.RegularMinActiveMonths,
		cfg.LimitedKeywords, cfg.NewArrivalCodePrefixes,
		cfg.RespectManualLock, truncateString(actor, 60),
	).Scan(&cfg.ConfigID, &cfg.UpdatedAt)
	if err != nil {
		return nil, fmt.Errorf("save t_fsn_config: %w", err)
	}
	act := truncateString(actor, 60)
	cfg.UpdatedBy = &act
	return &cfg, nil
}

// RecalculateFSN evaluates dynamic FSN classification across all tenant products.
// In DryRun mode it returns full before/after simulation without modifying t_produk.
func (r *BackofficeRepository) RecalculateFSN(
	ctx context.Context,
	in domain.FSNRecalculateInput,
	actor string,
) (*domain.FSNRecalculateResult, error) {
	tenantID := effectiveWriteTenantID(ctx)
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	var cfg domain.FSNConfig
	if in.Config != nil {
		cfg = *in.Config
		cfg.TenantID = tenantID
		cfg.Normalize()
	} else {
		var err error
		cfg, err = r.loadFSNConfigRow(ctx, tenantID)
		if err != nil {
			return nil, err
		}
	}

	if in.SaveConfig && !in.DryRun {
		saved, err := r.SaveFSNConfig(ctx, cfg, actor)
		if err != nil {
			return nil, err
		}
		cfg = *saved
	}

	respectLock := cfg.RespectManualLock && !in.OverrideLocked
	limitedRegex := buildFSNKeywordRegex(cfg.LimitedKeywords)
	prefixes := parseFSNCodePrefixes(cfg.NewArrivalCodePrefixes)

	type evalRow struct {
		kodeProduk    string
		namaProduk    string
		category      string
		oldClass      string
		computedClass string
		finalClass    string
		wasLocked     bool
		qtyAll        float64
		qtyShort      float64
		qtyLong       float64
		revAll        float64
		txShort       int
		activeMonths  int
		stockTotal    float64
		refDate       string
	}

	evalQuery := `
		WITH maxd AS (
			SELECT COALESCE(MAX(COALESCE(m.tanggal, m.waktu::date)), CURRENT_DATE) AS max_tgl
			FROM public.t_penjualan_master m
			WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
			  AND ($1::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $1)
		),
		sales AS (
			SELECT
				d.kode_produk,
				SUM(COALESCE(d.jumlah, 0))::float8 AS total_qty,
				SUM(COALESCE(d.total, 0))::float8 AS total_rev,
				COUNT(DISTINCT DATE_TRUNC('month', COALESCE(m.tanggal, m.waktu::date)))::int AS active_months,
				SUM(CASE
					WHEN COALESCE(m.tanggal, m.waktu::date) >= (SELECT max_tgl FROM maxd) - ($2::int * INTERVAL '1 day')
					THEN COALESCE(d.jumlah, 0) ELSE 0
				END)::float8 AS qty_short,
				COUNT(DISTINCT CASE
					WHEN COALESCE(m.tanggal, m.waktu::date) >= (SELECT max_tgl FROM maxd) - ($2::int * INTERVAL '1 day')
					THEN m.kode_penjualan
				END)::int AS tx_short,
				SUM(CASE
					WHEN COALESCE(m.tanggal, m.waktu::date) >= (SELECT max_tgl FROM maxd) - ($3::int * INTERVAL '1 day')
					THEN COALESCE(d.jumlah, 0) ELSE 0
				END)::float8 AS qty_long,
				MIN(COALESCE(m.tanggal, m.waktu::date)) AS first_sold
			FROM public.t_penjualan_detail d
			INNER JOIN public.t_penjualan_master m
				ON m.kode_penjualan = d.kode_penjualan
			WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
			  AND ($1::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $1)
			GROUP BY d.kode_produk
		),
		stok AS (
			SELECT kode_produk, SUM(COALESCE(qty_fisik, 0))::float8 AS total_stok
			FROM public.t_stok_lokasi
			WHERE ($1::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $1)
			GROUP BY kode_produk
		)
		SELECT
			p.kode_produk,
			COALESCE(p.nama_produk, ''),
			COALESCE(p.category, ''),
			COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR') AS old_class,
			COALESCE(p.classification_locked, false) AS was_locked,
			CASE
				WHEN $15 <> '' AND COALESCE(p.nama_produk, '') ~* $15
					THEN 'LIMITED_EDITION'
				WHEN (
					cardinality($16::text[]) > 0
					AND EXISTS (
						SELECT 1 FROM unnest($16::text[]) pref
						WHERE UPPER(BTRIM(p.kode_produk)) LIKE pref || '%'
					)
				) AND (s.first_sold IS NULL OR s.first_sold >= (SELECT max_tgl FROM maxd) - ($4::int * INTERVAL '1 day'))
					THEN 'NEW_ARRIVAL'
				WHEN COALESCE(s.qty_short, 0) >= $5::float8
				  OR (COALESCE(s.qty_short, 0) >= $6::float8 AND COALESCE(s.tx_short, 0) >= $7::int)
				  OR (COALESCE(s.qty_long, 0) >= $8::float8 AND COALESCE(s.active_months, 0) >= $9::int AND COALESCE(s.qty_short, 0) >= $10::float8)
					THEN 'FAST_MOVING'
				WHEN COALESCE(s.qty_short, 0) >= $11::float8
				  OR COALESCE(s.tx_short, 0) >= $12::int
				  OR COALESCE(s.qty_long, 0) >= $13::float8
				  OR COALESCE(s.active_months, 0) >= $14::int
					THEN 'REGULAR'
				WHEN COALESCE(s.total_qty, 0) > 0
					THEN 'SLOW_MOVING'
				ELSE 'DEAD_STOCK'
			END AS computed_class,
			COALESCE(s.total_qty, 0)::float8,
			COALESCE(s.qty_short, 0)::float8,
			COALESCE(s.qty_long, 0)::float8,
			COALESCE(s.total_rev, 0)::float8,
			COALESCE(s.tx_short, 0)::int,
			COALESCE(s.active_months, 0)::int,
			COALESCE(st.total_stok, 0)::float8,
			TO_CHAR((SELECT max_tgl FROM maxd), 'YYYY-MM-DD')
		FROM public.t_produk p
		LEFT JOIN sales s ON s.kode_produk = p.kode_produk
		LEFT JOIN stok st ON st.kode_produk = p.kode_produk
		WHERE ($1::bigint IS NULL OR p.tenant_id IS NULL OR p.tenant_id = $1)
		ORDER BY COALESCE(s.qty_short, 0) DESC, COALESCE(s.total_qty, 0) DESC, p.kode_produk ASC
	`

	rows, err := r.pool.Query(ctx, evalQuery,
		tenantFilter,
		cfg.ShortWindowDays,
		cfg.LongWindowDays,
		cfg.NewArrivalDays,
		cfg.FastMinQtyShort,
		cfg.FastMinQtyFreq,
		cfg.FastMinTxShort,
		cfg.FastMinQtyLong,
		cfg.FastMinActiveMonths,
		cfg.FastMinQtyRecent,
		cfg.RegularMinQtyShort,
		cfg.RegularMinTxShort,
		cfg.RegularMinQtyLong,
		cfg.RegularMinActiveMonths,
		limitedRegex,
		prefixes,
	)
	if err != nil {
		return nil, fmt.Errorf("evaluate dynamic FSN: %w", err)
	}
	defer rows.Close()

	evaluated := make([]evalRow, 0, 700)
	beforeMap := make(map[string]*domain.FSNClassBucket)
	afterMap := make(map[string]*domain.FSNClassBucket)
	addBucket := func(m map[string]*domain.FSNClassBucket, cls string, locked bool, qtyAll, qtyShort, revAll, stock float64) {
		b, ok := m[cls]
		if !ok {
			b = &domain.FSNClassBucket{Classification: cls}
			m[cls] = b
		}
		b.SKUCount++
		if locked {
			b.LockedCount++
		}
		b.QtyAllTime += qtyAll
		b.QtyShortWindow += qtyShort
		b.RevenueAllTime += revAll
		b.StockTotal += stock
	}

	refDate := ""
	skippedLocked := 0
	toUpdate := make([]evalRow, 0)
	changes := make([]domain.FSNChangeSample, 0)

	for rows.Next() {
		var er evalRow
		if err := rows.Scan(
			&er.kodeProduk, &er.namaProduk, &er.category,
			&er.oldClass, &er.wasLocked, &er.computedClass,
			&er.qtyAll, &er.qtyShort, &er.qtyLong, &er.revAll,
			&er.txShort, &er.activeMonths, &er.stockTotal, &er.refDate,
		); err != nil {
			return nil, fmt.Errorf("scan FSN eval row: %w", err)
		}
		if refDate == "" {
			refDate = er.refDate
		}
		er.oldClass = domain.NormalizeStockClassification(er.oldClass)
		er.computedClass = domain.NormalizeStockClassification(er.computedClass)

		er.finalClass = er.computedClass
		if er.wasLocked && respectLock {
			er.finalClass = er.oldClass
			if er.oldClass != er.computedClass {
				skippedLocked++
			}
		}

		addBucket(beforeMap, er.oldClass, er.wasLocked, er.qtyAll, er.qtyShort, er.revAll, er.stockTotal)
		addBucket(afterMap, er.finalClass, er.wasLocked && !in.OverrideLocked, er.qtyAll, er.qtyShort, er.revAll, er.stockTotal)

		if er.finalClass != er.oldClass {
			toUpdate = append(toUpdate, er)
			if len(changes) < 120 {
				changes = append(changes, domain.FSNChangeSample{
					KodeProduk:     strings.TrimSpace(er.kodeProduk),
					NamaProduk:     er.namaProduk,
					Category:       er.category,
					OldClass:       er.oldClass,
					NewClass:       er.finalClass,
					QtyShortWindow: er.qtyShort,
					QtyLongWindow:  er.qtyLong,
					QtyAllTime:     er.qtyAll,
					TxShortWindow:  er.txShort,
					ActiveMonths:   er.activeMonths,
					WasLocked:      er.wasLocked,
				})
			}
		}
		evaluated = append(evaluated, er)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if !in.DryRun {
		err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
			for _, u := range toUpdate {
				if in.OverrideLocked {
					_, err := tx.Exec(ctx, `
						UPDATE public.t_produk
						SET stock_classification      = $2,
						    classification_locked     = FALSE,
						    classification_source     = 'AUTO_FSN',
						    classification_updated_at = NOW(),
						    updated_at                = NOW()
						WHERE kode_produk = $1
					`, u.kodeProduk, u.finalClass)
					if err != nil {
						return fmt.Errorf("update t_produk FSN (override): %w", err)
					}
				} else {
					_, err := tx.Exec(ctx, `
						UPDATE public.t_produk
						SET stock_classification      = $2,
						    classification_source     = 'AUTO_FSN',
						    classification_updated_at = NOW(),
						    updated_at                = NOW()
						WHERE kode_produk = $1
						  AND COALESCE(classification_locked, FALSE) = FALSE
					`, u.kodeProduk, u.finalClass)
					if err != nil {
						return fmt.Errorf("update t_produk FSN: %w", err)
					}
				}
			}

			_, err := tx.Exec(ctx, `
				INSERT INTO public.t_fsn_config (tenant_id, last_recalibrated_at, last_recalibrated_by, updated_at, updated_by)
				VALUES ($1, NOW(), $2, NOW(), $2)
				ON CONFLICT (tenant_id) DO UPDATE SET
					last_recalibrated_at = NOW(),
					last_recalibrated_by = EXCLUDED.last_recalibrated_by
			`, tenantID, truncateString(actor, 60))
			return err
		})
		if err != nil {
			return nil, err
		}
	}

	return &domain.FSNRecalculateResult{
		DryRun:        in.DryRun,
		ReferenceDate: refDate,
		TotalSKUs:     len(evaluated),
		ChangedCount:  len(toUpdate),
		SkippedLocked: skippedLocked,
		ConfigUsed:    cfg,
		BeforeSummary: sortFSNBuckets(beforeMap),
		AfterSummary:  sortFSNBuckets(afterMap),
		Changes:       changes,
	}, nil
}
