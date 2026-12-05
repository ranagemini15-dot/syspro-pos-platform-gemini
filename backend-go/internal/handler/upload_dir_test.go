package handler

import (
	"path/filepath"
	"testing"
)

func TestUploadDirResolution(t *testing.T) {
	t.Cleanup(func() { SetUploadBaseDir("") })

	SetUploadBaseDir("")
	t.Setenv("UPLOAD_DIR", "")
	if got := UploadBaseDir(); got != filepath.Clean("./uploads") {
		t.Fatalf("expected default uploads dir, got %q", got)
	}

	t.Setenv("UPLOAD_DIR", "/home/syspropos/public_html/upload")
	if got := UploadBaseDir(); got != filepath.Clean("/home/syspropos/public_html/upload") {
		t.Fatalf("expected env UPLOAD_DIR, got %q", got)
	}

	SetUploadBaseDir("/var/data/pos-uploads")
	want := filepath.Join(filepath.Clean("/var/data/pos-uploads"), "receipt", "logo.png")
	if got := ResolveUploadDir("receipt", "logo.png"); got != want {
		t.Fatalf("ResolveUploadDir = %q, want %q", got, want)
	}

	for _, sample := range []string{
		"/uploads/receipt/logo.png",
		"/uploads/receipt/logo.png?v=20261206",
		"https://syspropos.sygmacorp.com/uploads/receipt/logo.png",
		"http://localhost:8080/uploads/receipt/logo.png#preview",
	} {
		if got, ok := ResolveLocalUploadPath(sample); !ok || got != want {
			t.Fatalf("ResolveLocalUploadPath(%q) = (%q, %v), want (%q, true)", sample, got, ok, want)
		}
	}

	for _, bad := range []string{
		"/uploads/../.env",
		"https://syspropos.sygmacorp.com/uploads/../../etc/passwd",
		"https://example.com/images/logo.png",
		"/uploads/",
	} {
		if got, ok := ResolveLocalUploadPath(bad); ok {
			t.Fatalf("expected %q to be rejected, got %q", bad, got)
		}
	}
}
