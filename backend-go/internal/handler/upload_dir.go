package handler

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
)

var (
	uploadBaseMu  sync.RWMutex
	uploadBaseDir string
)

// SetUploadBaseDir configures the root directory for uploaded assets (sourced from UPLOAD_DIR in .env).
func SetUploadBaseDir(dir string) {
	uploadBaseMu.Lock()
	defer uploadBaseMu.Unlock()
	clean := strings.TrimSpace(dir)
	if clean == "" {
		uploadBaseDir = ""
		return
	}
	uploadBaseDir = filepath.Clean(clean)
}

// UploadBaseDir returns the active upload root directory from SetUploadBaseDir,
// falling back to os.Getenv("UPLOAD_DIR"), and finally "./uploads".
func UploadBaseDir() string {
	uploadBaseMu.RLock()
	configured := uploadBaseDir
	uploadBaseMu.RUnlock()
	if configured != "" {
		return configured
	}
	if envDir := strings.TrimSpace(os.Getenv("UPLOAD_DIR")); envDir != "" {
		return filepath.Clean(envDir)
	}
	return filepath.Clean("./uploads")
}

// EnsureUploadBaseDir creates the upload root directory if missing and returns its path.
func EnsureUploadBaseDir() string {
	dir := UploadBaseDir()
	_ = os.MkdirAll(dir, 0o755)
	return dir
}

// ResolveUploadDir joins subdirectories or filenames safely under the active UPLOAD_DIR root.
func ResolveUploadDir(elem ...string) string {
	parts := make([]string, 0, len(elem)+1)
	parts = append(parts, UploadBaseDir())
	for _, e := range elem {
		trimmed := strings.TrimSpace(e)
		if trimmed != "" {
			parts = append(parts, trimmed)
		}
	}
	return filepath.Join(parts...)
}

// ResolveLocalUploadPath converts a public URL ("/uploads/..." or "https://host/uploads/...")
// into a local filesystem path under UPLOAD_DIR, stripping query strings and blocking traversal.
func ResolveLocalUploadPath(publicURL string) (string, bool) {
	clean := strings.TrimSpace(publicURL)
	if clean == "" {
		return "", false
	}
	if strings.HasPrefix(clean, "http://") || strings.HasPrefix(clean, "https://") {
		idx := strings.Index(clean, "/uploads/")
		if idx < 0 {
			return "", false
		}
		clean = clean[idx:]
	}
	if !strings.HasPrefix(clean, "/uploads/") {
		return "", false
	}
	if q := strings.IndexAny(clean, "?#"); q >= 0 {
		clean = clean[:q]
	}
	rel := strings.TrimPrefix(clean, "/uploads/")
	rel = filepath.Clean(filepath.FromSlash(rel))
	if rel == "." || strings.HasPrefix(rel, "..") || filepath.IsAbs(rel) {
		return "", false
	}
	return ResolveUploadDir(rel), true
}
