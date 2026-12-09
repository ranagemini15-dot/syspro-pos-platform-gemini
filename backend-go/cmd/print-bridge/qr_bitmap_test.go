package main

import (
	"bytes"
	"encoding/base64"
	"image/png"
	"strings"
	"testing"
)

func TestQRBitmap_EscPosRasterAndPng(t *testing.T) {
	url := "https://syspropos.sygmacorp.com/e-receipt/PJL-261200001"

	for _, paper := range []string{"58mm", "80mm"} {
		raster, err := buildQREscPosRaster(url, paper)
		if err != nil {
			t.Fatalf("buildQREscPosRaster(%s) error: %v", paper, err)
		}
		// Header: ESC a 1 (3B) + GS v 0 0 xL xH yL yH (8B)
		if len(raster) < 20 {
			t.Fatalf("raster terlalu pendek untuk %s: %d bytes", paper, len(raster))
		}
		if raster[3] != 0x1d || raster[4] != 0x76 || raster[5] != 0x30 {
			t.Fatalf("header GS v 0 tidak valid untuk %s: %x", paper, raster[:11])
		}
		widthBytes := int(raster[7]) | (int(raster[8]) << 8)
		height := int(raster[9]) | (int(raster[10]) << 8)
		expectedLen := 3 + 8 + (widthBytes * height) + 4
		if len(raster) != expectedLen {
			t.Fatalf("panjang byte raster %s meleset: got %d, want %d (wB=%d h=%d)", paper, len(raster), expectedLen, widthBytes, height)
		}
	}

	uri, err := buildQRPngDataURI(url, "58mm")
	if err != nil {
		t.Fatalf("buildQRPngDataURI error: %v", err)
	}
	if !strings.HasPrefix(uri, "data:image/png;base64,") {
		t.Fatalf("prefix data URI tidak valid")
	}
	rawPng, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(uri, "data:image/png;base64,"))
	if err != nil {
		t.Fatalf("decode base64 PNG gagal: %v", err)
	}
	img, err := png.Decode(bytes.NewReader(rawPng))
	if err != nil {
		t.Fatalf("png.Decode gagal: %v", err)
	}
	if img.Bounds().Dx() < 100 || img.Bounds().Dy() < 100 {
		t.Fatalf("dimensi gambar QR terlalu kecil: %dx%d", img.Bounds().Dx(), img.Bounds().Dy())
	}
}

func TestExtractQRPayloadFromLines(t *testing.T) {
	lines := []string{"Terima kasih!", "Struk Digital / Rating:", "/e-receipt/PJL-261200001"}
	got := extractQRPayloadFromLines("", lines, "https://syspropos.sygmacorp.com/")
	want := "https://syspropos.sygmacorp.com/e-receipt/PJL-261200001"
	if got != want {
		t.Fatalf("got %q, want %q", got, want)
	}

	explicit := extractQRPayloadFromLines("https://custom.local/e-receipt/X1", lines, "https://syspropos.sygmacorp.com")
	if explicit != "https://custom.local/e-receipt/X1" {
		t.Fatalf("explicit QR harus diprioritaskan, got %q", explicit)
	}
}
