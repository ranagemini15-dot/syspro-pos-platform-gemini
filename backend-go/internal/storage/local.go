package storage

import (
	"context"
	"fmt"
	"mime"
	"os"
	"path/filepath"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

// LocalProvider stores objects on the local filesystem.
type LocalProvider struct {
	rootDir       string
	publicBaseURL string
}

func NewLocalProvider(rootDir, publicBaseURL string) *LocalProvider {
	clean := filepath.Clean(strings.TrimSpace(rootDir))
	if clean == "" || clean == "." {
		clean = filepath.Clean("./uploads")
	}
	return &LocalProvider{
		rootDir:       clean,
		publicBaseURL: strings.TrimRight(strings.TrimSpace(publicBaseURL), "/"),
	}
}

func (p *LocalProvider) ProviderType() string {
	return domain.MediaProviderLocal
}

func (p *LocalProvider) resolvePath(objectKey string) (string, string, error) {
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return "", "", err
	}
	absRoot, err := filepath.Abs(p.rootDir)
	if err != nil {
		return "", "", fmt.Errorf("gagal menyelesaikan root direktori lokal: %w", err)
	}
	target := filepath.Join(absRoot, filepath.FromSlash(safeKey))
	absTarget, err := filepath.Abs(target)
	if err != nil {
		return "", "", fmt.Errorf("gagal menyelesaikan path file lokal: %w", err)
	}
	rel, err := filepath.Rel(absRoot, absTarget)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", "", fmt.Errorf("akses path di luar root penyimpanan ditolak")
	}
	return absTarget, safeKey, nil
}

func (p *LocalProvider) Put(_ context.Context, objectKey string, contentType string, data []byte) (*PutResult, error) {
	fullPath, safeKey, err := p.resolvePath(objectKey)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(fullPath), 0o755); err != nil {
		return nil, fmt.Errorf("gagal membuat direktori lokal: %w", err)
	}
	if err := os.WriteFile(fullPath, data, 0o644); err != nil {
		return nil, fmt.Errorf("gagal menulis file lokal: %w", err)
	}
	return &PutResult{
		ObjectKey:   safeKey,
		SizeBytes:   int64(len(data)),
		SHA256:      SHA256Hex(data),
		ContentType: contentType,
	}, nil
}

func (p *LocalProvider) Get(_ context.Context, objectKey string, _ string) (*GetResult, error) {
	fullPath, _, err := p.resolvePath(objectKey)
	if err != nil {
		return nil, err
	}
	info, err := os.Stat(fullPath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("gagal membaca metadata file lokal: %w", err)
	}
	if info.IsDir() {
		return nil, domain.ErrNotFound
	}
	f, err := os.Open(fullPath)
	if err != nil {
		return nil, fmt.Errorf("gagal membuka file lokal: %w", err)
	}
	ct := mime.TypeByExtension(strings.ToLower(filepath.Ext(fullPath)))
	if ct == "" {
		ct = "application/octet-stream"
	}
	return &GetResult{
		Body:        f,
		ContentType: ct,
		SizeBytes:   info.Size(),
	}, nil
}

func (p *LocalProvider) Delete(_ context.Context, objectKey string, _ string) error {
	fullPath, _, err := p.resolvePath(objectKey)
	if err != nil {
		return err
	}
	if err := os.Remove(fullPath); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("gagal menghapus file lokal: %w", err)
	}
	return nil
}

func (p *LocalProvider) PresignGet(_ context.Context, _ string, _ time.Duration) (string, error) {
	return "", nil
}

func (p *LocalProvider) PublicURL(objectKey string) string {
	if p.publicBaseURL == "" {
		return ""
	}
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return ""
	}
	return p.publicBaseURL + "/" + safeKey
}

func (p *LocalProvider) HealthCheck(ctx context.Context) error {
	return runRoundTripHealthCheck(ctx, p, "")
}
