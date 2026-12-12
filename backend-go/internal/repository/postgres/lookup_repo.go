package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"syspro-pos/backend/internal/domain"
)

func (r *BackofficeRepository) ListLookupCategories(ctx context.Context) ([]domain.LookupCategorySummary, error) {
	rows, err := r.pool.Query(ctx, `
        SELECT
            category,
            COUNT(*)::bigint AS total_count,
            COUNT(*) FILTER (WHERE COALESCE(is_active, TRUE) = TRUE)::bigint AS active_count
        FROM public.t_lookup
        GROUP BY category
        ORDER BY LOWER(category) ASC
    `)
	if err != nil {
		return nil, fmt.Errorf("list lookup categories: %w", err)
	}
	defer rows.Close()

	out := make([]domain.LookupCategorySummary, 0)
	for rows.Next() {
		var item domain.LookupCategorySummary
		if err := rows.Scan(&item.Category, &item.TotalCount, &item.ActiveCount); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListLookups(ctx context.Context, f domain.LookupFilter) ([]domain.LookupItem, error) {
	cat := strings.TrimSpace(f.Category)
	q := strings.TrimSpace(f.Search)

	rows, err := r.pool.Query(ctx, `
        SELECT
            lookup_id,
            tenant_id,
            entity_id,
            category,
            lookup_code,
            lookup_value,
            extra_value,
            COALESCE(meta_json, '{}'::jsonb)::text,
            COALESCE(sort_order, 10),
            COALESCE(is_system, FALSE),
            COALESCE(is_active, TRUE),
            COALESCE(created_at, NOW()),
            created_by,
            COALESCE(updated_at, NOW()),
            updated_by
        FROM public.t_lookup
        WHERE ($1 = '' OR LOWER(category) = LOWER($1))
          AND ($2::boolean = TRUE OR COALESCE(is_active, TRUE) = TRUE)
          AND ($3::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $3::bigint)
          AND ($4::bigint IS NULL OR entity_id IS NULL OR entity_id = $4::bigint)
          AND (
              $5 = ''
              OR LOWER(category) LIKE '%' || LOWER($5) || '%'
              OR LOWER(lookup_code) LIKE '%' || LOWER($5) || '%'
              OR LOWER(lookup_value) LIKE '%' || LOWER($5) || '%'
              OR LOWER(COALESCE(extra_value, '')) LIKE '%' || LOWER($5) || '%'
          )
        ORDER BY LOWER(category) ASC, COALESCE(sort_order, 10) ASC, lookup_id ASC
        LIMIT 1000
    `, cat, f.IncludeInactive, f.TenantID, f.EntityID, q)
	if err != nil {
		return nil, fmt.Errorf("list lookups: %w", err)
	}
	defer rows.Close()

	out := make([]domain.LookupItem, 0)
	for rows.Next() {
		var it domain.LookupItem
		var metaStr string
		if err := rows.Scan(
			&it.LookupID,
			&it.TenantID,
			&it.EntityID,
			&it.Category,
			&it.LookupCode,
			&it.LookupValue,
			&it.ExtraValue,
			&metaStr,
			&it.SortOrder,
			&it.IsSystem,
			&it.IsActive,
			&it.CreatedAt,
			&it.CreatedBy,
			&it.UpdatedAt,
			&it.UpdatedBy,
		); err != nil {
			return nil, err
		}
		if strings.TrimSpace(metaStr) == "" {
			metaStr = "{}"
		}
		it.MetaJSON = json.RawMessage(metaStr)
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) GetLookupByID(ctx context.Context, id int64) (*domain.LookupItem, error) {
	var it domain.LookupItem
	var metaStr string
	err := r.pool.QueryRow(ctx, `
        SELECT
            lookup_id,
            tenant_id,
            entity_id,
            category,
            lookup_code,
            lookup_value,
            extra_value,
            COALESCE(meta_json, '{}'::jsonb)::text,
            COALESCE(sort_order, 10),
            COALESCE(is_system, FALSE),
            COALESCE(is_active, TRUE),
            COALESCE(created_at, NOW()),
            created_by,
            COALESCE(updated_at, NOW()),
            updated_by
        FROM public.t_lookup
        WHERE lookup_id = $1
        LIMIT 1
    `, id).Scan(
		&it.LookupID,
		&it.TenantID,
		&it.EntityID,
		&it.Category,
		&it.LookupCode,
		&it.LookupValue,
		&it.ExtraValue,
		&metaStr,
		&it.SortOrder,
		&it.IsSystem,
		&it.IsActive,
		&it.CreatedAt,
		&it.CreatedBy,
		&it.UpdatedAt,
		&it.UpdatedBy,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	if strings.TrimSpace(metaStr) == "" {
		metaStr = "{}"
	}
	it.MetaJSON = json.RawMessage(metaStr)
	return &it, nil
}

func (r *BackofficeRepository) UpsertLookup(ctx context.Context, in domain.LookupUpsertInput, actor string) (*domain.LookupItem, error) {
	cat := strings.TrimSpace(in.Category)
	code := strings.TrimSpace(in.LookupCode)
	val := strings.TrimSpace(in.LookupValue)
	ext := strings.TrimSpace(in.ExtraValue)
	if cat == "" || code == "" || val == "" {
		return nil, fmt.Errorf("%w: category, lookup_code, dan lookup_value wajib diisi", domain.ErrInvalidInput)
	}

	metaStr := strings.TrimSpace(string(in.MetaJSON))
	if metaStr == "" {
		metaStr = "{}"
	}
	if !json.Valid([]byte(metaStr)) {
		return nil, fmt.Errorf("%w: format meta_json bukan JSON valid", domain.ErrInvalidInput)
	}

	sortOrd := in.SortOrder
	if sortOrd <= 0 {
		sortOrd = 10
	}
	actorClean := strings.TrimSpace(actor)
	if len(actorClean) > 50 {
		actorClean = actorClean[:50]
	}
	if actorClean == "" {
		actorClean = "system"
	}

	var savedID int64
	if in.LookupID > 0 {
		var isSys bool
		var oldCat, oldCode string
		err := r.pool.QueryRow(ctx, `
            SELECT COALESCE(is_system, FALSE), category, lookup_code
            FROM public.t_lookup
            WHERE lookup_id = $1
        `, in.LookupID).Scan(&isSys, &oldCat, &oldCode)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, domain.ErrNotFound
			}
			return nil, err
		}
		if isSys {
			if oldCat != cat || oldCode != code {
				return nil, fmt.Errorf("%w: kode sistem (locked) tidak boleh mengubah category atau lookup_code", domain.ErrInvalidInput)
			}
			if !in.IsActive {
				return nil, fmt.Errorf("%w: kode sistem (locked) tidak dapat dinonaktifkan", domain.ErrInvalidInput)
			}
		}

		err = r.pool.QueryRow(ctx, `
            UPDATE public.t_lookup
            SET tenant_id    = $2,
                entity_id    = $3,
                category     = $4,
                lookup_code  = $5,
                lookup_value = $6,
                extra_value  = NULLIF($7, ''),
                meta_json    = $8::jsonb,
                sort_order   = $9,
                is_active    = $10,
                updated_at   = NOW(),
                updated_by   = $11
            WHERE lookup_id = $1
            RETURNING lookup_id
        `, in.LookupID, in.TenantID, in.EntityID, cat, code, val, ext, metaStr, sortOrd, in.IsActive, actorClean).Scan(&savedID)
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				return nil, fmt.Errorf("%w: lookup_code %q sudah digunakan pada baris lain", domain.ErrInvalidInput, code)
			}
			return nil, fmt.Errorf("update lookup: %w", err)
		}
	} else {
		var exists bool
		_ = r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_lookup WHERE lookup_code = $1)`, code).Scan(&exists)
		if exists {
			return nil, fmt.Errorf("%w: lookup_code %q sudah terdaftar (harus unik global)", domain.ErrInvalidInput, code)
		}

		err := r.pool.QueryRow(ctx, `
            INSERT INTO public.t_lookup (
                tenant_id, entity_id, category, lookup_code, lookup_value,
                extra_value, meta_json, sort_order, is_system, is_active,
                created_at, created_by, updated_at, updated_by
            )
            VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''), $7::jsonb, $8, FALSE, $9, NOW(), $10, NOW(), $10)
            RETURNING lookup_id
        `, in.TenantID, in.EntityID, cat, code, val, ext, metaStr, sortOrd, in.IsActive, actorClean).Scan(&savedID)
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				return nil, fmt.Errorf("%w: lookup_code %q sudah terdaftar", domain.ErrInvalidInput, code)
			}
			return nil, fmt.Errorf("insert lookup: %w", err)
		}
	}

	return r.GetLookupByID(ctx, savedID)
}

func (r *BackofficeRepository) ToggleLookupStatus(ctx context.Context, id int64, active bool, actor string) (*domain.LookupItem, error) {
	var isSys bool
	err := r.pool.QueryRow(ctx, `SELECT COALESCE(is_system, FALSE) FROM public.t_lookup WHERE lookup_id = $1`, id).Scan(&isSys)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	if isSys && !active {
		return nil, fmt.Errorf("%w: kode sistem (locked) tidak dapat dinonaktifkan", domain.ErrInvalidInput)
	}
	actorClean := strings.TrimSpace(actor)
	if len(actorClean) > 50 {
		actorClean = actorClean[:50]
	}
	if actorClean == "" {
		actorClean = "system"
	}

	if _, err := r.pool.Exec(ctx, `
        UPDATE public.t_lookup
        SET is_active = $2, updated_at = NOW(), updated_by = $3
        WHERE lookup_id = $1
    `, id, active, actorClean); err != nil {
		return nil, err
	}
	return r.GetLookupByID(ctx, id)
}

func (r *BackofficeRepository) DeleteLookup(ctx context.Context, id int64) error {
	var isSys bool
	err := r.pool.QueryRow(ctx, `SELECT COALESCE(is_system, FALSE) FROM public.t_lookup WHERE lookup_id = $1`, id).Scan(&isSys)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if isSys {
		return fmt.Errorf("%w: kode sistem (locked) tidak dapat dihapus", domain.ErrInvalidInput)
	}

	_, err = r.pool.Exec(ctx, `DELETE FROM public.t_lookup WHERE lookup_id = $1`, id)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" {
			return fmt.Errorf("%w: kode sudah dipakai transaksi eksisting; silakan nonaktifkan saja", domain.ErrInvalidInput)
		}
		return err
	}
	return nil
}
