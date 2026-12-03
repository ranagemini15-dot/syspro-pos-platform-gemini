package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

type stubKeyFinder struct {
	clients map[string]*domain.IntegrationClient
}

func (s *stubKeyFinder) FindActiveClientByAPIKeyHash(_ context.Context, keyHash string) (*domain.IntegrationClient, error) {
	c, ok := s.clients[keyHash]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return c, nil
}

func (s *stubKeyFinder) TouchClientLastUsed(_ context.Context, _ int64) {}

func TestAPIKeyAuth_TenantBindingAndScopeValidation(t *testing.T) {
	gin.SetMode(gin.TestMode)

	rawValid := "syspro_live_abcd1234_secret999"
	rawWrongScope := "syspro_live_efgh5678_readonly"
	finder := &stubKeyFinder{
		clients: map[string]*domain.IntegrationClient{
			HashAPIKey(rawValid): {
				ClientID:   10,
				TenantID:   7,
				ClientCode: "HRIS-CORP",
				Scopes:     []string{"hris:write"},
				IsActive:   true,
			},
			HashAPIKey(rawWrongScope): {
				ClientID:   11,
				TenantID:   8,
				ClientCode: "BI-READ",
				Scopes:     []string{"reports:read"},
				IsActive:   true,
			},
		},
	}

	r := gin.New()
	var capturedTenant int64
	var capturedClient string
	r.POST("/sync", APIKeyAuth(finder, "hris:write"), func(c *gin.Context) {
		tc, ok := domain.TenantContextFrom(c.Request.Context())
		if !ok {
			t.Errorf("expected tenant context in request.Context()")
		}
		capturedTenant = tc.TenantID
		capturedClient = tc.ClientCode
		c.Status(http.StatusOK)
	})

	// 1. Missing X-API-Key -> 401
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/sync", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for missing key, got %d", rec.Code)
	}

	// 2. Wrong scope -> 403
	rec = httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/sync", nil)
	req.Header.Set("X-API-Key", rawWrongScope)
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for insufficient scope, got %d", rec.Code)
	}

	// 3. Valid key + scope -> 200 and tenant_id bound
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/sync", nil)
	req.Header.Set("X-API-Key", rawValid)
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid key, got %d", rec.Code)
	}
	if capturedTenant != 7 || capturedClient != "HRIS-CORP" {
		t.Fatalf("expected tenant=7 client=HRIS-CORP, got tenant=%d client=%s", capturedTenant, capturedClient)
	}

	// 4. HMAC signature deterministic format
	sig := SignWebhookHMAC("my-secret", []byte(`{"event":"sale.deduksi.created"}`))
	if len(sig) != 7+64 || sig[:7] != "sha256=" {
		t.Fatalf("unexpected HMAC format: %s", sig)
	}
}
