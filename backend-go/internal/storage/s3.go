package storage

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

// S3Provider is a pure-Go AWS SigV4 S3-compatible object storage adapter.
// Supports MinIO, RustFS, AWS S3, Cloudflare R2, and Google Cloud Storage (HMAC).
type S3Provider struct {
	providerType   string
	endpoint       *url.URL
	region         string
	bucket         string
	basePrefix     string
	accessKeyID    string
	secretKey      string
	forcePathStyle bool
	publicBaseURL  string
	httpClient     *http.Client
	nowFunc        func() time.Time
}

func NewS3Provider(cfg DecryptedConfig) (*S3Provider, error) {
	bucket := strings.TrimSpace(cfg.BucketName)
	if bucket == "" {
		return nil, fmt.Errorf("nama bucket wajib diisi untuk provider %s", cfg.ProviderType)
	}
	accessKey := strings.TrimSpace(cfg.AccessKeyID)
	secretKey := strings.TrimSpace(cfg.SecretAccessKey)
	if accessKey == "" || secretKey == "" {
		return nil, fmt.Errorf("Access Key ID dan Secret Access Key wajib diisi untuk provider %s", cfg.ProviderType)
	}

	rawEndpoint := strings.TrimSpace(cfg.EndpointURL)
	region := strings.TrimSpace(cfg.Region)
	switch cfg.ProviderType {
	case domain.MediaProviderS3:
		if region == "" {
			region = "ap-southeast-1"
		}
		if rawEndpoint == "" {
			rawEndpoint = fmt.Sprintf("https://s3.%s.amazonaws.com", region)
		}
	case domain.MediaProviderR2:
		if region == "" {
			region = "auto"
		}
	case domain.MediaProviderGCS:
		if region == "" {
			region = "auto"
		}
		if rawEndpoint == "" {
			rawEndpoint = "https://storage.googleapis.com"
		}
	default:
		if region == "" {
			region = "us-east-1"
		}
	}

	if rawEndpoint == "" {
		return nil, fmt.Errorf("endpoint URL wajib diisi untuk provider %s", cfg.ProviderType)
	}
	if !strings.HasPrefix(strings.ToLower(rawEndpoint), "http://") && !strings.HasPrefix(strings.ToLower(rawEndpoint), "https://") {
		if cfg.UseSSL {
			rawEndpoint = "https://" + rawEndpoint
		} else {
			rawEndpoint = "http://" + rawEndpoint
		}
	}
	parsed, err := url.Parse(strings.TrimRight(rawEndpoint, "/"))
	if err != nil || parsed.Host == "" {
		return nil, fmt.Errorf("endpoint URL tidak valid: %s", cfg.EndpointURL)
	}

	tr := http.DefaultTransport.(*http.Transport).Clone()
	if cfg.SkipTLSVerify {
		tr.TLSClientConfig = &tls.Config{InsecureSkipVerify: true} //nolint:gosec // Explicitly enabled by admin for self-signed MinIO/RustFS
	}

	return &S3Provider{
		providerType:   cfg.ProviderType,
		endpoint:       parsed,
		region:         region,
		bucket:         bucket,
		basePrefix:     strings.Trim(strings.TrimSpace(cfg.BasePrefix), "/"),
		accessKeyID:    accessKey,
		secretKey:      secretKey,
		forcePathStyle: cfg.ForcePathStyle,
		publicBaseURL:  strings.TrimRight(strings.TrimSpace(cfg.PublicBaseURL), "/"),
		httpClient:     &http.Client{Transport: tr, Timeout: 60 * time.Second},
		nowFunc:        func() time.Time { return time.Now().UTC() },
	}, nil
}

func (p *S3Provider) ProviderType() string {
	return p.providerType
}

func (p *S3Provider) buildTarget(objectKey string) (scheme, host, canonicalURI, rawURL string, err error) {
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return "", "", "", "", err
	}
	encodedKey := encodeS3Path(safeKey)
	basePath := strings.TrimRight(p.endpoint.Path, "/")
	scheme = p.endpoint.Scheme

	if p.forcePathStyle {
		host = p.endpoint.Host
		canonicalURI = basePath + "/" + encodeS3Segment(p.bucket) + "/" + encodedKey
	} else {
		host = p.bucket + "." + p.endpoint.Host
		canonicalURI = basePath + "/" + encodedKey
	}
	if !strings.HasPrefix(canonicalURI, "/") {
		canonicalURI = "/" + canonicalURI
	}
	rawURL = fmt.Sprintf("%s://%s%s", scheme, host, canonicalURI)
	return scheme, host, canonicalURI, rawURL, nil
}

func (p *S3Provider) Put(ctx context.Context, objectKey string, contentType string, data []byte) (*PutResult, error) {
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return nil, err
	}
	_, host, canonicalURI, rawURL, err := p.buildTarget(safeKey)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(contentType) == "" {
		contentType = "application/octet-stream"
	}
	payloadHash := SHA256Hex(data)

	req, err := http.NewRequestWithContext(ctx, http.MethodPut, rawURL, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	req.Host = host
	req.ContentLength = int64(len(data))
	req.Header.Set("Content-Type", contentType)
	p.signRequest(req, canonicalURI, payloadHash)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("gagal terhubung ke %s (%s): %w", p.providerType, rawURL, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return nil, fmt.Errorf("%s PUT HTTP %d: %s", p.providerType, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return &PutResult{
		ObjectKey:   safeKey,
		SizeBytes:   int64(len(data)),
		SHA256:      payloadHash,
		ContentType: contentType,
	}, nil
}

func (p *S3Provider) Get(ctx context.Context, objectKey string, _ string) (*GetResult, error) {
	_, host, canonicalURI, rawURL, err := p.buildTarget(objectKey)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Host = host
	p.signRequest(req, canonicalURI, sha256EmptyHex)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("gagal mengunduh dari %s (%s): %w", p.providerType, rawURL, err)
	}
	if resp.StatusCode == http.StatusNotFound {
		_ = resp.Body.Close()
		return nil, domain.ErrNotFound
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		_ = resp.Body.Close()
		return nil, fmt.Errorf("%s GET HTTP %d: %s", p.providerType, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	ct := strings.TrimSpace(resp.Header.Get("Content-Type"))
	if ct == "" {
		ct = "application/octet-stream"
	}
	return &GetResult{
		Body:        resp.Body,
		ContentType: ct,
		SizeBytes:   resp.ContentLength,
	}, nil
}

func (p *S3Provider) Delete(ctx context.Context, objectKey string, _ string) error {
	_, host, canonicalURI, rawURL, err := p.buildTarget(objectKey)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, rawURL, nil)
	if err != nil {
		return err
	}
	req.Host = host
	p.signRequest(req, canonicalURI, sha256EmptyHex)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("gagal menghapus dari %s (%s): %w", p.providerType, rawURL, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return fmt.Errorf("%s DELETE HTTP %d: %s", p.providerType, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

func (p *S3Provider) PresignGet(_ context.Context, objectKey string, expiry time.Duration) (string, error) {
	scheme, host, canonicalURI, _, err := p.buildTarget(objectKey)
	if err != nil {
		return "", err
	}
	sec := int(expiry.Seconds())
	if sec < 30 {
		sec = 300
	}
	if sec > 86400 {
		sec = 86400
	}

	now := p.nowFunc()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	credentialScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, p.region)

	params := url.Values{}
	params.Set("X-Amz-Algorithm", "AWS4-HMAC-SHA256")
	params.Set("X-Amz-Credential", p.accessKeyID+"/"+credentialScope)
	params.Set("X-Amz-Date", amzDate)
	params.Set("X-Amz-Expires", strconv.Itoa(sec))
	params.Set("X-Amz-SignedHeaders", "host")
	canonicalQuery := encodeCanonicalQuery(params)

	canonicalHeaders := "host:" + host + "\n"
	canonicalRequest := strings.Join([]string{
		http.MethodGet,
		canonicalURI,
		canonicalQuery,
		canonicalHeaders,
		"host",
		"UNSIGNED-PAYLOAD",
	}, "\n")

	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		SHA256Hex([]byte(canonicalRequest)),
	}, "\n")

	signingKey := deriveSigningKey(p.secretKey, dateStamp, p.region, "s3")
	signature := hex.EncodeToString(hmacSHA256(signingKey, stringToSign))
	return fmt.Sprintf("%s://%s%s?%s&X-Amz-Signature=%s", scheme, host, canonicalURI, canonicalQuery, signature), nil
}

func (p *S3Provider) PublicURL(objectKey string) string {
	if p.publicBaseURL == "" {
		return ""
	}
	safeKey, err := JoinKey("", objectKey)
	if err != nil {
		return ""
	}
	return p.publicBaseURL + "/" + encodeS3Path(safeKey)
}

func (p *S3Provider) HealthCheck(ctx context.Context) error {
	return runRoundTripHealthCheck(ctx, p, p.basePrefix)
}

const sha256EmptyHex = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

func (p *S3Provider) signRequest(req *http.Request, canonicalURI, payloadHash string) {
	now := p.nowFunc()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	credentialScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, p.region)

	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("X-Amz-Content-Sha256", payloadHash)

	host := req.Host
	if host == "" {
		host = req.URL.Host
	}

	headerKeys := []string{"host", "x-amz-content-sha256", "x-amz-date"}
	headerVals := map[string]string{
		"host":                 host,
		"x-amz-content-sha256": payloadHash,
		"x-amz-date":           amzDate,
	}
	if ct := strings.TrimSpace(req.Header.Get("Content-Type")); ct != "" {
		headerKeys = append(headerKeys, "content-type")
		headerVals["content-type"] = ct
	}
	sort.Strings(headerKeys)

	var canonicalHeaders strings.Builder
	for _, k := range headerKeys {
		canonicalHeaders.WriteString(k)
		canonicalHeaders.WriteByte(':')
		canonicalHeaders.WriteString(headerVals[k])
		canonicalHeaders.WriteByte('\n')
	}
	signedHeaders := strings.Join(headerKeys, ";")

	canonicalQuery := encodeCanonicalQuery(req.URL.Query())
	canonicalRequest := strings.Join([]string{
		req.Method,
		canonicalURI,
		canonicalQuery,
		canonicalHeaders.String(),
		signedHeaders,
		payloadHash,
	}, "\n")

	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		SHA256Hex([]byte(canonicalRequest)),
	}, "\n")

	signingKey := deriveSigningKey(p.secretKey, dateStamp, p.region, "s3")
	signature := hex.EncodeToString(hmacSHA256(signingKey, stringToSign))
	authHeader := fmt.Sprintf(
		"AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		p.accessKeyID, credentialScope, signedHeaders, signature,
	)
	req.Header.Set("Authorization", authHeader)
}

func hmacSHA256(key []byte, data string) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(data))
	return mac.Sum(nil)
}

func deriveSigningKey(secretKey, dateStamp, region, service string) []byte {
	kDate := hmacSHA256([]byte("AWS4"+secretKey), dateStamp)
	kRegion := hmacSHA256(kDate, region)
	kService := hmacSHA256(kRegion, service)
	return hmacSHA256(kService, "aws4_request")
}

func encodeS3Segment(seg string) string {
	var b strings.Builder
	for i := 0; i < len(seg); i++ {
		c := seg[i]
		if (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') ||
			c == '-' || c == '_' || c == '.' || c == '~' {
			b.WriteByte(c)
		} else {
			fmt.Fprintf(&b, "%%%02X", c)
		}
	}
	return b.String()
}

func encodeS3Path(p string) string {
	parts := strings.Split(p, "/")
	for i, part := range parts {
		parts[i] = encodeS3Segment(part)
	}
	return strings.Join(parts, "/")
}

func encodeCanonicalQuery(values url.Values) string {
	if len(values) == 0 {
		return ""
	}
	keys := make([]string, 0, len(values))
	for k := range values {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var parts []string
	for _, k := range keys {
		vals := append([]string(nil), values[k]...)
		sort.Strings(vals)
		ek := encodeS3Segment(k)
		for _, v := range vals {
			parts = append(parts, ek+"="+encodeS3Segment(v))
		}
	}
	return strings.Join(parts, "&")
}
