package postgres

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func (r *BackofficeRepository) GetOrgHierarchy(ctx context.Context) (*domain.OrgHierarchyResult, error) {
	res := &domain.OrgHierarchyResult{
		Tenants:   []domain.OrgTenantOption{},
		Entities:  []domain.OrgEntityOption{},
		Branches:  []domain.OrgBranchOption{},
		Outlets:   []domain.OrgOutletOption{},
		Addresses: []domain.OrgAddressItem{},
	}

	tenantFilter := domain.EffectiveTenantFilter(ctx)

	queryRows := func(baseSQL string, tenantCol string, orderSQL string) (pgx.Rows, error) {
		if tenantFilter != nil {
			return r.pool.Query(ctx, baseSQL+" WHERE "+tenantCol+" = $1 "+orderSQL, *tenantFilter)
		}
		return r.pool.Query(ctx, baseSQL+" "+orderSQL)
	}

	if rows, err := queryRows(`
		SELECT
			tenant_id,
			COALESCE(tenant_code, ''),
			COALESCE(tenant_name, ''),
			COALESCE(tenant_type, ''),
			COALESCE(legal_name, ''),
			COALESCE(brand_name, ''),
			COALESCE(alamat, ''),
			COALESCE(kota, ''),
			COALESCE(provinsi, ''),
			COALESCE(kode_pos, ''),
			COALESCE(phone, ''),
			COALESCE(email, ''),
			COALESCE(website, ''),
			COALESCE(npwp, ''),
			COALESCE(NULLIF(BTRIM(default_timezone), ''), 'Asia/Jakarta'),
			COALESCE(base_currency_code, 'IDR'),
			`+sqlBoolExpr("is_active")+`,
			COALESCE(NULLIF(BTRIM(logo_url), ''), '/syaamil-group-logo.svg'),
			COALESCE(app_title, ''),
			COALESCE(app_subtitle, ''),
			COALESCE(NULLIF(BTRIM(default_theme_mode), ''), 'dark'),
			COALESCE(NULLIF(BTRIM(default_theme_preset), ''), 'syaamil'),
			COALESCE(primary_color, '')
		FROM public.t_org_tenant
	`, "tenant_id", "ORDER BY "+sqlBoolExpr("is_active")+" DESC, tenant_name ASC"); err == nil {
		defer rows.Close()
		for rows.Next() {
			var t domain.OrgTenantOption
			if rows.Scan(
				&t.TenantID, &t.TenantCode, &t.TenantName,
				&t.TenantType, &t.LegalName, &t.BrandName,
				&t.Alamat, &t.Kota, &t.Provinsi, &t.KodePos,
				&t.Phone, &t.Email, &t.Website, &t.NPWP, &t.DefaultTimezone,
				&t.BaseCurrencyCode, &t.IsActive, &t.LogoURL,
				&t.AppTitle, &t.AppSubtitle,
				&t.DefaultThemeMode, &t.DefaultThemePreset, &t.PrimaryColor,
			) == nil {
				res.Tenants = append(res.Tenants, t)
			}
		}
	}

	if rows, err := queryRows(`
		SELECT
			entity_id,
			tenant_id,
			COALESCE(entity_code, ''),
			COALESCE(entity_name, ''),
			COALESCE(legal_name, ''),
			COALESCE(npwp, ''),
			COALESCE(nib, ''),
			COALESCE(is_pkp, false),
			COALESCE(alamat, ''),
			COALESCE(kota, ''),
			COALESCE(provinsi, ''),
			COALESCE(kode_pos, ''),
			COALESCE(phone, ''),
			COALESCE(email, ''),
			COALESCE(website, ''),
			COALESCE(pic_name, ''),
			COALESCE(bank_name, ''),
			COALESCE(bank_account_no, ''),
			COALESCE(bank_account_holder, ''),
			COALESCE(logo_url, ''),
			COALESCE(base_currency_code, 'IDR'),
			`+sqlBoolExpr("is_active")+`
		FROM public.t_org_entity
	`, "tenant_id", "ORDER BY "+sqlBoolExpr("is_active")+" DESC, entity_name ASC"); err == nil {
		defer rows.Close()
		for rows.Next() {
			var e domain.OrgEntityOption
			if rows.Scan(
				&e.EntityID, &e.TenantID, &e.EntityCode, &e.EntityName,
				&e.LegalName, &e.NPWP, &e.NIB, &e.IsPKP,
				&e.Alamat, &e.Kota, &e.Provinsi, &e.KodePos,
				&e.Phone, &e.Email, &e.Website, &e.PICName,
				&e.BankName, &e.BankAccountNo, &e.BankAccountHolder,
				&e.LogoURL, &e.BaseCurrencyCode, &e.IsActive,
			) == nil {
				res.Entities = append(res.Entities, e)
			}
		}
	}

	if rows, err := queryRows(`
		SELECT
			branch_id,
			COALESCE(tenant_id, 0),
			entity_id,
			COALESCE(branch_code, ''),
			COALESCE(branch_name, ''),
			COALESCE(branch_type, ''),
			COALESCE(cost_center_code, ''),
			COALESCE(alamat, ''),
			COALESCE(kota, ''),
			COALESCE(provinsi, ''),
			COALESCE(kode_pos, ''),
			COALESCE(phone, ''),
			COALESCE(email, ''),
			COALESCE(logo_url, ''),
			COALESCE(manager_name, ''),
			COALESCE(manager_phone, ''),
			COALESCE(NULLIF(BTRIM(timezone), ''), 'Asia/Jakarta'),
			`+sqlBoolExpr("is_active")+`
		FROM public.t_org_branch
	`, "tenant_id", "ORDER BY "+sqlBoolExpr("is_active")+" DESC, branch_name ASC"); err == nil {
		defer rows.Close()
		for rows.Next() {
			var b domain.OrgBranchOption
			if rows.Scan(
				&b.BranchID, &b.TenantID, &b.EntityID, &b.BranchCode, &b.BranchName,
				&b.BranchType, &b.CostCenterCode,
				&b.Alamat, &b.Kota, &b.Provinsi, &b.KodePos,
				&b.Phone, &b.Email, &b.LogoURL, &b.ManagerName, &b.ManagerPhone, &b.Timezone,
				&b.IsActive,
			) == nil {
				res.Branches = append(res.Branches, b)
			}
		}
	}

	if rows, err := queryRows(`
		SELECT
			o.outlet_id,
			COALESCE(o.tenant_id, 0),
			COALESCE(o.entity_id, 0),
			COALESCE(o.branch_id, 0),
			o.default_warehouse_id,
			COALESCE(wh.warehouse_code, ''),
			COALESCE(o.outlet_code, ''),
			COALESCE(o.outlet_name, ''),
			COALESCE(NULLIF(BTRIM(o.outlet_type), ''), 'STORE'),
			COALESCE(o.alamat, ''),
			COALESCE(o.kota, ''),
			COALESCE(o.provinsi, ''),
			COALESCE(o.kode_pos, ''),
			COALESCE(o.phone, ''),
			COALESCE(o.email, ''),
			COALESCE(o.manager_name, ''),
			COALESCE(o.manager_phone, ''),
			COALESCE(o.operating_hours, ''),
			COALESCE(o.maps_url, ''),
			COALESCE(o.logo_url, ''),
			`+sqlBoolExpr("o.is_active")+`,
			`+sqlBoolExpr("o.is_pkp")+`,
			COALESCE(o.tax_rate, 0)::float8,
			COALESCE(o.service_charge_rate, 0)::float8,
			COALESCE(NULLIF(BTRIM(o.rounding_mode), ''), 'NONE'),
			COALESCE(NULLIF(o.rounding_value, 0), 100),
			COALESCE(o.is_tax_included, true),
			COALESCE(o.is_current_event, false),
			COALESCE(o.receipt_header, ''),
			COALESCE(o.receipt_header_2, ''),
			COALESCE(o.receipt_footer, ''),
			COALESCE(o.receipt_footer_2, ''),
			`+sqlBoolExpr("o.use_sesi_kasir")+`
		FROM public.t_org_outlet o
		LEFT JOIN public.t_inv_warehouse wh ON wh.warehouse_id = o.default_warehouse_id
	`, "o.tenant_id", "ORDER BY COALESCE(o.is_current_event, false) DESC, "+sqlBoolExpr("o.is_active")+" DESC, o.outlet_name ASC"); err == nil {
		defer rows.Close()
		for rows.Next() {
			var o domain.OrgOutletOption
			if rows.Scan(
				&o.OutletID, &o.TenantID, &o.EntityID, &o.BranchID,
				&o.DefaultWarehouseID, &o.DefaultWarehouseCode,
				&o.OutletCode, &o.OutletName, &o.OutletType,
				&o.Alamat, &o.Kota, &o.Provinsi, &o.KodePos,
				&o.Phone, &o.Email, &o.ManagerName, &o.ManagerPhone, &o.OperatingHours, &o.MapsURL,
				&o.LogoURL, &o.IsActive, &o.IsPKP,
				&o.TaxRate, &o.ServiceChargeRate,
				&o.RoundingMode, &o.RoundingValue, &o.IsTaxIncluded, &o.IsCurrentEvent,
				&o.ReceiptHeader, &o.ReceiptHeader2, &o.ReceiptFooter, &o.ReceiptFooter2,
				&o.UseSesiKasir,
			) == nil {
				res.Outlets = append(res.Outlets, o)
			}
		}
	}

	if addrs, err := r.ListOrgAddresses(ctx, "", 0); err == nil {
		res.Addresses = addrs
	}

	return res, nil
}

func (r *BackofficeRepository) ListUserScopes(ctx context.Context, userID int64) ([]domain.UserScopeDetail, error) {
	query := fmt.Sprintf(`
		SELECT
			s.scope_id,
			%s,
			s.tenant_id,
			COALESCE(t.tenant_name, '-'),
			s.entity_id,
			COALESCE(e.entity_name, 'Semua PT (Holding)'),
			s.branch_id,
			COALESCE(b.branch_name, 'Semua Cabang'),
			s.outlet_id,
			COALESCE(o.outlet_name, 'Semua Outlet'),
			s.role_id,
			COALESCE(rl.role_name, '-')
		FROM public.t_user_scope s
		LEFT JOIN public.t_org_tenant t ON s.tenant_id = t.tenant_id
		LEFT JOIN public.t_org_entity e ON s.entity_id = e.entity_id
		LEFT JOIN public.t_org_branch b ON s.branch_id = b.branch_id
		LEFT JOIN public.t_org_outlet o ON s.outlet_id = o.outlet_id
		LEFT JOIN public.t_user_role rl ON s.role_id = rl.role_id
		WHERE BTRIM(s.user_id::text) = $1
		ORDER BY t.tenant_name ASC NULLS FIRST, e.entity_name ASC NULLS FIRST, b.branch_name ASC NULLS FIRST, s.scope_id ASC
	`, sqlInt64Expr("s.user_id"))

	rows, err := r.pool.Query(ctx, query, strconv.FormatInt(userID, 10))
	if err != nil {
		return nil, fmt.Errorf("list user scopes: %w", err)
	}
	defer rows.Close()

	items := make([]domain.UserScopeDetail, 0)
	for rows.Next() {
		var item domain.UserScopeDetail
		if err := rows.Scan(
			&item.ScopeID, &item.UserID,
			&item.TenantID, &item.TenantName,
			&item.EntityID, &item.EntityName,
			&item.BranchID, &item.BranchName,
			&item.OutletID, &item.OutletName,
			&item.RoleID, &item.RoleName,
		); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func isSixDigitPin(pin string) bool {
	if len(pin) != 6 {
		return false
	}
	for i := 0; i < len(pin); i++ {
		if pin[i] < '0' || pin[i] > '9' {
			return false
		}
	}
	return true
}

func (r *BackofficeRepository) ListUsers(ctx context.Context) ([]domain.BackofficeUserRow, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	whereClause := "WHERE u.deleted_at IS NULL"
	var args []any
	if tenantFilter != nil {
		// Multi-tenant isolation (GEMINI.md §2 & §3): non-Developer Admins only see users inside their tenant
		// and never manage Developer (role_id = 99) accounts.
		whereClause += ` AND COALESCE(u.role_id, 0) <> 99 AND (
			u.tenant_id = $1
			OR EXISTS (
				SELECT 1 FROM public.t_user_scope sx
				WHERE BTRIM(sx.user_id::text) = BTRIM(u.user_id::text) AND sx.tenant_id = $1
			)
			OR (u.tenant_id IS NULL AND NOT EXISTS (
				SELECT 1 FROM public.t_user_scope sx2
				WHERE BTRIM(sx2.user_id::text) = BTRIM(u.user_id::text)
			))
		)`
		args = append(args, *tenantFilter)
	}

	query := fmt.Sprintf(`
		WITH scope_agg AS (
			SELECT
				BTRIM(s.user_id::text) AS uid_key,
				COUNT(*)::int AS scope_count,
				STRING_AGG(
					DISTINCT COALESCE(o.outlet_name, b.branch_name, e.entity_name, t.tenant_name, 'Global'),
					', '
				) AS scope_summary
			FROM public.t_user_scope s
			LEFT JOIN public.t_org_tenant t ON s.tenant_id = t.tenant_id
			LEFT JOIN public.t_org_entity e ON s.entity_id = e.entity_id
			LEFT JOIN public.t_org_branch b ON s.branch_id = b.branch_id
			LEFT JOIN public.t_org_outlet o ON s.outlet_id = o.outlet_id
			GROUP BY BTRIM(s.user_id::text)
		)
		SELECT
			%s,
			u.user_name,
			COALESCE(NULLIF(u.full_name, ''), u.name),
			u.email,
			u.phone,
			%s,
			COALESCE(NULLIF(BTRIM(u.user_type), ''), 'EMPLOYEE'),
			u.employee_nik,
			u.event_id,
			ev.kode_event,
			ev.nama_event,
			CASE WHEN ev.event_start_date IS NOT NULL THEN TO_CHAR(ev.event_start_date, 'YYYY-MM-DD') ELSE NULL END,
			CASE WHEN ev.event_end_date IS NOT NULL THEN TO_CHAR(ev.event_end_date, 'YYYY-MM-DD') ELSE NULL END,
			COALESCE(
				ev.event_id IS NOT NULL
				AND COALESCE(ev.is_active, TRUE) = TRUE
				AND ev.event_closed_at IS NULL
				AND LOWER(BTRIM(COALESCE(ev.event_status, ''))) NOT IN ('batal','dibatalkan','cancelled','canceled','selesai','closed','nonaktif')
				AND ev.event_end_date >= (NOW() AT TIME ZONE 'Asia/Jakarta')::date,
				FALSE
			),
			CASE WHEN u.valid_until IS NOT NULL THEN TO_CHAR(u.valid_until AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') ELSE NULL END,
			u.supervisor_nik,
			u.external_note,
			(
				COALESCE(u.role_id, 0) <> 99
				AND COALESCE(NULLIF(BTRIM(u.user_type), ''), 'EMPLOYEE') <> 'SYSTEM'
				AND (
					(u.valid_until IS NOT NULL AND u.valid_until < NOW())
					OR (
						UPPER(COALESCE(u.user_type, '')) = 'OUTSOURCE'
						AND u.event_id IS NOT NULL
						AND (
							ev.event_id IS NULL
							OR COALESCE(ev.is_active, TRUE) = FALSE
							OR ev.event_closed_at IS NOT NULL
							OR LOWER(BTRIM(COALESCE(ev.event_status, ''))) IN ('batal','dibatalkan','cancelled','canceled','selesai','closed','nonaktif')
							OR ev.event_end_date < (NOW() AT TIME ZONE 'Asia/Jakarta')::date
						)
					)
				)
			),
			u.role_id,
			COALESCE(r.role_name, '-'),
			u.user_scope_level,
			(u.pin_code IS NOT NULL AND BTRIM(u.pin_code) <> ''),
			COALESCE(sa.scope_count, 0),
			COALESCE(sa.scope_summary, ''),
			u.branch_id,
			u.outlet_id,
			COALESCE(u.is_login, false),
			CASE WHEN u.last_login IS NOT NULL THEN TO_CHAR(u.last_login AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') ELSE NULL END,
			u.last_login_terminal
		FROM public.t_user u
		LEFT JOIN public.t_user_role r ON r.role_id = u.role_id
		LEFT JOIN public.t_event ev ON ev.event_id = u.event_id
		LEFT JOIN scope_agg sa ON sa.uid_key = BTRIM(u.user_id::text)
		%s
		ORDER BY u.user_name ASC
	`, sqlInt64Expr("u.user_id"), sqlBoolExpr("u.active"), whereClause)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.BackofficeUserRow, 0)
	for rows.Next() {
		var u domain.BackofficeUserRow
		if err := rows.Scan(
			&u.UserID, &u.UserName, &u.FullName, &u.Email, &u.Phone,
			&u.Active, &u.UserType, &u.EmployeeNIK,
			&u.EventID, &u.EventCode, &u.EventName, &u.EventStartDate, &u.EventEndDate, &u.EventIsActive,
			&u.ValidUntil, &u.SupervisorNIK, &u.ExternalNote, &u.IsExpired,
			&u.RoleID, &u.RoleName, &u.UserScopeLevel,
			&u.HasPin, &u.ScopeCount, &u.ScopeSummary,
			&u.BranchID, &u.OutletID, &u.IsLogin, &u.LastLogin, &u.LastLoginTerminal,
		); err != nil {
			return nil, err
		}
		items = append(items, u)
	}
	return items, rows.Err()
}

func parseUserValidUntil(raw string) (*time.Time, error) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return nil, nil
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return &t, nil
	}
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	if d, err := time.ParseInLocation("2006-01-02", s, loc); err == nil {
		endOfDay := time.Date(d.Year(), d.Month(), d.Day(), 23, 59, 59, 0, loc)
		return &endOfDay, nil
	}
	return nil, fmt.Errorf("%w: format tanggal valid_until harus YYYY-MM-DD", domain.ErrInvalidInput)
}

// UpsertUser ports frmMasterUser.vb bt_Save_Data atomically (t_user + t_user_scope + derived user_scope_level).
func (r *BackofficeRepository) UpsertUser(ctx context.Context, in domain.BackofficeUserUpsertInput, actor string) (*domain.BackofficeUserRow, error) {
	uname := clampUTF8(strings.TrimSpace(in.UserName), 30)
	fullName := clampUTF8(strings.TrimSpace(in.FullName), 50)
	shortName := clampUTF8(fullName, 45)
	email := clampUTF8(strings.TrimSpace(in.Email), 50)
	phone := clampUTF8(strings.TrimSpace(in.Phone), 15)
	if uname == "" || fullName == "" {
		return nil, fmt.Errorf("%w: username dan nama lengkap wajib diisi", domain.ErrInvalidInput)
	}
	if in.UserID == 0 && strings.ContainsAny(uname, " \t\r\n") {
		return nil, fmt.Errorf("%w: username tidak boleh mengandung spasi", domain.ErrInvalidInput)
	}

	pin := strings.TrimSpace(in.PinCode)
	if !in.ClearPin && pin != "" && !isSixDigitPin(pin) {
		return nil, fmt.Errorf("%w: PIN harus tepat 6 digit angka (0-9)", domain.ErrInvalidInput)
	}

	var hashStr string
	if pw := strings.TrimSpace(in.Password); pw != "" {
		if len(pw) < 4 {
			return nil, fmt.Errorf("%w: password minimal 4 karakter", domain.ErrInvalidInput)
		}
		b, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
		if err != nil {
			return nil, err
		}
		hashStr = string(b)
	}

	activeFlag := "0"
	if in.Active {
		activeFlag = "1"
	}

	userType, okType := domain.NormalizeUserType(in.UserType)
	if !okType {
		return nil, fmt.Errorf("%w: user_type harus EMPLOYEE, OUTSOURCE, atau SYSTEM", domain.ErrInvalidInput)
	}
	employeeNIK := clampUTF8(strings.TrimSpace(in.EmployeeNIK), 45)
	supervisorNIK := clampUTF8(strings.TrimSpace(in.SupervisorNIK), 45)
	externalNote := clampUTF8(strings.TrimSpace(in.ExternalNote), 255)
	validUntil, err := parseUserValidUntil(in.ValidUntil)
	if err != nil {
		return nil, err
	}

	// Derive primary hierarchy & user_scope_level from scopes[0] (frmMasterUser.vb:481-520)
	primaryRole := in.RoleID
	var primaryTenant *int64
	var primaryEntity *int64
	primaryBranch := in.BranchID
	primaryOutlet := in.OutletID
	scopeLevel := "OUTLET"

	if len(in.Scopes) > 0 {
		s0 := in.Scopes[0]
		if s0.RoleID > 0 {
			rID := s0.RoleID
			primaryRole = &rID
		}
		if s0.TenantID > 0 {
			tID := s0.TenantID
			primaryTenant = &tID
		}
		hasEntity := s0.EntityID != nil && *s0.EntityID > 0
		hasBranch := s0.BranchID != nil && *s0.BranchID > 0
		hasOutlet := s0.OutletID != nil && *s0.OutletID > 0
		if hasEntity {
			primaryEntity = s0.EntityID
		} else {
			primaryEntity = nil
		}
		if hasBranch {
			primaryBranch = s0.BranchID
		} else {
			primaryBranch = nil
		}
		if hasOutlet {
			primaryOutlet = s0.OutletID
		} else {
			primaryOutlet = nil
		}

		switch {
		case !hasEntity:
			scopeLevel = "TENANT"
		case !hasBranch:
			scopeLevel = "ENTITY"
		case !hasOutlet:
			scopeLevel = "BRANCH"
		default:
			scopeLevel = "OUTLET"
		}
	}

	// Dual-Track business guardrails + Event / HRIS lifecycle binding
	var linkedEventID *int64
	var linkedEventCode, linkedEventName, linkedEventStart, linkedEventEnd *string
	var linkedEventActive bool

	switch userType {
	case domain.UserTypeOutsource:
		employeeNIK = "" // Outsource never binds to HRIS NIK
		if in.EventID != nil && *in.EventID > 0 {
			var (
				evCode, evName, evStart, evEnd, evEndTime, evStatus string
				evAllDay, evActive, evClosed                        bool
			)
			evErr := r.pool.QueryRow(ctx, `
				SELECT
					COALESCE(kode_event, ''),
					COALESCE(nama_event, ''),
					COALESCE(TO_CHAR(event_start_date, 'YYYY-MM-DD'), ''),
					COALESCE(TO_CHAR(event_end_date, 'YYYY-MM-DD'), ''),
					COALESCE(is_all_day, TRUE),
					COALESCE(TO_CHAR(event_end_time, 'HH24:MI'), ''),
					COALESCE(is_active, TRUE),
					(event_closed_at IS NOT NULL),
					LOWER(BTRIM(COALESCE(event_status, '')))
				FROM public.t_event
				WHERE event_id = $1
				LIMIT 1
			`, *in.EventID).Scan(&evCode, &evName, &evStart, &evEnd, &evAllDay, &evEndTime, &evActive, &evClosed, &evStatus)
			if evErr != nil {
				return nil, fmt.Errorf("%w: event yang dipilih tidak ditemukan (event_id=%d)", domain.ErrInvalidInput, *in.EventID)
			}
			statusClosed := evStatus == "batal" || evStatus == "dibatalkan" || evStatus == "cancelled" ||
				evStatus == "canceled" || evStatus == "selesai" || evStatus == "closed" || evStatus == "nonaktif"
			if evClosed || !evActive || statusClosed {
				return nil, fmt.Errorf("%w: event '%s' sudah selesai/ditutup sehingga tidak dapat ditautkan ke akun Outsource", domain.ErrInvalidInput, evName)
			}
			effEndTime := ""
			if !evAllDay {
				effEndTime = evEndTime
			}
			endBound, okEnd := parseWIBBoundary(evEnd, effEndTime, true)
			if !okEnd {
				return nil, fmt.Errorf("%w: event '%s' tidak memiliki tanggal berakhir yang valid", domain.ErrInvalidInput, evName)
			}
			if in.Active && time.Now().In(loadJakartaLocation()).After(endBound) {
				return nil, fmt.Errorf("%w: masa berlaku event '%s' sudah berakhir pada %s", domain.ErrInvalidInput, evName, evEnd)
			}
			validUntil = &endBound
			evIDVal := *in.EventID
			linkedEventID = &evIDVal
			linkedEventCode = &evCode
			linkedEventName = &evName
			linkedEventStart = &evStart
			linkedEventEnd = &evEnd
			linkedEventActive = true
		}
		if validUntil == nil {
			return nil, fmt.Errorf("%w: akun OUTSOURCE wajib memilih Event aktif atau mengisi tanggal kedaluwarsa (valid_until)", domain.ErrInvalidInput)
		}
		if primaryRole != nil && (*primaryRole == domain.RoleIDAdmin || *primaryRole == domain.RoleIDDeveloper) {
			return nil, fmt.Errorf("%w: akun OUTSOURCE tidak diperbolehkan memegang role Administrator atau Developer", domain.ErrInvalidInput)
		}
		for _, sc := range in.Scopes {
			if sc.RoleID == domain.RoleIDAdmin || sc.RoleID == domain.RoleIDDeveloper {
				return nil, fmt.Errorf("%w: scope akun OUTSOURCE tidak diperbolehkan memegang role Administrator atau Developer", domain.ErrInvalidInput)
			}
			if sc.OutletID == nil || *sc.OutletID <= 0 {
				return nil, fmt.Errorf("%w: akun OUTSOURCE wajib dikunci pada Outlet/Pameran spesifik (tidak boleh NullMeansAll)", domain.ErrInvalidInput)
			}
		}
	case domain.UserTypeSystem:
		employeeNIK = ""
		supervisorNIK = ""
		validUntil = nil
		linkedEventID = nil
	case domain.UserTypeEmployee:
		supervisorNIK = ""
		linkedEventID = nil
		if employeeNIK != "" && in.Active && (primaryRole == nil || *primaryRole != domain.RoleIDDeveloper) {
			var stillEmployee bool
			if qErr := r.pool.QueryRow(ctx, `
				SELECT EXISTS(
					SELECT 1 FROM public.t_customer
					WHERE LOWER(BTRIM(kode_customer)) = LOWER($1)
					  AND UPPER(BTRIM(COALESCE(is_employee::text, 'N'))) IN ('Y', '1', 'TRUE', 'T')
				)
			`, employeeNIK).Scan(&stillEmployee); qErr == nil && !stillEmployee {
				return nil, fmt.Errorf("%w: karyawan dengan NIK %q sudah berstatus Umum / non-aktif di HRIS sehingga akun login tidak dapat diaktifkan", domain.ErrInvalidInput, employeeNIK)
			}
		}
	}

	var savedUserID int64
	var hasPinAfter bool
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.UserID > 0 {
			savedUserID = in.UserID
			uidStr := strconv.FormatInt(in.UserID, 10)
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_user
				SET name = $2,
				    full_name = $3,
				    email = NULLIF($4, ''),
				    phone = NULLIF($5, ''),
				    password_hash = CASE WHEN $6::text <> '' THEN $6::text ELSE password_hash END,
				    password = CASE WHEN $6::text <> '' THEN LEFT($6::text, 60) ELSE password END,
				    pin_code = CASE
				        WHEN $8::boolean THEN NULL
				        WHEN $7::text <> '' THEN LEFT($7::text, 6)
				        ELSE pin_code
				    END,
				    role_id = $9,
				    tenant_id = COALESCE($10, tenant_id),
				    entity_id = $11,
				    branch_id = $12,
				    outlet_id = $13,
				    user_scope_level = $14,
				    active = $15,
				    user_type = $17,
				    employee_nik = NULLIF($18, ''),
				    valid_until = $19,
				    supervisor_nik = NULLIF($20, ''),
				    external_note = NULLIF($21, ''),
				    event_id = $22,
				    updated_by = $16,
				    updated_at = NOW()
				WHERE BTRIM(user_id::text) = $1
			`, uidStr, shortName, fullName, email, phone,
				hashStr, pin, in.ClearPin, primaryRole, primaryTenant, primaryEntity, primaryBranch, primaryOutlet,
				scopeLevel, activeFlag, truncateString(actor, 50),
				userType, employeeNIK, validUntil, supervisorNIK, externalNote, linkedEventID)
			if err != nil {
				return fmt.Errorf("update t_user: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
			_ = tx.QueryRow(ctx, `SELECT (pin_code IS NOT NULL AND BTRIM(pin_code) <> '') FROM public.t_user WHERE BTRIM(user_id::text) = $1`, uidStr).Scan(&hasPinAfter)
		} else {
			if hashStr == "" {
				return fmt.Errorf("%w: password wajib diisi untuk user baru", domain.ErrInvalidInput)
			}

			// Prevent duplicate username
			var dup bool
			_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_user WHERE LOWER(user_name) = LOWER($1))`, uname).Scan(&dup)
			if dup {
				return fmt.Errorf("%w: username %q sudah digunakan", domain.ErrInvalidInput, uname)
			}

			var nextID int64
			_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(`+sqlInt64Expr("user_id")+`), 0) + 1 FROM public.t_user`).Scan(&nextID)
			savedUserID = nextID
			nextIDStr := strconv.FormatInt(nextID, 10)
			if in.ClearPin {
				pin = ""
			}
			hasPinAfter = pin != ""

			_, err := tx.Exec(ctx, `
				INSERT INTO public.t_user (
					user_id, user_name, name, full_name, email, phone,
					password, password_hash, pin_code,
					role_id, tenant_id, entity_id, branch_id, outlet_id,
					user_scope_level, pameran_id, active, is_login,
					user_type, employee_nik, valid_until, supervisor_nik, external_note, event_id,
					created_by, created_at
				)
				VALUES (
					$1, $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''),
					LEFT($7::text, 60), $7::text, NULLIF($8, ''),
					$9, $10, $11, $12, $13,
					$14, (SELECT pameran_id FROM public.t_pameran WHERE `+sqlBoolExpr("is_current_event")+` LIMIT 1),
					$15, false,
					$17, NULLIF($18, ''), $19, NULLIF($20, ''), NULLIF($21, ''), $22,
					$16, NOW()
				)
			`, nextIDStr, uname, shortName, fullName, email, phone,
				hashStr, pin, primaryRole, primaryTenant, primaryEntity, primaryBranch, primaryOutlet,
				scopeLevel, activeFlag, truncateString(actor, 50),
				userType, employeeNIK, validUntil, supervisorNIK, externalNote, linkedEventID)
			if err != nil {
				return fmt.Errorf("insert t_user: %w", err)
			}
		}

		// Replace t_user_scope rows atomically when requested (or when scopes are provided)
		if in.ReplaceScopes || len(in.Scopes) > 0 {
			if _, err := tx.Exec(ctx, `DELETE FROM public.t_user_scope WHERE BTRIM(user_id::text) = $1`, strconv.FormatInt(savedUserID, 10)); err != nil {
				return fmt.Errorf("clear t_user_scope: %w", err)
			}
			for _, sc := range in.Scopes {
				var entPtr, brPtr, outPtr *int64
				if sc.EntityID != nil && *sc.EntityID > 0 {
					entPtr = sc.EntityID
				}
				if sc.BranchID != nil && *sc.BranchID > 0 {
					brPtr = sc.BranchID
				}
				if sc.OutletID != nil && *sc.OutletID > 0 {
					outPtr = sc.OutletID
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO public.t_user_scope (user_id, tenant_id, entity_id, branch_id, outlet_id, role_id, created_by, created_at)
					VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
				`, savedUserID, sc.TenantID, entPtr, brPtr, outPtr, sc.RoleID, truncateString(actor, 50)); err != nil {
					return fmt.Errorf("insert t_user_scope: %w", err)
				}
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	var validUntilStr *string
	if validUntil != nil {
		formatted := validUntil.Format("2006-01-02")
		validUntilStr = &formatted
	}
	var empNIKPtr, supNIKPtr, extNotePtr *string
	if employeeNIK != "" {
		empNIKPtr = &employeeNIK
	}
	if supervisorNIK != "" {
		supNIKPtr = &supervisorNIK
	}
	if externalNote != "" {
		extNotePtr = &externalNote
	}

	return &domain.BackofficeUserRow{
		UserID:         savedUserID,
		UserName:       uname,
		FullName:       &fullName,
		Active:         in.Active,
		UserType:       userType,
		EmployeeNIK:    empNIKPtr,
		EventID:        linkedEventID,
		EventCode:      linkedEventCode,
		EventName:      linkedEventName,
		EventStartDate: linkedEventStart,
		EventEndDate:   linkedEventEnd,
		EventIsActive:  linkedEventActive,
		ValidUntil:     validUntilStr,
		SupervisorNIK:  supNIKPtr,
		ExternalNote:   extNotePtr,
		IsExpired:      validUntil != nil && userType != domain.UserTypeSystem && time.Now().After(*validUntil),
		RoleID:         primaryRole,
		UserScopeLevel: &scopeLevel,
		HasPin:         hasPinAfter,
		ScopeCount:     len(in.Scopes),
	}, nil
}

// SetUserStatus quickly activates or deactivates a user without touching scopes or credentials.
func (r *BackofficeRepository) SetUserStatus(ctx context.Context, userID int64, active bool, actor string) error {
	uidStr := strconv.FormatInt(userID, 10)
	var (
		uname, uType, empNIK string
		uRoleID              int64
		evID                 *int64
	)
	if err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(user_name, ''), COALESCE(UPPER(BTRIM(user_type)), 'EMPLOYEE'),
		       COALESCE(BTRIM(employee_nik), ''), COALESCE(role_id, 0), event_id
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1
	`, uidStr).Scan(&uname, &uType, &empNIK, &uRoleID, &evID); err != nil {
		if err == pgx.ErrNoRows {
			return domain.ErrNotFound
		}
		return err
	}
	if !active && strings.EqualFold(strings.TrimSpace(uname), "admin") {
		return fmt.Errorf("%w: user ADMIN tidak boleh dinonaktifkan", domain.ErrForbidden)
	}
	if active && uRoleID != domain.RoleIDDeveloper && uType != domain.UserTypeSystem {
		if uType == domain.UserTypeEmployee && empNIK != "" {
			var stillEmployee bool
			if qErr := r.pool.QueryRow(ctx, `
				SELECT EXISTS(
					SELECT 1 FROM public.t_customer
					WHERE LOWER(BTRIM(kode_customer)) = LOWER($1)
					  AND UPPER(BTRIM(COALESCE(is_employee::text, 'N'))) IN ('Y', '1', 'TRUE', 'T')
				)
			`, empNIK).Scan(&stillEmployee); qErr == nil && !stillEmployee {
				return fmt.Errorf("%w: tidak dapat mengaktifkan akun — karyawan NIK %q sudah berstatus Umum / non-aktif di HRIS", domain.ErrInvalidInput, empNIK)
			}
		}
		if uType == domain.UserTypeOutsource && evID != nil && *evID > 0 {
			var evName, evEnd, evEndTime, evStatus string
			var evAllDay, evActive, evClosed bool
			if evErr := r.pool.QueryRow(ctx, `
				SELECT COALESCE(nama_event,''), COALESCE(TO_CHAR(event_end_date,'YYYY-MM-DD'),''),
				       COALESCE(is_all_day,TRUE), COALESCE(TO_CHAR(event_end_time,'HH24:MI'),''),
				       COALESCE(is_active,TRUE), (event_closed_at IS NOT NULL), LOWER(BTRIM(COALESCE(event_status,'')))
				FROM public.t_event WHERE event_id = $1 LIMIT 1
			`, *evID).Scan(&evName, &evEnd, &evAllDay, &evEndTime, &evActive, &evClosed, &evStatus); evErr == nil {
				statusClosed := evStatus == "batal" || evStatus == "dibatalkan" || evStatus == "cancelled" ||
					evStatus == "canceled" || evStatus == "selesai" || evStatus == "closed" || evStatus == "nonaktif"
				effEnd := ""
				if !evAllDay {
					effEnd = evEndTime
				}
				endBound, okEnd := parseWIBBoundary(evEnd, effEnd, true)
				if evClosed || !evActive || statusClosed || (okEnd && time.Now().In(loadJakartaLocation()).After(endBound)) {
					return fmt.Errorf("%w: tidak dapat mengaktifkan akun — event '%s' sudah selesai/ditutup. Ubah ke event aktif yang baru terlebih dahulu", domain.ErrInvalidInput, evName)
				}
			}
		}
	}
	flag := "0"
	if active {
		flag = "1"
	}
	_, err := r.pool.Exec(ctx, `
		UPDATE public.t_user
		SET active = $2,
		    is_login = CASE WHEN $2 = '0' THEN FALSE ELSE is_login END,
		    updated_by = $3,
		    updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, uidStr, flag, truncateString(actor, 50))
	if err != nil {
		return fmt.Errorf("set user status: %w", err)
	}
	if !active {
		_, _ = r.pool.Exec(ctx, `
			UPDATE public.t_user_sessions
			SET status = 'KICKED',
			    logout_at = NOW(),
			    revoked_by = $2,
			    revoke_reason = 'Akun dinonaktifkan oleh Administrator'
			WHERE user_id = $1 AND status = 'ACTIVE'
		`, userID, truncateString(actor, 50))
	}
	return nil
}

// ResetUserCredentials resets a user's password and/or 6-digit PIN without modifying scopes or profile.
func (r *BackofficeRepository) ResetUserCredentials(ctx context.Context, userID int64, in domain.BackofficeUserResetCredentialsInput, actor string) (bool, error) {
	pw := strings.TrimSpace(in.Password)
	pin := strings.TrimSpace(in.PinCode)
	if pw == "" && pin == "" && !in.ClearPin {
		return false, fmt.Errorf("%w: isi password baru, PIN 6 digit baru, atau pilih hapus PIN", domain.ErrInvalidInput)
	}
	if pw != "" && len(pw) < 4 {
		return false, fmt.Errorf("%w: password baru minimal 4 karakter", domain.ErrInvalidInput)
	}
	if !in.ClearPin && pin != "" && !isSixDigitPin(pin) {
		return false, fmt.Errorf("%w: PIN harus tepat 6 digit angka (0-9)", domain.ErrInvalidInput)
	}

	var hashStr string
	if pw != "" {
		b, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
		if err != nil {
			return false, err
		}
		hashStr = string(b)
	}

	uidStr := strconv.FormatInt(userID, 10)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_user
		SET password_hash = CASE WHEN $2::text <> '' THEN $2::text ELSE password_hash END,
		    password = CASE WHEN $2::text <> '' THEN LEFT($2::text, 60) ELSE password END,
		    pin_code = CASE
		        WHEN $4::boolean THEN NULL
		        WHEN $3::text <> '' THEN LEFT($3::text, 6)
		        ELSE pin_code
		    END,
		    updated_by = $5,
		    updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, uidStr, hashStr, pin, in.ClearPin, truncateString(actor, 50))
	if err != nil {
		return false, fmt.Errorf("reset user credentials: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return false, domain.ErrNotFound
	}
	var hasPin bool
	_ = r.pool.QueryRow(ctx, `SELECT (pin_code IS NOT NULL AND BTRIM(pin_code) <> '') FROM public.t_user WHERE BTRIM(user_id::text) = $1`, uidStr).Scan(&hasPin)
	return hasPin, nil
}

// GetUserRoleID returns numeric role_id for a user (used by strict Role Isolation checks, README §3).
func (r *BackofficeRepository) GetUserRoleID(ctx context.Context, userID int64) (int64, error) {
	var roleID int64
	err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(role_id, 0)
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1
	`, strconv.FormatInt(userID, 10)).Scan(&roleID)
	if err != nil {
		if err == pgx.ErrNoRows {
			return 0, domain.ErrNotFound
		}
		return 0, err
	}
	return roleID, nil
}

// DeleteUser performs an enterprise audit-safe soft-delete/decommission on public.t_user:
// protects 'admin', kicks active device sessions, clears scopes & credentials, archives user_name
// so the old username can be reused, and preserves t_user.user_id for historical shift/sales audits.
func (r *BackofficeRepository) DeleteUser(ctx context.Context, userID int64) error {
	uidStr := strconv.FormatInt(userID, 10)
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var uname string
		if err := tx.QueryRow(ctx, `SELECT user_name FROM public.t_user WHERE BTRIM(user_id::text) = $1 AND deleted_at IS NULL FOR UPDATE`, uidStr).Scan(&uname); err != nil {
			if err == pgx.ErrNoRows {
				return domain.ErrNotFound
			}
			return err
		}
		if strings.EqualFold(strings.TrimSpace(uname), "admin") {
			return fmt.Errorf("%w: user ADMIN tidak boleh dihapus", domain.ErrForbidden)
		}
		// Putus sesi aktif user terlebih dahulu (best-effort via SAVEPOINT)
		if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_kick_del_user`); spErr == nil {
			if _, kErr := tx.Exec(ctx, `
				UPDATE public.t_user_sessions
				SET status = 'KICKED',
				    logout_at = NOW(),
				    revoke_reason = 'Akun user dinonaktifkan/dihapus oleh Administrator'
				WHERE user_id = $1 AND status = 'ACTIVE'
			`, userID); kErr != nil {
				_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_kick_del_user`)
			}
			_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_kick_del_user`)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM public.t_user_scope WHERE BTRIM(user_id::text) = $1`, uidStr); err != nil {
			return fmt.Errorf("clear t_user_scope: %w", err)
		}
		archivedUsername := truncateString(fmt.Sprintf("del_%d_%s", userID, strings.TrimSpace(uname)), 30)
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_user
			SET user_name = $2::varchar,
			    user_code = NULL,
			    active = '0',
			    password = ''::varchar,
			    password_hash = NULL,
			    pin_code = NULL,
			    is_login = false,
			    session_token = NULL,
			    deleted_at = NOW(),
			    updated_at = NOW()
			WHERE BTRIM(user_id::text) = $1
		`, uidStr, archivedUsername); err != nil {
			return fmt.Errorf("soft-delete t_user: %w", err)
		}
		return nil
	})
}

func (r *BackofficeRepository) ListRoles(ctx context.Context) ([]domain.UserRole, error) {
	query := fmt.Sprintf(`
		SELECT
			role_id, COALESCE(role_name, ''), COALESCE(description, ''),
			COALESCE(access_mode, 'BOTH'), COALESCE(default_landing, 'POS'),
			%s, %s, %s, %s, %s, %s, %s, %s, %s
		FROM public.t_user_role
		WHERE deleted_at IS NULL
		ORDER BY role_id ASC
	`,
		sqlBoolExpr("can_cancel_transaction"),
		sqlBoolExpr("can_edit_transaction"),
		sqlBoolExpr("can_give_discount"),
		sqlBoolExpr("can_issue_refund"),
		sqlBoolExpr("can_manage_inventory"),
		sqlBoolExpr("can_manage_users"),
		sqlBoolExpr("can_view_reports"),
		sqlBoolExpr("can_override_price"),
		sqlBoolExpr("can_process_membership"),
	)
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	roles := make([]domain.UserRole, 0)
	for rows.Next() {
		var rl domain.UserRole
		if err := rows.Scan(
			&rl.RoleID, &rl.RoleName, &rl.Description,
			&rl.AccessMode, &rl.DefaultLanding,
			&rl.CanCancelTransaction, &rl.CanEditTransaction, &rl.CanGiveDiscount,
			&rl.CanIssueRefund, &rl.CanManageInventory, &rl.CanManageUsers,
			&rl.CanViewReports, &rl.CanOverridePrice, &rl.CanProcessMembership,
		); err != nil {
			return nil, err
		}
		rl.AccessMode, rl.DefaultLanding = domain.NormalizeRolePortalMode(rl.RoleID, rl.AccessMode, rl.DefaultLanding)
		roles = append(roles, rl)
	}
	return roles, rows.Err()
}

func presetFormsForRole(preset string) []string {
	switch strings.ToLower(strings.TrimSpace(preset)) {
	case "gudang":
		return []string{
			"frmdashboard", "frmproduk", "frmprinttagprice", "frmmasterkategori", "frmmastersuplier",
			"frmmasterwarehouse", "frmpembelian", "frmstokopname", "frmscmhub",
			"frmprocurementp2p", "frmwmsenterprise", "frmerpprintingops", "frmerpmanufacturing",
			"frmerpmfgquality", "frmerpplanningdms", "frmerpcommercialgrowth",
			"frmmasterpaket", "frmmasterpaketbundling",
			"frmreportstok", "frmhistorystok", "frmreportsuppliersales",
			"frmsettinghardware", "frmchangepassword",
		}
	case "produksi_qa":
		return []string{
			"frmdashboard", "frmproduk", "frmmasterwarehouse", "frmstokopname", "frmwmsenterprise",
			"frmerpprintingops", "frmerpmanufacturing", "frmerpmfgquality", "frmerpplanningdms",
			"frmreportstok", "frmhistorystok", "frmsettinghardware", "frmchangepassword",
		}
	case "sales_b2b":
		return []string{
			"frmdashboard", "frmproduk", "frmmasterkategori", "frmmastermember", "frmmastermembership",
			"frmpenjualanpameran", "frmreturpameran", "frmsaleso2c", "frmerpcommercial", "frmerpcommercialgrowth",
			"frmerpapprovals", "frmexecutivebi", "frmreportpenjualan", "frmreportstok", "frmchangepassword",
		}
	case "kasir":
		return []string{
			"frmsettinghardware", "frmchangepassword",
		}
	case "finance":
		return []string{
			"frmdashboard", "frmmasterbank", "frmsettingpayment", "frmmasterlookup", "frmerpcoredna",
			"frmaccountingcoa", "frmaccountingmapping", "frmaccountingperiods", "frmaccountingjournals",
			"frmfinancecashbook", "frmfinancearap", "frmfinancefixedassets", "frmfinancecurrencies",
			"frmaccountingreconcile", "frmaccountingreports", "frmfinancecontrolling", "frmerpfinanceenterprise",
			"frmerpapprovals", "frmsaleso2c", "frmprocurementp2p", "frmerpcommercial", "frmerpplanningdms", "frmexecutivebi",
			"frmpenjualanpameran", "frmpembelian", "frmreturpameran",
			"frmreportpenjualan", "frmreportpenjualandetail", "frmreportpenjualantotal",
			"frmreportpenjualanavg", "frmreportprofit", "frmreporthutang",
			"frmreportstok", "frmhistorystok", "frmreportsuppliersales",
			"frmmonitorshifteod", "frmreportkomisipic", "frmpromoanalytics",
			"frmchangepassword",
		}
	case "spv_event":
		return []string{
			"frmdashboard", "frmmastermember", "frmmastermembership",
			"frmmasterpromosinew", "frmmasterevent", "frmmasterpic",
			"frmeventcalendar", "frmwisataqurancms", "frmeventapprovals", "frmeventscheduleconfig",
			"frmpromovouchers", "frmpromosimulator", "frmpromoanalytics",
			"frmreportkomisipic", "frmchangepassword",
		}
	case "manager":
		return []string{
			"frmdashboard", "frmproduk", "frmprinttagprice", "frmmasterkategori", "frmmastermember",
			"frmmastermembership", "frmmastersuplier", "frmmasterwiraniaga", "frmmasterbank",
			"frmsettingpayment", "frmmasterwarehouse", "frmerpcoredna",
			"frmmasterpromosinew", "frmmasterevent", "frmmasterpic",
			"frmeventcalendar", "frmwisataqurancms", "frmeventapprovals", "frmeventscheduleconfig",
			"frmpromovouchers", "frmpromosimulator", "frmpromoanalytics",
			"frmpenjualanpameran", "frmpembelian", "frmreturpameran", "frmstokopname", "frmscmhub",
			"frmerpapprovals", "frmsaleso2c", "frmprocurementp2p", "frmwmsenterprise",
			"frmfinancecontrolling", "frmexecutivebi", "frmerpcommercial", "frmerpprintingops",
			"frmerpmanufacturing", "frmerpplanningdms", "frmerpfinanceenterprise",
			"frmerpmfgquality", "frmerpcommercialgrowth",
			"frmmasterpaket", "frmmasterpaketbundling",
			"frmreportpenjualan", "frmreportpenjualandetail", "frmreportpenjualantotal",
			"frmreportpenjualanavg", "frmreportprofit", "frmreporthutang",
			"frmreportstok", "frmhistorystok", "frmreportsuppliersales",
			"frmmonitorshifteod", "frmreportkomisipic",
			"frmsettinghardware", "frmchangepassword",
		}
	case "supervisor":
		return []string{
			"frmdashboard", "frmproduk", "frmprinttagprice", "frmmasterkategori", "frmmastermember",
			"frmmastermembership", "frmmastersuplier", "frmmasterwiraniaga", "frmmasterbank", "frmsettingpayment",
			"frmmasterpromosinew", "frmmasterevent", "frmmasterpic",
			"frmeventcalendar", "frmeventapprovals",
			"frmpromovouchers", "frmpromosimulator", "frmpromoanalytics",
			"frmpenjualanpameran", "frmpembelian", "frmreturpameran", "frmstokopname", "frmscmhub",
			"frmerpapprovals", "frmsaleso2c", "frmexecutivebi", "frmerpcommercialgrowth",
			"frmmasterpaket", "frmmasterpaketbundling",
			"frmreportpenjualan", "frmreportprofit", "frmreportstok", "frmhistorystok",
			"frmreportsuppliersales", "frmmonitorshifteod", "frmreportkomisipic",
			"frmsettinghardware", "frmchangepassword",
		}
	default:
		return nil
	}
}

// UpsertRole creates a new custom role (e.g. Gudang, Supervisor, Finance) or updates an existing role in public.t_user_role.
// Enforces README §3 Role Isolation: role_id = 99 is strictly reserved for Developer.
func (r *BackofficeRepository) UpsertRole(ctx context.Context, in domain.RoleUpsertInput, callerIsDev bool, actor string) (*domain.UserRole, error) {
	roleName := clampUTF8(strings.TrimSpace(in.RoleName), 30)
	if roleName == "" {
		return nil, fmt.Errorf("%w: nama role wajib diisi", domain.ErrInvalidInput)
	}
	if in.RoleID == domain.RoleIDDeveloper && !callerIsDev {
		return nil, domain.ErrForbidden
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Prevent duplicate role_name across roles
		var dupID int64
		dupErr := tx.QueryRow(ctx, `
			SELECT role_id FROM public.t_user_role
			WHERE LOWER(BTRIM(role_name)) = LOWER($1) AND role_id <> $2
			LIMIT 1
		`, roleName, in.RoleID).Scan(&dupID)
		if dupErr == nil && dupID > 0 {
			return fmt.Errorf("%w: nama role '%s' sudah digunakan (role_id: %d)", domain.ErrInvalidInput, roleName, dupID)
		}

		if in.RoleID > 0 {
			savedID = in.RoleID
			accessMode, defaultLanding := domain.NormalizeRolePortalMode(
				in.RoleID,
				strings.ToUpper(strings.TrimSpace(in.AccessMode)),
				strings.ToUpper(strings.TrimSpace(in.DefaultLanding)),
			)
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_user_role
				SET role_name = $2,
				    description = NULLIF($3, ''),
				    access_mode = $4,
				    default_landing = $5,
				    can_cancel_transaction = $6,
				    can_edit_transaction = $7,
				    can_give_discount = $8,
				    can_issue_refund = $9,
				    can_manage_inventory = $10,
				    can_manage_users = $11,
				    can_view_reports = $12,
				    can_override_price = $13,
				    can_process_membership = $14
				WHERE role_id = $1
			`,
				in.RoleID, roleName, strings.TrimSpace(in.Description),
				accessMode, defaultLanding,
				in.CanCancelTransaction, in.CanEditTransaction, in.CanGiveDiscount,
				in.CanIssueRefund, in.CanManageInventory, in.CanManageUsers,
				in.CanViewReports, in.CanOverridePrice, in.CanProcessMembership,
			)
			if err != nil {
				return fmt.Errorf("update t_user_role: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
			return nil
		}

		// Create new role with clean auto-incremented role_id (skipping reserved Developer role_id = 99)
		var nextID int64
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(MAX(role_id), 2) + 1
			FROM public.t_user_role
			WHERE role_id <> $1
		`, domain.RoleIDDeveloper).Scan(&nextID); err != nil {
			return fmt.Errorf("compute next role_id: %w", err)
		}
		if nextID == domain.RoleIDDeveloper {
			nextID = 100
		}
		for {
			var exists bool
			_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_user_role WHERE role_id = $1)`, nextID).Scan(&exists)
			if !exists && nextID != domain.RoleIDDeveloper {
				break
			}
			nextID++
		}
		savedID = nextID
		accessMode, defaultLanding := domain.NormalizeRolePortalMode(
			savedID,
			strings.ToUpper(strings.TrimSpace(in.AccessMode)),
			strings.ToUpper(strings.TrimSpace(in.DefaultLanding)),
		)

		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_user_role (
				role_id, role_name, description, access_mode, default_landing,
				can_cancel_transaction, can_edit_transaction, can_give_discount,
				can_issue_refund, can_manage_inventory, can_manage_users,
				can_view_reports, can_override_price, can_process_membership,
				created_at, created_by
			)
			VALUES ($1, $2, NULLIF($3, ''), $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW(), $15)
		`,
			savedID, roleName, strings.TrimSpace(in.Description), accessMode, defaultLanding,
			in.CanCancelTransaction, in.CanEditTransaction, in.CanGiveDiscount,
			in.CanIssueRefund, in.CanManageInventory, in.CanManageUsers,
			in.CanViewReports, in.CanOverridePrice, in.CanProcessMembership,
			clampUTF8(actor, 50),
		); err != nil {
			return fmt.Errorf("insert t_user_role: %w", err)
		}

		// Seed initial t_role_menu_access rows either by cloning another role or applying a built-in role preset
		if in.CloneMenuFromRoleID > 0 && (callerIsDev || in.CloneMenuFromRoleID != domain.RoleIDDeveloper) {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete)
				SELECT $1, menu_id, can_view, can_add, can_edit, can_delete
				FROM public.t_role_menu_access
				WHERE role_id = $2
			`, savedID, in.CloneMenuFromRoleID); err != nil {
				return fmt.Errorf("clone t_role_menu_access: %w", err)
			}
		} else if forms := presetFormsForRole(in.MenuPreset); len(forms) > 0 {
			// Grant view/add/edit on matching leaf menus + view on their parent folder groups
			if _, err := tx.Exec(ctx, `
				WITH matched AS (
					SELECT menu_id, parent_id
					FROM public.t_menu
					WHERE LOWER(COALESCE(NULLIF(BTRIM(form_name), ''), SUBSTRING(BTRIM(COALESCE(menu_url, '')) FROM '[^.]+$'), '')) = ANY($2)
				),
				parents AS (
					SELECT DISTINCT parent_id AS menu_id FROM matched WHERE parent_id IS NOT NULL
				)
				INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete)
				SELECT $1, m.menu_id, TRUE, TRUE, TRUE, FALSE FROM matched m
				UNION
				SELECT $1, p.menu_id, TRUE, FALSE, FALSE, FALSE FROM parents p
				WHERE NOT EXISTS (SELECT 1 FROM matched m2 WHERE m2.menu_id = p.menu_id)
			`, savedID, forms); err != nil {
				return fmt.Errorf("seed preset t_role_menu_access: %w", err)
			}
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	roles, err := r.ListRoles(ctx)
	if err != nil {
		return nil, err
	}
	for i := range roles {
		if roles[i].RoleID == savedID {
			return &roles[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

// DeleteRole safely deletes a custom role (protecting system roles 1, 2, 10, 99 and roles still assigned to users).
func (r *BackofficeRepository) DeleteRole(ctx context.Context, roleID int64, callerIsDev bool) error {
	if roleID == domain.RoleIDAdmin || roleID == domain.RoleIDCashier || roleID == domain.RoleIDSupplier || roleID == domain.RoleIDDeveloper {
		return fmt.Errorf("%w: role sistem bawaan (Administrator / Kasir / B2B Supplier / Super Admin) tidak boleh dihapus", domain.ErrInvalidInput)
	}
	if roleID == domain.RoleIDDeveloper && !callerIsDev {
		return domain.ErrForbidden
	}

	var assignedUsers int64
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_user WHERE role_id = $1 AND deleted_at IS NULL`, roleID).Scan(&assignedUsers); err != nil {
		return fmt.Errorf("check role users: %w", err)
	}
	if assignedUsers > 0 {
		return fmt.Errorf("%w: role ini masih digunakan oleh %d user. Pindahkan role user tersebut terlebih dahulu", domain.ErrInvalidInput, assignedUsers)
	}

	var oldName string
	if err := r.pool.QueryRow(ctx, `SELECT COALESCE(role_name, '') FROM public.t_user_role WHERE role_id = $1 AND deleted_at IS NULL`, roleID).Scan(&oldName); err != nil {
		if err == pgx.ErrNoRows {
			return domain.ErrNotFound
		}
		return fmt.Errorf("lookup t_user_role: %w", err)
	}
	archivedRole := truncateString(fmt.Sprintf("DEL-%d-%s", roleID, strings.TrimSpace(oldName)), 45)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_user_role
		SET role_name = $2,
		    deleted_at = NOW()
		WHERE role_id = $1 AND deleted_at IS NULL
	`, roleID, archivedRole)
	if err != nil {
		return fmt.Errorf("soft-delete t_user_role: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}
