package handler

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

func TestHandleDomainError_DeviceNotRegisteredEnvelope(t *testing.T) {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)

	handleDomainError(c, &domain.DeviceNotRegisteredError{
		DeviceID:      "dev-abc-123",
		ComputerName:  "KASIR-PC-01",
		DeviceStatus:  "UNREGISTERED",
		CanSelfEnroll: true,
		Reason:        "Perangkat belum terdaftar sebagai terminal kasir.",
	})

	if w.Code != http.StatusForbidden {
		t.Fatalf("expected status 403, got %d", w.Code)
	}

	var body map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}
	if body["error"] != "DEVICE_NOT_REGISTERED" {
		t.Fatalf("expected flat error='DEVICE_NOT_REGISTERED', got %#v", body["error"])
	}
	if msg, ok := body["message"].(string); !ok || msg == "" {
		t.Fatalf("expected non-empty top-level message string, got %#v", body["message"])
	}
	if body["device_id"] != "dev-abc-123" {
		t.Fatalf("expected device_id='dev-abc-123', got %#v", body["device_id"])
	}
}
