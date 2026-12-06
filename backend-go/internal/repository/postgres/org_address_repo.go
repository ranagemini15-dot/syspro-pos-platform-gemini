package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func normalizeOrgOwnerLevel(raw string) (string, error) {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "TENANT", "ENTITY", "BRANCH", "OUTLET":
		return strings.ToUpper(strings.TrimSpace(raw)), nil
	default:
		return "", fmt.Errorf("%w: owner_level harus TENANT, ENTITY, BRANCH, atau OUTLET", domain.ErrInvalidInput)
	}
}

func normalizeOrgAddressType(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "HEAD_OFFICE", "OPERATIONAL", "BILLING", "SHIPPING", "TAX_DOMICILE", "EVENT_VENUE":
		return strings.ToUpper(strings.TrimSpace(raw))
	default:
		return "OPERATIONAL"
	}
}

// resolveOrgOwnerTenantID derives the canonical tenant_id for a given (owner_level, owner_id).
func (r *BackofficeRepository) resolveOrgOwnerTenantID(ctx context.Context, ownerLevel string, ownerID int64) (int64, error) {
	var tenantID int64
	var err error
	switch ownerLevel {
	case "TENANT":
		err = r.pool.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_tenant WHERE tenant_id = $1`, ownerID).Scan(&tenantID)
	case "ENTITY":
		err = r.pool.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_entity WHERE entity_id = $1`, ownerID).Scan(&tenantID)
	case "BRANCH":
		err = r.pool.QueryRow(ctx, `SELECT COALESCE(tenant_id, 0) FROM public.t_org_branch WHERE branch_id = $1`, ownerID).Scan(&tenantID)
	case "OUTLET":
		err = r.pool.QueryRow(ctx, `
			SELECT COALESCE(o.tenant_id, b.tenant_id, 0)
			FROM public.t_org_outlet o
			LEFT JOIN public.t_org_branch b ON b.branch_id = o.branch_id
			WHERE o.outlet_id = $1
		`, ownerID).Scan(&tenantID)
	default:
		return 0, domain.ErrInvalidInput
	}
	if err != nil {
		return 0, domain.ErrNotFound
	}
	if tenantID <= 0 {
		tenantID = 1
	}
	return tenantID, nil
}

// syncPrimaryOrgAddressUpsert keeps public.t_org_address primary row in sync when a unit's main address is edited.
func syncPrimaryOrgAddressUpsert(
	ctx context.Context,
	tx pgx.Tx,
	tenantID int64,
	ownerLevel string,
	ownerID int64,
	addrType, label, line1, city, prov, postal, phone, email, picName, mapsURL, actor string,
) {
	cleanLine1 := strings.TrimSpace(line1)
	if cleanLine1 == "" || ownerID <= 0 || tenantID <= 0 {
		return
	}
	var existingID int64
	_ = tx.QueryRow(ctx, `
		SELECT address_id
		FROM public.t_org_address
		WHERE owner_level = $1 AND owner_id = $2 AND is_primary = TRUE AND is_active = TRUE
		LIMIT 1
	`, ownerLevel, ownerID).Scan(&existingID)

	if existingID > 0 {
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_org_address
			SET address_line1 = $2,
			    city          = COALESCE(NULLIF($3, ''), city),
			    province      = COALESCE(NULLIF($4, ''), province),
			    postal_code   = COALESCE(NULLIF($5, ''), postal_code),
			    phone         = COALESCE(NULLIF($6, ''), phone),
			    email         = COALESCE(NULLIF($7, ''), email),
			    pic_name      = COALESCE(NULLIF($8, ''), pic_name),
			    maps_url      = COALESCE(NULLIF($9, ''), maps_url),
			    updated_by    = $10,
			    updated_at    = NOW()
			WHERE address_id = $1
		`, existingID, cleanLine1, strings.TrimSpace(city), strings.TrimSpace(prov),
			strings.TrimSpace(postal), strings.TrimSpace(phone), strings.TrimSpace(email),
			strings.TrimSpace(picName), strings.TrimSpace(mapsURL), truncateString(actor, 50))
		return
	}

	_, _ = tx.Exec(ctx, `
		INSERT INTO public.t_org_address (
			tenant_id, owner_level, owner_id, address_type, label, address_name,
			address_line1, city, province, postal_code, country,
			phone, email, pic_name, maps_url, is_primary, is_active, created_by, created_at
		)
		VALUES (
			$1, $2, $3, $4, $5, $5,
			$6, NULLIF($7, ''), NULLIF($8, ''), NULLIF($9, ''), 'Indonesia',
			NULLIF($10, ''), NULLIF($11, ''), NULLIF($12, ''), NULLIF($13, ''), TRUE, TRUE, $14, NOW()
		)
	`, tenantID, ownerLevel, ownerID, normalizeOrgAddressType(addrType), label,
		cleanLine1, strings.TrimSpace(city), strings.TrimSpace(prov), strings.TrimSpace(postal),
		strings.TrimSpace(phone), strings.TrimSpace(email), strings.TrimSpace(picName),
		strings.TrimSpace(mapsURL), truncateString(actor, 50))
}

// ListOrgAddresses lists company addresses with strict tenant isolation and optional owner filters.
func (r *BackofficeRepository) ListOrgAddresses(ctx context.Context, ownerLevel string, ownerID int64) ([]domain.OrgAddressItem, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	cleanLevel := strings.ToUpper(strings.TrimSpace(ownerLevel))

	rows, err := r.pool.Query(ctx, `
		SELECT
			address_id,
			COALESCE(tenant_id, 1),
			COALESCE(owner_level, ''),
			COALESCE(owner_id, 0),
			COALESCE(address_type, 'OPERATIONAL'),
			COALESCE(NULLIF(BTRIM(label), ''), COALESCE(address_name, 'Alamat Utama')),
			COALESCE(address_line1, ''),
			COALESCE(address_line2, ''),
			COALESCE(kelurahan, ''),
			COALESCE(kecamatan, ''),
			COALESCE(city, ''),
			COALESCE(province, ''),
			COALESCE(postal_code, ''),
			COALESCE(country, 'Indonesia'),
			COALESCE(phone, ''),
			COALESCE(email, ''),
			COALESCE(pic_name, ''),
			COALESCE(maps_url, ''),
			latitude::float8,
			longitude::float8,
			is_primary,
			is_active
		FROM public.t_org_address
		WHERE is_active = TRUE
		  AND owner_level IS NOT NULL
		  AND owner_id IS NOT NULL
		  AND ($1::bigint IS NULL OR tenant_id = $1)
		  AND ($2 = '' OR owner_level = $2)
		  AND ($3::bigint <= 0 OR owner_id = $3)
		ORDER BY is_primary DESC, address_type ASC, address_id ASC
	`, tenantFilter, cleanLevel, ownerID)
	if err != nil {
		return nil, fmt.Errorf("list t_org_address: %w", err)
	}
	defer rows.Close()

	items := make([]domain.OrgAddressItem, 0)
	for rows.Next() {
		var a domain.OrgAddressItem
		if err := rows.Scan(
			&a.AddressID, &a.TenantID, &a.OwnerLevel, &a.OwnerID, &a.AddressType,
			&a.Label, &a.AddressLine1, &a.AddressLine2, &a.Kelurahan, &a.Kecamatan,
			&a.City, &a.Province, &a.PostalCode, &a.Country,
			&a.Phone, &a.Email, &a.PICName, &a.MapsURL,
			&a.Latitude, &a.Longitude, &a.IsPrimary, &a.IsActive,
		); err != nil {
			return nil, fmt.Errorf("scan t_org_address: %w", err)
		}
		items = append(items, a)
	}
	return items, rows.Err()
}

// UpsertOrgAddress creates or updates a typed company address and keeps the parent unit's
// primary address columns synchronized when is_primary = true.
func (r *BackofficeRepository) UpsertOrgAddress(ctx context.Context, in domain.OrgAddressUpsertInput, actor string) (*domain.OrgAddressItem, error) {
	level, err := normalizeOrgOwnerLevel(in.OwnerLevel)
	if err != nil {
		return nil, err
	}
	line1 := strings.TrimSpace(in.AddressLine1)
	if line1 == "" {
		return nil, fmt.Errorf("%w: address_line1 wajib diisi", domain.ErrInvalidInput)
	}

	tenantID, err := r.resolveOrgOwnerTenantID(ctx, level, in.OwnerID)
	if err != nil {
		return nil, err
	}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && tenantID != *tf {
		return nil, domain.ErrForbidden
	}

	addrType := normalizeOrgAddressType(in.AddressType)
	label := strings.TrimSpace(in.Label)
	if label == "" {
		label = "Alamat Utama"
	}
	country := strings.TrimSpace(in.Country)
	if country == "" {
		country = "Indonesia"
	}
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}

	var savedID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.IsPrimary && isActive {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_org_address
				SET is_primary = FALSE, updated_by = $3, updated_at = NOW()
				WHERE owner_level = $1 AND owner_id = $2 AND is_primary = TRUE AND address_id <> $4
			`, level, in.OwnerID, truncateString(actor, 50), in.AddressID); err != nil {
				return err
			}
		}

		if in.AddressID > 0 {
			savedID = in.AddressID
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_org_address
				SET address_type  = $2,
				    label         = $3,
				    address_name  = $3,
				    address_line1 = $4,
				    address_line2 = NULLIF($5, ''),
				    kelurahan     = NULLIF($6, ''),
				    kecamatan     = NULLIF($7, ''),
				    city          = NULLIF($8, ''),
				    province      = NULLIF($9, ''),
				    postal_code   = NULLIF($10, ''),
				    country       = $11,
				    phone         = NULLIF($12, ''),
				    email         = NULLIF($13, ''),
				    pic_name      = NULLIF($14, ''),
				    maps_url      = NULLIF($15, ''),
				    latitude      = $16,
				    longitude     = $17,
				    is_primary    = $18,
				    is_active     = $19,
				    updated_by    = $20,
				    updated_at    = NOW()
				WHERE address_id = $1 AND tenant_id = $21
			`, savedID, addrType, label, line1, strings.TrimSpace(in.AddressLine2),
				strings.TrimSpace(in.Kelurahan), strings.TrimSpace(in.Kecamatan),
				strings.TrimSpace(in.City), strings.TrimSpace(in.Province), strings.TrimSpace(in.PostalCode),
				country, strings.TrimSpace(in.Phone), strings.TrimSpace(in.Email),
				strings.TrimSpace(in.PICName), strings.TrimSpace(in.MapsURL),
				in.Latitude, in.Longitude, in.IsPrimary, isActive, truncateString(actor, 50), tenantID)
			if err != nil {
				return fmt.Errorf("update t_org_address: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
		} else {
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_org_address (
					tenant_id, owner_level, owner_id, address_type, label, address_name,
					address_line1, address_line2, kelurahan, kecamatan,
					city, province, postal_code, country,
					phone, email, pic_name, maps_url, latitude, longitude,
					is_primary, is_active, created_by, created_at
				)
				VALUES (
					$1, $2, $3, $4, $5, $5,
					$6, NULLIF($7, ''), NULLIF($8, ''), NULLIF($9, ''),
					NULLIF($10, ''), NULLIF($11, ''), NULLIF($12, ''), $13,
					NULLIF($14, ''), NULLIF($15, ''), NULLIF($16, ''), NULLIF($17, ''), $18, $19,
					$20, $21, $22, NOW()
				)
				RETURNING address_id
			`, tenantID, level, in.OwnerID, addrType, label,
				line1, strings.TrimSpace(in.AddressLine2), strings.TrimSpace(in.Kelurahan), strings.TrimSpace(in.Kecamatan),
				strings.TrimSpace(in.City), strings.TrimSpace(in.Province), strings.TrimSpace(in.PostalCode), country,
				strings.TrimSpace(in.Phone), strings.TrimSpace(in.Email), strings.TrimSpace(in.PICName),
				strings.TrimSpace(in.MapsURL), in.Latitude, in.Longitude,
				in.IsPrimary, isActive, truncateString(actor, 50)).Scan(&savedID); err != nil {
				return fmt.Errorf("insert t_org_address: %w", err)
			}
		}

		// Mirror primary address back to the owner org table for fast letterhead & POS reads
		if in.IsPrimary && isActive {
			fullLine := line1
			if l2 := strings.TrimSpace(in.AddressLine2); l2 != "" {
				fullLine = fullLine + ", " + l2
			}
			switch level {
			case "TENANT":
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_org_tenant
					SET alamat = $2, kota = COALESCE(NULLIF($3, ''), kota), provinsi = COALESCE(NULLIF($4, ''), provinsi),
					    kode_pos = COALESCE(NULLIF($5, ''), kode_pos), phone = COALESCE(NULLIF($6, ''), phone),
					    email = COALESCE(NULLIF($7, ''), email), updated_by = $8, updated_at = NOW()
					WHERE tenant_id = $1
				`, in.OwnerID, fullLine, strings.TrimSpace(in.City), strings.TrimSpace(in.Province),
					strings.TrimSpace(in.PostalCode), strings.TrimSpace(in.Phone), strings.TrimSpace(in.Email), truncateString(actor, 50))
			case "ENTITY":
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_org_entity
					SET alamat = $2, kota = COALESCE(NULLIF($3, ''), kota), provinsi = COALESCE(NULLIF($4, ''), provinsi),
					    kode_pos = COALESCE(NULLIF($5, ''), kode_pos), phone = COALESCE(NULLIF($6, ''), phone),
					    email = COALESCE(NULLIF($7, ''), email), updated_by = $8, updated_at = NOW()
					WHERE entity_id = $1
				`, in.OwnerID, fullLine, strings.TrimSpace(in.City), strings.TrimSpace(in.Province),
					strings.TrimSpace(in.PostalCode), strings.TrimSpace(in.Phone), strings.TrimSpace(in.Email), truncateString(actor, 50))
			case "BRANCH":
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_org_branch
					SET alamat = $2, kota = COALESCE(NULLIF($3, ''), kota), provinsi = COALESCE(NULLIF($4, ''), provinsi),
					    kode_pos = COALESCE(NULLIF($5, ''), kode_pos), phone = COALESCE(NULLIF($6, ''), phone),
					    email = COALESCE(NULLIF($7, ''), email), updated_by = $8, updated_at = NOW()
					WHERE branch_id = $1
				`, in.OwnerID, fullLine, strings.TrimSpace(in.City), strings.TrimSpace(in.Province),
					strings.TrimSpace(in.PostalCode), strings.TrimSpace(in.Phone), strings.TrimSpace(in.Email), truncateString(actor, 50))
			case "OUTLET":
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_org_outlet
					SET alamat = $2, kota = COALESCE(NULLIF($3, ''), kota), provinsi = COALESCE(NULLIF($4, ''), provinsi),
					    kode_pos = COALESCE(NULLIF($5, ''), kode_pos), phone = COALESCE(NULLIF($6, ''), phone),
					    email = COALESCE(NULLIF($7, ''), email), maps_url = COALESCE(NULLIF($8, ''), maps_url), updated_at = NOW()
					WHERE outlet_id = $1
				`, in.OwnerID, fullLine, strings.TrimSpace(in.City), strings.TrimSpace(in.Province),
					strings.TrimSpace(in.PostalCode), strings.TrimSpace(in.Phone), strings.TrimSpace(in.Email), strings.TrimSpace(in.MapsURL))
			}
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	items, err := r.ListOrgAddresses(ctx, level, in.OwnerID)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].AddressID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

// DeleteOrgAddress soft-deactivates a company address row (with tenant isolation).
func (r *BackofficeRepository) DeleteOrgAddress(ctx context.Context, addressID int64, actor string) error {
	if addressID <= 0 {
		return fmt.Errorf("%w: address_id tidak valid", domain.ErrInvalidInput)
	}
	tf := domain.EffectiveTenantFilter(ctx)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_org_address
		SET is_active = FALSE, is_primary = FALSE, updated_by = $2, updated_at = NOW()
		WHERE address_id = $1
		  AND ($3::bigint IS NULL OR tenant_id = $3)
	`, addressID, truncateString(actor, 50), tf)
	if err != nil {
		return fmt.Errorf("delete t_org_address: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// UpdateBranchLogoURL persists a newly uploaded Branch logo path to public.t_org_branch.
func (r *BackofficeRepository) UpdateBranchLogoURL(ctx context.Context, branchID int64, logoURL, actor string) (string, error) {
	if branchID <= 0 {
		return "", fmt.Errorf("%w: branch_id tidak valid", domain.ErrInvalidInput)
	}
	var existingTenant int64
	if err := r.pool.QueryRow(ctx, `SELECT COALESCE(tenant_id, 0) FROM public.t_org_branch WHERE branch_id = $1`, branchID).Scan(&existingTenant); err != nil {
		return "", fmt.Errorf("%w: cabang tidak ditemukan", domain.ErrNotFound)
	}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && existingTenant > 0 && existingTenant != *tf {
		return "", domain.ErrForbidden
	}
	cleanURL := strings.TrimSpace(logoURL)
	if _, err := r.pool.Exec(ctx, `
		UPDATE public.t_org_branch
		SET logo_url = NULLIF($2, ''), updated_by = $3, updated_at = NOW()
		WHERE branch_id = $1
	`, branchID, cleanURL, truncateString(actor, 50)); err != nil {
		return "", fmt.Errorf("update branch logo: %w", err)
	}
	return cleanURL, nil
}
