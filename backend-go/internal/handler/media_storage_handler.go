package handler

import (
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

// MediaStorageHandler exposes Dynamic Media Storage settings, migration, and universal ERP attachment endpoints.
type MediaStorageHandler struct {
	svc        *service.MediaStorageService
	jwtManager *service.JWTManager
}

func NewMediaStorageHandler(svc *service.MediaStorageService, jwtManager *service.JWTManager) *MediaStorageHandler {
	return &MediaStorageHandler{svc: svc, jwtManager: jwtManager}
}

func (h *MediaStorageHandler) ListProfiles(c *gin.Context) {
	items, err := h.svc.ListProfiles(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *MediaStorageHandler) SaveProfile(c *gin.Context) {
	var in domain.MediaStorageProfileUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := "admin"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims.UserName != "" {
		actor = claims.UserName
	}
	saved, err := h.svc.SaveProfile(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *MediaStorageHandler) ActivateProfile(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "profile_id tidak valid")
		return
	}
	actor := "admin"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims.UserName != "" {
		actor = claims.UserName
	}
	saved, err := h.svc.ActivateProfile(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *MediaStorageHandler) DeleteProfile(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "profile_id tidak valid")
		return
	}
	if err := h.svc.DeleteProfile(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted": true, "profile_id": id})
}

func (h *MediaStorageHandler) TestProfile(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "profile_id tidak valid")
		return
	}
	res, err := h.svc.TestSavedProfile(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *MediaStorageHandler) TestDraft(c *gin.Context) {
	var in domain.MediaStorageProfileUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.svc.TestDraftProfile(c.Request.Context(), in)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *MediaStorageHandler) Migrate(c *gin.Context) {
	var in domain.MediaMigrationInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := "admin"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims.UserName != "" {
		actor = claims.UserName
	}
	res, err := h.svc.MigrateAttachments(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *MediaStorageHandler) ListAttachments(c *gin.Context) {
	var profileID *int64
	if raw := strings.TrimSpace(c.Query("profile_id")); raw != "" {
		if id, err := strconv.ParseInt(raw, 10, 64); err == nil && id > 0 {
			profileID = &id
		}
	}
	items, err := h.svc.ListAttachments(c.Request.Context(), domain.ERPDocumentAttachmentFilter{
		ModuleCode:  c.Query("module_code"),
		SourceDocID: c.Query("source_doc_id"),
		SourceDocNo: c.Query("source_doc_no"),
		DocCategory: c.Query("doc_category"),
		ProfileID:   profileID,
		Search:      c.Query("q"),
		Limit:       parseIntQuery(c, "limit", 50),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *MediaStorageHandler) UploadAttachment(c *gin.Context) {
	fh, err := c.FormFile("file")
	if err != nil {
		respondError(c, http.StatusBadRequest, "MISSING_FILE", "field multipart 'file' wajib diisi")
		return
	}
	f, err := fh.Open()
	if err != nil {
		respondError(c, http.StatusBadRequest, "FILE_OPEN_ERROR", "gagal membaca file upload")
		return
	}
	defer f.Close()

	data, err := io.ReadAll(f)
	if err != nil {
		respondError(c, http.StatusInternalServerError, "FILE_READ_ERROR", "gagal membaca konten file")
		return
	}

	ct := strings.TrimSpace(fh.Header.Get("Content-Type"))
	if ct == "" || ct == "application/octet-stream" {
		if extCT := mime.TypeByExtension(strings.ToLower(filepath.Ext(fh.Filename))); extCT != "" {
			ct = extCT
		} else {
			ct = http.DetectContentType(data)
		}
	}

	var entityID, branchID, outletID *int64
	if id, err := strconv.ParseInt(strings.TrimSpace(c.PostForm("entity_id")), 10, 64); err == nil && id > 0 {
		entityID = &id
	}
	if id, err := strconv.ParseInt(strings.TrimSpace(c.PostForm("branch_id")), 10, 64); err == nil && id > 0 {
		branchID = &id
	}
	if id, err := strconv.ParseInt(strings.TrimSpace(c.PostForm("outlet_id")), 10, 64); err == nil && id > 0 {
		outletID = &id
	}

	uploadedBy := "user"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims.UserName != "" {
		uploadedBy = claims.UserName
	}

	saved, err := h.svc.UploadAttachment(c.Request.Context(), service.UploadAttachmentParams{
		EntityID:         entityID,
		BranchID:         branchID,
		OutletID:         outletID,
		ModuleCode:       c.PostForm("module_code"),
		SourceDocID:      c.PostForm("source_doc_id"),
		SourceDocNo:      c.PostForm("source_doc_no"),
		DocCategory:      c.PostForm("doc_category"),
		OriginalFilename: fh.Filename,
		MIMEType:         ct,
		Visibility:       c.PostForm("visibility"),
		Notes:            c.PostForm("notes"),
		UploadedBy:       uploadedBy,
	}, data)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}

func (h *MediaStorageHandler) DeleteAttachment(c *gin.Context) {
	uuid := strings.TrimSpace(c.Param("uuid"))
	if uuid == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "attachment uuid wajib diisi")
		return
	}
	deleteObject := strings.EqualFold(c.Query("delete_object"), "true") || c.Query("delete_object") == "1"
	if err := h.svc.DeleteAttachment(c.Request.Context(), uuid, deleteObject); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted": true, "attachment_uuid": uuid})
}

func (h *MediaStorageHandler) hasValidToken(c *gin.Context) (*domain.AuthClaims, bool) {
	if claims, ok := middleware.GetAuthClaims(c); ok {
		return claims, true
	}
	if h.jwtManager == nil {
		return nil, false
	}
	rawToken := ""
	if ah := strings.TrimSpace(c.GetHeader("Authorization")); ah != "" {
		parts := strings.SplitN(ah, " ", 2)
		if len(parts) == 2 && strings.EqualFold(parts[0], "Bearer") {
			rawToken = strings.TrimSpace(parts[1])
		}
	}
	if rawToken == "" {
		rawToken = strings.TrimSpace(c.Query("token"))
	}
	if rawToken == "" {
		return nil, false
	}
	claims, err := h.jwtManager.Parse(rawToken)
	if err != nil {
		return nil, false
	}
	return claims, true
}

func (h *MediaStorageHandler) ServeMedia(c *gin.Context) {
	uuid := strings.TrimSpace(c.Param("uuid"))
	if uuid == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "uuid wajib diisi")
		return
	}

	res, err := h.svc.OpenAttachment(c.Request.Context(), uuid)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	if res.Stream != nil {
		defer res.Stream.Close()
	}

	// Enforce tenant/auth check for PRIVATE hardcopy documents.
	if res.Attachment != nil && res.Attachment.Visibility != domain.MediaVisibilityPublic {
		claims, ok := h.hasValidToken(c)
		if !ok {
			respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "dokumen privat memerlukan autentikasi")
			return
		}
		isDev := claims.RoleID != nil && *claims.RoleID == domain.RoleIDDeveloper
		if !isDev && claims.TenantID != nil && *claims.TenantID > 0 && res.Attachment.TenantID != *claims.TenantID {
			respondError(c, http.StatusForbidden, "FORBIDDEN", "akses dokumen lintas tenant ditolak")
			return
		}
	}

	if res.RedirectURL != "" {
		c.Redirect(http.StatusTemporaryRedirect, res.RedirectURL)
		return
	}

	filename := "document"
	if res.Attachment != nil && strings.TrimSpace(res.Attachment.OriginalFilename) != "" {
		filename = strings.NewReplacer("\"", "", "\r", "", "\n", "").Replace(res.Attachment.OriginalFilename)
	}
	disposition := "inline"
	if c.Query("download") == "1" || strings.EqualFold(c.Query("download"), "true") {
		disposition = "attachment"
	}
	c.Header("Content-Disposition", fmt.Sprintf(`%s; filename="%s"`, disposition, filename))
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "private, max-age=300")
	c.DataFromReader(http.StatusOK, res.SizeBytes, res.ContentType, res.Stream, nil)
}

// ServeLegacyUpload serves /uploads/*filepath from local disk first, falling back to the active object storage provider.
func (h *MediaStorageHandler) ServeLegacyUpload(c *gin.Context) {
	relPath := strings.TrimPrefix(c.Param("filepath"), "/")
	if relPath == "" {
		c.Status(http.StatusNotFound)
		return
	}
	if localPath, ok := ResolveLocalUploadPath("/uploads/" + relPath); ok {
		if info, err := os.Stat(localPath); err == nil && !info.IsDir() {
			c.File(localPath)
			return
		}
	}
	res, err := h.svc.OpenByLegacyUploadPath(c.Request.Context(), relPath)
	if err != nil {
		c.Status(http.StatusNotFound)
		return
	}
	defer res.Stream.Close()
	c.DataFromReader(http.StatusOK, res.SizeBytes, res.ContentType, res.Stream, nil)
}
