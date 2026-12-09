package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"strings"

	qrcode "github.com/skip2/go-qrcode"
)

// extractQRPayloadFromLines mengambil konten QR untuk dicetak di struk:
// 1. Jika explicitQR terisi (mis. qr_url dari Web POS), gunakan langsung.
// 2. Fallback: cari baris /e-receipt/... atau URL e-receipt di rendered_lines.
func extractQRPayloadFromLines(explicitQR string, lineTexts []string, originURL string) string {
	if clean := strings.TrimSpace(explicitQR); clean != "" {
		return clean
	}
	base := strings.TrimRight(strings.TrimSpace(originURL), "/")
	for _, raw := range lineTexts {
		t := strings.TrimSpace(raw)
		if t == "" {
			continue
		}
		lower := strings.ToLower(t)
		if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
			if strings.Contains(lower, "/e-receipt/") || strings.Contains(lower, "/feedback") {
				return t
			}
		}
		if strings.HasPrefix(lower, "/e-receipt/") {
			if base != "" {
				return base + t
			}
			return t
		}
	}
	return ""
}

// buildQRBitmapImage merender QR Code tajam (skala modul integer tanpa anti-aliasing)
// beserta quiet zone 2 modul putih agar mudah dipindai kamera HP pada kertas thermal.
func buildQRBitmapImage(content, paperSize string) (*image.Gray, error) {
	payload := strings.TrimSpace(content)
	if payload == "" {
		return nil, fmt.Errorf("konten QR kosong")
	}

	qr, err := qrcode.New(payload, qrcode.Medium)
	if err != nil {
		return nil, fmt.Errorf("generate QR: %w", err)
	}
	qr.DisableBorder = true

	matrix := qr.Bitmap()
	modCount := len(matrix)
	if modCount == 0 {
		return nil, fmt.Errorf("matrix QR kosong")
	}

	const quietModules = 2
	totalModules := modCount + (quietModules * 2)

	targetPx := 240
	if strings.EqualFold(strings.TrimSpace(paperSize), "58mm") {
		targetPx = 192
	}

	scale := targetPx / totalModules
	if scale < 3 {
		scale = 3
	}
	if scale > 8 {
		scale = 8
	}

	rawSize := totalModules * scale
	// Padding lebar ke kelipatan 8 piksel agar sejajar persis pada ESC/POS GS v 0
	paddedW := ((rawSize + 7) / 8) * 8
	offsetX := (paddedW - rawSize) / 2

	img := image.NewGray(image.Rect(0, 0, paddedW, rawSize))
	// Isi seluruh kanvas dengan putih (#FF)
	for i := range img.Pix {
		img.Pix[i] = 255
	}

	black := color.Gray{Y: 0}
	for my := 0; my < modCount; my++ {
		row := matrix[my]
		for mx := 0; mx < len(row); mx++ {
			if !row[mx] {
				continue
			}
			pxStart := offsetX + (mx+quietModules)*scale
			pyStart := (my + quietModules) * scale
			for dy := 0; dy < scale; dy++ {
				for dx := 0; dx < scale; dx++ {
					img.SetGray(pxStart+dx, pyStart+dy, black)
				}
			}
		}
	}

	return img, nil
}

// buildQREscPosRaster mengubah QR Code menjadi perintah ESC/POS GS v 0 (monochrome raster bitmap)
// yang dicetak rata tengah di kertas thermal 58mm/78mm/80mm.
func buildQREscPosRaster(content, paperSize string) ([]byte, error) {
	img, err := buildQRBitmapImage(content, paperSize)
	if err != nil {
		return nil, err
	}

	bounds := img.Bounds()
	w, h := bounds.Dx(), bounds.Dy()
	widthBytes := (w + 7) / 8

	var buf bytes.Buffer
	buf.Write([]byte{0x1b, 0x61, 0x01}) // ESC a 1 (CENTER)
	buf.Write([]byte{
		0x1d, 0x76, 0x30, 0x00, // GS v 0 m=0 (Normal raster bit image)
		byte(widthBytes & 0xff),
		byte((widthBytes >> 8) & 0xff),
		byte(h & 0xff),
		byte((h >> 8) & 0xff),
	})

	rowBuf := make([]byte, widthBytes)
	for y := 0; y < h; y++ {
		for i := range rowBuf {
			rowBuf[i] = 0
		}
		for x := 0; x < w; x++ {
			if img.GrayAt(x, y).Y < 128 {
				rowBuf[x/8] |= 1 << uint(7-(x%8))
			}
		}
		buf.Write(rowBuf)
	}

	buf.WriteByte(0x0a)                 // LF
	buf.Write([]byte{0x1b, 0x61, 0x00}) // ESC a 0 (LEFT)
	return buf.Bytes(), nil
}

// buildQRPngDataURI menghasilkan data:image/png;base64,... untuk cetak Windows Graphic (GDI).
func buildQRPngDataURI(content, paperSize string) (string, error) {
	img, err := buildQRBitmapImage(content, paperSize)
	if err != nil {
		return "", err
	}
	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, img); err != nil {
		return "", fmt.Errorf("encode QR png: %w", err)
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBuf.Bytes()), nil
}

// buildQRPngBytes menghasilkan byte PNG tajam untuk jalur cetak grafis Windows (GDI).
func buildQRPngBytes(content, paperSize string) ([]byte, error) {
	img, err := buildQRBitmapImage(content, paperSize)
	if err != nil {
		return nil, err
	}
	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, img); err != nil {
		return nil, fmt.Errorf("encode QR png: %w", err)
	}
	return pngBuf.Bytes(), nil
}

// resolveReceiptQRPayload menentukan URL/konten QR final dari field qr_url atau rendered_lines.
func resolveReceiptQRPayload(req receiptJob) string {
	lineTexts := make([]string, 0, len(req.RenderedLines))
	for _, ln := range req.RenderedLines {
		lineTexts = append(lineTexts, ln.Text)
	}
	return extractQRPayloadFromLines(req.QRURL, lineTexts, req.OriginURL)
}

// buildReceiptQREscPosBytes membangun blok raster ESC/POS GS v 0 bila struk mengandung QR E-Receipt.
func buildReceiptQREscPosBytes(req receiptJob) []byte {
	payload := resolveReceiptQRPayload(req)
	if payload == "" {
		return nil
	}
	raster, err := buildQREscPosRaster(payload, req.PaperSize)
	if err != nil {
		return nil
	}
	return raster
}
