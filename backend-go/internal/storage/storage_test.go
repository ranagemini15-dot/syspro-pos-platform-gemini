package storage

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"syspro-pos/backend/internal/domain"
)

func TestLocalProvider_RoundTripAndTraversalGuard(t *testing.T) {
	ctx := context.Background()
	p := NewLocalProvider(t.TempDir(), "https://cdn.example.com/uploads")

	if err := p.HealthCheck(ctx); err != nil {
		t.Fatalf("HealthCheck failed: %v", err)
	}

	payload := []byte("%PDF-1.4 hardcopy invoice")
	putRes, err := p.Put(ctx, "ar/2026/12/inv-001.pdf", "application/pdf", payload)
	if err != nil {
		t.Fatalf("Put failed: %v", err)
	}
	if putRes.SizeBytes != int64(len(payload)) || putRes.SHA256 != SHA256Hex(payload) {
		t.Fatalf("unexpected PutResult: %+v", putRes)
	}
	if got := p.PublicURL(putRes.ObjectKey); got != "https://cdn.example.com/uploads/ar/2026/12/inv-001.pdf" {
		t.Fatalf("unexpected PublicURL: %q", got)
	}

	getRes, err := p.Get(ctx, putRes.ObjectKey, "")
	if err != nil {
		t.Fatalf("Get failed: %v", err)
	}
	got, _ := io.ReadAll(getRes.Body)
	_ = getRes.Body.Close()
	if !bytes.Equal(got, payload) {
		t.Fatalf("Get payload mismatch: got %q, want %q", got, payload)
	}

	if _, err := p.Put(ctx, "../escape.pdf", "application/pdf", payload); err == nil {
		t.Fatal("expected traversal key to be rejected")
	}

	if err := p.Delete(ctx, putRes.ObjectKey, ""); err != nil {
		t.Fatalf("Delete failed: %v", err)
	}
	if _, err := p.Get(ctx, putRes.ObjectKey, ""); err != domain.ErrNotFound {
		t.Fatalf("expected ErrNotFound after delete, got %v", err)
	}
}

func TestS3Provider_MinIOAndRustFS_SigV4AndPresign(t *testing.T) {
	var mu sync.Mutex
	store := map[string][]byte{}
	var lastAuth string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		lastAuth = r.Header.Get("Authorization")
		switch r.Method {
		case http.MethodPut:
			b, _ := io.ReadAll(r.Body)
			store[r.URL.Path] = b
			w.WriteHeader(http.StatusOK)
		case http.MethodGet:
			b, ok := store[r.URL.Path]
			if !ok {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			w.Header().Set("Content-Type", "application/pdf")
			_, _ = w.Write(b)
		case http.MethodDelete:
			delete(store, r.URL.Path)
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}))
	defer srv.Close()

	for _, providerType := range []string{domain.MediaProviderMinIO, domain.MediaProviderRustFS} {
		t.Run(providerType, func(t *testing.T) {
			p, err := BuildProvider(DecryptedConfig{
				ProviderType:    providerType,
				EndpointURL:     srv.URL,
				Region:          "us-east-1",
				BucketName:      "erp-docs",
				BasePrefix:      "tenant-1",
				AccessKeyID:     "minioadmin",
				SecretAccessKey: "miniosecret",
				ForcePathStyle:  true,
				UseSSL:          false,
			}, "")
			if err != nil {
				t.Fatalf("BuildProvider failed: %v", err)
			}

			if err := p.HealthCheck(context.Background()); err != nil {
				t.Fatalf("HealthCheck failed: %v", err)
			}
			if !strings.HasPrefix(lastAuth, "AWS4-HMAC-SHA256 Credential=minioadmin/") {
				t.Fatalf("expected SigV4 Authorization header, got %q", lastAuth)
			}

			presigned, err := p.PresignGet(context.Background(), "tenant-1/po/2026/12/PO-001.pdf", 5*time.Minute)
			if err != nil {
				t.Fatalf("PresignGet failed: %v", err)
			}
			for _, tok := range []string{
				"/erp-docs/tenant-1/po/2026/12/PO-001.pdf",
				"X-Amz-Algorithm=AWS4-HMAC-SHA256",
				"X-Amz-Expires=300",
				"X-Amz-Signature=",
			} {
				if !strings.Contains(presigned, tok) {
					t.Fatalf("presigned URL %q missing %q", presigned, tok)
				}
			}
		})
	}
}

func makeTestServiceAccountJSON(t *testing.T, tokenURL string) string {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate rsa key: %v", err)
	}
	pkcs8, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatalf("marshal pkcs8: %v", err)
	}
	pemBytes := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: pkcs8})
	raw, _ := json.Marshal(map[string]string{
		"client_email": "syspro-test@example.iam.gserviceaccount.com",
		"private_key":  string(pemBytes),
		"token_uri":    tokenURL,
	})
	return string(raw)
}

func TestGoogleProviders_GCSAndGDrive(t *testing.T) {
	var mu sync.Mutex
	gcsStore := map[string][]byte{}
	driveStore := map[string][]byte{}
	var tokenCalls int

	tokenSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		tokenCalls++
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"access_token": "mock-google-token",
			"expires_in":   3600,
		})
	}))
	defer tokenSrv.Close()

	apiSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer mock-google-token" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		mu.Lock()
		defer mu.Unlock()

		switch {
		// GCS
		case r.Method == http.MethodPost && strings.HasPrefix(r.URL.Path, "/upload/storage/v1/b/"):
			name := r.URL.Query().Get("name")
			b, _ := io.ReadAll(r.Body)
			gcsStore[name] = b
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"name":"` + name + `"}`))
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/storage/v1/b/"):
			parts := strings.SplitN(r.URL.Path, "/o/", 2)
			key := ""
			if len(parts) == 2 {
				key = parts[1]
			}
			b, ok := gcsStore[key]
			if !ok {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			_, _ = w.Write(b)
		case r.Method == http.MethodDelete && strings.HasPrefix(r.URL.Path, "/storage/v1/b/"):
			parts := strings.SplitN(r.URL.Path, "/o/", 2)
			if len(parts) == 2 {
				delete(gcsStore, parts[1])
			}
			w.WriteHeader(http.StatusNoContent)

		// Google Drive v3
		case r.Method == http.MethodPost && r.URL.Path == "/upload/drive/v3/files":
			_, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
			if err != nil || params["boundary"] == "" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			mr := multipart.NewReader(r.Body, params["boundary"])
			var fileBytes []byte
			for {
				part, err := mr.NextPart()
				if err == io.EOF {
					break
				}
				if err != nil {
					w.WriteHeader(http.StatusBadRequest)
					return
				}
				if part.Header.Get("Content-Type") != "application/json; charset=UTF-8" {
					fileBytes, _ = io.ReadAll(part)
				}
			}
			id := "drv-file-001"
			driveStore[id] = fileBytes
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"id":"` + id + `"}`))
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/drive/v3/files/"):
			id := strings.TrimPrefix(r.URL.Path, "/drive/v3/files/")
			b, ok := driveStore[id]
			if !ok {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			_, _ = w.Write(b)
		case r.Method == http.MethodDelete && strings.HasPrefix(r.URL.Path, "/drive/v3/files/"):
			id := strings.TrimPrefix(r.URL.Path, "/drive/v3/files/")
			delete(driveStore, id)
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer apiSrv.Close()

	saJSON := makeTestServiceAccountJSON(t, tokenSrv.URL)

	gcs, err := BuildProvider(DecryptedConfig{
		ProviderType:        domain.MediaProviderGCS,
		BucketName:          "syspro-gcs-bucket",
		BasePrefix:          "docs",
		ServiceAccountJSON:  saJSON,
		GCSTokenURLOverride: tokenSrv.URL,
		GCSAPIBaseOverride:  apiSrv.URL,
	}, "")
	if err != nil {
		t.Fatalf("BuildProvider GCS failed: %v", err)
	}
	if err := gcs.HealthCheck(context.Background()); err != nil {
		t.Fatalf("GCS HealthCheck failed: %v", err)
	}

	gdrive, err := BuildProvider(DecryptedConfig{
		ProviderType:          domain.MediaProviderGDrive,
		GDriveFolderID:        "1AbCdEfGhIjKlMnOp",
		BasePrefix:            "docs",
		ServiceAccountJSON:    saJSON,
		GCSTokenURLOverride:   tokenSrv.URL,
		GDriveAPIBaseOverride: apiSrv.URL,
	}, "")
	if err != nil {
		t.Fatalf("BuildProvider GDrive failed: %v", err)
	}
	if err := gdrive.HealthCheck(context.Background()); err != nil {
		t.Fatalf("GDrive HealthCheck failed: %v", err)
	}
	if tokenCalls != 2 {
		t.Fatalf("expected 2 OAuth2 token exchanges (cached per provider), got %d", tokenCalls)
	}
}
