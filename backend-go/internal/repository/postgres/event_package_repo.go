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
			COALESCE(sort_order, 1),
			COALESCE(kode_paket, ''),
			COALESCE(NULLIF(BTRIM(default_kode_cabang), ''), 'PMR-007'),
			default_warehouse_id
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
			&p.KodePaket, &p.DefaultKodeCabang, &p.DefaultWarehouseID,
		); err != nil {
			return nil, err
		}
		items = append(items, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Enrich each package with SKU items & available pax capacity from t_stok_lokasi
	for i := range items {
		skus, capPtr := r.loadEventPackageItemsWithStock(ctx, items[i].PackageID, items[i].KodePaket, items[i].DefaultKodeCabang)
		items[i].Items = skus
		items[i].AvailablePaxCapacity = capPtr
	}
	return items, nil
}

func (r *BackofficeRepository) loadEventPackageItemsWithStock(ctx context.Context, pkgID int64, kodePaket, kodeCabang string) ([]domain.EventPackageSKUItem, *int) {
	if strings.TrimSpace(kodeCabang) == "" {
		kodeCabang = "PMR-007"
	}
	rows, err := r.pool.Query(ctx, `
		SELECT
			i.item_id,
			BTRIM(i.kode_produk),
			COALESCE(pr.nama_produk, i.kode_produk),
			COALESCE(i.qty_per_pax, 1)::float8,
			COALESCE(sl.qty_fisik, 0),
			COALESCE(sl.qty_booked, 0),
			GREATEST(0, COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0))
		FROM public.t_event_package_item i
		LEFT JOIN public.t_produk pr ON pr.kode_produk = BTRIM(i.kode_produk)
		LEFT JOIN public.t_stok_lokasi sl ON sl.kode_produk = BTRIM(i.kode_produk) AND LOWER(sl.kode_cabang) = LOWER($2)
		WHERE i.package_id = $1
		ORDER BY i.item_id ASC
	`, pkgID, kodeCabang)
	out := make([]domain.EventPackageSKUItem, 0)
	if err == nil {
		for rows.Next() {
			var it domain.EventPackageSKUItem
			if rows.Scan(&it.ItemID, &it.KodeProduk, &it.NamaProduk, &it.QtyPerPax, &it.QtyFisik, &it.QtyBooked, &it.QtyAvailable) == nil {
				out = append(out, it)
			}
		}
		rows.Close()
	}

	if len(out) == 0 && strings.TrimSpace(kodePaket) != "" {
		pRows, pErr := r.pool.Query(ctx, `
			SELECT
				0::bigint,
				BTRIM(d.kode_produk),
				COALESCE(pr.nama_produk, d.kode_produk),
				COALESCE(d.jumlah, 1)::float8,
				COALESCE(sl.qty_fisik, 0),
				COALESCE(sl.qty_booked, 0),
				GREATEST(0, COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0))
			FROM public.t_paket_detail d
			LEFT JOIN public.t_produk pr ON pr.kode_produk = BTRIM(d.kode_produk)
			LEFT JOIN public.t_stok_lokasi sl ON sl.kode_produk = BTRIM(d.kode_produk) AND LOWER(sl.kode_cabang) = LOWER($2)
			WHERE UPPER(BTRIM(d.kode_paket)) = UPPER(BTRIM($1))
			ORDER BY COALESCE(d.seq, 0) ASC
		`, kodePaket, kodeCabang)
		if pErr == nil {
			for pRows.Next() {
				var it domain.EventPackageSKUItem
				if pRows.Scan(&it.ItemID, &it.KodeProduk, &it.NamaProduk, &it.QtyPerPax, &it.QtyFisik, &it.QtyBooked, &it.QtyAvailable) == nil {
					out = append(out, it)
				}
			}
			pRows.Close()
		}
	}

	if len(out) == 0 {
		return nil, nil
	}
	minPax := -1
	for _, it := range out {
		if it.QtyPerPax <= 0 {
			continue
		}
		pax := int(float64(it.QtyAvailable) / it.QtyPerPax)
		if minPax < 0 || pax < minPax {
			minPax = pax
		}
	}
	if minPax < 0 {
		return out, nil
	}
	return out, &minPax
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

	defCabang := strings.TrimSpace(in.DefaultKodeCabang)
	if defCabang == "" {
		defCabang = "PMR-007"
	}
	kodePaket := strings.TrimSpace(in.KodePaket)

	var out domain.EventPackageItem
	if in.PackageID > 0 {
		err := r.pool.QueryRow(ctx, `
			UPDATE public.t_event_package
			SET event_category       = $2,
			    package_code         = COALESCE(NULLIF($3, ''), package_code),
			    package_name         = $4,
			    description          = NULLIF($5, ''),
			    price_per_pax        = $6,
			    package_tier         = $7,
			    is_available         = $8,
			    is_active            = $9,
			    sort_order           = $10,
			    kode_paket           = NULLIF($11, ''),
			    default_kode_cabang  = NULLIF($12, ''),
			    default_warehouse_id = $13,
			    updated_by           = $14,
			    updated_at           = NOW()
			WHERE package_id = $1
			  AND ($15::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $15)
			RETURNING package_id, tenant_id, event_category, package_code, package_name,
			          COALESCE(description, ''), price_per_pax::float8, COALESCE(package_tier, 'REGULAR'),
			          is_available, is_active, sort_order,
			          COALESCE(kode_paket, ''), COALESCE(NULLIF(BTRIM(default_kode_cabang), ''), 'PMR-007'), default_warehouse_id
		`, in.PackageID, cat, code, name, strings.TrimSpace(in.Description), roundCurrency(in.PricePerPax), tier, avail, active, sortOrd,
			kodePaket, defCabang, in.DefaultWarehouseID, truncateString(actor, 50), domain.EffectiveTenantFilter(ctx)).Scan(
			&out.PackageID, &out.TenantID, &out.EventCategory, &out.PackageCode, &out.PackageName,
			&out.Description, &out.PricePerPax, &out.PackageTier, &out.IsAvailable, &out.IsActive, &out.SortOrder,
			&out.KodePaket, &out.DefaultKodeCabang, &out.DefaultWarehouseID,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, domain.ErrNotFound
			}
			return nil, fmt.Errorf("update event package: %w", err)
		}
		if in.Items != nil {
			if err := r.syncEventPackageItems(ctx, tid, out.PackageID, in.Items, actor); err != nil {
				return nil, err
			}
		}
		out.Items, out.AvailablePaxCapacity = r.loadEventPackageItemsWithStock(ctx, out.PackageID, out.KodePaket, out.DefaultKodeCabang)
		return &out, nil
	}

	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_event_package (
			tenant_id, event_category, package_code, package_name, description,
			price_per_pax, package_tier, is_available, is_active, sort_order,
			kode_paket, default_kode_cabang, default_warehouse_id, created_by, updated_by
		)
		VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, $7, $8, $9, $10, NULLIF($11, ''), NULLIF($12, ''), $13, $14, $14)
		ON CONFLICT (tenant_id, event_category, package_code)
		DO UPDATE SET
			package_name         = EXCLUDED.package_name,
			description          = EXCLUDED.description,
			price_per_pax        = EXCLUDED.price_per_pax,
			package_tier         = EXCLUDED.package_tier,
			is_available         = EXCLUDED.is_available,
			is_active            = EXCLUDED.is_active,
			sort_order           = EXCLUDED.sort_order,
			kode_paket           = EXCLUDED.kode_paket,
			default_kode_cabang  = EXCLUDED.default_kode_cabang,
			default_warehouse_id = EXCLUDED.default_warehouse_id,
			updated_by           = EXCLUDED.updated_by,
			updated_at           = NOW()
		RETURNING package_id, tenant_id, event_category, package_code, package_name,
		          COALESCE(description, ''), price_per_pax::float8, COALESCE(package_tier, 'REGULAR'),
		          is_available, is_active, sort_order,
		          COALESCE(kode_paket, ''), COALESCE(NULLIF(BTRIM(default_kode_cabang), ''), 'PMR-007'), default_warehouse_id
	`, tid, cat, code, name, strings.TrimSpace(in.Description), roundCurrency(in.PricePerPax), tier, avail, active, sortOrd,
		kodePaket, defCabang, in.DefaultWarehouseID, truncateString(actor, 50)).Scan(
		&out.PackageID, &out.TenantID, &out.EventCategory, &out.PackageCode, &out.PackageName,
		&out.Description, &out.PricePerPax, &out.PackageTier, &out.IsAvailable, &out.IsActive, &out.SortOrder,
		&out.KodePaket, &out.DefaultKodeCabang, &out.DefaultWarehouseID,
	)
	if err != nil {
		return nil, fmt.Errorf("upsert event package: %w", err)
	}
	if in.Items != nil {
		if err := r.syncEventPackageItems(ctx, tid, out.PackageID, in.Items, actor); err != nil {
			return nil, err
		}
	}
	out.Items, out.AvailablePaxCapacity = r.loadEventPackageItemsWithStock(ctx, out.PackageID, out.KodePaket, out.DefaultKodeCabang)
	return &out, nil
}

func (r *BackofficeRepository) syncEventPackageItems(ctx context.Context, tenantID, packageID int64, items []domain.EventPackageSKUItem, actor string) error {
	if _, err := r.pool.Exec(ctx, `DELETE FROM public.t_event_package_item WHERE package_id = $1`, packageID); err != nil {
		return fmt.Errorf("clear event package items: %w", err)
	}
	for _, it := range items {
		kp := strings.TrimSpace(it.KodeProduk)
		if kp == "" || it.QtyPerPax <= 0 {
			continue
		}
		if _, err := r.pool.Exec(ctx, `
			INSERT INTO public.t_event_package_item (tenant_id, package_id, kode_produk, qty_per_pax, created_by, updated_at)
			VALUES ($1, $2, $3, $4, $5, NOW())
			ON CONFLICT (package_id, kode_produk) DO UPDATE SET
				qty_per_pax = EXCLUDED.qty_per_pax,
				updated_at  = NOW()
		`, tenantID, packageID, kp, it.QtyPerPax, truncateString(actor, 60)); err != nil {
			return fmt.Errorf("insert event package item (%s): %w", kp, err)
		}
	}
	return nil
}
