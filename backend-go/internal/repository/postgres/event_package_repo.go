package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

// ListEventPackages returns Wisata Quran / Event packages per tenant (including availability / HABIS flag).
func (r *BackofficeRepository) ListEventPackages(ctx context.Context, tenantID int64, category string, activeOnly bool) ([]domain.EventPackageItem, error) {
	cat := normalizeEventCategory(category)
	if strings.TrimSpace(category) == "" {
		cat = domain.EventCategoryWisataQuran
	}
	var tFilter *int64
	if tenantID > 0 {
		v := tenantID
		tFilter = &v
	} else {
		tFilter = domain.EffectiveTenantFilter(ctx)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			package_id,
			tenant_id,
			event_category,
			package_code,
			package_name,
			COALESCE(description, ''),
			COALESCE(price_per_pax, 0)::float8,
			COALESCE(package_tier, 'REGULAR'),
			COALESCE(is_available, true),
			COALESCE(is_active, true),
			COALESCE(sort_order, 1)
		FROM public.t_event_package
		WHERE event_category = $1
		  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
		  AND ($3 = false OR COALESCE(is_active, true) = true)
		ORDER BY CASE WHEN COALESCE(package_tier, 'REGULAR') = 'REGULAR' THEN 0 WHEN package_tier = 'ALL' THEN 1 ELSE 2 END, sort_order ASC, price_per_pax DESC, package_id ASC
	`, cat, tFilter, activeOnly)
	if err != nil {
		return nil, fmt.Errorf("list event packages: %w", err)
	}
	defer rows.Close()

	items := make([]domain.EventPackageItem, 0)
	for rows.Next() {
		var p domain.EventPackageItem
		if err := rows.Scan(
			&p.PackageID, &p.TenantID, &p.EventCategory, &p.PackageCode, &p.PackageName,
			&p.Description, &p.PricePerPax, &p.PackageTier, &p.IsAvailable, &p.IsActive, &p.SortOrder,
		); err != nil {
			return nil, err
		}
		items = append(items, p)
	}
	return items, rows.Err()
}

// UpsertEventPackage lets SPV Event / Admin create, edit, or mark Wisata Quran packages Available / HABIS.
func (r *BackofficeRepository) UpsertEventPackage(ctx context.Context, in domain.EventPackageUpsertInput, actor string) (*domain.EventPackageItem, error) {
	cat := normalizeEventCategory(in.EventCategory)
	if strings.TrimSpace(in.EventCategory) == "" {
		cat = domain.EventCategoryWisataQuran
	}
	code := strings.ToUpper(strings.TrimSpace(in.PackageCode))
	name := strings.TrimSpace(in.PackageName)
	if name == "" {
		return nil, fmt.Errorf("%w: package_name wajib diisi", domain.ErrInvalidInput)
	}
	if in.PricePerPax < 0 {
		return nil, fmt.Errorf("%w: price_per_pax tidak boleh negatif", domain.ErrInvalidInput)
	}
	avail := true
	if in.IsAvailable != nil {
		avail = *in.IsAvailable
	}
	active := true
	if in.IsActive != nil {
		active = *in.IsActive
	}
	sortOrd := in.SortOrder
	if sortOrd <= 0 {
		sortOrd = 1
	}
	tier := strings.ToUpper(strings.TrimSpace(in.PackageTier))
	switch tier {
	case "REGULAR", "VIP", "ALL":
	default:
		tier = "REGULAR"
	}

	tid := int64(1)
	if wTid := domain.EffectiveTenantWriteID(ctx); wTid != nil && *wTid > 0 {
		tid = *wTid
	} else {
		tid = r.resolvePublicTenantID(ctx, 0)
	}

	// Standardized system-generated package_code on create when omitted (immutable on edit when omitted)
	if code == "" && in.PackageID == 0 {
		prefix := "PKT-REG"
		switch tier {
		case "VIP":
			prefix = "PKT-VIP"
		case "ALL":
			prefix = "PKT-ALL"
		}
		var count int
		_ = r.pool.QueryRow(ctx, `
			SELECT COUNT(*) FROM public.t_event_package
			WHERE COALESCE(tenant_id, $1) = $1 AND event_category = $2
		`, tid, cat).Scan(&count)
		for seq := count + 1; seq < count+500; seq++ {
			cand := fmt.Sprintf("%s-%03d", prefix, seq)
			var exists bool
			_ = r.pool.QueryRow(ctx, `
				SELECT EXISTS(
					SELECT 1 FROM public.t_event_package
					WHERE COALESCE(tenant_id, $1) = $1 AND event_category = $2 AND UPPER(package_code) = $3
				)
			`, tid, cat, cand).Scan(&exists)
			if !exists {
				code = cand
				break
			}
		}
		if code == "" {
			code = fmt.Sprintf("%s-%s", prefix, randomBookingSuffix()[:4])
		}
	}

	var out domain.EventPackageItem
	if in.PackageID > 0 {
		err := r.pool.QueryRow(ctx, `
			UPDATE public.t_event_package
			SET event_category = $2,
			    package_code   = COALESCE(NULLIF($3, ''), package_code),
			    package_name   = $4,
			    description    = NULLIF($5, ''),
			    price_per_pax  = $6,
			    package_tier   = $7,
			    is_available   = $8,
			    is_active      = $9,
			    sort_order     = $10,
			    updated_by     = $11,
			    updated_at     = NOW()
			WHERE package_id = $1
			  AND ($12::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $12)
			RETURNING package_id, tenant_id, event_category, package_code, package_name,
			          COALESCE(description, ''), price_per_pax::float8, COALESCE(package_tier, 'REGULAR'), is_available, is_active, sort_order
		`, in.PackageID, cat, code, name, strings.TrimSpace(in.Description), roundCurrency(in.PricePerPax), tier, avail, active, sortOrd, truncateString(actor, 50), domain.EffectiveTenantFilter(ctx)).Scan(
			&out.PackageID, &out.TenantID, &out.EventCategory, &out.PackageCode, &out.PackageName,
			&out.Description, &out.PricePerPax, &out.PackageTier, &out.IsAvailable, &out.IsActive, &out.SortOrder,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, domain.ErrNotFound
			}
			return nil, fmt.Errorf("update event package: %w", err)
		}
		return &out, nil
	}

	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_event_package (
			tenant_id, event_category, package_code, package_name, description,
			price_per_pax, package_tier, is_available, is_active, sort_order, created_by, updated_by
		)
		VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, $7, $8, $9, $10, $11, $11)
		ON CONFLICT (tenant_id, event_category, package_code)
		DO UPDATE SET
			package_name  = EXCLUDED.package_name,
			description   = EXCLUDED.description,
			price_per_pax = EXCLUDED.price_per_pax,
			package_tier  = EXCLUDED.package_tier,
			is_available  = EXCLUDED.is_available,
			is_active     = EXCLUDED.is_active,
			sort_order    = EXCLUDED.sort_order,
			updated_by    = EXCLUDED.updated_by,
			updated_at    = NOW()
		RETURNING package_id, tenant_id, event_category, package_code, package_name,
		          COALESCE(description, ''), price_per_pax::float8, COALESCE(package_tier, 'REGULAR'), is_available, is_active, sort_order
	`, tid, cat, code, name, strings.TrimSpace(in.Description), roundCurrency(in.PricePerPax), tier, avail, active, sortOrd, truncateString(actor, 50)).Scan(
		&out.PackageID, &out.TenantID, &out.EventCategory, &out.PackageCode, &out.PackageName,
		&out.Description, &out.PricePerPax, &out.PackageTier, &out.IsAvailable, &out.IsActive, &out.SortOrder,
	)
	if err != nil {
		return nil, fmt.Errorf("upsert event package: %w", err)
	}
	return &out, nil
}
