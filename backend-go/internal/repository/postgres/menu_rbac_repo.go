package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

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
	case "frmmasterlookup", "frmcodemaster":
		return "/backoffice/master/lookup"
	case "frmaccounting", "frmaccountinggroup", "frmaccountinghub", "frmaccountingcoa":
		return "/backoffice/accounting"
	case "frmaccountingmapping":
		return "/backoffice/accounting?tab=mapping"
	case "frmaccountingperiods":
		return "/backoffice/accounting?tab=periods"
	case "frmaccountingjournals":
		return "/backoffice/accounting?tab=journals"
	case "frmaccountingreconcile":
		return "/backoffice/accounting?tab=reconciliation"
	case "frmaccountingreports":
		return "/backoffice/accounting?tab=reports"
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
	case "frmmastermembership":
		return "/backoffice/master/membership"
	case "frmmastertenant":
		return "/backoffice/company/tenant"
	case "frmmasterentity":
		return "/backoffice/company/entity"
	case "frmmasterbranch":
		return "/backoffice/company/branch"
	case "frmmasteroutlet":
		return "/backoffice/outlets"
	case "frmmasterwarehouse":
		return "/backoffice/warehouses"
	case "frmmasterpromosinew":
		return "/backoffice/promos"
	case "frmmasterevent":
		return "/backoffice/promos?tab=events"
	case "frmmasterpic":
		return "/backoffice/promos?tab=pics"
	case "frmpromovouchers":
		return "/backoffice/promos?tab=vouchers"
	case "frmpromosimulator":
		return "/backoffice/promos?tab=simulator"
	case "frmpromoanalytics":
		return "/backoffice/promos?tab=analytics"
	case "frmeventcalendar":
		return "/backoffice/event-calendar"
	case "frmwisataqurancms":
		return "/backoffice/event-calendar?tab=cms"
	case "frmeventapprovals":
		return "/backoffice/event-calendar?tab=approvals"
	case "frmeventscheduleconfig":
		return "/backoffice/event-calendar?tab=slots"
	case "frmreleasecontrol":
		return "/backoffice/release-control"
	case "frmscmhub":
		return "/backoffice/scm"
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
	case "frmmonitorshifteod":
		return "/backoffice/reports/shifts"
	case "frmreportsuppliersales":
		return "/backoffice/reports/supplier-sales"
	case "frmreportkomisipic":
		return "/backoffice/reports?tab=commissions"
	case "frmreportfraudalerts":
		return "/backoffice/reports?tab=fraud"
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
	case "frmdevicesessions":
		return "/backoffice/users?tab=sessions"
	case "frmsettingakses":
		return "/backoffice/role-access"
	case "frmsettingtoko":
		return "/backoffice/settings/toko"
	case "frmsettingglobal":
		return "/backoffice/settings/global"
	case "frmsettinghardware":
		return "/backoffice/settings/hardware"
	case "frmsettingcommunication":
		return "/backoffice/settings/communication"
	case "frmsettingcfd":
		return "/backoffice/settings/cfd"
	case "frmintegrationhub":
		return "/backoffice/settings/integrations"
	case "frmpaymentgateway":
		return "/backoffice/settings/payment-gateway"
	case "frmmediastorage":
		return "/backoffice/settings/media-storage"
	case "frmerpapprovals":
		return "/backoffice/approvals"
	case "frmsaleso2c":
		return "/backoffice/sales-o2c"
	case "frmprocurementp2p":
		return "/backoffice/procurement-p2p"
	case "frmwmsenterprise":
		return "/backoffice/wms-enterprise"
	case "frmfinancecontrolling":
		return "/backoffice/finance-controlling"
	case "frmexecutivebi":
		return "/backoffice/executive-bi"
	case "frmerpcoredna":
		return "/backoffice/erp-core-dna"
	case "frmerpcommercial":
		return "/backoffice/erp-commercial"
	case "frmerpprintingops":
		return "/backoffice/erp-printing-ops"
	case "frmerpmanufacturing":
		return "/backoffice/erp-manufacturing"
	case "frmerpplanningdms":
		return "/backoffice/erp-planning-dms"
	case "frmerpfinanceenterprise":
		return "/backoffice/erp-finance-enterprise"
	case "frmerpmfgquality":
		return "/backoffice/erp-mfg-quality"
	case "frmerpcommercialgrowth":
		return "/backoffice/erp-commercial-growth"
	case "frmdeviceallowlist":
		return "/backoffice/settings/device-allowlist"
	case "frmdocumentdesigner":
		return "/backoffice/document-designer"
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

func isCashierAllowedBackofficeForm(formKey string) bool {
	switch strings.ToLower(strings.TrimSpace(formKey)) {
	case "frmsettinghardware", "frmchangepassword":
		return true
	default:
		return false
	}
}

func isAdminOnlyForm(formKey string) bool {
	switch strings.ToLower(strings.TrimSpace(formKey)) {
	case "frmmasteruser", "frmsettingakses", "frmmastermenu", "frmauditlog", "frmdevicesessions",
		"frmsettingtoko", "frmsettingglobal", "frmadminsettingkasir", "frmmasterterminal",
		"frmsettingcfd", "frmsettingcommunication", "frmintegrationhub",
		"frmpaymentgateway", "frmmediastorage", "frmdeviceallowlist", "frmdocumentdesigner",
		"frmreleasecontrol", "frmreportfraudalerts",
		"frmbackupdb", "frmrestoredb", "frmsystemlog", "frmentryupdate", "frmqueryconsole",
		"frmmastertenant", "frmmasterentity", "frmmasterbranch", "frmmasteroutlet":
		return true
	default:
		return false
	}
}

func strPtrNonEmpty(s string) *string {
	t := strings.TrimSpace(s)
	if t == "" {
		return nil
	}
	return &t
}

// ListNavigationMenus returns the active t_menu hierarchy filtered by t_role_menu_access
// and strict numeric role_id isolation (README §3). Reads web_route directly from public.t_menu.
func (r *BackofficeRepository) ListNavigationMenus(ctx context.Context, roleID int64, isDeveloper bool) ([]domain.BackofficeMenuItem, error) {
	if roleID == domain.RoleIDSupplier {
		return []domain.BackofficeMenuItem{}, nil
	}
	if !isDeveloper && roleID != domain.RoleIDAdmin {
		var accessMode string
		_ = r.pool.QueryRow(ctx, `SELECT COALESCE(access_mode, 'BOTH') FROM public.t_user_role WHERE role_id = $1 LIMIT 1`, roleID).Scan(&accessMode)
		normMode, _ := domain.NormalizeRolePortalMode(roleID, strings.ToUpper(strings.TrimSpace(accessMode)), "")
		if normMode == domain.RoleAccessCashierOnly || normMode == domain.RoleAccessSupplierOnly {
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

		if isDeveloperOnlyForm(fk) {
			continue
		}
		if roleID != domain.RoleIDAdmin && isAdminOnlyForm(fk) {
			continue
		}

		// Strict Role Isolation (GEMINI.md §3): Kasir (role_id = 2) hanya diperbolehkan
		// mengakses perangkat lokal (Printer & Hardware) dan ganti Password/PIN pribadinya di Backoffice.
		if roleID == domain.RoleIDCashier {
			if m.ParentID == nil && strings.TrimSpace(m.WebRoute) == "" {
				// Izinkan folder induk (akan otomatis di-prune di frontend jika tidak punya child aktif)
				filtered = append(filtered, m)
				continue
			}
			if !isCashierAllowedBackofficeForm(fk) {
				continue
			}
			if hasRoleRows {
				if m.CanView {
					filtered = append(filtered, m)
				}
			} else {
				m.CanView = true
				m.CanEdit = true
				filtered = append(filtered, m)
			}
			continue
		}

		if hasRoleRows {
			if m.CanView || m.ParentID == nil {
				filtered = append(filtered, m)
			}
		} else if roleID == domain.RoleIDAdmin {
			m.CanView, m.CanAdd, m.CanEdit, m.CanDelete = true, true, true, true
			filtered = append(filtered, m)
		} else {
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

// LoadRoleMenuPermMap returns lowercased form_key -> 4-bit permission bitmask for active t_menu rows.
func (r *BackofficeRepository) LoadRoleMenuPermMap(ctx context.Context, roleID int64) (map[string]uint8, bool, error) {
	var totalRows int64
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_role_menu_access WHERE role_id = $1`, roleID).Scan(&totalRows); err != nil {
		return nil, false, fmt.Errorf("count role menu access: %w", err)
	}
	if totalRows == 0 {
		return map[string]uint8{}, false, nil
	}
	query := fmt.Sprintf(`
		SELECT
			m.menu_url,
			m.form_name,
			%s,
			%s,
			%s,
			%s
		FROM public.t_role_menu_access rma
		INNER JOIN public.t_menu m ON m.menu_id = rma.menu_id
		WHERE rma.role_id = $1
		  AND (m.is_active IS NULL OR %s)
	`,
		sqlBoolExpr("rma.can_view"),
		sqlBoolExpr("rma.can_add"),
		sqlBoolExpr("rma.can_edit"),
		sqlBoolExpr("rma.can_delete"),
		sqlBoolExpr("m.is_active"),
	)
	rows, err := r.pool.Query(ctx, query, roleID)
	if err != nil {
		return nil, false, fmt.Errorf("load role menu perm map: %w", err)
	}
	defer rows.Close()

	perms := make(map[string]uint8)
	for rows.Next() {
		var mURL, fName *string
		var cv, ca, ce, cd bool
		if err := rows.Scan(&mURL, &fName, &cv, &ca, &ce, &cd); err != nil {
			return nil, false, err
		}
		fk := strings.ToLower(ExtractFormKey(mURL, fName))
		if fk == "" {
			continue
		}
		mask := domain.EncodeMenuPerm(domain.MenuAccess{CanView: cv, CanAdd: ca, CanEdit: ce, CanDelete: cd})
		if prev, exists := perms[fk]; exists {
			perms[fk] = prev | mask
		} else {
			perms[fk] = mask
		}
	}
	if err := rows.Err(); err != nil {
		return nil, false, err
	}
	return perms, true, nil
}

// StandardizeMenus re-normalizes sequential menu_order (1..N) per parent group and aligns menus to the 10 DNA parent folders.
func (r *BackofficeRepository) StandardizeMenus(ctx context.Context, actor string) (int, error) {
	var updated int
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Dynamically resolve DNA folder IDs (handles any sequence-assigned menu_id)
		var salesGrpID, mfgGrpID, accGrpID int64
		_ = tx.QueryRow(ctx, `SELECT menu_id FROM public.t_menu WHERE LOWER(COALESCE(form_name, '')) = 'grpsalescommercial' LIMIT 1`).Scan(&salesGrpID)
		_ = tx.QueryRow(ctx, `SELECT menu_id FROM public.t_menu WHERE LOWER(COALESCE(form_name, '')) = 'grpmanufacturingqms' LIMIT 1`).Scan(&mfgGrpID)
		_ = tx.QueryRow(ctx, `SELECT menu_id FROM public.t_menu WHERE LOWER(COALESCE(form_name, '')) = 'frmaccountinggroup' OR menu_id = 113 ORDER BY CASE WHEN LOWER(COALESCE(form_name, '')) = 'frmaccountinggroup' THEN 0 ELSE 1 END LIMIT 1`).Scan(&accGrpID)
		if salesGrpID == 0 {
			salesGrpID = 6
		}
		if mfgGrpID == 0 {
			mfgGrpID = 6
		}
		if accGrpID == 0 {
			accGrpID = 113
		}

		canonicalParentByForm := map[string]int64{
			"frmproduk": 5, "frmmasterkategori": 5, "frmmasterpaketbundling": 5, "frmmasterpaket": 5,
			"frmprinttagprice": 5, "frmmastermember": 5, "frmmastermembership": 5,
			"frmmastersuplier": 5, "frmmasterwiraniaga": 5, "frmmasterbank": 5, "frmsettingpayment": 5,
			"frmmasterlookup": 5, "frmcodemaster": 5, "frmerpcoredna": 5,
			"frmmasterpromosinew": 35, "frmmasterevent": 35, "frmmasterpic": 35, "frmreleasecontrol": 35,
			"frmeventcalendar": 35, "frmwisataqurancms": 35, "frmeventapprovals": 35, "frmeventscheduleconfig": 35,
			"frmpromovouchers": 35, "frmpromosimulator": 35, "frmpromoanalytics": 35,
			"frmpenjualanpameran": salesGrpID, "frmreturpameran": salesGrpID, "frmsaleso2c": salesGrpID,
			"frmerpcommercial": salesGrpID, "frmerpcommercialgrowth": salesGrpID,
			"frmscmhub": 6, "frmprocurementp2p": 6, "frmwmsenterprise": 6, "frmpembelian": 6, "frmstokopname": 6,
			"frmerpprintingops": mfgGrpID, "frmerpmanufacturing": mfgGrpID, "frmerpmfgquality": mfgGrpID, "frmerpplanningdms": mfgGrpID,
			"frmaccountingcoa": accGrpID, "frmaccountingmapping": accGrpID, "frmaccountingperiods": accGrpID,
			"frmaccountingjournals": accGrpID, "frmfinancecashbook": accGrpID, "frmfinancearap": accGrpID,
			"frmfinancefixedassets": accGrpID, "frmfinancecurrencies": accGrpID, "frmaccountingreconcile": accGrpID,
			"frmaccountingreports": accGrpID, "frmfinancecontrolling": accGrpID, "frmerpfinanceenterprise": accGrpID,
			"frmdashboard": 7, "frmexecutivebi": 7, "frmerpapprovals": 7, "frmreportpenjualan": 7, "frmreportpenjualandetail": 7,
			"frmreportpenjualantotal": 7, "frmreportpenjualanavg": 7, "frmreportprofit": 7,
			"frmreporthutang": 7, "frmreportstok": 7, "frmhistorystok": 7,
			"frmreportsuppliersales": 7, "frmmonitorshifteod": 7, "frmreportkomisipic": 7, "frmreportfraudalerts": 7,
			"frmmastertenant": 40, "frmmasterentity": 40, "frmmasterbranch": 40, "frmmasteroutlet": 40, "frmmasterwarehouse": 40,
			"frmsettingtoko": 8, "frmsettingglobal": 8, "frmadminsettingkasir": 8, "frmmasterterminal": 8,
			"frmsettingcfd": 8, "frmsettingcommunication": 8, "frmsettinghardware": 8, "frmchangepassword": 8,
			"frmintegrationhub": 8, "frmpaymentgateway": 8, "frmmediastorage": 8, "frmdeviceallowlist": 8, "frmdocumentdesigner": 8,
			"frmmasteruser": 9, "frmsettingakses": 9, "frmmastermenu": 9, "frmauditlog": 9, "frmdevicesessions": 9,
			"frmsystemlog": 9, "frmqueryconsole": 9, "frmentryupdate": 9, "frmbackupdb": 9, "frmrestoredb": 9,
		}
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

		// Role 10 (B2B Supplier Portal) is strictly hard-isolated from Backoffice menus
		if roleID == domain.RoleIDSupplier {
			_, _ = tx.Exec(ctx, `UPDATE public.t_user_role SET access_mode = 'SUPPLIER_ONLY', default_landing = 'SUPPLIER' WHERE role_id = $1`, roleID)
			_, err := tx.Exec(ctx, `DELETE FROM public.t_role_menu_access WHERE role_id = $1`, roleID)
			return err
		}

		// Load menu metadata to enforce server-side Role Isolation (DEV_ONLY / ADMIN_ONLY / CASHIER whitelist)
		// and automatically grant VIEW on parent folders of any permitted child.
		type menuMeta struct {
			parentID *int64
			formKey  string
		}
		metaByID := make(map[int64]menuMeta)
		cashierAllowedMenuIDs := make(map[int64]bool)
		mRows, mErr := tx.Query(ctx, `SELECT menu_id, parent_id, menu_url, form_name FROM public.t_menu WHERE is_active = TRUE`)
		if mErr != nil {
			return fmt.Errorf("load menu metadata for rbac save: %w", mErr)
		}
		for mRows.Next() {
			var mid int64
			var pid *int64
			var mURL, fName *string
			if mRows.Scan(&mid, &pid, &mURL, &fName) == nil {
				fk := ExtractFormKey(mURL, fName)
				metaByID[mid] = menuMeta{parentID: pid, formKey: fk}
				if roleID == domain.RoleIDCashier && isCashierAllowedBackofficeForm(fk) {
					cashierAllowedMenuIDs[mid] = true
					if pid != nil && *pid > 0 {
						cashierAllowedMenuIDs[*pid] = true
					}
				}
			}
		}
		mRows.Close()

		if _, err := tx.Exec(ctx, `DELETE FROM public.t_role_menu_access WHERE role_id = $1`, roleID); err != nil {
			return fmt.Errorf("clear t_role_menu_access: %w", err)
		}
		neededParents := make(map[int64]bool)
		insertedIDs := make(map[int64]bool)
		for _, it := range in.Items {
			meta, exists := metaByID[it.MenuID]
			if !exists {
				continue
			}
			if roleID != domain.RoleIDDeveloper && isDeveloperOnlyForm(meta.formKey) {
				continue
			}
			if roleID != domain.RoleIDDeveloper && roleID != domain.RoleIDAdmin && isAdminOnlyForm(meta.formKey) {
				continue
			}
			if roleID == domain.RoleIDCashier && !cashierAllowedMenuIDs[it.MenuID] {
				continue
			}
			canView := it.CanView || it.CanAdd || it.CanEdit || it.CanDelete
			if !canView {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
				VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7)
				ON CONFLICT (role_id, menu_id) DO UPDATE
				SET can_view = EXCLUDED.can_view,
				    can_add = EXCLUDED.can_add,
				    can_edit = EXCLUDED.can_edit,
				    can_delete = EXCLUDED.can_delete
			`, roleID, it.MenuID, canView, it.CanAdd, it.CanEdit, it.CanDelete, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_role_menu_access: %w", err)
			}
			insertedIDs[it.MenuID] = true
			if meta.parentID != nil && *meta.parentID > 0 {
				neededParents[*meta.parentID] = true
			}
		}
		for pid := range neededParents {
			if insertedIDs[pid] {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
				VALUES ($1, $2, TRUE, FALSE, FALSE, FALSE, NOW(), $3)
				ON CONFLICT (role_id, menu_id) DO UPDATE SET can_view = TRUE
			`, roleID, pid, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert parent t_role_menu_access: %w", err)
			}
		}
		return nil
	})
}
