package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func (h *BackofficeHandler) ListMemberships(c *gin.Context) {
	onlyActive := strings.EqualFold(strings.TrimSpace(c.Query("only_active")), "true")
	items, err := h.repo.ListMemberships(c.Request.Context(), onlyActive)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertMembership(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}

	var req domain.MembershipUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	item, err := h.repo.UpsertMembership(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	h.repo.RecordAuditLog(
		c.Request.Context(),
		actor,
		"UPSERT_MEMBERSHIP",
		"t_membership",
		strconv.FormatInt(item.MembershipID, 10),
		nil,
		item,
		c.ClientIP(),
		"Simpan Master Membership & Loyalty Rules",
	)
	respondOK(c, item)
}

func (h *BackofficeHandler) SetMembershipStatus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}

	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id < 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid membership_id")
		return
	}

	var req domain.MembershipStatusInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	if err := h.repo.SetMembershipStatus(c.Request.Context(), id, req.IsActive, actor); err != nil {
		handleDomainError(c, err)
		return
	}

	h.repo.RecordAuditLog(
		c.Request.Context(),
		actor,
		"SET_MEMBERSHIP_STATUS",
		"t_membership",
		strconv.FormatInt(id, 10),
		nil,
		req,
		c.ClientIP(),
		"Ubah status aktif level membership",
	)
	respondOK(c, gin.H{"membership_id": id, "is_active": req.IsActive})
}
