package handler

import (
"bytes"
"context"
"net/http"
"net/http/httptest"
"testing"
"time"

"github.com/gin-gonic/gin"

"syspro-pos/backend/internal/domain"
)

type stubManualDiscountSettings struct {
cfg domain.POSSettings
}

func (s stubManualDiscountSettings) GetPOSSettings(_ context.Context) (*domain.POSSettings, error) {
c := s.cfg
return &c, nil
}

func TestEnforceManualDiscountPolicy_WithSupervisorPinOverride(t *testing.T) {
gin.SetMode(gin.TestMode)

makeRouter := func(cfg domain.POSSettings, store *supervisorOverrideStore, callerID int64, consume bool) *gin.Engine {
r := gin.New()
r.Use(func(c *gin.Context) {
if callerID > 0 {
roleCashier := domain.RoleIDCashier
c.Set("syspro_auth_claims", &domain.AuthClaims{UserID: callerID, UserName: "kasir01", RoleID: &roleCashier})
}
c.Next()
})
r.POST("/action", enforceManualDiscountPolicyWithDeps(stubManualDiscountSettings{cfg: cfg}, store, consume), func(c *gin.Context) {
c.JSON(http.StatusOK, gin.H{"ok": true})
})
return r
}

post := func(r *gin.Engine, body string) int {
req := httptest.NewRequest(http.MethodPost, "/action", bytes.NewBufferString(body))
req.Header.Set("Content-Type", "application/json")
w := httptest.NewRecorder()
r.ServeHTTP(w, req)
return w.Code
}

store := &supervisorOverrideStore{grants: make(map[int64]supervisorOverrideGrant)}
cfgStrict := domain.POSSettings{AllowManualDiscount: false, MaxCashierDiscountPct: 20}
rReprice := makeRouter(cfgStrict, store, 10, false)
rCheckout := makeRouter(cfgStrict, store, 10, true)

// 1. Tanpa diskon manual / override harga -> selalu 200
if code := post(rReprice, `{"items":[{"kode_produk":"P1","qty":1}]}`); code != http.StatusOK {
t.Fatalf("normal cart harus 200, dapat %d", code)
}

// 2. allow_manual_discount=false tanpa PIN Atasan -> diskon item, diskon global, & override harga wajib 403
if code := post(rReprice, `{"items":[{"kode_produk":"P1","qty":1,"manual_discount_percent":10}]}`); code != http.StatusForbidden {
t.Fatalf("diskon manual tanpa PIN harus 403, dapat %d", code)
}
if code := post(rReprice, `{"items":[{"kode_produk":"P1","qty":1,"override_price":50000}]}`); code != http.StatusForbidden {
t.Fatalf("override harga tanpa PIN harus 403, dapat %d", code)
}
if code := post(rReprice, `{"global_discount_amount":5000,"items":[{"kode_produk":"P1","qty":1}]}`); code != http.StatusForbidden {
t.Fatalf("diskon global tanpa PIN harus 403, dapat %d", code)
}

// 3. Setelah Supervisor / Kepala Toko / Admin / Dev 99 memasukkan PIN -> reprice & checkout 200
store.Grant(10, "spv01", 5*time.Minute)
if code := post(rReprice, `{"items":[{"kode_produk":"P1","qty":1,"manual_discount_percent":10}]}`); code != http.StatusOK {
t.Fatalf("diskon manual setelah PIN Atasan harus 200, dapat %d", code)
}
if code := post(rCheckout, `{"items":[{"kode_produk":"P1","qty":1,"override_price":50000}]}`); code != http.StatusOK {
t.Fatalf("checkout setelah PIN Atasan harus 200, dapat %d", code)
}

// 4. Setelah checkout sukses, grant dikonsumsi -> transaksi berikutnya wajib PIN baru (403)
if code := post(rReprice, `{"items":[{"kode_produk":"P1","qty":1,"manual_discount_percent":10}]}`); code != http.StatusForbidden {
t.Fatalf("transaksi berikutnya tanpa PIN baru harus 403, dapat %d", code)
}

// 5. allow_manual_discount=true, max=15% -> 10% langsung 200, 20% wajib PIN Atasan (403 -> setelah PIN 200)
cfgLimited := domain.POSSettings{AllowManualDiscount: true, MaxCashierDiscountPct: 15}
rLim := makeRouter(cfgLimited, store, 11, false)
if code := post(rLim, `{"items":[{"kode_produk":"P1","qty":1,"manual_discount_percent":10}]}`); code != http.StatusOK {
t.Fatalf("diskon 10%% saat max 15%% harus 200, dapat %d", code)
}
if code := post(rLim, `{"items":[{"kode_produk":"P1","qty":1,"manual_discount_percent":20}]}`); code != http.StatusForbidden {
t.Fatalf("diskon 20%% saat max 15%% tanpa PIN harus 403, dapat %d", code)
}
store.Grant(11, "admin", 5*time.Minute)
if code := post(rLim, `{"items":[{"kode_produk":"P1","qty":1,"manual_discount_percent":20}]}`); code != http.StatusOK {
t.Fatalf("diskon 20%% setelah PIN Admin harus 200, dapat %d", code)
}
}