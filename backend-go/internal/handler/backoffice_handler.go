package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/repository/postgres"
)

type BackofficeHandler struct {
	repo                *postgres.BackofficeRepository
	menuAccessEvaluator *middleware.LiveMenuAccessEvaluator
}

func NewBackofficeHandler(repo *postgres.BackofficeRepository) *BackofficeHandler {
	return &BackofficeHandler{repo: repo}
}

// SetMenuAccessEvaluator binds the live RBAC menu evaluator so role/menu updates invalidate cache instantly.
func (h *BackofficeHandler) SetMenuAccessEvaluator(eval *middleware.LiveMenuAccessEvaluator) {
	h.menuAccessEvaluator = eval
}

func (h *BackofficeHandler) invalidateRoleMenuCache(roleID int64) {
	if h.menuAccessEvaluator != nil {
		h.menuAccessEvaluator.InvalidateRole(roleID)
	}
}

func (h *BackofficeHandler) invalidateAllMenuCache() {
	if h.menuAccessEvaluator != nil {
		h.menuAccessEvaluator.InvalidateAll()
	}
}

func (h *BackofficeHandler) Dashboard(c *gin.Context) {
	res, err := h.repo.GetDashboardSummary(
		c.Request.Context(),
		c.Query("tgl_awal"),
		c.Query("tgl_akhir"),
		c.Query("kode_pameran"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// ListPenjualanPameran handles GET /api/v1/backoffice/penjualan-pameran (frmPenjualanPameran Master Grid).
func (h *BackofficeHandler) ListPenjualanPameran(c *gin.Context) {
	res, err := h.repo.ListPenjualanPameran(c.Request.Context(), domain.PenjualanPameranFilter{
		StartDate:   c.Query("tgl_awal"),
		EndDate:     c.Query("tgl_akhir"),
		KodePameran: c.Query("kode_pameran"),
		KodeProduk:  c.Query("kode_produk"),
		Status:      c.Query("status"),
		Query:       c.Query("q"),
		Limit:       parseIntQuery(c, "limit", 50),
		Offset:      parseIntQuery(c, "offset", 0),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// GetPenjualanDetails handles GET /api/v1/backoffice/penjualan-pameran/:id/details (frmPenjualanPameran Detail Grid).
func (h *BackofficeHandler) GetPenjualanDetails(c *gin.Context) {
	id := strings.TrimSpace(c.Param("id"))
	if id == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "kode_penjualan is required")
		return
	}
	items, err := h.repo.GetPenjualanDetail(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ListProducts(c *gin.Context) {
	items, err := h.repo.ListProducts(
		c.Request.Context(),
		c.Query("q"),
		c.Query("status_aktif"),
		c.Query("kode_cabang"),
		parseIntQuery(c, "limit", 1000),
		parseIntQuery(c, "offset", 0),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) NextProductBarcode(c *gin.Context) {
	code, err := h.repo.GenerateNextEAN8(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{
		"kode_barcode": code,
		"format":       "EAN-8",
	})
}

func (h *BackofficeHandler) UpsertProduct(c *gin.Context) {
	var req domain.ProductUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	prod, err := h.repo.UpsertProduct(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, prod)
}

func (h *BackofficeHandler) SetProductStatus(c *gin.Context) {
	code := strings.TrimSpace(c.Param("code"))
	var req struct {
		Active bool `json:"active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.SetProductActive(c.Request.Context(), code, req.Active); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"kode_produk": code, "active": req.Active})
}

func (h *BackofficeHandler) ListPameran(c *gin.Context) {
	items, err := h.repo.ListPameran(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertPameran(c *gin.Context) {
	var req domain.PameranUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.UpsertPameran(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

func (h *BackofficeHandler) ListOutlets(c *gin.Context) {
	items, err := h.repo.ListOutlets(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertOutlet(c *gin.Context) {
	var req domain.OutletUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.UpsertOutlet(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

func (h *BackofficeHandler) ListDiscountRules(c *gin.Context) {
	items, err := h.repo.ListDiscountRules(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) CreateDiscountRule(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	var req domain.DiscountRuleUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.CreateDiscountRule(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	if req.DiscountID > 0 {
		respondOK(c, item)
		return
	}
	respondCreated(c, item)
}

func (h *BackofficeHandler) ToggleDiscountRule(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid discount_id")
		return
	}
	var req struct {
		Active bool `json:"active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.ToggleDiscountRule(c.Request.Context(), id, req.Active); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"discount_id": id, "active": req.Active})
}

func (h *BackofficeHandler) ListEvents(c *gin.Context) {
	ongoingParam := strings.ToLower(strings.TrimSpace(c.Query("ongoing")))
	ongoingOnly := ongoingParam == "true" || ongoingParam == "1" || ongoingParam == "yes"
	items, err := h.repo.ListEvents(c.Request.Context(), ongoingOnly)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) CreateEvent(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	var req domain.EventUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.CreateEvent(c.Request.Context(), req, actor)
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	if req.EventID > 0 {
		respondOK(c, item)
		return
	}
	respondCreated(c, item)
}

// SetEventStatus handles PATCH /api/v1/backoffice/events/:id/status (aktifkan kembali atau batalkan event sebelum waktu berakhir).
func (h *BackofficeHandler) SetEventStatus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid event_id")
		return
	}

	var req domain.EventStatusInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	if err := h.repo.SetEventActive(c.Request.Context(), id, req.IsActive, req.CancelReason, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{
		"event_id":      id,
		"is_active":     req.IsActive,
		"cancel_reason": strings.TrimSpace(req.CancelReason),
	})
}

func (h *BackofficeHandler) OrgHierarchy(c *gin.Context) {
	res, err := h.repo.GetOrgHierarchy(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) ListUserScopes(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid user_id")
		return
	}
	items, err := h.repo.ListUserScopes(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ListUsers(c *gin.Context) {
	items, err := h.repo.ListUsers(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertUser(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	isDev := false
	if claims != nil {
		actor = claims.UserName
		isDev = claims.IsDeveloper()
	}

	var req domain.BackofficeUserUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if !req.Active && claims != nil && req.UserID > 0 && claims.UserID == req.UserID {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "Tidak dapat menonaktifkan akun sendiri yang sedang login")
		return
	}

	// README §3: Strictly only Developer (role_id = 99) may assign or modify role_id = 99 or SYSTEM user_type.
	if !isDev {
		if strings.EqualFold(strings.TrimSpace(req.UserType), domain.UserTypeSystem) {
			respondError(c, http.StatusForbidden, "FORBIDDEN", "hanya Developer (role_id = 99) yang boleh menetapkan tipe user SYSTEM")
			return
		}
		if req.RoleID != nil && *req.RoleID == domain.RoleIDDeveloper {
			respondError(c, http.StatusForbidden, "FORBIDDEN", "hanya Developer (role_id = 99) yang boleh menetapkan role 99")
			return
		}
		for _, sc := range req.Scopes {
			if sc.RoleID == domain.RoleIDDeveloper {
				respondError(c, http.StatusForbidden, "FORBIDDEN", "hanya Developer (role_id = 99) yang boleh menetapkan scope role 99")
				return
			}
		}
		if req.UserID > 0 {
			if targetRoleID, err := h.repo.GetUserRoleID(c.Request.Context(), req.UserID); err == nil && targetRoleID == domain.RoleIDDeveloper {
				respondError(c, http.StatusForbidden, "FORBIDDEN", "Administrator tidak diizinkan mengubah user Developer (role_id = 99)")
				return
			}
		}
	}

	item, err := h.repo.UpsertUser(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

func (h *BackofficeHandler) DeleteUser(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	isDev := claims != nil && claims.IsDeveloper()

	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid user_id")
		return
	}
	if claims != nil && claims.UserID == id {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "Tidak dapat menghapus akun yang sedang login")
		return
	}
	if !isDev {
		if targetRoleID, rErr := h.repo.GetUserRoleID(c.Request.Context(), id); rErr == nil && targetRoleID == domain.RoleIDDeveloper {
			respondError(c, http.StatusForbidden, "FORBIDDEN", "Administrator tidak diizinkan menghapus user Developer (role_id = 99)")
			return
		}
	}
	if err := h.repo.DeleteUser(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted_user_id": id})
}

func (h *BackofficeHandler) SetUserStatus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	isDev := claims != nil && claims.IsDeveloper()
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid user_id")
		return
	}
	var req domain.BackofficeUserStatusInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if !req.Active && claims != nil && claims.UserID == id {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "Tidak dapat menonaktifkan akun sendiri yang sedang login")
		return
	}
	if !isDev {
		if targetRoleID, rErr := h.repo.GetUserRoleID(c.Request.Context(), id); rErr == nil && targetRoleID == domain.RoleIDDeveloper {
			respondError(c, http.StatusForbidden, "FORBIDDEN", "Administrator tidak diizinkan mengubah status user Developer (role_id = 99)")
			return
		}
	}
	if err := h.repo.SetUserStatus(c.Request.Context(), id, req.Active, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"user_id": id, "active": req.Active})
}

func (h *BackofficeHandler) ResetUserCredentials(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	isDev := claims != nil && claims.IsDeveloper()
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid user_id")
		return
	}
	if !isDev {
		if targetRoleID, rErr := h.repo.GetUserRoleID(c.Request.Context(), id); rErr == nil && targetRoleID == domain.RoleIDDeveloper {
			respondError(c, http.StatusForbidden, "FORBIDDEN", "Administrator tidak diizinkan mereset kredensial user Developer (role_id = 99)")
			return
		}
	}
	var req domain.BackofficeUserResetCredentialsInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	hasPin, err := h.repo.ResetUserCredentials(c.Request.Context(), id, req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"user_id": id, "has_pin": hasPin})
}

func (h *BackofficeHandler) ListRoles(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	isDev := claims != nil && claims.IsDeveloper()

	items, err := h.repo.ListRoles(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	if !isDev {
		filtered := make([]domain.UserRole, 0, len(items))
		for _, r := range items {
			if r.RoleID == domain.RoleIDDeveloper {
				continue
			}
			filtered = append(filtered, r)
		}
		items = filtered
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertRole(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	isDev := claims != nil && claims.IsDeveloper()
	actor := "admin"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	var req domain.RoleUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", "Nama role wajib diisi.")
		return
	}
	saved, err := h.repo.UpsertRole(c.Request.Context(), req, isDev, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	if saved != nil {
		h.invalidateRoleMenuCache(saved.RoleID)
	} else {
		h.invalidateAllMenuCache()
	}
	respondOK(c, saved)
}

func (h *BackofficeHandler) DeleteRole(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	isDev := claims != nil && claims.IsDeveloper()

	roleID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || roleID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "role_id tidak valid")
		return
	}
	if err := h.repo.DeleteRole(c.Request.Context(), roleID, isDev); err != nil {
		handleDomainError(c, err)
		return
	}
	h.invalidateRoleMenuCache(roleID)
	respondOK(c, gin.H{"deleted_role_id": roleID})
}

func (h *BackofficeHandler) SalesReport(c *gin.Context) {
	res, err := h.repo.GetSalesReport(
		c.Request.Context(),
		c.Query("tgl_awal"),
		c.Query("tgl_akhir"),
		c.Query("kode_pameran"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) StockIntelligence(c *gin.Context) {
	res, err := h.repo.GetStockIntelligence(
		c.Request.Context(),
		c.Query("kode_cabang"),
		parseIntQuery(c, "lookback_days", 30),
		parseIntQuery(c, "target_cover_days", 21),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) FraudAlerts(c *gin.Context) {
	res, err := h.repo.GetFraudAlerts(
		c.Request.Context(),
		c.Query("tgl_awal"),
		c.Query("tgl_akhir"),
		c.Query("kode_pameran"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) SupplierSalesReport(c *gin.Context) {
	items, err := h.repo.GetSupplierSalesReport(
		c.Request.Context(),
		c.Query("tgl_awal"),
		c.Query("tgl_akhir"),
		c.Query("kode_pameran"),
		c.Query("q"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) SupplierSalesDetails(c *gin.Context) {
	kodeSuplier := strings.TrimSpace(c.Param("kode_suplier"))
	if kodeSuplier == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "kode_suplier is required")
		return
	}
	items, err := h.repo.GetSupplierSalesDetails(
		c.Request.Context(),
		kodeSuplier,
		c.Query("tgl_awal"),
		c.Query("tgl_akhir"),
		c.Query("kode_pameran"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}
