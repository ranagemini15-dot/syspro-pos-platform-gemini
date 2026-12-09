package handler

import (
"bytes"
"context"
"encoding/json"
"fmt"
"io"
"net/http"
"sync"
"time"

"github.com/gin-gonic/gin"

"syspro-pos/backend/internal/domain"
"syspro-pos/backend/internal/middleware"
)

type manualDiscountSettingsReader interface {
GetPOSSettings(ctx context.Context) (*domain.POSSettings, error)
}

type supervisorOverrideGrant struct {
ApprovedBy string
ExpiresAt  time.Time
}

type supervisorOverrideStore struct {
mu     sync.Mutex
grants map[int64]supervisorOverrideGrant
}

var defaultSupervisorOverrides = &supervisorOverrideStore{
grants: make(map[int64]supervisorOverrideGrant),
}

const supervisorOverrideTTL = 15 * time.Minute

func (s *supervisorOverrideStore) Grant(userID int64, approvedBy string, ttl time.Duration) {
if userID <= 0 {
return
}
if ttl <= 0 {
ttl = supervisorOverrideTTL
}
s.mu.Lock()
defer s.mu.Unlock()
s.grants[userID] = supervisorOverrideGrant{
ApprovedBy: approvedBy,
ExpiresAt:  time.Now().Add(ttl),
}
}

func (s *supervisorOverrideStore) HasActive(userID int64) bool {
if userID <= 0 {
return false
}
s.mu.Lock()
defer s.mu.Unlock()
g, ok := s.grants[userID]
if !ok {
return false
}
if time.Now().After(g.ExpiresAt) {
delete(s.grants, userID)
return false
}
return true
}

func (s *supervisorOverrideStore) Consume(userID int64) {
if userID <= 0 {
return
}
s.mu.Lock()
defer s.mu.Unlock()
delete(s.grants, userID)
}

func recordSupervisorOverrideGrant(userID int64, approvedBy string) {
defaultSupervisorOverrides.Grant(userID, approvedBy, supervisorOverrideTTL)
}

type manualOverrideProbePayload struct {
GlobalDiscountPercent float64 `json:"global_discount_percent"`
GlobalDiscountAmount  float64 `json:"global_discount_amount"`
Items                 []struct {
ManualDiscountPercent *float64 `json:"manual_discount_percent"`
OverridePrice         *float64 `json:"override_price"`
IsComplimentary       bool     `json:"is_complimentary"`
} `json:"items"`
}

func enforceManualDiscountPolicy(bh *BackofficeHandler, consumeOnSuccess bool) gin.HandlerFunc {
if bh == nil || bh.repo == nil {
return func(c *gin.Context) { c.Next() }
}
return enforceManualDiscountPolicyWithDeps(bh.repo, defaultSupervisorOverrides, consumeOnSuccess)
}

func enforceManualDiscountPolicyWithDeps(
reader manualDiscountSettingsReader,
store *supervisorOverrideStore,
consumeOnSuccess bool,
) gin.HandlerFunc {
return func(c *gin.Context) {
if reader == nil || c.Request.Body == nil {
c.Next()
return
}

rawBody, err := io.ReadAll(c.Request.Body)
if err != nil {
c.Next()
return
}
c.Request.Body = io.NopCloser(bytes.NewBuffer(rawBody))

if len(bytes.TrimSpace(rawBody)) == 0 {
c.Next()
return
}

var probe manualOverrideProbePayload
if err := json.Unmarshal(rawBody, &probe); err != nil {
c.Next()
return
}

hasManualDiscount := probe.GlobalDiscountPercent > 0 || probe.GlobalDiscountAmount > 0
hasPriceOverride := false
maxRequestedPct := probe.GlobalDiscountPercent
for _, it := range probe.Items {
if it.IsComplimentary {
continue
}
if it.ManualDiscountPercent != nil && *it.ManualDiscountPercent > 0 {
hasManualDiscount = true
if *it.ManualDiscountPercent > maxRequestedPct {
maxRequestedPct = *it.ManualDiscountPercent
}
}
if it.OverridePrice != nil && *it.OverridePrice >= 0 {
hasPriceOverride = true
}
}

// Zero overhead: tanpa diskon manual / ubah harga manual langsung lanjut tanpa query DB
if !hasManualDiscount && !hasPriceOverride {
c.Next()
return
}

cfg, err := reader.GetPOSSettings(c.Request.Context())
if err != nil || cfg == nil {
c.Next()
return
}

needsSupervisorPIN := !cfg.AllowManualDiscount ||
(hasManualDiscount && maxRequestedPct > cfg.MaxCashierDiscountPct)

var callerUserID int64
if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil {
callerUserID = claims.UserID
}

if needsSupervisorPIN {
approved := store != nil && store.HasActive(callerUserID)
if !approved {
if !cfg.AllowManualDiscount {
respondError(
c,
http.StatusForbidden,
"SUPERVISOR_PIN_REQUIRED",
"Diskon manual / ubah harga langsung memerlukan otorisasi PIN Atasan (Supervisor / Kepala Toko / Administrator / ID 99).",
)
} else {
respondError(
c,
http.StatusForbidden,
"SUPERVISOR_PIN_REQUIRED",
fmt.Sprintf(
"Diskon manual %.2f%% melebihi batas kasir (%.2f%%). Memerlukan otorisasi PIN Atasan (Supervisor / Kepala Toko / Administrator).",
maxRequestedPct,
cfg.MaxCashierDiscountPct,
),
)
}
c.Abort()
return
}
}

c.Next()

// Setelah transaksi final sukses, bersihkan grant agar transaksi berikutnya wajib PIN baru
if consumeOnSuccess && needsSupervisorPIN && store != nil && callerUserID > 0 && c.Writer.Status() >= 200 && c.Writer.Status() < 300 {
store.Consume(callerUserID)
}
}
}