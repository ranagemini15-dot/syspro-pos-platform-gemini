package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestIdempotencyMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)

	store := NewMemoryIdempotencyStore(time.Minute)
	calls := 0

	r := gin.New()
	r.POST("/api/v1/pos/transactions", Idempotency(store, true), func(c *gin.Context) {
		calls++
		c.JSON(http.StatusCreated, gin.H{"call_number": calls})
	})

	// Missing key rejected when required = true
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/pos/transactions", nil)
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when missing X-Idempotency-Key, got %d", rec.Code)
	}

	// First request executes handler
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/v1/pos/transactions", nil)
	req.Header.Set(IdempotencyKeyHeader, "txn-uuid-001")
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated || calls != 1 {
		t.Fatalf("expected first call 201 and calls=1, got status=%d calls=%d", rec.Code, calls)
	}

	// Second request with same key replays cached response without re-running handler
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/v1/pos/transactions", nil)
	req.Header.Set(IdempotencyKeyHeader, "txn-uuid-001")
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated || calls != 1 || rec.Header().Get("X-Idempotent-Replayed") != "true" {
		t.Fatalf("expected replayed 201 with calls=1, got status=%d calls=%d replayed=%q",
			rec.Code, calls, rec.Header().Get("X-Idempotent-Replayed"))
	}
}
