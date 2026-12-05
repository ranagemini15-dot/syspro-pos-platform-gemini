package handler

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

var safeFilenameRe = regexp.MustCompile(`[^a-zA-Z0-9_-]+`)

// UploadProductImage handles POST /api/v1/backoffice/products/:code/image (multipart form field "image").
// Stores image under ./uploads/products/ and updates public.t_produk.image_url if product already exists.
func (h *BackofficeHandler) UploadProductImage(c *gin.Context) {
	code := strings.TrimSpace(c.Param("code"))
	if code == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "kode_produk wajib diisi")
		return
	}

	fileHeader, err := c.FormFile("image")
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_FILE", "file gambar (field 'image') wajib dipilih")
		return
	}
	if fileHeader.Size <= 0 || fileHeader.Size > 3*1024*1024 {
		respondError(c, http.StatusBadRequest, "FILE_TOO_LARGE", "ukuran gambar maksimal 3 MB")
		return
	}

	ext := strings.ToLower(filepath.Ext(fileHeader.Filename))
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp", ".gif":
	default:
		respondError(c, http.StatusBadRequest, "UNSUPPORTED_TYPE", "format gambar harus JPG, PNG, WEBP, atau GIF")
		return
	}

	uploadDir := filepath.Join(UploadBaseDir(), "products")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_DIR_ERROR", "gagal membuat folder uploads/products")
		return
	}

	safeCode := safeFilenameRe.ReplaceAllString(code, "_")
	if safeCode == "" {
		safeCode = "produk"
	}
	filename := fmt.Sprintf("%s_%d%s", safeCode, time.Now().UnixMilli(), ext)
	dstPath := filepath.Join(uploadDir, filename)

	if err := c.SaveUploadedFile(fileHeader, dstPath); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_SAVE_ERROR", "gagal menyimpan file gambar produk")
		return
	}

	publicURL := "/uploads/products/" + filename
	// Best-effort update in DB if product already exists; if brand-new, UpsertProduct will persist image_url on Save.
	_ = h.repo.UpdateProductImage(c.Request.Context(), code, publicURL)

	respondOK(c, gin.H{
		"kode_produk": code,
		"image_url":   publicURL,
	})
}

// CreateReturn handles POST /api/v1/backoffice/returns (frmReturPameran).
func (h *BackofficeHandler) CreateReturn(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.CreateReturnInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.CreateReturn(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(c.Request.Context(), actor, "CREATE_RETURN", "t_retur_master", res.NomorRetur, nil, res, c.ClientIP(), res.Remark)
	respondCreated(c, res)
}

// GetReturnDetails handles GET /api/v1/backoffice/returns/:nomor/details.
func (h *BackofficeHandler) GetReturnDetails(c *gin.Context) {
	nomor := strings.TrimSpace(c.Param("nomor"))
	if nomor == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "nomor_retur wajib diisi")
		return
	}
	items, err := h.repo.GetReturnDetails(c.Request.Context(), nomor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// RecordStockOpname handles POST /api/v1/backoffice/stock-opname (frmStokOpname).
func (h *BackofficeHandler) RecordStockOpname(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.StockOpnameInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.RecordStockOpname(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(c.Request.Context(), actor, "STOCK_OPNAME", "t_stok_lokasi", req.KodeCabang+":"+req.KodeProduk, gin.H{"qty_sistem": res.QtySistem}, gin.H{"qty_fisik_baru": res.QtyFisikBaru, "selisih": res.Selisih}, c.ClientIP(), res.Keterangan)
	respondCreated(c, res)
}

// CreatePurchase handles POST /api/v1/backoffice/purchases (frmPembelian).
func (h *BackofficeHandler) CreatePurchase(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.CreatePurchaseInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.CreatePurchase(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(c.Request.Context(), actor, "CREATE_PURCHASE", "t_pembelian", res.NoFakturBeli, nil, res, c.ClientIP(), res.Keterangan)
	respondCreated(c, res)
}
