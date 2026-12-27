package storage

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"path"
	"strings"
	"sync"
	"time"

	"syspro-pos/backend/internal/domain"
)

type googleServiceAccount struct {
	ClientEmail string `json:"client_email"`
	PrivateKey  string `json:"private_key"`
	TokenURI    string `json:"token_uri"`
}

type googleTokenSource struct {
	clientEmail string
	privateKey  *rsa.PrivateKey
	tokenURI    string
	scope       string
	httpClient  *http.Client

	mu          sync.Mutex
	cachedToken string
	expiresAt   time.Time
}

func newGoogleTokenSource(rawJSON, scope, tokenURLOverride string) (*googleTokenSource, error) {
	var sa googleServiceAccount
	if err := json.Unmarshal([]byte(strings.TrimSpace(rawJSON)), &sa); err != nil {
		return nil, fmt.Errorf("Service Account JSON tidak valid: %w", err)
	}
	if strings.TrimSpace(sa.ClientEmail) == "" || strings.TrimSpace(sa.PrivateKey) == "" {
		return nil, fmt.Errorf("Service Account JSON wajib memuat client_email dan private_key")
	}
	block, _ := pem.Decode([]byte(strings.ReplaceAll(sa.PrivateKey, `\n`, "\n")))
	if block == nil {
		return nil, fmt.Errorf("format PEM private_key pada Service Account JSON tidak valid")
	}
	var rsaKey *rsa.PrivateKey
	if k, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
		var ok bool
		rsaKey, ok = k.(*rsa.PrivateKey)
		if !ok {
			return nil, fmt.Errorf("private_key Service Account harus bertipe RSA")
		}
	} else if k1, err1 := x509.ParsePKCS1PrivateKey(block.Bytes); err1 == nil {
		rsaKey = k1
	} else {
		return nil, fmt.Errorf("gagal parse private_key RSA: %w", err)
	}

	tokenURI := strings.TrimSpace(tokenURLOverride)
	if tokenURI == "" {
		tokenURI = strings.TrimSpace(sa.TokenURI)
	}
	if tokenURI == "" {
		tokenURI = "https://oauth2.googleapis.com/token"
	}
	return &googleTokenSource{
		clientEmail: sa.ClientEmail,
		privateKey:  rsaKey,
		tokenURI:    tokenURI,
		scope:       scope,
		httpClient:  &http.Client{Timeout: 30 * time.Second},
	}, nil
}

func (ts *googleTokenSource) Token(ctx context.Context) (string, error) {
	ts.mu.Lock()
	defer ts.mu.Unlock()
	if ts.cachedToken != "" && time.Now().Before(ts.expiresAt.Add(-60*time.Second)) {
		return ts.cachedToken, nil
	}

	now := time.Now().Unix()
	headerJSON, _ := json.Marshal(map[string]string{"alg": "RS256", "typ": "JWT"})
	claimsJSON, _ := json.Marshal(map[string]any{
		"iss":   ts.clientEmail,
		"scope": ts.scope,
		"aud":   ts.tokenURI,
		"iat":   now,
		"exp":   now + 3600,
	})
	signingInput := base64.RawURLEncoding.EncodeToString(headerJSON) + "." + base64.RawURLEncoding.EncodeToString(claimsJSON)
	digest := sha256.Sum256([]byte(signingInput))
	sig, err := rsa.SignPKCS1v15(rand.Reader, ts.privateKey, crypto.SHA256, digest[:])
	if err != nil {
		return "", fmt.Errorf("gagal menandatangani JWT Google OAuth2: %w", err)
	}
	assertion := signingInput + "." + base64.RawURLEncoding.EncodeToString(sig)

	form := url.Values{}
	form.Set("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer")
	form.Set("assertion", assertion)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, ts.tokenURI, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := ts.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("gagal meminta token OAuth2 Google: %w", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 8192))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("Google OAuth2 HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var parsed struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int64  `json:"expires_in"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil || parsed.AccessToken == "" {
		return "", fmt.Errorf("respons token OAuth2 Google tidak valid")
	}
	expSec := parsed.ExpiresIn
	if expSec <= 0 {
		expSec = 3600
	}
	ts.cachedToken = parsed.AccessToken
	ts.expiresAt = time.Now().Add(time.Duration(expSec) * time.Second)
	return ts.cachedToken, nil
}

// GCSProvider implements Google Cloud Storage via the native JSON API using Service Account OAuth2.
type GCSProvider struct {
	bucket        string
	basePrefix    string
	publicBaseURL string
	apiBase       string
	tokens        *googleTokenSource
	httpClient    *http.Client
}

func NewGCSProvider(cfg DecryptedConfig) (*GCSProvider, error) {
	bucket := strings.TrimSpace(cfg.BucketName)
	if bucket == "" {
		return nil, fmt.Errorf("nama bucket wajib diisi untuk Google Cloud Storage")
	}
	ts, err := newGoogleTokenSource(
		cfg.ServiceAccountJSON,
		"https://www.googleapis.com/auth/devstorage.read_write",
		cfg.GCSTokenURLOverride,
	)
	if err != nil {
		return nil, err
	}
	apiBase := strings.TrimRight(strings.TrimSpace(cfg.GCSAPIBaseOverride), "/")
	if apiBase == "" {
		apiBase = "https://storage.googleapis.com"
	}
	return &GCSProvider{
		bucket:        bucket,
		basePrefix:    strings.Trim(strings.TrimSpace(cfg.BasePrefix), "/"),
		publicBaseURL: strings.TrimRight(strings.TrimSpace(cfg.PublicBaseURL), "/"),
		apiBase:       apiBase,
		tokens:        ts,
		httpClient:    &http.Client{Timeout: 60 * time.Second},
	}, nil
}

func (p *GCSProvider) ProviderType() string { return domain.MediaProviderGCS }

func (p *GCSProvider) Put(ctx context.Context, objectKey, contentType string, data []byte) (*PutResult, error) {
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return nil, err
	}
	token, err := p.tokens.Token(ctx)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(contentType) == "" {
		contentType = "application/octet-stream"
	}
	u := fmt.Sprintf("%s/upload/storage/v1/b/%s/o?uploadType=media&name=%s",
		p.apiBase, url.PathEscape(p.bucket), url.QueryEscape(safeKey))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", contentType)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("GCS PUT gagal: %w", err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("GCS PUT HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return &PutResult{
		ObjectKey:   safeKey,
		SizeBytes:   int64(len(data)),
		SHA256:      SHA256Hex(data),
		ContentType: contentType,
	}, nil
}

func (p *GCSProvider) Get(ctx context.Context, objectKey, _ string) (*GetResult, error) {
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return nil, err
	}
	token, err := p.tokens.Token(ctx)
	if err != nil {
		return nil, err
	}
	u := fmt.Sprintf("%s/storage/v1/b/%s/o/%s?alt=media",
		p.apiBase, url.PathEscape(p.bucket), url.PathEscape(safeKey))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("GCS GET gagal: %w", err)
	}
	if resp.StatusCode == http.StatusNotFound {
		_ = resp.Body.Close()
		return nil, domain.ErrNotFound
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		_ = resp.Body.Close()
		return nil, fmt.Errorf("GCS GET HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	ct := strings.TrimSpace(resp.Header.Get("Content-Type"))
	if ct == "" {
		ct = "application/octet-stream"
	}
	return &GetResult{Body: resp.Body, ContentType: ct, SizeBytes: resp.ContentLength}, nil
}

func (p *GCSProvider) Delete(ctx context.Context, objectKey, _ string) error {
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return err
	}
	token, err := p.tokens.Token(ctx)
	if err != nil {
		return err
	}
	u := fmt.Sprintf("%s/storage/v1/b/%s/o/%s",
		p.apiBase, url.PathEscape(p.bucket), url.PathEscape(safeKey))
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, u, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("GCS DELETE gagal: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return fmt.Errorf("GCS DELETE HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

func (p *GCSProvider) PresignGet(_ context.Context, _ string, _ time.Duration) (string, error) {
	return "", nil
}

func (p *GCSProvider) PublicURL(objectKey string) string {
	if p.publicBaseURL == "" {
		return ""
	}
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return ""
	}
	return p.publicBaseURL + "/" + encodeS3Path(safeKey)
}

func (p *GCSProvider) HealthCheck(ctx context.Context) error {
	return runRoundTripHealthCheck(ctx, p, p.basePrefix)
}

// GDriveProvider implements Google Drive API v3 using Service Account OAuth2.
type GDriveProvider struct {
	folderID      string
	basePrefix    string
	publicBaseURL string
	apiBase       string
	tokens        *googleTokenSource
	httpClient    *http.Client
}

func NewGDriveProvider(cfg DecryptedConfig) (*GDriveProvider, error) {
	if strings.TrimSpace(cfg.ServiceAccountJSON) == "" {
		return nil, fmt.Errorf("Service Account JSON wajib diisi untuk Google Drive")
	}
	folderID := strings.TrimSpace(cfg.GDriveFolderID)
	if folderID == "" {
		return nil, fmt.Errorf("Folder ID Google Drive wajib diisi")
	}
	ts, err := newGoogleTokenSource(
		cfg.ServiceAccountJSON,
		"https://www.googleapis.com/auth/drive",
		cfg.GCSTokenURLOverride,
	)
	if err != nil {
		return nil, err
	}
	apiBase := strings.TrimRight(strings.TrimSpace(cfg.GDriveAPIBaseOverride), "/")
	if apiBase == "" {
		apiBase = "https://www.googleapis.com"
	}
	return &GDriveProvider{
		folderID:      folderID,
		basePrefix:    strings.Trim(strings.TrimSpace(cfg.BasePrefix), "/"),
		publicBaseURL: strings.TrimRight(strings.TrimSpace(cfg.PublicBaseURL), "/"),
		apiBase:       apiBase,
		tokens:        ts,
		httpClient:    &http.Client{Timeout: 60 * time.Second},
	}, nil
}

func (p *GDriveProvider) ProviderType() string { return domain.MediaProviderGDrive }

func (p *GDriveProvider) Put(ctx context.Context, objectKey, contentType string, data []byte) (*PutResult, error) {
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return nil, err
	}
	token, err := p.tokens.Token(ctx)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(contentType) == "" {
		contentType = "application/octet-stream"
	}

	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)

	metaHeader := make(textproto.MIMEHeader)
	metaHeader.Set("Content-Type", "application/json; charset=UTF-8")
	metaPart, err := mw.CreatePart(metaHeader)
	if err != nil {
		return nil, err
	}
	metaJSON, _ := json.Marshal(map[string]any{
		"name":    path.Base(safeKey),
		"parents": []string{p.folderID},
		"appProperties": map[string]string{
			"syspro_object_key": safeKey,
		},
	})
	if _, err := metaPart.Write(metaJSON); err != nil {
		return nil, err
	}

	fileHeader := make(textproto.MIMEHeader)
	fileHeader.Set("Content-Type", contentType)
	filePart, err := mw.CreatePart(fileHeader)
	if err != nil {
		return nil, err
	}
	if _, err := filePart.Write(data); err != nil {
		return nil, err
	}
	if err := mw.Close(); err != nil {
		return nil, err
	}

	u := fmt.Sprintf("%s/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,size", p.apiBase)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u, &buf)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "multipart/related; boundary="+mw.Boundary())

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Google Drive upload gagal: %w", err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("Google Drive PUT HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var out struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(body, &out); err != nil || out.ID == "" {
		return nil, fmt.Errorf("Google Drive tidak mengembalikan file ID: %s", strings.TrimSpace(string(body)))
	}
	return &PutResult{
		ObjectKey:      safeKey,
		ExternalFileID: out.ID,
		SizeBytes:      int64(len(data)),
		SHA256:         SHA256Hex(data),
		ContentType:    contentType,
	}, nil
}

func (p *GDriveProvider) Get(ctx context.Context, _ string, externalFileID string) (*GetResult, error) {
	fileID := strings.TrimSpace(externalFileID)
	if fileID == "" {
		return nil, domain.ErrNotFound
	}
	token, err := p.tokens.Token(ctx)
	if err != nil {
		return nil, err
	}
	u := fmt.Sprintf("%s/drive/v3/files/%s?alt=media&supportsAllDrives=true", p.apiBase, url.PathEscape(fileID))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Google Drive download gagal: %w", err)
	}
	if resp.StatusCode == http.StatusNotFound {
		_ = resp.Body.Close()
		return nil, domain.ErrNotFound
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		_ = resp.Body.Close()
		return nil, fmt.Errorf("Google Drive GET HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	ct := strings.TrimSpace(resp.Header.Get("Content-Type"))
	if ct == "" {
		ct = "application/octet-stream"
	}
	return &GetResult{Body: resp.Body, ContentType: ct, SizeBytes: resp.ContentLength}, nil
}

func (p *GDriveProvider) Delete(ctx context.Context, _ string, externalFileID string) error {
	fileID := strings.TrimSpace(externalFileID)
	if fileID == "" {
		return nil
	}
	token, err := p.tokens.Token(ctx)
	if err != nil {
		return err
	}
	u := fmt.Sprintf("%s/drive/v3/files/%s?supportsAllDrives=true", p.apiBase, url.PathEscape(fileID))
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, u, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("Google Drive DELETE gagal: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return fmt.Errorf("Google Drive DELETE HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

func (p *GDriveProvider) PresignGet(_ context.Context, _ string, _ time.Duration) (string, error) {
	return "", nil
}

func (p *GDriveProvider) PublicURL(_ string) string { return "" }

func (p *GDriveProvider) HealthCheck(ctx context.Context) error {
	return runRoundTripHealthCheck(ctx, p, p.basePrefix)
}
