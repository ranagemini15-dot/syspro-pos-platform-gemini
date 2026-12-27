package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

// ERPWorkflowHandler exposes Phase 1 ERP endpoints: Approval Matrix & Inbox, Document Flow Graph,
// and Customer/Supplier Credit & Tax Master.
type ERPWorkflowHandler struct {
	svc *service.ERPWorkflowService
}

func NewERPWorkflowHandler(svc *service.ERPWorkflowService) *ERPWorkflowHandler {
	return &ERPWorkflowHandler{svc: svc}
}

func erpActor(c *gin.Context) (username string, userID *int64, roleID *int64, isAdminOrDev bool) {
	username = "system"
	if claims, ok := middleware.GetAuthClaims(c); ok {
		if claims.UserName != "" {
			username = claims.UserName
		}
		if claims.UserID > 0 {
			uid := claims.UserID
			userID = &uid
		}
		if claims.RoleID != nil {
			rid := *claims.RoleID
			roleID = &rid
			isAdminOrDev = rid == domain.RoleIDAdmin || rid == domain.RoleIDDeveloper
		}
	}
	return
}

func (h *ERPWorkflowHandler) ListMatrix(c *gin.Context) {
	var entityID *int64
	if raw := c.Query("entity_id"); raw != "" {
		if id, err := strconv.ParseInt(raw, 10, 64); err == nil && id > 0 {
			entityID = &id
		}
	}
	onlyActive := c.Query("only_active") == "1" || c.Query("only_active") == "true"
	items, err := h.svc.ListApprovalRules(c.Request.Context(), c.Query("doc_type"), entityID, onlyActive)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *ERPWorkflowHandler) SaveMatrix(c *gin.Context) {
	var in domain.ERPApprovalRuleUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.SaveApprovalRule(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *ERPWorkflowHandler) DeleteMatrix(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "rule_id tidak valid")
		return
	}
	if err := h.svc.DeleteApprovalRule(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted": true, "rule_id": id})
}

func (h *ERPWorkflowHandler) SimulateMatrix(c *gin.Context) {
	var in domain.ERPApprovalSimulateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	steps, err := h.svc.SimulateMatrix(c.Request.Context(), in)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"steps": steps, "auto_approved": len(steps) == 0})
}

func (h *ERPWorkflowHandler) ListApprovals(c *gin.Context) {
	items, err := h.svc.ListApprovals(c.Request.Context(), domain.ERPApprovalListFilter{
		DocType: c.Query("doc_type"),
		Status:  c.Query("status"),
		Search:  c.Query("q"),
		Limit:   parseIntQuery(c, "limit", 50),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *ERPWorkflowHandler) GetApprovalDetail(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "request_id tidak valid")
		return
	}
	item, err := h.svc.GetApprovalDetail(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

func (h *ERPWorkflowHandler) SubmitApproval(c *gin.Context) {
	var in domain.ERPApprovalSubmitInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, uid, _, _ := erpActor(c)
	saved, err := h.svc.SubmitApproval(c.Request.Context(), in, actor, uid)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}

func (h *ERPWorkflowHandler) ActOnApproval(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "request_id tidak valid")
		return
	}
	var in domain.ERPApprovalActionInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, uid, roleID, isAdminOrDev := erpActor(c)
	updated, err := h.svc.ActOnApproval(c.Request.Context(), id, in, uid, actor, roleID, isAdminOrDev)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, updated)
}

func (h *ERPWorkflowHandler) ListDocLinks(c *gin.Context) {
	items, err := h.svc.ListDocLinks(c.Request.Context(), c.Query("doc_type"), c.Query("doc_id"), parseIntQuery(c, "limit", 50))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *ERPWorkflowHandler) CreateDocLink(c *gin.Context) {
	var in domain.ERPDocLinkCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateDocLink(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}

func (h *ERPWorkflowHandler) DeleteDocLink(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "link_id tidak valid")
		return
	}
	if err := h.svc.DeleteDocLink(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted": true, "link_id": id})
}

func (h *ERPWorkflowHandler) GetDocFlowGraph(c *gin.Context) {
	graph, err := h.svc.GetDocFlowGraph(c.Request.Context(), c.Query("doc_type"), c.Query("doc_id"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, graph)
}

func (h *ERPWorkflowHandler) ListCustomerCredits(c *gin.Context) {
	onlyHold := c.Query("only_hold") == "1" || c.Query("only_hold") == "true"
	items, err := h.svc.ListCustomerCreditProfiles(
		c.Request.Context(),
		c.Query("q"),
		c.Query("segment"),
		onlyHold,
		parseIntQuery(c, "limit", 100),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *ERPWorkflowHandler) UpdateCustomerCredit(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "customer_id tidak valid")
		return
	}
	var in domain.CustomerCreditUpdateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	saved, err := h.svc.UpdateCustomerCreditProfile(c.Request.Context(), id, in)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *ERPWorkflowHandler) CheckCustomerCredit(c *gin.Context) {
	var in domain.CustomerCreditCheckInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.svc.CheckCustomerCredit(c.Request.Context(), in)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *ERPWorkflowHandler) ListSupplierTaxProfiles(c *gin.Context) {
	items, err := h.svc.ListSupplierTaxProfiles(c.Request.Context(), c.Query("q"), parseIntQuery(c, "limit", 100))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *ERPWorkflowHandler) UpdateSupplierTaxProfile(c *gin.Context) {
	code := c.Param("code")
	if code == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "kode_suplier wajib diisi")
		return
	}
	var in domain.SupplierTaxBankUpdateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	saved, err := h.svc.UpdateSupplierTaxProfile(c.Request.Context(), code, in)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}
