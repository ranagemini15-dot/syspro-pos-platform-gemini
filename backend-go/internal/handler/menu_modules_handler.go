package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

// NavigationMenus handles GET /api/v1/backoffice/menus/navigation (dynamic sidebar from t_menu + t_role_menu_access).
func (h *BackofficeHandler) NavigationMenus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	var roleID int64
	isDev := false
	if claims != nil {
		roleID = claims.RoleIDValue()
		isDev = claims.IsDeveloper()
	}

	items, err := h.repo.ListNavigationMenus(c.Request.Context(), roleID, isDev)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// ListAllMenus handles GET /api/v1/backoffice/menus (frmMasterMenu).
func (h *BackofficeHandler) ListAllMenus(c *gin.Context) {
	items, err := h.repo.ListAllMenus(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertMenu handles POST /api/v1/backoffice/menus (frmMasterMenu save).
func (h *BackofficeHandler) UpsertMenu(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.MenuUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.UpsertMenu(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.invalidateAllMenuCache()
	respondOK(c, item)
}

// DeleteMenu handles DELETE /api/v1/backoffice/menus/:id (frmMasterMenu delete).
func (h *BackofficeHandler) DeleteMenu(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid menu_id")
		return
	}
	if err := h.repo.DeleteMenu(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	h.invalidateAllMenuCache()
	respondOK(c, gin.H{"deleted_menu_id": id})
}

// StandardizeMenus handles POST /api/v1/backoffice/menus/standardize (normalizes parent_id, menu_url & sequential menu_order).
func (h *BackofficeHandler) StandardizeMenus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	updated, err := h.repo.StandardizeMenus(c.Request.Context(), actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.invalidateAllMenuCache()
	respondOK(c, gin.H{"updated_count": updated, "message": "Struktur dan urutan menu t_menu berhasil distandarisasi sesuai fungsinya."})
}

// GetRoleMenuAccess handles GET /api/v1/backoffice/roles/:id/menus (frmSettingAkses load).
func (h *BackofficeHandler) GetRoleMenuAccess(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	roleID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || roleID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid role_id")
		return
	}
	if roleID == domain.RoleIDDeveloper && (claims == nil || !claims.IsDeveloper()) {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "hanya Developer (role_id = 99) yang dapat mengakses hak akses role 99")
		return
	}
	items, err := h.repo.GetRoleMenuAccessMatrix(c.Request.Context(), roleID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items), "role_id": roleID})
}

// SaveRoleMenuAccess handles PUT /api/v1/backoffice/roles/:id/menus (frmSettingAkses save).
func (h *BackofficeHandler) SaveRoleMenuAccess(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	roleID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || roleID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid role_id")
		return
	}
	if roleID == domain.RoleIDDeveloper && (claims == nil || !claims.IsDeveloper()) {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "hanya Developer (role_id = 99) yang dapat mengubah hak akses role 99")
		return
	}
	var req domain.SaveRoleMenuAccessInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	if err := h.repo.SaveRoleMenuAccessMatrix(c.Request.Context(), roleID, req, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	h.invalidateRoleMenuCache(roleID)
	respondOK(c, gin.H{"role_id": roleID, "saved_count": len(req.Items)})
}

// --- Company Setup (Tenant / Entity / Branch) ---

func (h *BackofficeHandler) UpsertTenant(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.TenantUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertTenant(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) UpsertEntity(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.EntityUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertEntity(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) UpsertBranch(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.BranchUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertBranch(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// --- Migrated Master Data & Operations ---

func (h *BackofficeHandler) ListCustomers(c *gin.Context) {
empParam := strings.ToLower(strings.TrimSpace(c.Query("is_employee")))
onlyEmployees := empParam == "true" || empParam == "1" || empParam == "y"
defLimit := 200
if onlyEmployees {
defLimit = 5000
}
items, err := h.repo.ListCustomersFiltered(
c.Request.Context(),
c.Query("q"),
parseIntQuery(c, "limit", defLimit),
onlyEmployees,
)
if err != nil {
handleDomainError(c, err)
return
}
respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertCustomer(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.CustomerUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertCustomer(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) ListCategories(c *gin.Context) {
	items, err := h.repo.ListCategories(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertCategory(c *gin.Context) {
	var req domain.KategoriRow
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertCategory(c.Request.Context(), req.IDKategori, req.NamaKategori, req.EntityID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) ListSuppliers(c *gin.Context) {
	items, err := h.repo.ListSuppliers(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertSupplier(c *gin.Context) {
	var req domain.SuplierRow
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertSupplier(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) ListBanks(c *gin.Context) {
	activeOnly := strings.EqualFold(c.Query("active_only"), "true") || c.Query("active_only") == "1"
	items, err := h.repo.ListBanks(c.Request.Context(), activeOnly)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ListBankCodes(c *gin.Context) {
	activeOnly := strings.EqualFold(c.Query("active_only"), "true") || c.Query("active_only") == "1"
	items, err := h.repo.ListBankCodes(c.Request.Context(), activeOnly)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertBank(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.BankUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertBank(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) SetBankStatus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid bank id")
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.SetBankActive(c.Request.Context(), id, req.IsActive, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"bank_id": id, "is_active": req.IsActive})
}

func (h *BackofficeHandler) ListPaymentMethods(c *gin.Context) {
	activeOnly := strings.EqualFold(c.Query("active_only"), "true") || c.Query("active_only") == "1"
	items, err := h.repo.ListPaymentMethods(c.Request.Context(), activeOnly)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertPaymentMethod(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.PaymentMethodUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertPaymentMethod(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) SetPaymentMethodStatus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid payment method id")
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.SetPaymentMethodActive(c.Request.Context(), id, req.IsActive, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"pay_id": id, "is_active": req.IsActive})
}

// GetPOSPaymentConfig handles GET /api/v1/pos/payment-config for all authenticated POS cashiers.
// Honors outlet/branch/entity overrides from public.t_payment_channel_config when kode_cabang is provided.
func (h *BackofficeHandler) GetPOSPaymentConfig(c *gin.Context) {
	kodeCabang := strings.TrimSpace(c.Query("kode_cabang"))
	if kodeCabang == "" {
		kodeCabang = strings.TrimSpace(c.Query("kode_pameran"))
	}
	res, err := h.repo.GetPOSPaymentConfigForOutlet(c.Request.Context(), kodeCabang)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// GetPOSSalesContext handles GET /api/v1/pos/sales-context (Store/Event, PIC Event, Promo Event).
func (h *BackofficeHandler) GetPOSSalesContext(c *gin.Context) {
	res, err := h.repo.GetPOSSalesContext(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// CheckEventSessions handles POST /api/v1/pos/events/check-session (ports "Cek Sesi Event").
func (h *BackofficeHandler) CheckEventSessions(c *gin.Context) {
	activated, err := h.repo.CheckAndActivateEventSessions(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"activated_count": activated})
}

// QuickAddMember handles POST /api/v1/pos/customers/quick-add (ports frmMemberQuickAdd.vb for cashiers).
func (h *BackofficeHandler) QuickAddMember(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "kasir"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.QuickAddMemberInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	cust, err := h.repo.QuickAddMember(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cust)
}

func (h *BackofficeHandler) ListPromotionPrograms(c *gin.Context) {
	items, types, err := h.repo.ListPromotionPrograms(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items), "types": types})
}

func (h *BackofficeHandler) UpsertPromotionProgram(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.PromotionProgramUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertPromotionProgram(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) SetPromotionProgramStatus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid promotion id")
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.SetPromotionProgramActive(c.Request.Context(), id, req.IsActive, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"promotion_id": id, "is_active": req.IsActive})
}

func (h *BackofficeHandler) ListTerminals(c *gin.Context) {
	items, err := h.repo.ListTerminals(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ListStockLocations(c *gin.Context) {
	items, err := h.repo.ListStockLocations(c.Request.Context(), c.Query("kode_cabang"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ListStockHistory(c *gin.Context) {
	items, err := h.repo.ListStockHistory(c.Request.Context(), c.Query("kode_pameran"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ListPurchases(c *gin.Context) {
	items, err := h.repo.ListPurchases(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ListReturns(c *gin.Context) {
	items, err := h.repo.ListReturns(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ListSystemLogs(c *gin.Context) {
	limit := 250
	if raw := strings.TrimSpace(c.Query("limit")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			limit = n
		}
	}
	res, err := h.repo.ListSystemLogsFiltered(c.Request.Context(), domain.SystemLogFilter{
		StartDate: c.Query("start_date"),
		EndDate:   c.Query("end_date"),
		Category:  c.Query("category"),
		Module:    c.Query("module"),
		Search:    c.Query("search"),
		Limit:     limit,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) PurgeSystemLogs(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "developer"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	allParam := strings.ToLower(strings.TrimSpace(c.Query("all")))
	purgeAll := allParam == "true" || allParam == "1"
	days := 30
	if raw := strings.TrimSpace(c.Query("older_than_days")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n >= 1 {
			days = n
		}
	}

	deleted, err := h.repo.PurgeSystemLogs(c.Request.Context(), days, purgeAll, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted_rows": deleted, "purge_all": purgeAll, "older_than_days": days})
}

func (h *BackofficeHandler) TestSystemLog(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "developer"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	var req struct {
		Kind string `json:"kind"`
	}
	_ = c.ShouldBindJSON(&req)
	kind := strings.ToLower(strings.TrimSpace(req.Kind))

	in := domain.SystemLogInsertInput{
		EventCategory: "SYSTEM",
		Username:      actor,
		MachineName:   c.ClientIP(),
		ModuleName:    "System Log (frmSystemLog)",
		Description:   "Verifikasi penulisan log diagnostik ke public.t_system_log berhasil.",
		AppVersion:    middleware.AppBuildVersion,
	}
	if kind == "error" {
		in.EventCategory = "ERROR"
		in.Description = "Simulasi error diagnostik dari konsol frmSystemLog"
		in.ErrorMessage = "Simulated diagnostic error: verifikasi penangkapan error & stack trace berhasil."
		in.StackTrace = "TestSystemLog() -> BackofficeRepository.InsertSystemLog() -> public.t_system_log (OK)"
	}

	if err := h.repo.InsertSystemLog(c.Request.Context(), in); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{
		"ok":      true,
		"message": "Log diagnostik berhasil ditulis ke public.t_system_log.",
	})
}

func (h *BackofficeHandler) RecordClientLog(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "web-pos"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.ClientLogInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	cat := strings.TrimSpace(req.EventCategory)
	if cat == "" {
		cat = "CLIENT_ERROR"
	}
	mod := strings.TrimSpace(req.ModuleName)
	if mod == "" {
		mod = "Web POS Frontend"
	}
	machine := strings.TrimSpace(req.MachineName)
	if machine == "" {
		machine = c.ClientIP()
	}
	if err := h.repo.InsertSystemLog(c.Request.Context(), domain.SystemLogInsertInput{
		EventCategory: cat,
		Username:      actor,
		MachineName:   machine,
		ModuleName:    mod,
		Description:   req.Description,
		ErrorMessage:  req.ErrorMessage,
		StackTrace:    req.StackTrace,
		AppVersion:    req.AppVersion,
	}); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"recorded": true})
}

func (h *BackofficeHandler) ChangeOwnPassword(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	var req domain.ChangePasswordInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", "Password lama dan password baru (min. 4 karakter) wajib diisi.")
		return
	}
	if err := h.repo.ChangeOwnPassword(c.Request.Context(), claims.UserID, req.OldPassword, req.NewPassword, claims.UserName); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"status": "password_updated", "message": "Perubahan password berhasil disimpan dengan enkripsi bcrypt."})
}

func (h *BackofficeHandler) ChangeOwnPIN(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	var req domain.ChangePinInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", "Password saat ini dan PIN baru (6 digit) wajib diisi.")
		return
	}
	if err := h.repo.ChangeOwnPIN(c.Request.Context(), claims.UserID, req.CurrentPassword, req.NewPinCode, claims.UserName); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"status": "pin_updated", "message": "PIN 6 digit kasir berhasil diperbarui."})
}

// --- Super Admin Console Handlers (strictly role_id = 99 via middleware.RequireDeveloper) ---

func (h *BackofficeHandler) ListAppVersions(c *gin.Context) {
	items, err := h.repo.ListAppVersions(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) CreateAppVersion(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "developer"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.AppVersionUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", "Nomor versi dan URL download wajib diisi.")
		return
	}
	item, err := h.repo.CreateAppVersion(c.Request.Context(), req, actor, c.ClientIP())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

func (h *BackofficeHandler) UpdateAppVersionFlags(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "id versi tidak valid")
		return
	}
	var req struct {
		IsActive    *bool `json:"is_active"`
		IsMandatory *bool `json:"is_mandatory"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.UpdateAppVersionFlags(c.Request.Context(), id, req.IsActive, req.IsMandatory); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"id": id, "updated": true})
}

func (h *BackofficeHandler) ExecuteQueryConsole(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || !claims.IsDeveloper() {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "SQL Query Console hanya untuk Super Admin (role_id = 99)")
		return
	}
	var req domain.QueryConsoleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", "Perintah SQL wajib diisi.")
		return
	}
	res, err := h.repo.ExecuteDeveloperSQL(c.Request.Context(), req, claims.UserName, c.ClientIP())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) PreviewResetTransactions(c *gin.Context) {
	res, err := h.repo.PreviewResetTransactionData(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) ResetTransactions(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || !claims.IsDeveloper() {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "Reset Data Transaksi hanya untuk Super Admin (role_id = 99)")
		return
	}
	var req domain.ResetTransactionsInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", "Password Super Admin dan frasa konfirmasi wajib diisi.")
		return
	}
	tables, err := h.repo.ResetTransactionData(c.Request.Context(), claims.UserID, req, claims.UserName, c.ClientIP())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{
		"truncated_tables": tables,
		"message":          "Data transaksi berhasil di-reset. Seluruh Data Master tetap aman.",
	})
}
