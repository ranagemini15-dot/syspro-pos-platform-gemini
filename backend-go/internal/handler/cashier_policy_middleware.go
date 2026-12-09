package handler

import (
"bytes"
"context"
"encoding/json"
"fmt"
"io"
"net/http"
"strings"

"github.com/gin-gonic/gin"

"syspro-pos/backend/internal/domain"
"syspro-pos/backend/internal/middleware"
)

type cashierCheckoutPolicyReader interface {
GetPOSSettings(ctx context.Context) (*domain.POSSettings, error)
OutletRequiresShiftOpen(ctx context.Context, kodeCabang string) (bool, error)
HasOpenCashierSession(ctx context.Context, userID int64, kodeCabang string) (bool, error)
FindNegativeStockViolations(ctx context.Context, kodeCabang string, qtyByProduct map[string]float64) ([]string, error)
}

type cashierCheckoutProbePayload struct {
KodeCabang  string `json:"kode_cabang"`
KodePameran string `json:"kode_pameran"`
Items       []struct {
KodeProduk   string  `json:"kode_produk"`
Qty          float64 `json:"qty"`
IsPromoBonus bool    `json:"is_promo_bonus"`
} `json:"items"`
}

func enforceCashierCheckoutPolicies(bh *BackofficeHandler) gin.HandlerFunc {
if bh == nil || bh.repo == nil {
return func(c *gin.Context) { c.Next() }
}
return enforceCashierCheckoutPoliciesWithDeps(bh.repo, defaultSupervisorOverrides)
}

func enforceCashierCheckoutPoliciesWithDeps(
reader cashierCheckoutPolicyReader,
store *supervisorOverrideStore,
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

var probe cashierCheckoutProbePayload
if err := json.Unmarshal(rawBody, &probe); err != nil {
c.Next()
return
}

branchCode := strings.TrimSpace(probe.KodeCabang)
if branchCode == "" {
branchCode = strings.TrimSpace(probe.KodePameran)
}

cfg, err := reader.GetPOSSettings(c.Request.Context())
if err != nil || cfg == nil {
c.Next()
return
}

var callerUserID int64
if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil {
callerUserID = claims.UserID
}

// 1. Enforce require_shift_open (global t_app_config OR outlet t_org_outlet.use_sesi_kasir)
mustOpenShift := cfg.RequireShiftOpen
if !mustOpenShift && branchCode != "" {
if outletReq, oErr := reader.OutletRequiresShiftOpen(c.Request.Context(), branchCode); oErr == nil && outletReq {
mustOpenShift = true
}
}
if mustOpenShift && callerUserID > 0 && branchCode != "" {
hasOpen, sErr := reader.HasOpenCashierSession(c.Request.Context(), callerUserID, branchCode)
if sErr == nil && !hasOpen {
respondError(
c,
http.StatusForbidden,
"SHIFT_REQUIRED",
fmt.Sprintf("Wajib membuka Shift Kasir terlebih dahulu untuk cabang %s sebelum menyelesaikan transaksi.", branchCode),
)
c.Abort()
return
}
}

// 2. Enforce allow_negative_stock = false (wajib PIN Atasan bila stok kurang / minus)
usedNegativeStockPinOverride := false
if !cfg.AllowNegativeStock && branchCode != "" && len(probe.Items) > 0 {
qtyBySKU := make(map[string]float64, len(probe.Items))
for _, it := range probe.Items {
if it.IsPromoBonus || it.Qty <= 0 {
continue
}
sku := strings.TrimSpace(it.KodeProduk)
if sku == "" {
continue
}
qtyBySKU[sku] += it.Qty
}

violations, vErr := reader.FindNegativeStockViolations(c.Request.Context(), branchCode, qtyBySKU)
if vErr == nil && len(violations) > 0 {
if store != nil && store.HasActive(callerUserID) {
usedNegativeStockPinOverride = true
} else {
respondError(
c,
http.StatusForbidden,
"NEGATIVE_STOCK_FORBIDDEN",
fmt.Sprintf(
"Stok tidak mencukupi (kebijakan stok minus nonaktif): %s. Memerlukan otorisasi PIN Atasan (SPV / Kepala Toko / Admin).",
strings.Join(violations, "; "),
),
)
c.Abort()
return
}
}
}

c.Next()

if usedNegativeStockPinOverride && store != nil && callerUserID > 0 && c.Writer.Status() >= 200 && c.Writer.Status() < 300 {
store.Consume(callerUserID)
}
}
}