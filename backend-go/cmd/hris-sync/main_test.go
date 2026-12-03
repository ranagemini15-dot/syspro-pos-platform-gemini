package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"testing"
	"time"

	"syspro-pos/backend/internal/domain"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestMapRawEmployee_NIKAndStatusRules(t *testing.T) {
	now := time.Date(2026, 12, 3, 10, 0, 0, 0, time.UTC)
	pastExit := time.Date(2026, 11, 30, 0, 0, 0, 0, time.UTC)
	futureExit := time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC)

	// 1. Active employee with emp_nik_old (canonical format in vsu_20260305)
	got, ok := mapRawEmployee(rawHRISEmployee{
		NIKOld:     "1.12.0205",
		FirstName:  "Deny Fathoni",
		Divisi:     "Factory",
		Departemen: "PPIC",
		HPWA:       "081234567890",
		ActiveFlag: "Y",
	}, now)
	if !ok {
		t.Fatal("expected valid employee mapping")
	}
	if got.NIK != "1.12.0205" || got.FullName != "Deny Fathoni" || got.Department != "Factory - PPIC" || got.Status != "ACTIVE" {
		t.Fatalf("unexpected mapped active employee: %+v", got)
	}

	// 2. Employee with emp_active='Y' but emp_tgl_keluar already passed -> INACTIVE
	gotResigned, ok := mapRawEmployee(rawHRISEmployee{
		NIKOld:     "5.25.1010",
		FirstName:  "Edi Susanto",
		ActiveFlag: "Y",
		TglKeluar:  &pastExit,
	}, now)
	if !ok || gotResigned.Status != "INACTIVE" {
		t.Fatalf("expected INACTIVE for past exit date, got %+v", gotResigned)
	}

	// 3. Employee with placeholder divisi "-" and nickname in emp_lname -> uses emp_fname cleanly & strips "-"
	gotFuture, ok := mapRawEmployee(rawHRISEmployee{
		NIKNew:     "9.24.1402",
		FirstName:  "Lili Somantri",
		LastName:   "Lili",
		Divisi:     "-",
		Departemen: "General Affairs",
		HP:         "0811223344",
		ActiveFlag: "Y",
		TglKeluar:  &futureExit,
	}, now)
	if !ok || gotFuture.NIK != "9.24.1402" || gotFuture.FullName != "Lili Somantri" || gotFuture.Department != "General Affairs" || gotFuture.Status != "ACTIVE" {
		t.Fatalf("unexpected future-exit employee: %+v", gotFuture)
	}
}

func TestPushToPOS_HeadersAndPayload(t *testing.T) {
	var gotKey, gotIdem, gotPath string
	var gotReq domain.HRISSyncRequest

	mockClient := &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			gotPath = r.URL.Path
			gotKey = r.Header.Get("X-API-Key")
			gotIdem = r.Header.Get("X-Idempotency-Key")
			_ = json.NewDecoder(r.Body).Decode(&gotReq)

			respBody, _ := json.Marshal(domain.HRISSyncSummary{
				Status:        "OK",
				TenantID:      1,
				TotalReceived: len(gotReq.Employees),
				TotalInserted: len(gotReq.Employees),
			})
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": []string{"application/json"}},
				Body:       io.NopCloser(bytes.NewReader(respBody)),
			}, nil
		}),
	}

	cfg := syncConfig{
		SourceSystem:   "HRIS-VSU",
		POSAPIURL:      "https://syspropos.sygmacorp.com",
		POSAPIKey:      "syspro_live_test_123",
		SyncMode:       "full_snapshot",
		IdempotencyKey: "batch-test-01",
	}
	res, err := pushToPOSWithClient(context.Background(), mockClient, cfg, []domain.HRISEmployeeInput{
		{NIK: "1.00.0006", FullName: "Rana Nugraha", Department: "IT", Status: "ACTIVE"},
	})
	if err != nil {
		t.Fatalf("pushToPOS error: %v", err)
	}
	if gotPath != "/api/v1/integrations/hris/employees/sync" {
		t.Fatalf("unexpected path: %s", gotPath)
	}
	if gotKey != "syspro_live_test_123" || gotIdem != "batch-test-01" {
		t.Fatalf("unexpected headers: key=%q idem=%q", gotKey, gotIdem)
	}
	if res.TotalInserted != 1 || gotReq.SyncMode != "full_snapshot" {
		t.Fatalf("unexpected result=%+v req=%+v", res, gotReq)
	}
}
