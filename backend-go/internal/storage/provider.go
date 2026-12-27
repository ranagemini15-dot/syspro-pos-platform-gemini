package storage

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"path"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

// DecryptedConfig contains resolved, plaintext storage credentials for constructing an ObjectProvider.
type DecryptedConfig struct {
	ProviderType       string
	EndpointURL        string
	Region             string
	BucketName         string
	BasePrefix         string
	AccessKeyID        string
	SecretAccessKey    string
	ServiceAccountJSON string
	GDriveFolderID     string
	ForcePathStyle     bool
	UseSSL             bool
	SkipTLSVerify      bool
	LocalRootDir       string
	PublicBaseURL      string
	PresignExpirySec   int
	// Test-only base URL overrides for Google APIs.
	GCSTokenURLOverride   string
	GCSAPIBaseOverride    string
	GDriveAPIBaseOverride string
}

// PutResult reports the outcome of storing an object.
type PutResult struct {
	ObjectKey      string
	ExternalFileID string
	SizeBytes      int64
	SHA256         string
	ContentType    string
}

// GetResult holds an open stream and metadata for a stored object.
type GetResult struct {
	Body        io.ReadCloser
	ContentType string
	SizeBytes   int64
}

// ObjectProvider abstracts binary storage backends (Local, MinIO, RustFS, S3, R2, GCS, Google Drive).
type ObjectProvider interface {
	ProviderType() string
	Put(ctx context.Context, objectKey string, contentType string, data []byte) (*PutResult, error)
	Get(ctx context.Context, objectKey string, externalFileID string) (*GetResult, error)
	Delete(ctx context.Context, objectKey string, externalFileID string) error
	PresignGet(ctx context.Context, objectKey string, expiry time.Duration) (string, error)
	PublicURL(objectKey string) string
	HealthCheck(ctx context.Context) error
}

// BuildProvider constructs the appropriate ObjectProvider for cfg.
func BuildProvider(cfg DecryptedConfig, defaultLocalDir string) (ObjectProvider, error) {
	providerType := strings.ToUpper(strings.TrimSpace(cfg.ProviderType))
	if providerType == "" {
		providerType = domain.MediaProviderLocal
	}
	cfg.ProviderType = providerType

	switch providerType {
	case domain.MediaProviderLocal:
		root := strings.TrimSpace(cfg.LocalRootDir)
		if root == "" {
			root = strings.TrimSpace(defaultLocalDir)
		}
		if root == "" {
			root = "./uploads"
		}
		return NewLocalProvider(root, cfg.PublicBaseURL), nil

	case domain.MediaProviderMinIO, domain.MediaProviderRustFS, domain.MediaProviderS3, domain.MediaProviderR2:
		return NewS3Provider(cfg)

	case domain.MediaProviderGCS:
		if strings.TrimSpace(cfg.ServiceAccountJSON) != "" {
			return NewGCSProvider(cfg)
		}
		if strings.TrimSpace(cfg.AccessKeyID) != "" && strings.TrimSpace(cfg.SecretAccessKey) != "" {
			if strings.TrimSpace(cfg.EndpointURL) == "" {
				cfg.EndpointURL = "https://storage.googleapis.com"
			}
			if strings.TrimSpace(cfg.Region) == "" {
				cfg.Region = "auto"
			}
			return NewS3Provider(cfg)
		}
		return nil, fmt.Errorf("GCS memerlukan Service Account JSON atau pasangan HMAC Access Key & Secret Key")

	case domain.MediaProviderGDrive:
		return NewGDriveProvider(cfg)

	default:
		return nil, fmt.Errorf("provider penyimpanan tidak didukung: %s", providerType)
	}
}

// JoinKey safely joins a prefix and relative object key using forward slashes, blocking traversal.
func JoinKey(prefix, rel string) (string, error) {
	cleanRel := strings.ReplaceAll(strings.TrimSpace(rel), "\\", "/")
	cleanRel = strings.TrimPrefix(cleanRel, "/")
	if cleanRel == "" {
		return "", fmt.Errorf("object key kosong")
	}
	if strings.Contains(cleanRel, "..") {
		for _, seg := range strings.Split(cleanRel, "/") {
			if seg == ".." {
				return "", fmt.Errorf("object key tidak boleh mengandung '..'")
			}
		}
	}
	cleanRel = strings.TrimPrefix(path.Clean("/"+cleanRel), "/")
	if cleanRel == "" || cleanRel == "." {
		return "", fmt.Errorf("object key tidak valid")
	}

	cleanPrefix := strings.ReplaceAll(strings.TrimSpace(prefix), "\\", "/")
	cleanPrefix = strings.Trim(cleanPrefix, "/")
	if cleanPrefix == "" {
		return cleanRel, nil
	}
	if strings.Contains(cleanPrefix, "..") {
		for _, seg := range strings.Split(cleanPrefix, "/") {
			if seg == ".." {
				return "", fmt.Errorf("base prefix tidak boleh mengandung '..'")
			}
		}
	}
	cleanPrefix = strings.TrimPrefix(path.Clean("/"+cleanPrefix), "/")
	return path.Join(cleanPrefix, cleanRel), nil
}

// SHA256Hex computes the lowercase hex SHA-256 digest of data.
func SHA256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// runRoundTripHealthCheck executes PUT -> GET -> verify bytes -> DELETE against p.
func runRoundTripHealthCheck(ctx context.Context, p ObjectProvider, prefix string) error {
	probeRel := fmt.Sprintf(".syspro-healthcheck-%d.txt", time.Now().UnixNano())
	probeKey, err := JoinKey(prefix, probeRel)
	if err != nil {
		return err
	}
	payload := []byte(fmt.Sprintf("syspro-storage-probe:%s:%d", p.ProviderType(), time.Now().Unix()))

	putRes, err := p.Put(ctx, probeKey, "text/plain; charset=utf-8", payload)
	if err != nil {
		return fmt.Errorf("uji tulis (PUT) gagal: %w", err)
	}
	extID := putRes.ExternalFileID

	getRes, err := p.Get(ctx, putRes.ObjectKey, extID)
	if err != nil {
		_ = p.Delete(ctx, putRes.ObjectKey, extID)
		return fmt.Errorf("uji baca (GET) gagal: %w", err)
	}
	gotBytes, readErr := io.ReadAll(io.LimitReader(getRes.Body, 4096))
	_ = getRes.Body.Close()
	if readErr != nil {
		_ = p.Delete(ctx, putRes.ObjectKey, extID)
		return fmt.Errorf("gagal membaca konten probe: %w", readErr)
	}
	if !bytes.Equal(gotBytes, payload) {
		_ = p.Delete(ctx, putRes.ObjectKey, extID)
		return fmt.Errorf("integritas data probe tidak cocok (expected %d bytes, got %d bytes)", len(payload), len(gotBytes))
	}

	if err := p.Delete(ctx, putRes.ObjectKey, extID); err != nil {
		return fmt.Errorf("uji tulis & baca berhasil, tetapi uji hapus (DELETE) gagal: %w", err)
	}
	return nil
}
