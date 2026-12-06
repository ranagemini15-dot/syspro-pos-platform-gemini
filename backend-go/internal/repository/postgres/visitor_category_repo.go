package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func normalizeVisitorCategoryGroup(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "PENDIDIKAN", "KEAGAMAAN", "KOMUNITAS_INSTANSI":
		return strings.ToUpper(strings.TrimSpace(raw))
	default:
		return "PENDIDIKAN"
	}
}

// ListVisitorGroupCategories lists master visitor/community group categories with live APPROVED visit counts.
func (r *BackofficeRepository) ListVisitorGroupCategories(
	ctx context.Context,
	tenantID int64,
	activeOnly bool,
) ([]domain.VisitorGroupCategory, error) {
	var tFilter *int64
	if tenantID > 0 {
		v := tenantID
		tFilter = &v
	} else {
		tFilter = domain.EffectiveTenantFilter(ctx)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			c.category_id,
			c.tenant_id,
			c.category_code,
			c.category_name,
			COALESCE(c.category_group, 'PENDIDIKAN'),
			COALESCE(c.description, ''),
			COALESCE(c.sort_order, 1),
			COALESCE(c.is_active, true),
			COALESCE((
				SELECT COUNT(*)
				FROM public.t_event e
				WHERE e.visitor_category_id = c.category_id
				  AND e.approval_status = 'APPROVED'
				  AND COALESCE(e.is_active, true) = true
				  AND ($1::bigint IS NULL OR e.tenant_id IS NULL OR e.tenant_id = $1)
			), 0)::int AS visit_count
		FROM public.t_visitor_group_category c
		WHERE ($1::bigint IS NULL OR c.tenant_id IS NULL OR c.tenant_id = $1)
		  AND ($2 = false OR COALESCE(c.is_active, true) = true)
		ORDER BY c.sort_order ASC, c.category_id ASC
	`, tFilter, activeOnly)
	if err != nil {
		return nil, fmt.Errorf("list visitor group categories: %w", err)
	}
	defer rows.Close()

	items := make([]domain.VisitorGroupCategory, 0)
	for rows.Next() {
		var it domain.VisitorGroupCategory
		if err := rows.Scan(
			&it.CategoryID,
			&it.TenantID,
			&it.CategoryCode,
			&it.CategoryName,
			&it.CategoryGroup,
			&it.Description,
			&it.SortOrder,
			&it.IsActive,
			&it.VisitCount,
		); err != nil {
			return nil, fmt.Errorf("scan visitor group category: %w", err)
		}
		items = append(items, it)
	}
	return items, rows.Err()
}

// UpsertVisitorGroupCategory lets Admin/SPV create or update a master visitor/community category.
func (r *BackofficeRepository) UpsertVisitorGroupCategory(
	ctx context.Context,
	in domain.VisitorGroupCategoryUpsertInput,
	actor string,
) (*domain.VisitorGroupCategory, error) {
	code := strings.ToUpper(strings.TrimSpace(in.CategoryCode))
	code = strings.ReplaceAll(code, " ", "_")
	name := strings.TrimSpace(in.CategoryName)
	if name == "" {
		return nil, fmt.Errorf("%w: category_name wajib diisi", domain.ErrInvalidInput)
	}
	grp := normalizeVisitorCategoryGroup(in.CategoryGroup)
	active := true
	if in.IsActive != nil {
		active = *in.IsActive
	}
	sortOrd := in.SortOrder
	if sortOrd <= 0 {
		sortOrd = 1
	}

	var tidVal any
	if wTid := domain.EffectiveTenantWriteID(ctx); wTid != nil && *wTid > 0 {
		tidVal = *wTid
	}

	// Standardized system-generated category_code on create when omitted
	if code == "" && in.CategoryID == 0 {
		var count int
		_ = r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_visitor_group_category`).Scan(&count)
		for seq := count + 1; seq < count+500; seq++ {
			cand := fmt.Sprintf("KAT-%03d", seq)
			var exists bool
			_ = r.pool.QueryRow(ctx, `
				SELECT EXISTS(
					SELECT 1 FROM public.t_visitor_group_category
					WHERE UPPER(category_code) = $1
				)
			`, cand).Scan(&exists)
			if !exists {
				code = cand
				break
			}
		}
		if code == "" {
			code = fmt.Sprintf("KAT-%s", randomBookingSuffix()[:4])
		}
	}

	var out domain.VisitorGroupCategory
	if in.CategoryID > 0 {
		err := r.pool.QueryRow(ctx, `
			UPDATE public.t_visitor_group_category
			SET category_code  = COALESCE(NULLIF($2, ''), category_code),
			    category_name  = $3,
			    category_group = $4,
			    description    = NULLIF($5, ''),
			    sort_order     = $6,
			    is_active      = $7,
			    updated_by     = $8,
			    updated_at     = NOW()
			WHERE category_id = $1
			  AND ($9::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $9)
			RETURNING category_id, tenant_id, category_code, category_name, category_group,
			          COALESCE(description, ''), sort_order, is_active
		`, in.CategoryID, truncateString(code, 40), truncateString(name, 120), grp,
			strings.TrimSpace(in.Description), sortOrd, active, truncateString(actor, 50),
			domain.EffectiveTenantFilter(ctx)).Scan(
			&out.CategoryID, &out.TenantID, &out.CategoryCode, &out.CategoryName,
			&out.CategoryGroup, &out.Description, &out.SortOrder, &out.IsActive,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, domain.ErrNotFound
			}
			return nil, fmt.Errorf("update visitor group category: %w", err)
		}
		return &out, nil
	}

	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_visitor_group_category (
			tenant_id, category_code, category_name, category_group, description,
			sort_order, is_active, created_by, updated_by
		)
		VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, $7, $8, $8)
		RETURNING category_id, tenant_id, category_code, category_name, category_group,
		          COALESCE(description, ''), sort_order, is_active
	`, tidVal, truncateString(code, 40), truncateString(name, 120), grp,
		strings.TrimSpace(in.Description), sortOrd, active, truncateString(actor, 50)).Scan(
		&out.CategoryID, &out.TenantID, &out.CategoryCode, &out.CategoryName,
		&out.CategoryGroup, &out.Description, &out.SortOrder, &out.IsActive,
	)
	if err != nil {
		return nil, fmt.Errorf("insert visitor group category: %w", err)
	}
	return &out, nil
}

// resolveVisitorCategoryNameTx resolves category_name for a visitor_category_id inside a transaction.
func resolveVisitorCategoryNameTx(ctx context.Context, tx pgx.Tx, catID *int64) (*int64, string) {
	if catID == nil || *catID <= 0 {
		return nil, ""
	}
	var name string
	if err := tx.QueryRow(ctx, `
		SELECT category_name
		FROM public.t_visitor_group_category
		WHERE category_id = $1
		LIMIT 1
	`, *catID).Scan(&name); err == nil && strings.TrimSpace(name) != "" {
		return catID, strings.TrimSpace(name)
	}
	return nil, ""
}

// ListPublicVisitsByCategory returns privacy-safe list of APPROVED visiting institutions + visit dates
// for the clickable category chips on /wisata-quran (NEVER exposes WA/phone/email/PIC/commission).
func (r *BackofficeRepository) ListPublicVisitsByCategory(
	ctx context.Context,
	tenantID int64,
	categoryID int64,
) ([]domain.PublicCategoryVisitItem, error) {
	if categoryID <= 0 {
		return []domain.PublicCategoryVisitItem{}, nil
	}
	tid := r.resolvePublicTenantID(ctx, tenantID)

	rows, err := r.pool.Query(ctx, `
		SELECT
			e.event_id,
			COALESCE(NULLIF(BTRIM(e.visitor_org_name), ''), e.nama_event),
			COALESCE(e.visitor_origin_city, ''),
			COALESCE(TO_CHAR(e.event_start_date, 'YYYY-MM-DD'), ''),
			COALESCE(e.slot_code, ''),
			COALESCE(TO_CHAR(e.event_start_time, 'HH24:MI'), ''),
			COALESCE(TO_CHAR(e.event_end_time, 'HH24:MI'), ''),
			COALESCE(e.visitor_count, 0),
			COALESCE(NULLIF(BTRIM(e.visitor_category_name), ''), c.category_name, ''),
			COALESCE(e.booking_tier, 'REGULAR')
		FROM public.t_event e
		LEFT JOIN public.t_visitor_group_category c ON c.category_id = e.visitor_category_id
		WHERE e.visitor_category_id = $1
		  AND COALESCE(e.tenant_id, $2) = $2
		  AND e.approval_status = 'APPROVED'
		  AND COALESCE(e.is_active, true) = true
		ORDER BY e.event_start_date DESC NULLS LAST, e.event_start_time ASC NULLS FIRST, e.event_id DESC
		LIMIT 200
	`, categoryID, tid)
	if err != nil {
		return nil, fmt.Errorf("list public visits by category: %w", err)
	}
	defer rows.Close()

	items := make([]domain.PublicCategoryVisitItem, 0)
	for rows.Next() {
		var it domain.PublicCategoryVisitItem
		if err := rows.Scan(
			&it.EventID,
			&it.VisitorOrgName,
			&it.VisitorOriginCity,
			&it.VisitDate,
			&it.SlotCode,
			&it.StartTime,
			&it.EndTime,
			&it.VisitorCount,
			&it.VisitorCategoryName,
			&it.BookingTier,
		); err != nil {
			return nil, fmt.Errorf("scan public visit by category: %w", err)
		}
		items = append(items, it)
	}
	return items, rows.Err()
}
