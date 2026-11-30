package postgres

import (
	"context"
	"crypto/md5"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// ExtractFormKey strips legacy VB.NET assembly prefixes (e.g. "Retail.", "Reatil.") from t_menu.menu_url or form_name.
func ExtractFormKey(menuURL, formName *string) string {
	raw := ""
	if formName != nil && strings.TrimSpace(*formName) != "" {
		raw = strings.TrimSpace(*formName)
	} else if menuURL != nil && strings.TrimSpace(*menuURL) != "" {
		raw = strings.TrimSpace(*menuURL)
	}
	if raw == "" {
		return ""
	}
	if idx := strings.LastIndex(raw, "."); idx >= 0 {
		raw = raw[idx+1:]
	}
	return strings.TrimSpace(raw)
}

// ResolveMenuWebRoute maps legacy VB.NET form names stored in t_menu.menu_url to canonical web-pos routes.
func ResolveMenuWebRoute(formKey string) string {
	switch strings.ToLower(strings.TrimSpace(formKey)) {
	case "":
		return ""
	case "frmdashboard":
		return "/backoffice"
	case "frmproduk":
		return "/backoffice/produk"
	case "frmprinttagprice":
		return "/backoffice/print-tag-price"
	case "frmmasterkategori":
		return "/backoffice/master/kategori"
	case "frmmastermember":
		return "/backoffice/master/pelanggan"
	case "frmmastersuplier":
		return "/backoffice/master/supplier"
	case "frmmasterbank":
		return "/backoffice/master/bank"
	case "frmsettingpayment":
		return "/backoffice/master/payment"
	case "frmmasterwiraniaga":
		return "/backoffice/master/karyawan"
	case "frmmastertenant":
		return "/backoffice/company/tenant"
	case "frmmasterentity":
		return "/backoffice/company/entity"
	case "frmmasterbranch":
		return "/backoffice/company/branch"
	case "frmmasteroutlet":
		return "/backoffice/outlets"
	case "frmmasterpromosinew":
		return "/backoffice/promos"
	case "frmmasterevent":
		return "/backoffice/promos?tab=events"
	case "frmpenjualanpameran":
		return "/backoffice/penjualan-pameran"
	case "frmmasterpaketbundling", "frmmasterpaket":
		return "/backoffice/transaksi/paket"
	case "frmpembelian":
		return "/backoffice/transaksi/pembelian"
	case "frmreturpameran":
		return "/backoffice/transaksi/retur"
	case "frmstokopname":
		return "/backoffice/transaksi/stok-opname"
	case "frmreportpenjualan":
		return "/backoffice/reports"
	case "frmreportpenjualandetail":
		return "/backoffice/reports?view=detail"
	case "frmreportpenjualantotal":
		return "/backoffice/reports?view=total"
	case "frmreportpenjualanavg":
		return "/backoffice/reports?view=avg"
	case "frmreportprofit":
		return "/backoffice/reports?view=profit"
	case "frmreporthutang":
		return "/backoffice/reports?view=hutang"
	case "frmreportstok":
		return "/backoffice/reports/stok"
	case "frmhistorystok":
		return "/backoffice/reports/history-stok"
	case "frmmastermenu":
		return "/backoffice/menus"
	case "frmmasteruser":
		return "/backoffice/users"
	case "frmsettingakses":
		return "/backoffice/role-access"
	case "frmsettingtoko":
		return "/backoffice/settings/toko"
	case "frmsettingglobal":
		return "/backoffice/settings/global"
	case "frmsettinghardware":
		return "/backoffice/settings/hardware"
	case "frmsettingcfd":
		return "/backoffice/settings/cfd"
	case "frmmasterterminal":
		return "/backoffice/settings/terminal"
	case "frmadminsettingkasir":
		return "/backoffice/settings/kasir"
	case "frmchangepassword":
		return "/backoffice/settings/password"
	case "frmauditlog":
		return "/backoffice/settings/audit"
	case "frmbackupdb":
		return "/backoffice/settings/backup"
	case "frmrestoredb":
		return "/backoffice/settings/restore"
	case "frmsystemlog":
		return "/backoffice/settings/system-log"
	case "frmentryupdate":
		return "/backoffice/settings/updater"
	case "frmqueryconsole":
		return "/backoffice/settings/query-console"
	default:
		return "/backoffice/module/" + formKey
	}
}

func isDeveloperOnlyForm(formKey string) bool {
	switch strings.ToLower(strings.TrimSpace(formKey)) {
	case "frmbackupdb", "frmrestoredb", "frmsystemlog", "frmentryupdate", "frmqueryconsole":
		return true
	default:
		return false
	}
}

func isAdminBlockedForCashierForm(formKey string) bool {
	switch strings.ToLower(strings.TrimSpace(formKey)) {
	case "frmmasteruser", "frmsettingakses", "frmmastermenu", "frmauditlog",
		"frmsettingglobal", "frmadminsettingkasir", "frmmasterterminal",
		"frmbackupdb", "frmrestoredb", "frmsystemlog", "frmentryupdate", "frmqueryconsole",
		"frmmastertenant", "frmmasterentity", "frmmasterbranch", "frmmasteroutlet":
		return true
	default:
		return false
	}
}

// ListNavigationMenus returns the active t_menu hierarchy filtered by t_role_menu_access
// and strict numeric role_id isolation (README §3). Reads web_route directly from public.t_menu.
func (r *BackofficeRepository) ListNavigationMenus(ctx context.Context, roleID int64, isDeveloper bool) ([]domain.BackofficeMenuItem, error) {
	if !isDeveloper && roleID != domain.RoleIDAdmin {
		var accessMode string
		_ = r.pool.QueryRow(ctx, `SELECT COALESCE(access_mode, 'BOTH') FROM public.t_user_role WHERE role_id = $1 LIMIT 1`, roleID).Scan(&accessMode)
		normMode, _ := domain.NormalizeRolePortalMode(roleID, strings.ToUpper(strings.TrimSpace(accessMode)), "")
		if normMode == domain.RoleAccessCashierOnly {
			return []domain.BackofficeMenuItem{}, nil
		}
	}

	query := fmt.Sprintf(`
		SELECT
			a.menu_id,
			a.parent_id,
			b.menu_name,
			a.menu_name,
			a.menu_caption,
			a.menu_icon,
			a.menu_url,
			a.form_name,
			COALESCE(BTRIM(a.web_route), ''),
			COALESCE(a.is_web_enabled, true),
			COALESCE(a.menu_order, 0),
			%s,
			COALESCE(r.can_view, false),
			COALESCE(r.can_add, false),
			COALESCE(r.can_edit, false),
			COALESCE(r.can_delete, false)
		FROM public.t_menu a
		LEFT JOIN public.t_menu b ON a.parent_id = b.menu_id
		LEFT JOIN public.t_role_menu_access r ON r.menu_id = a.menu_id AND r.role_id = $1
		WHERE %s
		  AND COALESCE(a.is_web_enabled, true) = true
		ORDER BY a.parent_id NULLS FIRST, COALESCE(a.menu_order, 0) ASC, a.menu_id ASC
	`, sqlBoolExpr("a.is_active"), sqlBoolExpr("a.is_active"))

	rows, err := r.pool.Query(ctx, query, roleID)
	if err != nil {
		return nil, fmt.Errorf("list navigation menus: %w", err)
	}
	defer rows.Close()

	var all []domain.BackofficeMenuItem
	hasRoleRows := false
	for rows.Next() {
		var m domain.BackofficeMenuItem
		if err := rows.Scan(
			&m.MenuID, &m.ParentID, &m.ParentName, &m.MenuName,
			&m.MenuCaption, &m.MenuIcon, &m.MenuURL, &m.FormName,
			&m.WebRoute, &m.IsWebEnabled,
			&m.MenuOrder, &m.IsActive,
			&m.CanView, &m.CanAdd, &m.CanEdit, &m.CanDelete,
		); err != nil {
			return nil, err
		}
		fk := ExtractFormKey(m.MenuURL, m.FormName)
		if fk != "" && (m.FormName == nil || strings.TrimSpace(*m.FormName) == "") {
			fkCopy := fk
			m.FormName = &fkCopy
		}
		if m.WebRoute == "" {
			m.WebRoute = ResolveMenuWebRoute(fk)
		}
		if m.CanView || m.CanAdd || m.CanEdit || m.CanDelete {
			hasRoleRows = true
		}
		all = append(all, m)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	filtered := make([]domain.BackofficeMenuItem, 0, len(all))
	for _, m := range all {
		fk := ExtractFormKey(m.MenuURL, m.FormName)
		if isDeveloper {
			m.CanView, m.CanAdd, m.CanEdit, m.CanDelete = true, true, true, true
			filtered = append(filtered, m)
			continue
		}

		// README §3: strictly exclude Developer-only tools for non-99 roles.
		if isDeveloperOnlyForm(fk) {
			continue
		}
		// README §3: strictly deny Cashier (role_id = 2) and non-admin operational roles from admin/system menus.
		if roleID != domain.RoleIDAdmin && isAdminBlockedForCashierForm(fk) {
			continue
		}

		if hasRoleRows {
			if m.CanView || m.ParentID == nil {
				filtered = append(filtered, m)
			}
		} else if roleID == domain.RoleIDAdmin {
			// Administrator fallback if t_role_menu_access has not been seeded yet for role_id = 1
			m.CanView, m.CanAdd, m.CanEdit, m.CanDelete = true, true, true, true
			filtered = append(filtered, m)
		} else {
			// Cashier operational fallback: only POS Sales, Hardware, Change Password
			lowerFk := strings.ToLower(fk)
			if m.ParentID == nil || lowerFk == "frmpenjualanpameran" || lowerFk == "frmsettinghardware" || lowerFk == "frmchangepassword" {
				m.CanView = true
				filtered = append(filtered, m)
			}
		}
	}

	return filtered, nil
}

// ListAllMenus ports frmMasterMenu.vb bt_Refresh_Data (all rows in t_menu including web_route & is_web_enabled).
func (r *BackofficeRepository) ListAllMenus(ctx context.Context) ([]domain.BackofficeMenuItem, error) {
	query := fmt.Sprintf(`
		SELECT
			a.menu_id,
			a.parent_id,
			b.menu_name,
			a.menu_name,
			a.menu_caption,
			a.menu_icon,
			a.menu_url,
			a.form_name,
			COALESCE(BTRIM(a.web_route), ''),
			COALESCE(a.is_web_enabled, true),
			COALESCE(a.menu_order, 0),
			%s
		FROM public.t_menu a
		LEFT JOIN public.t_menu b ON a.parent_id = b.menu_id
		ORDER BY a.parent_id NULLS FIRST, COALESCE(a.menu_order, 0) ASC, a.menu_id ASC
	`, sqlBoolExpr("a.is_active"))

	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("list all menus: %w", err)
	}
	defer rows.Close()

	items := make([]domain.BackofficeMenuItem, 0)
	for rows.Next() {
		var m domain.BackofficeMenuItem
		if err := rows.Scan(
			&m.MenuID, &m.ParentID, &m.ParentName, &m.MenuName,
			&m.MenuCaption, &m.MenuIcon, &m.MenuURL, &m.FormName,
			&m.WebRoute, &m.IsWebEnabled,
			&m.MenuOrder, &m.IsActive,
		); err != nil {
			return nil, err
		}
		fk := ExtractFormKey(m.MenuURL, m.FormName)
		if fk != "" && (m.FormName == nil || strings.TrimSpace(*m.FormName) == "") {
			fkCopy := fk
			m.FormName = &fkCopy
		}
		if m.WebRoute == "" {
			m.WebRoute = ResolveMenuWebRoute(fk)
		}
		items = append(items, m)
	}
	return items, rows.Err()
}

// UpsertMenu ports frmMasterMenu.vb bt_Save_Data and persists web_route + is_web_enabled in public.t_menu.
func (r *BackofficeRepository) UpsertMenu(ctx context.Context, in domain.MenuUpsertInput, actor string) (*domain.BackofficeMenuItem, error) {
	name := strings.TrimSpace(in.MenuName)
	if name == "" {
		return nil, fmt.Errorf("%w: menu_name is required", domain.ErrInvalidInput)
	}
	formName := strings.TrimSpace(in.FormName)
	menuURL := strings.TrimSpace(in.MenuURL)
	if menuURL == "" && formName != "" {
		menuURL = "Retail." + formName
	}
	if formName == "" && menuURL != "" {
		formName = ExtractFormKey(&menuURL, nil)
	}
	webRoute := strings.TrimSpace(in.WebRoute)
	if webRoute == "" && formName != "" {
		webRoute = ResolveMenuWebRoute(formName)
	}
	isWebEnabled := true
	if in.IsWebEnabled != nil {
		isWebEnabled = *in.IsWebEnabled
	}

	var parentPtr *int64
	if in.ParentID != nil && *in.ParentID > 0 {
		parentPtr = in.ParentID
	}

	var savedID int64
	if in.MenuID > 0 {
		savedID = in.MenuID
		if parentPtr != nil && *parentPtr == in.MenuID {
			return nil, fmt.Errorf("%w: menu cannot be its own parent", domain.ErrInvalidInput)
		}
		tag, err := r.pool.Exec(ctx, `
			UPDATE public.t_menu
			SET menu_name = $2,
			    form_name = NULLIF($3, ''),
			    menu_url = NULLIF($4, ''),
			    web_route = NULLIF($5, ''),
			    is_web_enabled = $6,
			    parent_id = $7,
			    menu_order = $8,
			    is_active = $9,
			    menu_icon = NULLIF($10, ''),
			    updated_by = $11,
			    updated_at = NOW()
			WHERE menu_id = $1
		`, in.MenuID, name, formName, menuURL, webRoute, isWebEnabled, parentPtr, in.MenuOrder, in.IsActive, strings.TrimSpace(in.MenuIcon), truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_menu: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil, domain.ErrNotFound
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_menu (menu_name, form_name, menu_url, web_route, is_web_enabled, parent_id, menu_order, is_active, menu_icon, created_by, created_at)
			VALUES ($1, NULLIF($2, ''), NULLIF($3, ''), NULLIF($4, ''), $5, $6, $7, $8, NULLIF($9, ''), $10, NOW())
			RETURNING menu_id
		`, name, formName, menuURL, webRoute, isWebEnabled, parentPtr, in.MenuOrder, in.IsActive, strings.TrimSpace(in.MenuIcon), truncateString(actor, 50)).Scan(&savedID)
		if err != nil {
			return nil, fmt.Errorf("insert t_menu: %w", err)
		}
	}

	return &domain.BackofficeMenuItem{
		MenuID:       savedID,
		ParentID:     parentPtr,
		MenuName:     name,
		FormName:     strPtrNonEmpty(formName),
		MenuURL:      strPtrNonEmpty(menuURL),
		WebRoute:     webRoute,
		IsWebEnabled: isWebEnabled,
		MenuOrder:    in.MenuOrder,
		IsActive:     in.IsActive,
	}, nil
}

// StandardizeMenus re-normalizes sequential menu_order (1..N) per parent group and fixes canonical parent_id/web_route mappings.
func (r *BackofficeRepository) StandardizeMenus(ctx context.Context, actor string) (int, error) {
	canonicalParentByForm := map[string]int64{
		"frmproduk": 5, "frmmasterkategori": 5, "frmmasterpaketbundling": 5, "frmmasterpaket": 5,
		"frmprinttagprice": 5, "frmmastermember": 5, "frmmastersuplier": 5, "frmmasterwiraniaga": 5,
		"frmmasterbank": 5, "frmsettingpayment": 5,
		"frmmasterpromosinew": 35, "frmmasterevent": 35,
		"frmpenjualanpameran": 6, "frmpembelian": 6, "frmreturpameran": 6, "frmstokopname": 6,
		"frmdashboard": 7, "frmreportpenjualan": 7, "frmreportpenjualandetail": 7,
		"frmreportpenjualantotal": 7, "frmreportpenjualanavg": 7, "frmreportprofit": 7,
		"frmreporthutang": 7, "frmreportstok": 7, "frmhistorystok": 7,
		"frmmastertenant": 40, "frmmasterentity": 40, "frmmasterbranch": 40, "frmmasteroutlet": 40,
		"frmsettingtoko": 8, "frmsettingglobal": 8, "frmadminsettingkasir": 8, "frmmasterterminal": 8,
		"frmsettingcfd": 8, "frmsettingcommunication": 8, "frmsettinghardware": 8, "frmchangepassword": 8,
		"frmmasteruser": 9, "frmsettingakses": 9, "frmmastermenu": 9, "frmauditlog": 9,
		"frmsystemlog": 9, "frmqueryconsole": 9, "frmentryupdate": 9, "frmbackupdb": 9, "frmrestoredb": 9,
	}

	var updated int
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT menu_id, parent_id, menu_url, form_name, COALESCE(BTRIM(web_route), '')
			FROM public.t_menu
			WHERE is_active = TRUE
			ORDER BY parent_id NULLS FIRST, COALESCE(menu_order, 0) ASC, menu_id ASC
		`)
		if err != nil {
			return err
		}
		type rowInfo struct {
			id     int64
			parent *int64
			url    *string
			form   *string
			route  string
		}
		var list []rowInfo
		for rows.Next() {
			var ri rowInfo
			if err := rows.Scan(&ri.id, &ri.parent, &ri.url, &ri.form, &ri.route); err != nil {
				rows.Close()
				return err
			}
			list = append(list, ri)
		}
		rows.Close()

		byGroup := make(map[int64][]int64)
		for _, ri := range list {
			fk := strings.ToLower(ExtractFormKey(ri.url, ri.form))
			targetParent := ri.parent
			if fk != "" {
				if cp, ok := canonicalParentByForm[fk]; ok {
					cpCopy := cp
					targetParent = &cpCopy
				}
				cleanForm := ExtractFormKey(ri.url, ri.form)
				cleanURL := "Retail." + cleanForm
				cleanRoute := ResolveMenuWebRoute(fk)
				if cleanRoute != "" && !strings.HasPrefix(cleanRoute, "/backoffice/module/") {
					_, _ = tx.Exec(ctx, `
						UPDATE public.t_menu
						SET parent_id = $2, form_name = $3, menu_url = $4, web_route = $5, updated_by = $6, updated_at = NOW()
						WHERE menu_id = $1
					`, ri.id, targetParent, cleanForm, cleanURL, cleanRoute, truncateString(actor, 50))
					updated++
				}
			}
			gKey := int64(0)
			if targetParent != nil {
				gKey = *targetParent
			}
			byGroup[gKey] = append(byGroup[gKey], ri.id)
		}

		// Re-sequence menu_order 1..N within each parent group cleanly
		for _, ids := range byGroup {
			for idx, mid := range ids {
				_, _ = tx.Exec(ctx, `UPDATE public.t_menu SET menu_order = $2 WHERE menu_id = $1`, mid, idx+1)
			}
		}
		return nil
	})
	return updated, err
}

// DeleteMenu ports frmMasterMenu.vb bt_Delete_Data atomically (clears child & role access references).
func (r *BackofficeRepository) DeleteMenu(ctx context.Context, menuID int64) error {
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		_, _ = tx.Exec(ctx, `DELETE FROM public.t_role_menu_access WHERE menu_id = $1 OR menu_id IN (SELECT menu_id FROM public.t_menu WHERE parent_id = $1)`, menuID)
		_, _ = tx.Exec(ctx, `DELETE FROM public.t_menu WHERE parent_id = $1`, menuID)
		tag, err := tx.Exec(ctx, `DELETE FROM public.t_menu WHERE menu_id = $1`, menuID)
		if err != nil {
			return fmt.Errorf("delete t_menu: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		return nil
	})
}

// GetRoleMenuAccessMatrix ports frmSettingAkses.vb LoadMenuAccess.
func (r *BackofficeRepository) GetRoleMenuAccessMatrix(ctx context.Context, roleID int64) ([]domain.BackofficeMenuItem, error) {
	query := fmt.Sprintf(`
		SELECT
			m.menu_id,
			m.parent_id,
			p.menu_name,
			m.menu_name,
			m.menu_url,
			m.form_name,
			COALESCE(BTRIM(m.web_route), ''),
			COALESCE(m.is_web_enabled, true),
			COALESCE(m.menu_order, 0),
			%s,
			COALESCE(r.can_view, false),
			COALESCE(r.can_add, false),
			COALESCE(r.can_edit, false),
			COALESCE(r.can_delete, false)
		FROM public.t_menu m
		LEFT JOIN public.t_menu p ON p.menu_id = m.parent_id
		LEFT JOIN public.t_role_menu_access r ON m.menu_id = r.menu_id AND r.role_id = $1
		WHERE %s
		ORDER BY m.parent_id NULLS FIRST, COALESCE(m.menu_order, 0) ASC, m.menu_id ASC
	`, sqlBoolExpr("m.is_active"), sqlBoolExpr("m.is_active"))

	rows, err := r.pool.Query(ctx, query, roleID)
	if err != nil {
		return nil, fmt.Errorf("get role menu access matrix: %w", err)
	}
	defer rows.Close()

	items := make([]domain.BackofficeMenuItem, 0)
	for rows.Next() {
		var m domain.BackofficeMenuItem
		if err := rows.Scan(
			&m.MenuID, &m.ParentID, &m.ParentName, &m.MenuName,
			&m.MenuURL, &m.FormName, &m.WebRoute, &m.IsWebEnabled, &m.MenuOrder, &m.IsActive,
			&m.CanView, &m.CanAdd, &m.CanEdit, &m.CanDelete,
		); err != nil {
			return nil, err
		}
		if m.WebRoute == "" {
			fk := ExtractFormKey(m.MenuURL, m.FormName)
			m.WebRoute = ResolveMenuWebRoute(fk)
		}
		items = append(items, m)
	}
	return items, rows.Err()
}

// SaveRoleMenuAccessMatrix ports frmSettingAkses.vb bt_Save_Data atomically (plus optional access_mode & default_landing).
func (r *BackofficeRepository) SaveRoleMenuAccessMatrix(ctx context.Context, roleID int64, in domain.SaveRoleMenuAccessInput, actor string) error {
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if strings.TrimSpace(in.AccessMode) != "" {
			mode, landing := domain.NormalizeRolePortalMode(
				roleID,
				strings.ToUpper(strings.TrimSpace(in.AccessMode)),
				strings.ToUpper(strings.TrimSpace(in.DefaultLanding)),
			)
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_user_role
				SET access_mode = $2,
				    default_landing = $3
				WHERE role_id = $1
			`, roleID, mode, landing); err != nil {
				return fmt.Errorf("update role portal mode: %w", err)
			}
		}

		if _, err := tx.Exec(ctx, `DELETE FROM public.t_role_menu_access WHERE role_id = $1`, roleID); err != nil {
			return fmt.Errorf("clear t_role_menu_access: %w", err)
		}
		for _, it := range in.Items {
			canView := it.CanView || it.CanAdd || it.CanEdit || it.CanDelete
			if !canView {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
				VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7)
			`, roleID, it.MenuID, canView, it.CanAdd, it.CanEdit, it.CanDelete, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_role_menu_access: %w", err)
			}
		}
		return nil
	})
}

// --- Company Setup CRUD (t_org_tenant, t_org_entity, t_org_branch) ---

func (r *BackofficeRepository) UpsertTenant(ctx context.Context, in domain.TenantUpsertInput, actor string) (*domain.OrgTenantOption, error) {
	code := strings.TrimSpace(in.TenantCode)
	name := strings.TrimSpace(in.TenantName)
	curr := strings.TrimSpace(in.BaseCurrencyCode)
	if curr == "" {
		curr = "IDR"
	}
	var id int64
	if in.TenantID > 0 {
		id = in.TenantID
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_org_tenant
			SET tenant_code = $2, tenant_name = $3, tenant_type = NULLIF($4, ''),
			    base_currency_code = $5, brand_name = NULLIF($6, ''), legal_name = NULLIF($7, ''),
			    is_active = $8, updated_by = $9, updated_at = NOW()
			WHERE tenant_id = $1
		`, id, code, name, strings.TrimSpace(in.TenantType), curr, strings.TrimSpace(in.BrandName), strings.TrimSpace(in.LegalName), in.IsActive, truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_org_tenant: %w", err)
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_org_tenant (tenant_code, tenant_name, tenant_type, base_currency_code, brand_name, legal_name, is_active, created_by, created_at)
			VALUES ($1, $2, NULLIF($3, ''), $4, NULLIF($5, ''), NULLIF($6, ''), $7, $8, NOW())
			RETURNING tenant_id
		`, code, name, strings.TrimSpace(in.TenantType), curr, strings.TrimSpace(in.BrandName), strings.TrimSpace(in.LegalName), in.IsActive, truncateString(actor, 50)).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert t_org_tenant: %w", err)
		}
	}
	return &domain.OrgTenantOption{TenantID: id, TenantCode: code, TenantName: name}, nil
}

func (r *BackofficeRepository) UpsertEntity(ctx context.Context, in domain.EntityUpsertInput, actor string) (*domain.OrgEntityOption, error) {
	code := strings.TrimSpace(in.EntityCode)
	name := strings.TrimSpace(in.EntityName)
	curr := strings.TrimSpace(in.BaseCurrencyCode)
	if curr == "" {
		curr = "IDR"
	}
	var id int64
	if in.EntityID > 0 {
		id = in.EntityID
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_org_entity
			SET tenant_id = $2, entity_code = $3, entity_name = $4, legal_name = NULLIF($5, ''),
			    npwp = NULLIF($6, ''), base_currency_code = $7, is_active = $8, updated_by = $9, updated_at = NOW()
			WHERE entity_id = $1
		`, id, in.TenantID, code, name, strings.TrimSpace(in.LegalName), strings.TrimSpace(in.NPWP), curr, in.IsActive, truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_org_entity: %w", err)
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_org_entity (tenant_id, entity_code, entity_name, legal_name, npwp, base_currency_code, is_active, created_by, created_at)
			VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6, $7, $8, NOW())
			RETURNING entity_id
		`, in.TenantID, code, name, strings.TrimSpace(in.LegalName), strings.TrimSpace(in.NPWP), curr, in.IsActive, truncateString(actor, 50)).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert t_org_entity: %w", err)
		}
	}
	return &domain.OrgEntityOption{EntityID: id, TenantID: in.TenantID, EntityCode: code, EntityName: name}, nil
}

func (r *BackofficeRepository) UpsertBranch(ctx context.Context, in domain.BranchUpsertInput, actor string) (*domain.OrgBranchOption, error) {
	code := strings.TrimSpace(in.BranchCode)
	name := strings.TrimSpace(in.BranchName)
	var id int64
	if in.BranchID > 0 {
		id = in.BranchID
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_org_branch
			SET entity_id = $2, branch_code = $3, branch_name = $4, branch_type = NULLIF($5, ''),
			    cost_center_code = NULLIF($6, ''), is_active = $7, updated_by = $8, updated_at = NOW()
			WHERE branch_id = $1
		`, id, in.EntityID, code, name, strings.TrimSpace(in.BranchType), strings.TrimSpace(in.CostCenterCode), in.IsActive, truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_org_branch: %w", err)
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_org_branch (entity_id, branch_code, branch_name, branch_type, cost_center_code, is_active, created_by, created_at)
			VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6, $7, NOW())
			RETURNING branch_id
		`, in.EntityID, code, name, strings.TrimSpace(in.BranchType), strings.TrimSpace(in.CostCenterCode), in.IsActive, truncateString(actor, 50)).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert t_org_branch: %w", err)
		}
	}
	return &domain.OrgBranchOption{BranchID: id, EntityID: in.EntityID, BranchCode: code, BranchName: name}, nil
}

// --- Migrated Master Data & Operational Read/Write Repositories ---

func (r *BackofficeRepository) ListCustomers(ctx context.Context, q string, limit int) ([]domain.Customer, error) {
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	like := "%" + strings.TrimSpace(q) + "%"
	rows, err := r.pool.Query(ctx, `
		SELECT `+customerSelectColumns+`
		FROM public.t_customer c
		LEFT JOIN public.t_customer_membership cm ON cm.customer_id = c.customer_id
		LEFT JOIN public.t_membership m ON m.membership_id = cm.membership_id
		WHERE $1 = '' OR c.kode_customer ILIKE $2 OR c.nama_customer ILIKE $2 OR COALESCE(c.telepon_customer, '') ILIKE $2
		ORDER BY c.nama_customer ASC
		LIMIT $3
	`, strings.TrimSpace(q), like, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.Customer, 0)
	for rows.Next() {
		c, err := scanCustomer(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertCustomer(ctx context.Context, in domain.CustomerUpsertInput, actor string) (*domain.Customer, error) {
	yn := func(b bool) string {
		if b {
			return "Y"
		}
		return "N"
	}
	var id int64
	if in.CustomerID > 0 {
		id = in.CustomerID
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_customer
			SET kode_customer = $2, nama_customer = $3, alamat_customer = NULLIF($4, ''),
			    telepon_customer = NULLIF($5, ''), is_employee = $6, is_institution = $7,
			    is_member = $8, remark = NULLIF($9, ''), updated_by = $10, updated_at = NOW()
			WHERE customer_id = $1
		`, id, strings.TrimSpace(in.KodeCustomer), strings.TrimSpace(in.NamaCustomer),
			strings.TrimSpace(in.AlamatCustomer), strings.TrimSpace(in.TeleponCustomer),
			yn(in.IsEmployee), yn(in.IsInstitution), yn(in.IsMember),
			strings.TrimSpace(in.Remark), truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_customer: %w", err)
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_customer (kode_customer, nama_customer, alamat_customer, telepon_customer, is_employee, is_institution, is_member, remark, created_by, created_at)
			VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), $5, $6, $7, NULLIF($8, ''), $9, NOW())
			RETURNING customer_id
		`, strings.TrimSpace(in.KodeCustomer), strings.TrimSpace(in.NamaCustomer),
			strings.TrimSpace(in.AlamatCustomer), strings.TrimSpace(in.TeleponCustomer),
			yn(in.IsEmployee), yn(in.IsInstitution), yn(in.IsMember),
			strings.TrimSpace(in.Remark), truncateString(actor, 50)).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert t_customer: %w", err)
		}
	}
	return &domain.Customer{
		CustomerID:    id,
		KodeCustomer:  strings.TrimSpace(in.KodeCustomer),
		NamaCustomer:  strings.TrimSpace(in.NamaCustomer),
		IsEmployee:    in.IsEmployee,
		IsInstitution: in.IsInstitution,
		IsMember:      in.IsMember,
	}, nil
}

func (r *BackofficeRepository) ListCategories(ctx context.Context) ([]domain.KategoriRow, error) {
	rows, err := r.pool.Query(ctx, `SELECT id_kategori, COALESCE(nama_kategori, '') FROM public.t_kategori ORDER BY nama_kategori ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.KategoriRow, 0)
	for rows.Next() {
		var k domain.KategoriRow
		if err := rows.Scan(&k.IDKategori, &k.NamaKategori); err != nil {
			return nil, err
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertCategory(ctx context.Context, id int64, name string) (*domain.KategoriRow, error) {
	n := strings.TrimSpace(name)
	if n == "" {
		return nil, fmt.Errorf("%w: nama_kategori is required", domain.ErrInvalidInput)
	}
	if id > 0 {
		_, err := r.pool.Exec(ctx, `UPDATE public.t_kategori SET nama_kategori = $2 WHERE id_kategori = $1`, id, n)
		if err != nil {
			return nil, err
		}
		return &domain.KategoriRow{IDKategori: id, NamaKategori: n}, nil
	}
	var newID int64
	if err := r.pool.QueryRow(ctx, `INSERT INTO public.t_kategori (nama_kategori) VALUES ($1) RETURNING id_kategori`, n).Scan(&newID); err != nil {
		return nil, err
	}
	return &domain.KategoriRow{IDKategori: newID, NamaKategori: n}, nil
}

func (r *BackofficeRepository) ListSuppliers(ctx context.Context) ([]domain.SuplierRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT kode_suplier, COALESCE(nama_suplier, ''), alamat_suplier, telepon_suplier, kontak_suplier, kota_suplier, email_suplier, `+sqlBoolExpr("is_active")+`
		FROM public.t_suplier
		ORDER BY nama_suplier ASC
		LIMIT 200
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.SuplierRow, 0)
	for rows.Next() {
		var s domain.SuplierRow
		if err := rows.Scan(&s.KodeSuplier, &s.NamaSuplier, &s.AlamatSuplier, &s.TeleponSuplier, &s.KontakSuplier, &s.KotaSuplier, &s.EmailSuplier, &s.IsActive); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertSupplier(ctx context.Context, in domain.SuplierRow) (*domain.SuplierRow, error) {
	code := strings.TrimSpace(in.KodeSuplier)
	name := strings.TrimSpace(in.NamaSuplier)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: kode_suplier and nama_suplier are required", domain.ErrInvalidInput)
	}
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_suplier
		SET nama_suplier = $2, alamat_suplier = $3, telepon_suplier = $4, kontak_suplier = $5,
		    kota_suplier = $6, email_suplier = $7, is_active = $8, updated_at = NOW()
		WHERE kode_suplier = $1
	`, code, name, in.AlamatSuplier, in.TeleponSuplier, in.KontakSuplier, in.KotaSuplier, in.EmailSuplier, in.IsActive)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		_, err = r.pool.Exec(ctx, `
			INSERT INTO public.t_suplier (kode_suplier, nama_suplier, alamat_suplier, telepon_suplier, kontak_suplier, kota_suplier, email_suplier, is_active, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
		`, code, name, in.AlamatSuplier, in.TeleponSuplier, in.KontakSuplier, in.KotaSuplier, in.EmailSuplier, in.IsActive)
		if err != nil {
			return nil, err
		}
	}
	return &in, nil
}

func (r *BackofficeRepository) ListBanks(ctx context.Context, activeOnly bool) ([]domain.BankRow, error) {
	whereClause := ""
	if activeOnly {
		whereClause = "WHERE " + sqlBoolExpr("is_active")
	}
	rows, err := r.pool.Query(ctx, `
		SELECT bank_id, COALESCE(bank_code, ''), COALESCE(bank_name, ''),
		       bank_branch, bank_account_name, bank_account_number,
		       bank_type, bank_qris_nmid, bank_qris_mid, bank_qris_mcc,
		       bank_qris_raw, bank_city, bank_postal_code, bank_pameran_id,
		       `+sqlBoolExpr("is_active")+`
		FROM public.t_bank
		`+whereClause+`
		ORDER BY bank_name ASC, bank_id ASC
		LIMIT 200
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.BankRow, 0)
	for rows.Next() {
		var b domain.BankRow
		if err := rows.Scan(
			&b.BankID, &b.BankCode, &b.BankName,
			&b.BankBranch, &b.BankAccountName, &b.BankAccountNumber,
			&b.BankType, &b.BankQrisNMID, &b.BankQrisMID, &b.BankQrisMCC,
			&b.BankQrisRaw, &b.BankCity, &b.BankPostalCode, &b.BankPameranID,
			&b.IsActive,
		); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListBankCodes(ctx context.Context, activeOnly bool) ([]domain.BankCodeRow, error) {
	whereClause := ""
	if activeOnly {
		whereClause = "WHERE " + sqlBoolExpr("is_active")
	}
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(bank_code, ''), COALESCE(bank_name, ''), category, `+sqlBoolExpr("is_active")+`
		FROM public.t_bank_kode
		`+whereClause+`
		ORDER BY bank_name ASC, bank_code ASC
		LIMIT 300
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.BankCodeRow, 0)
	for rows.Next() {
		var row domain.BankCodeRow
		if err := rows.Scan(&row.BankCode, &row.BankName, &row.Category, &row.IsActive); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// UpsertBank ports frmMasterBank.vb Save (INSERT/UPDATE into public.t_bank).
func (r *BackofficeRepository) UpsertBank(ctx context.Context, in domain.BankUpsertInput, actor string) (*domain.BankRow, error) {
	code := strings.TrimSpace(in.BankCode)
	name := strings.TrimSpace(in.BankName)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: bank_code and bank_name are required", domain.ErrInvalidInput)
	}
	bankType := strings.ToUpper(strings.TrimSpace(in.BankType))
	switch bankType {
	case "TRANSFER", "QRIS", "VA", "EWALLET":
	default:
		if strings.TrimSpace(in.BankQrisRaw) != "" {
			bankType = "QRIS"
		} else {
			bankType = "TRANSFER"
		}
	}

	var savedID int64
	if in.BankID > 0 {
		savedID = in.BankID
		tag, err := r.pool.Exec(ctx, `
			UPDATE public.t_bank
			SET bank_code = $2,
			    bank_name = $3,
			    bank_branch = NULLIF($4, ''),
			    bank_account_name = NULLIF($5, ''),
			    bank_account_number = NULLIF($6, ''),
			    bank_type = $7,
			    bank_qris_nmid = NULLIF($8, ''),
			    bank_qris_mid = NULLIF($9, ''),
			    bank_qris_mcc = NULLIF($10, ''),
			    bank_qris_raw = NULLIF($11, ''),
			    bank_city = NULLIF($12, ''),
			    bank_postal_code = NULLIF($13, ''),
			    is_active = $14,
			    updated_by = $15,
			    updated_at = NOW()
			WHERE bank_id = $1
		`, in.BankID, code, name, strings.TrimSpace(in.BankBranch), strings.TrimSpace(in.BankAccountName),
			strings.TrimSpace(in.BankAccountNumber), bankType, strings.TrimSpace(in.BankQrisNMID),
			strings.TrimSpace(in.BankQrisMID), strings.TrimSpace(in.BankQrisMCC), strings.TrimSpace(in.BankQrisRaw),
			strings.TrimSpace(in.BankCity), strings.TrimSpace(in.BankPostalCode), in.IsActive, truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_bank: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil, domain.ErrNotFound
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_bank (
				bank_code, bank_name, bank_branch, bank_account_name, bank_account_number,
				bank_type, bank_qris_nmid, bank_qris_mid, bank_qris_mcc, bank_qris_raw,
				bank_city, bank_postal_code, is_active, created_by, created_at, updated_by, updated_at
			)
			VALUES (
				$1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''),
				$6, NULLIF($7, ''), NULLIF($8, ''), NULLIF($9, ''), NULLIF($10, ''),
				NULLIF($11, ''), NULLIF($12, ''), $13, $14, NOW(), $14, NOW()
			)
			RETURNING bank_id
		`, code, name, strings.TrimSpace(in.BankBranch), strings.TrimSpace(in.BankAccountName),
			strings.TrimSpace(in.BankAccountNumber), bankType, strings.TrimSpace(in.BankQrisNMID),
			strings.TrimSpace(in.BankQrisMID), strings.TrimSpace(in.BankQrisMCC), strings.TrimSpace(in.BankQrisRaw),
			strings.TrimSpace(in.BankCity), strings.TrimSpace(in.BankPostalCode), in.IsActive, truncateString(actor, 50)).Scan(&savedID)
		if err != nil {
			return nil, fmt.Errorf("insert t_bank: %w", err)
		}
	}

	items, err := r.ListBanks(ctx, false)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].BankID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) SetBankActive(ctx context.Context, bankID int64, active bool, actor string) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_bank
		SET is_active = $2, updated_by = $3, updated_at = NOW()
		WHERE bank_id = $1
	`, bankID, active, truncateString(actor, 50))
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// ListPaymentMethods reads dynamically from public.t_pay_methode (with payment_active = 'Y'/'N'),
// enriched with public.t_lookup (category = 'payment_method') and public.pay_mstr metadata.
func (r *BackofficeRepository) ListPaymentMethods(ctx context.Context, activeOnly bool) ([]domain.PaymentMethodRow, error) {
	whereClause := ""
	if activeOnly {
		whereClause = "WHERE UPPER(BTRIM(COALESCE(pm.payment_active, 'N'))) = 'Y'"
	}
	rows, err := r.pool.Query(ctx, `
		SELECT
			pm.id_payment,
			COALESCE(BTRIM(pm.kode_payment), ''),
			COALESCE(BTRIM(pm.nama_payment), ''),
			UPPER(BTRIM(COALESCE(pm.cash_payment, 'N'))) = 'Y',
			COALESCE(BTRIM(pm.tax_status_payment), 'Y'),
			COALESCE(BTRIM(pm.tax_type_payment), 'E'),
			pm.kategory_payment,
			UPPER(BTRIM(COALESCE(pm.payment_active, 'N'))) = 'Y',
			COALESCE(m.is_need_bank, false),
			COALESCE(m.is_need_refno, false),
			COALESCE(m.service_fee, pm.service_payment, 0)::float8
		FROM public.t_pay_methode pm
		LEFT JOIN public.pay_mstr m
			ON BTRIM(COALESCE(m.pay_code, '')) = BTRIM(COALESCE(pm.kode_payment, ''))
			OR LOWER(BTRIM(COALESCE(m.pay_name, ''))) = LOWER(BTRIM(COALESCE(pm.nama_payment, '')))
		`+whereClause+`
		ORDER BY pm.id_payment ASC
		LIMIT 100
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	// Preload t_lookup(category='payment_method') to map lookup_id -> t_penjualan_master.kode_payment.
	lookupByCode := make(map[string]int)
	if lRows, lErr := r.pool.Query(ctx, `
		SELECT lookup_id, LOWER(BTRIM(COALESCE(lookup_code, '')))
		FROM public.t_lookup
		WHERE category = 'payment_method' AND `+sqlBoolExpr("is_active")+`
	`); lErr == nil {
		for lRows.Next() {
			var lid int
			var lcode string
			if lRows.Scan(&lid, &lcode) == nil && lcode != "" {
				lookupByCode[lcode] = lid
			}
		}
		lRows.Close()
	}

	out := make([]domain.PaymentMethodRow, 0)
	for rows.Next() {
		var p domain.PaymentMethodRow
		if err := rows.Scan(
			&p.PayID, &p.PayCode, &p.PayName,
			&p.CashPayment, &p.TaxStatus, &p.TaxType, &p.PayCategory,
			&p.IsActive, &p.IsNeedBank, &p.IsNeedRefno, &p.ServiceFee,
		); err != nil {
			return nil, err
		}
		p.MethodKey = normalizePaymentMethod(p.PayName)
		if p.MethodKey == domain.PaymentMethodCash && strings.TrimSpace(p.PayCode) != "" && p.PayCode != "01" {
			p.MethodKey = normalizePaymentMethod(p.PayCode)
		}
		if lid, ok := lookupByCode[p.MethodKey]; ok {
			v := lid
			p.LookupID = &v
		}
		// Smart defaults matching legacy frmPenjualanPameran operational flow
		switch p.MethodKey {
		case domain.PaymentMethodQRIS:
			p.IsNeedBank = true
		case domain.PaymentMethodDebitCard, domain.PaymentMethodCreditCard, domain.PaymentMethodTransfer:
			p.IsNeedBank = true
			p.IsNeedRefno = true
		case domain.PaymentMethodDeduksi:
			p.RequiresEmployee = true
			p.IsNeedBank = false
			p.IsNeedRefno = false
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// UpsertPaymentMethod creates/updates a row in public.t_pay_methode (and syncs public.pay_mstr).
func (r *BackofficeRepository) UpsertPaymentMethod(ctx context.Context, in domain.PaymentMethodUpsertInput, actor string) (*domain.PaymentMethodRow, error) {
	code := strings.TrimSpace(in.PayCode)
	name := strings.TrimSpace(in.PayName)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: pay_code and pay_name are required", domain.ErrInvalidInput)
	}
	activeFlag := "N"
	if in.IsActive {
		activeFlag = "Y"
	}
	cashFlag := "N"
	if in.CashPayment {
		cashFlag = "Y"
	}
	taxStatus := strings.ToUpper(strings.TrimSpace(in.TaxStatus))
	if taxStatus == "" {
		taxStatus = "Y"
	}
	taxType := strings.ToUpper(strings.TrimSpace(in.TaxType))
	if taxType == "" {
		taxType = "E"
	}
	cat := strings.ToUpper(strings.TrimSpace(in.PayCategory))
	switch cat {
	case "CASH", "BANK", "QRIS", "EWALLET", "OTHER":
	default:
		switch normalizePaymentMethod(name) {
		case domain.PaymentMethodCash:
			cat = "CASH"
		case domain.PaymentMethodQRIS:
			cat = "QRIS"
		case domain.PaymentMethodEWallet:
			cat = "EWALLET"
		case domain.PaymentMethodDeduksi:
			cat = "OTHER"
		default:
			cat = "BANK"
		}
	}

	var savedID int64
	if in.PayID > 0 {
		savedID = in.PayID
		tag, err := r.pool.Exec(ctx, `
			UPDATE public.t_pay_methode
			SET kode_payment = $2,
			    nama_payment = $3,
			    cash_payment = $4,
			    tax_status_payment = $5,
			    tax_type_payment = $6,
			    service_payment = $7,
			    payment_active = $8,
			    kategory_payment = $9
			WHERE id_payment = $1
		`, in.PayID, code, name, cashFlag, taxStatus, taxType, int(in.ServiceFee), activeFlag, cat)
		if err != nil {
			return nil, fmt.Errorf("update t_pay_methode: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil, domain.ErrNotFound
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_pay_methode (
				id_payment, kode_payment, nama_payment, cash_payment,
				tax_status_payment, tax_type_payment, service_payment,
				payment_active, kategory_payment
			)
			VALUES (
				COALESCE((SELECT MAX(id_payment) FROM public.t_pay_methode), 0) + 1,
				$1, $2, $3, $4, $5, $6, $7, $8
			)
			RETURNING id_payment
		`, code, name, cashFlag, taxStatus, taxType, int(in.ServiceFee), activeFlag, cat).Scan(&savedID)
		if err != nil {
			return nil, fmt.Errorf("insert t_pay_methode: %w", err)
		}
	}

	// Best-effort sync to pay_mstr (for legacy metadata flags)
	_, _ = r.pool.Exec(ctx, `
		UPDATE public.pay_mstr
		SET pay_name = $2, pay_category = $3, is_need_bank = $4, is_need_refno = $5,
		    service_fee = $6, is_active = $7, updated_by = $8, updated_at = NOW()
		WHERE BTRIM(COALESCE(pay_code, '')) = $1
	`, code, name, cat, in.IsNeedBank, in.IsNeedRefno, in.ServiceFee, in.IsActive, truncateString(actor, 50))

	items, err := r.ListPaymentMethods(ctx, false)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].PayID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) SetPaymentMethodActive(ctx context.Context, payID int64, active bool, actor string) error {
	activeFlag := "N"
	if active {
		activeFlag = "Y"
	}
	var payCode string
	err := r.pool.QueryRow(ctx, `
		UPDATE public.t_pay_methode
		SET payment_active = $2
		WHERE id_payment = $1
		RETURNING COALESCE(BTRIM(kode_payment), '')
	`, payID, activeFlag).Scan(&payCode)
	if err != nil {
		if err == pgx.ErrNoRows {
			return domain.ErrNotFound
		}
		return err
	}
	if payCode != "" {
		_, _ = r.pool.Exec(ctx, `
			UPDATE public.pay_mstr
			SET is_active = $2, updated_by = $3, updated_at = NOW()
			WHERE BTRIM(COALESCE(pay_code, '')) = $1
		`, payCode, active, truncateString(actor, 50))
	}
	return nil
}

// GetPOSPaymentConfig returns active payment methods (t_pay_methode WHERE payment_active='Y'),
// active merchant banks/QRIS (t_bank WHERE is_active=true), and active bank codes (t_bank_kode).
func (r *BackofficeRepository) GetPOSPaymentConfig(ctx context.Context) (*domain.POSPaymentConfigResult, error) {
	methods, err := r.ListPaymentMethods(ctx, true)
	if err != nil {
		return nil, err
	}
	banks, err := r.ListBanks(ctx, true)
	if err != nil {
		return nil, err
	}
	bankCodes, err := r.ListBankCodes(ctx, true)
	if err != nil {
		bankCodes = []domain.BankCodeRow{}
	}
	return &domain.POSPaymentConfigResult{
		PaymentMethods: methods,
		Banks:          banks,
		BankCodes:      bankCodes,
	}, nil
}

// GetPOSSalesContext loads Store/Event sales types, active/ongoing t_event rows with PIC (t_sales) &
// aggregated Promos (t_event_promotion + t_promotion), active PIC list, and active promotions/vouchers.
func (r *BackofficeRepository) GetPOSSalesContext(ctx context.Context) (*domain.POSSalesContextResult, error) {
	res := &domain.POSSalesContextResult{
		SalesTypes:   []domain.SalesTypeOption{},
		Events:       []domain.POSEventOption{},
		PICs:         []domain.EventPICOption{},
		ActivePromos: []domain.POSActivePromoOption{},
	}

	// 1. Sales Types from public.t_lookup (category = 'sales_type') — default Store (18)
	stRows, err := r.pool.Query(ctx, `
		SELECT lookup_id, COALESCE(BTRIM(lookup_code), ''), COALESCE(BTRIM(lookup_value), ''), `+sqlBoolExpr("is_active")+`
		FROM public.t_lookup
		WHERE category = 'sales_type' AND `+sqlBoolExpr("is_active")+`
		ORDER BY lookup_id ASC
	`)
	if err == nil {
		for stRows.Next() {
			var opt domain.SalesTypeOption
			if stRows.Scan(&opt.ID, &opt.Code, &opt.Name, &opt.IsActive) == nil {
				lc := strings.ToLower(opt.Code + " " + opt.Name)
				opt.IsEvent = strings.Contains(lc, "event") || strings.Contains(lc, "pameran") || strings.Contains(lc, "exhibition")
				res.SalesTypes = append(res.SalesTypes, opt)
			}
		}
		stRows.Close()
	}
	if len(res.SalesTypes) == 0 {
		res.SalesTypes = []domain.SalesTypeOption{
			{ID: 18, Code: "toko", Name: "Store", IsEvent: false, IsActive: true},
			{ID: 19, Code: "event", Name: "Event", IsEvent: true, IsActive: true},
			{ID: 20, Code: "pameran", Name: "Exhibition / Pameran", IsEvent: true, IsActive: true},
		}
	}

	// 2. Active/ongoing Events today (WIB) — mengurutkan sesi yang sedang LIVE di jam saat ini paling atas
	evRows, err := r.pool.Query(ctx, `
		SELECT
			a.event_id,
			COALESCE(BTRIM(a.kode_event), ''),
			COALESCE(BTRIM(a.nama_event), ''),
			a.event_desc,
			TO_CHAR(a.event_start_date, 'YYYY-MM-DD'),
			TO_CHAR(a.event_end_date, 'YYYY-MM-DD'),
			COALESCE(a.is_all_day, true),
			TO_CHAR(a.event_start_time, 'HH24:MI'),
			TO_CHAR(a.event_end_time, 'HH24:MI'),
			(
				COALESCE(a.is_all_day, true) = true
				OR (
					(a.event_start_time IS NULL OR `+sqlLocalTimeWIB+` >= a.event_start_time)
					AND (a.event_end_time IS NULL OR `+sqlLocalTimeWIB+` <= a.event_end_time)
				)
			) AS is_live_now,
			COALESCE(st.lookup_value, a.event_status, 'Aktif'),
			`+sqlBoolExpr("a.is_current_event")+`,
			a.event_sls_id,
			sl.nama_customer,
			COALESCE(a.event_sls_comm_prctg, 0)::float8,
			ev_promo.promotion_id,
			ev_promo.promotion_name,
			a.event_cst_id,
			ct.kode_customer,
			ct.nama_customer,
			ct.telepon_customer
		FROM public.t_event a
		LEFT JOIN public.t_lookup st ON a.event_stts = st.lookup_id
		LEFT JOIN public.t_sales b ON a.event_sls_id = b.sales_id
		LEFT JOIN public.t_customer sl ON b.customer_id = sl.customer_id
		LEFT JOIN LATERAL (
			SELECT
				MIN(ep.promotion_id)::bigint AS promotion_id,
				NULLIF(STRING_AGG(DISTINCT pr.promotion_name, ', ' ORDER BY pr.promotion_name), '') AS promotion_name
			FROM public.t_event_promotion ep
			INNER JOIN public.t_promotion pr ON pr.promotion_id = ep.promotion_id
			WHERE ep.event_id = a.event_id
			  AND COALESCE(pr.is_active, false) = true
			  AND COALESCE(pr.is_deleted, false) = false
		) ev_promo ON true
		LEFT JOIN public.t_customer ct ON a.event_cst_id = ct.customer_id
		WHERE COALESCE(a.is_active, true) = true
		  AND a.event_closed_at IS NULL
		  AND LOWER(COALESCE(a.event_status, 'Aktif')) NOT IN ('closed', 'selesai', 'batal', 'cancelled', 'nonaktif')
		  AND (a.event_start_date IS NULL OR a.event_start_date <= `+sqlLocalDateWIB+`)
		  AND COALESCE(a.event_end_date, a.event_start_date) >= `+sqlLocalDateWIB+`
		ORDER BY
			is_live_now DESC,
			`+sqlBoolExpr("a.is_current_event")+` DESC,
			a.event_start_time ASC NULLS FIRST,
			a.event_end_date ASC NULLS LAST,
			a.event_id DESC
		LIMIT 100
	`)
	if err == nil {
		for evRows.Next() {
			var ev domain.POSEventOption
			if evRows.Scan(
				&ev.EventID, &ev.KodeEvent, &ev.NamaEvent, &ev.EventDesc,
				&ev.EventStartDate, &ev.EventEndDate,
				&ev.IsAllDay, &ev.EventStartTime, &ev.EventEndTime, &ev.IsLiveNow,
				&ev.EventStatus, &ev.IsCurrentEvent,
				&ev.EventSalesID, &ev.PICName, &ev.CommPercentage,
				&ev.PromotionID, &ev.PromotionName,
				&ev.EventCustID, &ev.CustKode, &ev.CustName, &ev.CustPhone,
			) == nil {
				res.Events = append(res.Events, ev)
			}
		}
		evRows.Close()
	}

	// 3. Active PIC Event options (from public.t_sales -> public.t_customer)
	picRows, err := r.pool.Query(ctx, `
		SELECT
			s.sales_id,
			s.customer_id,
			COALESCE(c.kode_customer, ''),
			COALESCE(c.nama_customer, ''),
			COALESCE(NULLIF(BTRIM(s.pic_type), ''), 'KARYAWAN'),
			COALESCE(s.default_commission_pct, 0)::float8,
			s.assigned_area
		FROM public.t_sales s
		INNER JOIN public.t_customer c ON c.customer_id = s.customer_id
		WHERE `+sqlBoolExpr("s.is_active")+`
		ORDER BY c.nama_customer ASC
		LIMIT 150
	`)
	if err == nil {
		for picRows.Next() {
			var pic domain.EventPICOption
			if picRows.Scan(
				&pic.SalesID, &pic.CustomerID, &pic.KodeCustomer,
				&pic.NamaPIC, &pic.PICType, &pic.DefaultCommPct, &pic.AssignedArea,
			) == nil {
				res.PICs = append(res.PICs, pic)
			}
		}
		picRows.Close()
	}

	// 4. Active Promotions & Discount Rules (t_discount_rules + t_promo)
	if drRows, drErr := r.pool.Query(ctx, `
		SELECT discount_id, COALESCE(BTRIM(discount_code), ''), COALESCE(discount_name, ''),
		       COALESCE(discount_type, 'percentage'), COALESCE(discount_value, 0)::float8,
		       COALESCE(customer_group, 'all')
		FROM public.t_discount_rules
		WHERE `+sqlBoolExpr("is_active")+`
		ORDER BY discount_id DESC
		LIMIT 30
	`); drErr == nil {
		for drRows.Next() {
			var p domain.POSActivePromoOption
			p.Source = "t_discount_rules"
			if drRows.Scan(&p.ID, &p.Code, &p.Name, &p.DiscountType, &p.DiscountValue, &p.CustomerGroup) == nil {
				res.ActivePromos = append(res.ActivePromos, p)
			}
		}
		drRows.Close()
	}
	if tpRows, tpErr := r.pool.Query(ctx, `
		SELECT promo_id, COALESCE(BTRIM(promo_code), ''), COALESCE(promo_name, ''),
		       COALESCE(discount_type, 'percentage'), COALESCE(discount_value, 0)::float8
		FROM public.t_promo
		WHERE `+sqlBoolExpr("is_active")+`
		ORDER BY promo_id DESC
		LIMIT 30
	`); tpErr == nil {
		for tpRows.Next() {
			var p domain.POSActivePromoOption
			p.Source = "t_promo"
			if tpRows.Scan(&p.ID, &p.Code, &p.Name, &p.DiscountType, &p.DiscountValue) == nil {
				res.ActivePromos = append(res.ActivePromos, p)
			}
		}
		tpRows.Close()
	}

	return res, nil
}

// CheckAndActivateEventSessions ports "Cek Sesi Event" from frmPenjualanPameran.vb (WIB consistent).
func (r *BackofficeRepository) CheckAndActivateEventSessions(ctx context.Context) (int64, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_event
		SET is_current_event = TRUE,
		    is_active = TRUE,
		    event_status = 'Aktif',
		    updated_at = NOW()
		WHERE LOWER(COALESCE(event_status, '')) = 'perencanaan'
		  AND event_start_date <= `+sqlLocalDateWIB+`
		  AND COALESCE(event_end_date, event_start_date) >= `+sqlLocalDateWIB+`
		  AND event_closed_at IS NULL
		  AND COALESCE(is_current_event, false) = false
	`)
	if err != nil {
		return 0, fmt.Errorf("check event sessions: %w", err)
	}
	return tag.RowsAffected(), nil
}

// QuickAddMember ports frmMemberQuickAdd.vb for POS cashiers:
// normalizes Indonesian phone (08... -> 628...), checks duplicate phone in t_customer,
// generates CST-yyMMxxxxx code, inserts into t_customer + Basic membership in t_customer_membership.
func (r *BackofficeRepository) QuickAddMember(ctx context.Context, in domain.QuickAddMemberInput, actor string) (*domain.Customer, error) {
	name := strings.TrimSpace(in.NamaCustomer)
	if name == "" {
		return nil, fmt.Errorf("%w: nama pelanggan wajib diisi", domain.ErrInvalidInput)
	}

	digits, phone62, phone08 := normalizeIndonesianPhoneDigits(in.TeleponCustomer)
	if digits == "" {
		return nil, fmt.Errorf("%w: nomor telepon wajib diisi", domain.ErrInvalidInput)
	}
	if !strings.HasPrefix(phone62, "62") || len(phone62) < 10 || len(phone62) > 15 {
		return nil, fmt.Errorf("%w: nomor telepon harus 10-15 digit (format 08... atau 628...)", domain.ErrInvalidInput)
	}

	// Check duplicate phone number (matches both 08... and 628...)
	var existingCode, existingName string
	err := r.pool.QueryRow(ctx, `
		SELECT kode_customer, nama_customer
		FROM public.t_customer
		WHERE REGEXP_REPLACE(COALESCE(telepon_customer, ''), '[^0-9]', '', 'g') IN ($1, $2)
		LIMIT 1
	`, phone62, phone08).Scan(&existingCode, &existingName)
	if err == nil && existingCode != "" {
		return nil, fmt.Errorf("%w: nomor telepon %s sudah terdaftar atas nama %s (%s)", domain.ErrInvalidInput, phone62, existingName, existingCode)
	}

	isMember := true
	if in.IsMember != nil {
		isMember = *in.IsMember
	}
	memFlag := "N"
	if isMember {
		memFlag = "Y"
	}
	instFlag := "N"
	if in.IsInstitution {
		instFlag = "Y"
	}

	var created domain.Customer
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		prefix := "CST-" + timeNowYYMM()
		var maxSuffix int
		_ = tx.QueryRow(ctx, `
			SELECT COALESCE(MAX(NULLIF(REGEXP_REPLACE(SUBSTRING(kode_customer FROM $2), '[^0-9]', '', 'g'), '')::int), 0)
			FROM public.t_customer
			WHERE kode_customer LIKE $1
		`, prefix+"%", len(prefix)+1).Scan(&maxSuffix)
		newCode := fmt.Sprintf("%s%05d", prefix, maxSuffix+1)

		var custID int64
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_customer (
				kode_customer, nama_customer, alamat_customer, telepon_customer,
				is_employee, is_institution, is_member, created_by, created_at
			)
			VALUES ($1, $2, NULLIF($3, ''), $4, 'N', $5, $6, $7, NOW())
			RETURNING customer_id
		`, newCode, truncateString(name, 100), strings.TrimSpace(in.AlamatCustomer), phone62, instFlag, memFlag, truncateString(actor, 50)).Scan(&custID); err != nil {
			return fmt.Errorf("insert quick-add t_customer: %w", err)
		}

		var memID int64 = 0
		memName := "Basic"
		if isMember {
			_, _ = tx.Exec(ctx, `
				INSERT INTO public.t_customer_membership (
					customer_id, membership_id, joined_at, total_spent, total_points, cashback_balance, is_active, created_at, created_by
				)
				VALUES ($1, 0, NOW(), 0, 0, 0, true, NOW(), $2)
				ON CONFLICT DO NOTHING
			`, custID, truncateString(actor, 50))
		}

		phoneCopy := phone62
		created = domain.Customer{
			CustomerID:       custID,
			KodeCustomer:     newCode,
			NamaCustomer:     name,
			AlamatCustomer:   strPtrNonEmpty(in.AlamatCustomer),
			TeleponCustomer:  &phoneCopy,
			IsEmployee:       false,
			IsInstitution:    in.IsInstitution,
			IsMember:         isMember,
			MembershipID:     &memID,
			MembershipName:   &memName,
			MembershipActive: isMember,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &created, nil
}

func (r *BackofficeRepository) ListTerminals(ctx context.Context) ([]domain.TerminalRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT terminal_id, COALESCE(terminal_code, ''), COALESCE(terminal_name, ''), outlet_id, machine_name, ip_address, `+sqlBoolExpr("is_active")+`
		FROM public.t_terminal
		ORDER BY terminal_code ASC
		LIMIT 100
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.TerminalRow, 0)
	for rows.Next() {
		var t domain.TerminalRow
		if err := rows.Scan(&t.TerminalID, &t.TerminalCode, &t.TerminalName, &t.OutletID, &t.MachineName, &t.IPAddress, &t.IsActive); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListStockLocations(ctx context.Context, kodeCabang string) ([]domain.StockLocationRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT sl.kode_cabang, sl.kode_produk, p.kode_barcode, COALESCE(p.nama_produk, sl.kode_produk),
		       COALESCE(sl.qty_fisik, 0)::float8, COALESCE(sl.qty_booked, 0)::float8,
		       (COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0))::float8,
		       sl.rak_display, COALESCE(p.harga, 0)::float8
		FROM public.t_stok_lokasi sl
		LEFT JOIN public.t_produk p ON p.kode_produk = sl.kode_produk
		WHERE $1 = '' OR LOWER(sl.kode_cabang) = LOWER($1)
		ORDER BY sl.kode_cabang ASC, p.nama_produk ASC
		LIMIT 300
	`, strings.TrimSpace(kodeCabang))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.StockLocationRow, 0)
	for rows.Next() {
		var row domain.StockLocationRow
		if err := rows.Scan(&row.KodeCabang, &row.KodeProduk, &row.KodeBarcode, &row.NamaProduk, &row.QtyFisik, &row.QtyBooked, &row.QtyAvailable, &row.RakDisplay, &row.Harga); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Fallback to live public.t_stok_pameran (629+ rows) when t_stok_lokasi has no entries yet.
	if len(out) == 0 {
		pRows, pErr := r.pool.Query(ctx, `
			SELECT COALESCE(sp.kode_pameran, 'PAMERAN'), sp.kode_barang, p.kode_barcode,
			       COALESCE(p.nama_produk, sp.kode_barang),
			       COALESCE(sp.jumlah, 0)::float8, 0::float8, COALESCE(sp.jumlah, 0)::float8,
			       NULL::text, COALESCE(p.harga, 0)::float8
			FROM public.t_stok_pameran sp
			LEFT JOIN public.t_produk p ON p.kode_produk = sp.kode_barang
			WHERE $1 = '' OR LOWER(COALESCE(sp.kode_pameran, '')) = LOWER($1)
			ORDER BY sp.jumlah DESC, p.nama_produk ASC
			LIMIT 300
		`, strings.TrimSpace(kodeCabang))
		if pErr == nil {
			defer pRows.Close()
			for pRows.Next() {
				var row domain.StockLocationRow
				if pRows.Scan(&row.KodeCabang, &row.KodeProduk, &row.KodeBarcode, &row.NamaProduk, &row.QtyFisik, &row.QtyBooked, &row.QtyAvailable, &row.RakDisplay, &row.Harga) == nil {
					out = append(out, row)
				}
			}
		}
	}
	return out, nil
}

func (r *BackofficeRepository) ListStockHistory(ctx context.Context, kodePameran string) ([]domain.StockHistoryRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(TO_CHAR(h.tanggal, 'YYYY-MM-DD HH24:MI'), ''),
		       COALESCE(h.no_transaksi, ''), COALESCE(h.kode_pameran, ''),
		       COALESCE(h.kode_produk, ''), COALESCE(p.nama_produk, h.kode_produk, ''),
		       COALESCE(h.jumlah, 0)::float8, COALESCE(h.keterangan, '')
		FROM public.t_stok_histori h
		LEFT JOIN public.t_produk p ON p.kode_produk = h.kode_produk
		WHERE $1 = '' OR LOWER(COALESCE(h.kode_pameran, '')) = LOWER($1)
		ORDER BY h.tanggal DESC NULLS LAST
		LIMIT 200
	`, strings.TrimSpace(kodePameran))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.StockHistoryRow, 0)
	for rows.Next() {
		var row domain.StockHistoryRow
		if err := rows.Scan(&row.Tanggal, &row.NoTransaksi, &row.KodePameran, &row.KodeProduk, &row.NamaProduk, &row.Jumlah, &row.Keterangan); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListPurchases(ctx context.Context) ([]domain.PembelianRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(no_faktur_beli, ''), COALESCE(TO_CHAR(tanggal, 'YYYY-MM-DD'), ''),
		       COALESCE(kode_cabang, ''), COALESCE(total_item, 0)::float8,
		       COALESCE(total_harga, 0)::float8, COALESCE(status, ''),
		       COALESCE(keterangan, ''), COALESCE(user_entry, '')
		FROM public.t_pembelian
		ORDER BY tanggal DESC NULLS LAST
		LIMIT 200
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.PembelianRow, 0)
	for rows.Next() {
		var row domain.PembelianRow
		if err := rows.Scan(&row.NoFakturBeli, &row.Tanggal, &row.KodeCabang, &row.TotalItem, &row.TotalHarga, &row.Status, &row.Keterangan, &row.UserEntry); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListReturns(ctx context.Context) ([]domain.ReturRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(nomor_retur, ''), COALESCE(TO_CHAR(tanggal, 'YYYY-MM-DD'), ''),
		       COALESCE(kode_pameran, ''), COALESCE(remark, ''), COALESCE(user_entry, '')
		FROM public.t_retur_master
		ORDER BY tanggal DESC NULLS LAST
		LIMIT 200
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.ReturRow, 0)
	for rows.Next() {
		var row domain.ReturRow
		if err := rows.Scan(&row.NomorRetur, &row.Tanggal, &row.KodePameran, &row.Remark, &row.UserEntry); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListSystemLogs(ctx context.Context) ([]domain.SystemLogRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(log_id, id, 0),
		       COALESCE(TO_CHAR(COALESCE(log_time, created_at), 'YYYY-MM-DD HH24:MI:SS'), ''),
		       COALESCE(username, ''),
		       COALESCE(module_name, ''),
		       COALESCE(event_category, ''),
		       COALESCE(event_description, ''),
		       COALESCE(error_message, '')
		FROM public.t_system_log
		ORDER BY COALESCE(log_time, created_at) DESC NULLS LAST
		LIMIT 150
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.SystemLogRow, 0)
	for rows.Next() {
		var row domain.SystemLogRow
		if err := rows.Scan(&row.LogID, &row.LogTime, &row.Username, &row.ModuleName, &row.EventCategory, &row.Description, &row.ErrorMessage); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func verifyStoredPassword(plain string, candidates ...*string) bool {
	isHex := func(s string) bool {
		for i := 0; i < len(s); i++ {
			c := s[i]
			if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
				return false
			}
		}
		return true
	}
	for _, candidate := range candidates {
		if candidate == nil || strings.TrimSpace(*candidate) == "" {
			continue
		}
		stored := strings.TrimSpace(*candidate)
		if strings.HasPrefix(stored, "$2a$") || strings.HasPrefix(stored, "$2b$") || strings.HasPrefix(stored, "$2y$") {
			if bcrypt.CompareHashAndPassword([]byte(stored), []byte(plain)) == nil {
				return true
			}
		} else if len(stored) == 64 && isHex(stored) {
			sum := sha256.Sum256([]byte(plain))
			if subtle.ConstantTimeCompare([]byte(strings.ToLower(stored)), []byte(hex.EncodeToString(sum[:]))) == 1 {
				return true
			}
		} else if len(stored) == 32 && isHex(stored) {
			sum := md5.Sum([]byte(plain))
			if subtle.ConstantTimeCompare([]byte(strings.ToLower(stored)), []byte(hex.EncodeToString(sum[:]))) == 1 {
				return true
			}
		} else if subtle.ConstantTimeCompare([]byte(stored), []byte(plain)) == 1 {
			return true
		}
	}
	return false
}

// ChangeOwnPassword ports frmChangePassword securely using bcrypt (supporting bcrypt/SHA-256/MD5/plaintext verification).
func (r *BackofficeRepository) ChangeOwnPassword(ctx context.Context, userID int64, oldPassword, newPassword, actor string) error {
	oldPw := strings.TrimSpace(oldPassword)
	newPw := strings.TrimSpace(newPassword)
	if len(newPw) < 4 {
		return fmt.Errorf("%w: password baru minimal 4 karakter", domain.ErrInvalidInput)
	}
	if oldPw == newPw {
		return fmt.Errorf("%w: password baru tidak boleh sama dengan password lama", domain.ErrInvalidInput)
	}

	var pwHash, pwLegacy *string
	err := r.pool.QueryRow(ctx, `
		SELECT password_hash, password
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1
	`, fmt.Sprintf("%d", userID)).Scan(&pwHash, &pwLegacy)
	if err != nil {
		if err == pgx.ErrNoRows {
			return domain.ErrNotFound
		}
		return err
	}

	if !verifyStoredPassword(oldPw, pwHash, pwLegacy) {
		return fmt.Errorf("%w: password lama tidak sesuai", domain.ErrInvalidCredentials)
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(newPw), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	// Use consistent text typing for $2 (bcrypt is 60 chars) to avoid PostgreSQL SQLSTATE 42P08
	hashedStr := string(hashed)
	_, err = r.pool.Exec(ctx, `
		UPDATE public.t_user
		SET password_hash = $2,
		    password = LEFT($2, 60),
		    updated_by = $3,
		    updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, fmt.Sprintf("%d", userID), hashedStr, truncateString(actor, 50))
	return err
}

// ChangeOwnPIN allows a logged-in user to update their 6-digit POS quick-login PIN after verifying current password.
func (r *BackofficeRepository) ChangeOwnPIN(ctx context.Context, userID int64, currentPassword, newPin, actor string) error {
	pin := strings.TrimSpace(newPin)
	if len(pin) != 6 {
		return fmt.Errorf("%w: PIN kasir harus tepat 6 digit angka", domain.ErrInvalidInput)
	}
	for i := 0; i < len(pin); i++ {
		if pin[i] < '0' || pin[i] > '9' {
			return fmt.Errorf("%w: PIN kasir hanya boleh berisi angka (0-9)", domain.ErrInvalidInput)
		}
	}

	uidStr := fmt.Sprintf("%d", userID)
	var pwHash, pwLegacy *string
	err := r.pool.QueryRow(ctx, `
		SELECT password_hash, password
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1
	`, uidStr).Scan(&pwHash, &pwLegacy)
	if err != nil {
		if err == pgx.ErrNoRows {
			return domain.ErrNotFound
		}
		return err
	}

	if !verifyStoredPassword(strings.TrimSpace(currentPassword), pwHash, pwLegacy) {
		return fmt.Errorf("%w: password saat ini tidak sesuai", domain.ErrInvalidCredentials)
	}

	// Prevent duplicate active PIN collision across users (frmLogin.vb DoLoginPIN)
	var existingUser string
	dupErr := r.pool.QueryRow(ctx, `
		SELECT COALESCE(user_name, '')
		FROM public.t_user
		WHERE BTRIM(COALESCE(pin_code, '')) = $1
		  AND BTRIM(user_id::text) <> $2
		  AND `+sqlBoolExpr("active")+`
		LIMIT 1
	`, pin, uidStr).Scan(&existingUser)
	if dupErr == nil && existingUser != "" {
		return fmt.Errorf("%w: PIN 6 digit tersebut sudah digunakan oleh user lain, silakan pilih kombinasi lain", domain.ErrInvalidInput)
	}

	_, err = r.pool.Exec(ctx, `
		UPDATE public.t_user
		SET pin_code = $2,
		    updated_by = $3,
		    updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, uidStr, pin, truncateString(actor, 50))
	return err
}

func strPtrNonEmpty(s string) *string {
	t := strings.TrimSpace(s)
	if t == "" {
		return nil
	}
	return &t
}

func timeNowYYMM() string {
	return time.Now().Format("0601")
}

func normalizeActiveDays(days []string) []string {
	valid := map[string]bool{
		"MON": true, "TUE": true, "WED": true, "THU": true, "FRI": true, "SAT": true, "SUN": true,
	}
	seen := make(map[string]bool, 7)
	out := make([]string, 0, 7)
	for _, d := range days {
		code := strings.ToUpper(strings.TrimSpace(d))
		if valid[code] && !seen[code] {
			seen[code] = true
			out = append(out, code)
		}
	}
	if len(out) == 0 {
		return []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
	}
	return out
}

// ListPromotionPrograms loads all non-deleted promotions from t_promotion + t_promotion_type +
// t_promotion_benefits (with reusable discount_id -> t_discount_rules) + t_promotion_products +
// t_promotion_customers + t_promotion_assignment + t_event_promotion.
func (r *BackofficeRepository) ListPromotionPrograms(ctx context.Context) ([]domain.PromotionProgramRow, []domain.PromotionTypeOption, error) {
	types := make([]domain.PromotionTypeOption, 0)
	if tRows, tErr := r.pool.Query(ctx, `SELECT promotion_type_id, COALESCE(promotion_type_name, '') FROM public.t_promotion_type ORDER BY promotion_type_id ASC`); tErr == nil {
		for tRows.Next() {
			var pt domain.PromotionTypeOption
			if tRows.Scan(&pt.PromotionTypeID, &pt.PromotionTypeName) == nil {
				types = append(types, pt)
			}
		}
		tRows.Close()
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			p.promotion_id,
			COALESCE(p.promotion_name, ''),
			p.description,
			COALESCE(p.promotion_type_id, 1),
			COALESCE(pt.promotion_type_name, 'Promo Produk'),
			COALESCE(TO_CHAR(p.start_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(p.end_date, 'YYYY-MM-DD'), ''),
			COALESCE(p.active_days, '["MON","TUE","WED","THU","FRI","SAT","SUN"]'::jsonb),
			TO_CHAR(p.start_time, 'HH24:MI:SS'),
			TO_CHAR(p.end_time, 'HH24:MI:SS'),
			COALESCE(p.is_active, false),
			COALESCE(p.print_di_nota, false),
			COALESCE(pb.benefit_type, 'discount'),
			pb.discount_id,
			dr.discount_name,
			COALESCE(pb.discount_percentage, 0)::float8,
			COALESCE(pb.discount_fixed_amount, 0)::float8,
			COALESCE(pb.cashback_amount, 0)::float8,
			pb.bogo_product_id,
			bp.nama_produk,
			COALESCE(pb.min_purchase_amount, 0)::float8,
			COALESCE(pb.max_discount_amount, 0)::float8,
			pb.remarks,
			COALESCE((SELECT ARRAY_AGG(DISTINCT pp.product_id) FROM public.t_promotion_products pp WHERE pp.promotion_id = p.promotion_id), ARRAY[]::varchar[]),
			COALESCE((SELECT ARRAY_AGG(DISTINCT pc.customer_id) FROM public.t_promotion_customers pc WHERE pc.promotion_id = p.promotion_id), ARRAY[]::varchar[]),
			COALESCE((SELECT ARRAY_AGG(DISTINCT pa.location_code) FROM public.t_promotion_assignment pa WHERE pa.kode_pameran = p.promotion_id), ARRAY[]::varchar[]),
			COALESCE((
				SELECT ARRAY_AGG(DISTINCT COALESCE(NULLIF(BTRIM(ep.event_code), ''), e.kode_event))
				FROM public.t_event_promotion ep
				LEFT JOIN public.t_event e ON e.event_id = ep.event_id
				WHERE ep.promotion_id = p.promotion_id
				  AND COALESCE(NULLIF(BTRIM(ep.event_code), ''), e.kode_event) IS NOT NULL
			), ARRAY[]::varchar[])
		FROM public.t_promotion p
		LEFT JOIN public.t_promotion_type pt ON pt.promotion_type_id = p.promotion_type_id
		LEFT JOIN LATERAL (
			SELECT * FROM public.t_promotion_benefits b WHERE b.promotion_id = p.promotion_id ORDER BY b.benefit_id ASC LIMIT 1
		) pb ON true
		LEFT JOIN public.t_discount_rules dr ON dr.discount_id = pb.discount_id
		LEFT JOIN public.t_produk bp ON bp.kode_produk = pb.bogo_product_id
		WHERE COALESCE(p.is_deleted, false) = false
		ORDER BY p.promotion_id DESC
		LIMIT 150
	`)
	if err != nil {
		return nil, types, fmt.Errorf("list promotion programs: %w", err)
	}
	defer rows.Close()

	out := make([]domain.PromotionProgramRow, 0)
	for rows.Next() {
		var row domain.PromotionProgramRow
		var activeDaysRaw []byte
		if err := rows.Scan(
			&row.PromotionID, &row.PromotionName, &row.Description,
			&row.PromotionTypeID, &row.PromotionTypeName,
			&row.StartDate, &row.EndDate, &activeDaysRaw, &row.StartTime, &row.EndTime,
			&row.IsActive, &row.PrintDiNota,
			&row.BenefitType, &row.DiscountID, &row.DiscountName,
			&row.DiscountPercentage, &row.DiscountFixedAmount, &row.CashbackAmount,
			&row.BogoProductID, &row.BogoProductName,
			&row.MinPurchaseAmount, &row.MaxDiscountAmount, &row.Remarks,
			&row.ProductIDs, &row.CustomerTargets, &row.LocationCodes, &row.EventCodes,
		); err != nil {
			return nil, types, err
		}
		if len(activeDaysRaw) > 0 {
			_ = json.Unmarshal(activeDaysRaw, &row.ActiveDays)
		}
		if len(row.ActiveDays) == 0 {
			row.ActiveDays = []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
		}
		out = append(out, row)
	}
	return out, types, rows.Err()
}

// UpsertPromotionProgram atomically persists a Bottom-Up Modular promotion scheme across
// t_promotion (evergreen end_date, active_days JSONB, start/end_time), t_promotion_benefits
// (with nullable reusable discount_id), t_promotion_products, t_promotion_customers,
// t_promotion_assignment, and t_event_promotion.
func (r *BackofficeRepository) UpsertPromotionProgram(ctx context.Context, in domain.PromotionProgramUpsertInput, actor string) (*domain.PromotionProgramRow, error) {
	name := strings.TrimSpace(in.PromotionName)
	if name == "" {
		return nil, fmt.Errorf("%w: promotion_name wajib diisi", domain.ErrInvalidInput)
	}
	startDate := strings.TrimSpace(in.StartDate)
	if startDate == "" {
		return nil, fmt.Errorf("%w: start_date wajib diisi", domain.ErrInvalidInput)
	}
	endDate := strings.TrimSpace(in.EndDate) // empty = evergreen (NULL)
	startTime := strings.TrimSpace(in.StartTime)
	endTime := strings.TrimSpace(in.EndTime)

	activeDays := normalizeActiveDays(in.ActiveDays)
	activeDaysJSON, _ := json.Marshal(activeDays)

	promoTypeID := in.PromotionTypeID
	if promoTypeID <= 0 {
		promoTypeID = 1
	}
	benefitType := strings.ToLower(strings.TrimSpace(in.BenefitType))
	switch benefitType {
	case "discount", "cashback", "bogo", "free_shipping", "voucher":
	default:
		benefitType = "discount"
	}
	benefitTypeID := 1
	switch benefitType {
	case "cashback":
		benefitTypeID = 2
	case "bogo":
		benefitTypeID = 3
	case "free_shipping":
		benefitTypeID = 4
	case "voucher":
		benefitTypeID = 5
	}

	// Only 'discount' and 'bogo' benefits link to t_discount_rules.discount_id (README §5A)
	var linkedDiscountID *int64
	if (benefitType == "discount" || benefitType == "bogo") && in.DiscountID != nil && *in.DiscountID > 0 {
		idCopy := *in.DiscountID
		linkedDiscountID = &idCopy
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.PromotionID > 0 {
			savedID = in.PromotionID
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_promotion
				SET promotion_name = $2,
				    description = NULLIF($3, ''),
				    promotion_type_id = $4,
				    start_date = $5::date,
				    end_date = NULLIF($6, '')::date,
				    active_days = $7::jsonb,
				    start_time = NULLIF($8, '')::time,
				    end_time = NULLIF($9, '')::time,
				    is_active = $10,
				    print_di_nota = $11,
				    updated_by = $12,
				    updated_at = NOW()
				WHERE promotion_id = $1
			`, in.PromotionID, truncateString(name, 150), strings.TrimSpace(in.Description), promoTypeID,
				startDate, endDate, string(activeDaysJSON), startTime, endTime,
				in.IsActive, in.PrintDiNota, truncateString(actor, 50))
			if err != nil {
				return fmt.Errorf("update t_promotion: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
		} else {
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_promotion (
					promotion_name, description, promotion_type_id,
					start_date, end_date, active_days, start_time, end_time,
					is_active, print_di_nota,
					is_deleted, created_by, created_at, updated_by, updated_at
				)
				VALUES (
					$1, NULLIF($2, ''), $3,
					$4::date, NULLIF($5, '')::date, $6::jsonb, NULLIF($7, '')::time, NULLIF($8, '')::time,
					$9, $10,
					false, $11, NOW(), $11, NOW()
				)
				RETURNING promotion_id
			`, truncateString(name, 150), strings.TrimSpace(in.Description), promoTypeID,
				startDate, endDate, string(activeDaysJSON), startTime, endTime,
				in.IsActive, in.PrintDiNota, truncateString(actor, 50)).Scan(&savedID); err != nil {
				return fmt.Errorf("insert t_promotion: %w", err)
			}
		}

		// Replace child benefit row in t_promotion_benefits (with optional reusable discount_id)
		_, _ = tx.Exec(ctx, `DELETE FROM public.t_promotion_benefits WHERE promotion_id = $1`, savedID)
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_promotion_benefits (
				promotion_id, benefit_type_id, benefit_type, discount_id,
				discount_percentage, discount_fixed_amount, cashback_amount,
				bogo_product_id, min_purchase_amount, max_discount_amount,
				remarks, created_by, created_at, updated_by, updated_at
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, ''), $9, $10, NULLIF($11, ''), $12, NOW(), $12, NOW())
		`, savedID, benefitTypeID, benefitType, linkedDiscountID,
			in.DiscountPercentage, in.DiscountFixedAmount, in.CashbackAmount,
			strings.TrimSpace(in.BogoProductID), in.MinPurchaseAmount, in.MaxDiscountAmount,
			strings.TrimSpace(in.Remarks), truncateString(actor, 50)); err != nil {
			return fmt.Errorf("insert t_promotion_benefits: %w", err)
		}

		// Replace linked trigger products in t_promotion_products
		_, _ = tx.Exec(ctx, `DELETE FROM public.t_promotion_products WHERE promotion_id = $1`, savedID)
		for _, pid := range in.ProductIDs {
			clean := strings.TrimSpace(pid)
			if clean == "" {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_promotion_products (promotion_id, product_id, created_by, created_at)
				VALUES ($1, $2, $3, NOW())
			`, savedID, clean, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_promotion_products (%s): %w", clean, err)
			}
		}

		// Replace linked customer / member targets in t_promotion_customers
		_, _ = tx.Exec(ctx, `DELETE FROM public.t_promotion_customers WHERE promotion_id = $1`, savedID)
		for _, cid := range in.CustomerTargets {
			clean := strings.TrimSpace(cid)
			if clean == "" {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_promotion_customers (promotion_id, customer_id, created_by, created_at)
				VALUES ($1, $2, $3, NOW())
			`, savedID, clean, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_promotion_customers (%s): %w", clean, err)
			}
		}

		// Replace store/location assignment in t_promotion_assignment (empty = GLOBAL)
		_, _ = tx.Exec(ctx, `DELETE FROM public.t_promotion_assignment WHERE kode_pameran = $1`, savedID)
		for _, loc := range in.LocationCodes {
			clean := strings.TrimSpace(loc)
			if clean == "" {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_promotion_assignment (kode_pameran, location_code, created_at)
				VALUES ($1, $2, NOW())
			`, savedID, clean); err != nil {
				return fmt.Errorf("insert t_promotion_assignment (%s): %w", clean, err)
			}
		}

		// Replace event bindings in t_event_promotion (only allow linking ongoing events, unless preserving existing link on edit)
		prevEventCodes := make(map[string]struct{})
		if prevRows, err := tx.Query(ctx, `SELECT LOWER(BTRIM(event_code)) FROM public.t_event_promotion WHERE promotion_id = $1`, savedID); err == nil {
			for prevRows.Next() {
				var ec string
				if prevRows.Scan(&ec) == nil && ec != "" {
					prevEventCodes[ec] = struct{}{}
				}
			}
			prevRows.Close()
		}

		_, _ = tx.Exec(ctx, `DELETE FROM public.t_event_promotion WHERE promotion_id = $1`, savedID)
		for _, ec := range in.EventCodes {
			clean := strings.TrimSpace(ec)
			if clean == "" {
				continue
			}
			var eventID int64
			var isOngoing bool
			err := tx.QueryRow(ctx, `
				SELECT event_id, `+sqlEventOngoingExpr+`
				FROM public.t_event
				WHERE LOWER(BTRIM(kode_event)) = LOWER($1)
				LIMIT 1
			`, clean).Scan(&eventID, &isOngoing)
			if err != nil {
				return fmt.Errorf("%w: event %s tidak ditemukan di master event", domain.ErrInvalidInput, clean)
			}
			_, wasAlreadyLinked := prevEventCodes[strings.ToLower(clean)]
			if !isOngoing && !wasAlreadyLinked {
				return fmt.Errorf("%w: event %s sudah berakhir atau ditutup — hanya event yang masih berlangsung yang dapat dikaitkan ke promo", domain.ErrInvalidInput, clean)
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_event_promotion (event_id, event_code, promotion_id, created_by, created_at)
				VALUES ($1, $2, $3, $4, NOW())
				ON CONFLICT (event_id, promotion_id) DO NOTHING
			`, eventID, clean, savedID, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_event_promotion (%s): %w", clean, err)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	items, _, err := r.ListPromotionPrograms(ctx)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].PromotionID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) SetPromotionProgramActive(ctx context.Context, promoID int64, active bool, actor string) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_promotion
		SET is_active = $2, updated_by = $3, updated_at = NOW()
		WHERE promotion_id = $1
	`, promoID, active, truncateString(actor, 50))
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// --- Super Admin Console (role_id = 99): frmEntryUpdate, frmQueryConsole, & PerformResetData ---

// ListAppVersions ports frmEntryUpdate.vb LoadHistoryData (public.t_app_version).
func (r *BackofficeRepository) ListAppVersions(ctx context.Context) ([]domain.AppVersionRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			id,
			COALESCE(version_number, ''),
			version_code::bigint,
			COALESCE(download_url, ''),
			COALESCE(release_note, ''),
			COALESCE(is_mandatory, false),
			COALESCE(is_active, true),
			COALESCE(TO_CHAR(release_date AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI'), ''),
			COALESCE(created_by, '')
		FROM public.t_app_version
		ORDER BY release_date DESC NULLS LAST, id DESC
	`)
	if err != nil {
		return nil, fmt.Errorf("list app versions: %w", err)
	}
	defer rows.Close()

	items := make([]domain.AppVersionRow, 0)
	for rows.Next() {
		var v domain.AppVersionRow
		if err := rows.Scan(
			&v.ID, &v.VersionNumber, &v.VersionCode,
			&v.DownloadURL, &v.ReleaseNote,
			&v.IsMandatory, &v.IsActive,
			&v.ReleaseDate, &v.CreatedBy,
		); err != nil {
			return nil, err
		}
		items = append(items, v)
	}
	return items, rows.Err()
}

// CreateAppVersion ports frmEntryUpdate.vb btnSave (registers a new release in public.t_app_version).
func (r *BackofficeRepository) CreateAppVersion(ctx context.Context, in domain.AppVersionUpsertInput, actor, machine string) (*domain.AppVersionRow, error) {
	ver := clampUTF8(strings.TrimSpace(in.VersionNumber), 20)
	dlURL := strings.TrimSpace(in.DownloadURL)
	if ver == "" || dlURL == "" {
		return nil, fmt.Errorf("%w: nomor versi dan URL download wajib diisi", domain.ErrInvalidInput)
	}
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var dup bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_app_version WHERE LOWER(BTRIM(version_number)) = LOWER($1))`, ver).Scan(&dup)
		if dup {
			return fmt.Errorf("%w: versi %s sudah terdaftar di riwayat rilis", domain.ErrInvalidInput, ver)
		}
		_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(id), 0) + 1 FROM public.t_app_version`).Scan(&savedID)
		_, err := tx.Exec(ctx, `
			INSERT INTO public.t_app_version (
				id, version_number, version_code, download_url, release_note,
				is_mandatory, is_active, release_date, created_by
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), $8)
		`, savedID, ver, in.VersionCode, dlURL, strings.TrimSpace(in.ReleaseNote), in.IsMandatory, isActive, truncateString(actor, 50))
		return err
	})
	if err != nil {
		return nil, err
	}

	_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
		EventCategory: "MAINTENANCE",
		Username:      actor,
		MachineName:   machine,
		ModuleName:    "Manajemen Updater (frmEntryUpdate)",
		Description:   fmt.Sprintf("Rilis versi baru %s (mandatory=%v) -> %s", ver, in.IsMandatory, dlURL),
	})

	all, err := r.ListAppVersions(ctx)
	if err != nil {
		return nil, err
	}
	for i := range all {
		if all[i].ID == savedID {
			return &all[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) UpdateAppVersionFlags(ctx context.Context, id int64, isActive, isMandatory *bool) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_app_version
		SET is_active = COALESCE($2, is_active),
		    is_mandatory = COALESCE($3, is_mandatory)
		WHERE id = $1
	`, id, isActive, isMandatory)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func stripLeadingSQLComments(raw string) string {
	s := strings.TrimSpace(raw)
	for {
		if strings.HasPrefix(s, "--") {
			if nl := strings.IndexByte(s, '\n'); nl >= 0 {
				s = strings.TrimSpace(s[nl+1:])
				continue
			}
			return ""
		}
		if strings.HasPrefix(s, "/*") {
			if end := strings.Index(s, "*/"); end >= 0 {
				s = strings.TrimSpace(s[end+2:])
				continue
			}
			return ""
		}
		break
	}
	return s
}

func isReadOnlySQL(cleaned string) bool {
	fields := strings.Fields(cleaned)
	if len(fields) == 0 {
		return true
	}
	first := strings.ToUpper(fields[0])
	switch first {
	case "SELECT", "SHOW", "EXPLAIN", "VALUES", "TABLE":
		upper := strings.ToUpper(cleaned)
		if strings.Contains(upper, " INTO ") && first == "SELECT" {
			return false
		}
		return true
	case "WITH":
		upper := strings.ToUpper(cleaned)
		for _, kw := range []string{"INSERT ", "UPDATE ", "DELETE ", "TRUNCATE ", "DROP ", "ALTER ", "CREATE "} {
			if strings.Contains(upper, kw) {
				return false
			}
		}
		return true
	default:
		return false
	}
}

func formatSQLCellValue(v any) any {
	if v == nil {
		return nil
	}
	switch val := v.(type) {
	case time.Time:
		return val.Format("2006-01-02 15:04:05")
	case []byte:
		return string(val)
	case [16]byte:
		return fmt.Sprintf("%x", val[:])
	default:
		return val
	}
}

func isDevDangerToolsEnabled() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv("ALLOW_DEV_DANGER_TOOLS")), "true")
}

// ExecuteDeveloperSQL ports frmQueryConsole.vb btnExecute_Click strictly for Developer (role_id = 99).
func (r *BackofficeRepository) ExecuteDeveloperSQL(ctx context.Context, in domain.QueryConsoleRequest, actor, machine string) (*domain.QueryConsoleResult, error) {
	cleaned := stripLeadingSQLComments(in.SQL)
	if cleaned == "" {
		return nil, fmt.Errorf("%w: perintah SQL tidak boleh kosong", domain.ErrInvalidInput)
	}

	upper := strings.ToUpper(cleaned)
	// Hard safety block against catastrophic server/auth destruction even in Developer Console
	for _, forbidden := range []string{
		"DROP DATABASE", "DROP SCHEMA PUBLIC", "ALTER SYSTEM", "COPY ", "PG_READ_SERVER_FILES",
		"TRUNCATE TABLE T_USER", "TRUNCATE T_USER", "TRUNCATE PUBLIC.T_USER", "DROP TABLE T_USER", "DROP TABLE PUBLIC.T_USER",
	} {
		if strings.Contains(upper, forbidden) {
			return nil, fmt.Errorf("%w: perintah %s diblokir demi keamanan inti sistem", domain.ErrForbidden, forbidden)
		}
	}

	maxRows := in.MaxRows
	if maxRows <= 0 || maxRows > 1000 {
		maxRows = 500
	}

	readMode := isReadOnlySQL(cleaned)
	if !readMode && !in.AllowWrite {
		return nil, fmt.Errorf("%w: query ini mengandung perintah modifikasi data (DML/DDL). Aktifkan konfirmasi eksekusi tulis terlebih dahulu", domain.ErrInvalidInput)
	}
	if !readMode && !isDevDangerToolsEnabled() {
		return nil, fmt.Errorf("%w: eksekusi SQL tulis (DML/DDL) dinonaktifkan di lingkungan ini (set ALLOW_DEV_DANGER_TOOLS=true hanya saat maintenance)", domain.ErrForbidden)
	}

	qCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	start := time.Now()
	res := &domain.QueryConsoleResult{
		Columns: []string{},
		Rows:    [][]any{},
	}

	if readMode {
		res.Mode = "READ"
		err := database.WithTx(qCtx, r.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
			rows, err := tx.Query(qCtx, in.SQL)
			if err != nil {
				return err
			}
			defer rows.Close()

			descs := rows.FieldDescriptions()
			cols := make([]string, len(descs))
			for i, d := range descs {
				cols[i] = string(d.Name)
			}
			res.Columns = cols

			for rows.Next() {
				if len(res.Rows) >= maxRows {
					res.Truncated = true
					break
				}
				vals, vErr := rows.Values()
				if vErr != nil {
					return vErr
				}
				formatted := make([]any, len(vals))
				for i, cell := range vals {
					formatted[i] = formatSQLCellValue(cell)
				}
				res.Rows = append(res.Rows, formatted)
			}
			res.CommandTag = rows.CommandTag().String()
			return rows.Err()
		})
		res.DurationMs = time.Since(start).Milliseconds()
		if err != nil {
			_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
				EventCategory: "ERROR",
				Username:      actor,
				MachineName:   machine,
				ModuleName:    "frmQueryConsole_Execute",
				Description:   "SQL Read Error",
				ErrorMessage:  err.Error(),
				StackTrace:    truncateString(cleaned, 500),
			})
			return nil, fmt.Errorf("%w: SQL Error: %v", domain.ErrInvalidInput, err)
		}
		res.RowCount = len(res.Rows)
		snippet := cleaned
		if len(snippet) > 80 {
			snippet = snippet[:80] + "..."
		}
		_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
			EventCategory: "SQL_READ",
			Username:      actor,
			MachineName:   machine,
			ModuleName:    "SQL Query Console (frmQueryConsole)",
			Description:   fmt.Sprintf("Run SELECT (%d rows, %dms): %s", res.RowCount, res.DurationMs, snippet),
		})
		return res, nil
	}

	res.Mode = "WRITE"
	err := database.WithTx(qCtx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		tag, execErr := tx.Exec(qCtx, in.SQL)
		if execErr != nil {
			return execErr
		}
		res.AffectedRows = tag.RowsAffected()
		res.CommandTag = tag.String()
		return nil
	})
	res.DurationMs = time.Since(start).Milliseconds()
	if err != nil {
		_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
			EventCategory: "ERROR",
			Username:      actor,
			MachineName:   machine,
			ModuleName:    "frmQueryConsole_Execute",
			Description:   "SQL Write Error",
			ErrorMessage:  err.Error(),
			StackTrace:    truncateString(cleaned, 1000),
		})
		return nil, fmt.Errorf("%w: SQL Error: %v", domain.ErrInvalidInput, err)
	}

	// Audit full DML statement per frmQueryConsole.vb line 973 ("SQL_EXECUTE_DANGER")
	_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
		EventCategory: "SQL_EXECUTE_DANGER",
		Username:      actor,
		MachineName:   machine,
		ModuleName:    "SQL Query Console (frmQueryConsole)",
		Description:   fmt.Sprintf("Run DML (%s, affected=%d): %s", res.CommandTag, res.AffectedRows, truncateString(cleaned, 1500)),
	})
	return res, nil
}

func (r *BackofficeRepository) countTableIfExists(ctx context.Context, tableName string) domain.TableRowCount {
	info := domain.TableRowCount{TableName: tableName}
	var reg *string
	if err := r.pool.QueryRow(ctx, `SELECT to_regclass($1)::text`, "public."+tableName).Scan(&reg); err != nil || reg == nil || *reg == "" {
		return info
	}
	info.Exists = true
	_ = r.pool.QueryRow(ctx, fmt.Sprintf(`SELECT COUNT(*) FROM public.%s`, pgx.Identifier{tableName}.Sanitize())).Scan(&info.RowCount)
	return info
}

// PreviewResetTransactionData inspects live row counts of transactional vs master tables before any reset.
func (r *BackofficeRepository) PreviewResetTransactionData(ctx context.Context) (*domain.ResetTransactionsPreview, error) {
	txTables := []string{"t_penjualan_detail", "t_penjualan_header", "t_penjualan", "t_stok_kartu", "t_stok_mutasi"}
	masterTables := []string{"t_produk", "t_user", "t_user_role", "t_customer", "t_menu", "t_pameran"}

	out := &domain.ResetTransactionsPreview{
		TransactionTables: make([]domain.TableRowCount, 0, len(txTables)),
		ProtectedTables:   make([]domain.TableRowCount, 0, len(masterTables)),
	}
	for _, t := range txTables {
		out.TransactionTables = append(out.TransactionTables, r.countTableIfExists(ctx, t))
	}
	for _, t := range masterTables {
		out.ProtectedTables = append(out.ProtectedTables, r.countTableIfExists(ctx, t))
	}
	return out, nil
}

// ResetTransactionData ports frmMDI.vb PerformResetData() with real Super Admin password verification & audit log.
func (r *BackofficeRepository) ResetTransactionData(ctx context.Context, superAdminUserID int64, in domain.ResetTransactionsInput, actor, machine string) ([]string, error) {
	if !isDevDangerToolsEnabled() {
		return nil, fmt.Errorf("%w: Reset Transaksi dinonaktifkan demi keamanan produksi (set ALLOW_DEV_DANGER_TOOLS=true hanya saat maintenance)", domain.ErrForbidden)
	}

	if strings.TrimSpace(in.ConfirmPhrase) != "RESET TRANSAKSI" {
		return nil, fmt.Errorf("%w: ketik tepat frasa konfirmasi 'RESET TRANSAKSI'", domain.ErrInvalidInput)
	}

	var pwHash, pwLegacy *string
	var roleID int64
	err := r.pool.QueryRow(ctx, `
		SELECT password_hash, password, COALESCE(role_id, 0)
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1
	`, fmt.Sprintf("%d", superAdminUserID)).Scan(&pwHash, &pwLegacy, &roleID)
	if err != nil {
		return nil, domain.ErrInvalidCredentials
	}
	if roleID != domain.RoleIDDeveloper {
		return nil, domain.ErrForbidden
	}
	if !verifyStoredPassword(strings.TrimSpace(in.Password), pwHash, pwLegacy) {
		return nil, fmt.Errorf("%w: password Super Admin tidak sesuai", domain.ErrInvalidCredentials)
	}

	candidates := []string{"t_penjualan_detail", "t_penjualan_header", "t_stok_kartu", "t_stok_mutasi"}
	existing := make([]string, 0, len(candidates))
	quoted := make([]string, 0, len(candidates))
	for _, t := range candidates {
		var reg *string
		if qErr := r.pool.QueryRow(ctx, `SELECT to_regclass($1)::text`, "public."+t).Scan(&reg); qErr == nil && reg != nil && *reg != "" {
			existing = append(existing, t)
			quoted = append(quoted, "public."+pgx.Identifier{t}.Sanitize())
		}
	}
	if len(quoted) > 0 {
		sqlStmt := fmt.Sprintf("TRUNCATE TABLE %s RESTART IDENTITY CASCADE", strings.Join(quoted, ", "))
		if err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
			_, execErr := tx.Exec(ctx, sqlStmt)
			return execErr
		}); err != nil {
			return nil, fmt.Errorf("reset transaction tables: %w", err)
		}
	}

	_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
		EventCategory: "MAINTENANCE",
		Username:      actor,
		MachineName:   machine,
		ModuleName:    "Super Admin Console (ACTION_RESET)",
		Description:   fmt.Sprintf("RESET TRANSACTION DATA dieksekusi oleh Super Admin. Tabel dibersihkan: %v", existing),
	})

	return existing, nil
}
