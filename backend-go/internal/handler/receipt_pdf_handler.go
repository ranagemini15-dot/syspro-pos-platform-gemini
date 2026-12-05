package handler

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
)

const maxReceiptPDFBytes = 5 << 20 // 5 MB

var safeReceiptFileRe = regexp.MustCompile(`[^A-Za-z0-9_-]+`)

// UploadReceiptPDF handles POST /api/v1/pos/transactions/:id/receipt-pdf.
// Menyimpan file PDF struk thermal 1:1 ke ./uploads/receipts/Struk-<kode_penjualan>.pdf
// agar dapat diakses publik melalui /uploads/receipts/Struk-<kode_penjualan>.pdf.
func (h *SalesHandler) UploadReceiptPDF(c *gin.Context) {
	rawID := strings.TrimSpace(c.Param("id"))
	if rawID == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "kode_penjualan wajib diisi")
		return
	}

	safeCode := safeReceiptFileRe.ReplaceAllString(rawID, "")
	if safeCode == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "format kode_penjualan tidak valid")
		return
	}

	fh, err := c.FormFile("file")
	if err != nil {
		respondError(c, http.StatusBadRequest, "MISSING_FILE", "File PDF struk (field 'file') wajib diunggah")
		return
	}
	if fh.Size <= 0 || fh.Size > maxReceiptPDFBytes {
		respondError(c, http.StatusBadRequest, "INVALID_FILE_SIZE", "Ukuran file PDF harus antara 1 byte hingga 5 MB")
		return
	}

	src, err := fh.Open()
	if err != nil {
		respondError(c, http.StatusInternalServerError, "FILE_OPEN_ERROR", "Gagal membaca file unggahan")
		return
	}
	defer src.Close()

	data, err := io.ReadAll(io.LimitReader(src, maxReceiptPDFBytes+1))
	if err != nil {
		respondError(c, http.StatusInternalServerError, "FILE_READ_ERROR", "Gagal membaca isi PDF")
		return
	}
	if len(data) > maxReceiptPDFBytes {
		respondError(c, http.StatusBadRequest, "FILE_TOO_LARGE", "Ukuran file PDF melebihi 5 MB")
		return
	}
	if len(data) < 5 || !bytes.HasPrefix(data, []byte("%PDF-")) {
		respondError(c, http.StatusBadRequest, "INVALID_PDF", "File yang diunggah bukan dokumen PDF valid")
		return
	}

	uploadDir := filepath.Join(UploadBaseDir(), "receipts")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_DIR_ERROR", "Gagal membuat folder uploads/receipts")
		return
	}

	filename := fmt.Sprintf("Struk-%s.pdf", safeCode)
	dst := filepath.Join(uploadDir, filename)
	if err := os.WriteFile(dst, data, 0o644); err != nil {
		respondError(c, http.StatusInternalServerError, "FILE_WRITE_ERROR", "Gagal menyimpan file PDF struk")
		return
	}

	respondOK(c, gin.H{
		"filename": filename,
		"pdf_url":  "/uploads/receipts/" + filename,
	})
}
