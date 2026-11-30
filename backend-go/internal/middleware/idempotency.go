package middleware

import (
	"bytes"
	"context"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

const IdempotencyKeyHeader = "X-Idempotency-Key"

// IdempotencyRecord stores the cached HTTP response for a previously processed idempotency key.
type IdempotencyRecord struct {
	StatusCode  int
	ContentType string
	Body        []byte
	ExpiresAt   time.Time
}

// IdempotencyStore persists processed idempotency keys (in-memory or PostgreSQL t_api_idempotency).
type IdempotencyStore interface {
	Get(ctx context.Context, key string) (*IdempotencyRecord, bool, error)
	Set(ctx context.Context, key string, record IdempotencyRecord) error
}

// MemoryIdempotencyStore is a concurrency-safe TTL store suitable for single-node setups and tests.
type MemoryIdempotencyStore struct {
	mu      sync.RWMutex
	entries map[string]IdempotencyRecord
	ttl     time.Duration
}

func NewMemoryIdempotencyStore(ttl time.Duration) *MemoryIdempotencyStore {
	if ttl <= 0 {
		ttl = 24 * time.Hour
	}
	return &MemoryIdempotencyStore{
		entries: make(map[string]IdempotencyRecord),
		ttl:     ttl,
	}
}

func (s *MemoryIdempotencyStore) Get(_ context.Context, key string) (*IdempotencyRecord, bool, error) {
	s.mu.RLock()
	rec, ok := s.entries[key]
	s.mu.RUnlock()
	if !ok {
		return nil, false, nil
	}
	if time.Now().After(rec.ExpiresAt) {
		s.mu.Lock()
		delete(s.entries, key)
		s.mu.Unlock()
		return nil, false, nil
	}
	cp := rec
	cp.Body = append([]byte(nil), rec.Body...)
	return &cp, true, nil
}

func (s *MemoryIdempotencyStore) Set(_ context.Context, key string, record IdempotencyRecord) error {
	if record.ExpiresAt.IsZero() {
		record.ExpiresAt = time.Now().Add(s.ttl)
	}
	cp := record
	cp.Body = append([]byte(nil), record.Body...)

	s.mu.Lock()
	s.entries[key] = cp
	s.mu.Unlock()
	return nil
}

type responseCaptureWriter struct {
	gin.ResponseWriter
	body *bytes.Buffer
}

func (w *responseCaptureWriter) Write(b []byte) (int, error) {
	w.body.Write(b)
	return w.ResponseWriter.Write(b)
}

func (w *responseCaptureWriter) WriteString(s string) (int, error) {
	w.body.WriteString(s)
	return w.ResponseWriter.WriteString(s)
}

// Idempotency prevents double-submit on mutating POS endpoints using the X-Idempotency-Key header (Blueprint §3 & §5).
// When required is true, requests missing X-Idempotency-Key are rejected with 400 Bad Request.
func Idempotency(store IdempotencyStore, required bool) gin.HandlerFunc {
	if store == nil {
		store = NewMemoryIdempotencyStore(24 * time.Hour)
	}

	return func(c *gin.Context) {
		key := strings.TrimSpace(c.GetHeader(IdempotencyKeyHeader))
		if key == "" {
			if required {
				c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{
					"error":   "MISSING_IDEMPOTENCY_KEY",
					"message": "X-Idempotency-Key header is required for this operation",
				})
				return
			}
			c.Next()
			return
		}

		scopedKey := c.Request.Method + ":" + c.FullPath() + ":" + key
		if existing, found, err := store.Get(c.Request.Context(), scopedKey); err == nil && found {
			c.Header("X-Idempotent-Replayed", "true")
			contentType := existing.ContentType
			if contentType == "" {
				contentType = "application/json; charset=utf-8"
			}
			c.Data(existing.StatusCode, contentType, existing.Body)
			c.Abort()
			return
		}

		capture := &responseCaptureWriter{
			ResponseWriter: c.Writer,
			body:           &bytes.Buffer{},
		}
		c.Writer = capture

		c.Next()

		status := c.Writer.Status()
		if status >= 200 && status < 300 {
			_ = store.Set(c.Request.Context(), scopedKey, IdempotencyRecord{
				StatusCode:  status,
				ContentType: c.Writer.Header().Get("Content-Type"),
				Body:        capture.body.Bytes(),
			})
		}
	}
}
