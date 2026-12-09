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

type stubCashierCheckoutPolicyReader struct {
cfg          domain.POSSettings
outletShift  bool
hasOpenShift bool
stockBySKU   map[string]float64
}

func (s stubCashierCheckoutPolicyReader) GetPOSSettings(_ context.Context) (*domain.POSSettings, error) {
c := s.cfg
return &c, nil
}

func (s stubCashierCheckoutPolicyReader) OutletRequiresShiftOpen(_ context.Context, _ string) (bool, error) {
return s.outletShift, nil
}

func (s stubCashierCheckoutPolicyReader) HasOpenCashierSession(_ context.Context, _ int64, _ string) (bool, error) {
return s.hasOpenShift, nil
}

func (s stubCashierCheckoutPolicyReader) FindNegativeStockViolations(_ context.Context, _ string, qtyByProduct map[string]float64) ([]string, error) {
out := make([]string, 0)
for sku, reqQty := range qtyByProduct {
avail := s.stockBySKU[sku]
if reqQty > avail {
out = append(out, sku)
}
}
return out, nil
}

func TestEnforceCashierCheckoutPolicies(t *testing.T) {
gin.SetMode(gin.TestMode)

makeRouter := func(reader cashierCheckoutPolicyReader, store *supervisorOverrideStore) *gin.Engine {
r := gin.New()
r.Use(func(c *gin.Context) {
roleCashier := domain.RoleIDCashier
c.Set("syspro_auth_claims", &domain.AuthClaims{UserID: 21, UserName: "kasir01", RoleID: &roleCashier})
c.Next()
})
r.POST("/transactions", enforceCashierCheckoutPoliciesWithDeps(reader, store), func(c *gin.Context) {
c.JSON(http.StatusOK, gin.H{"ok": true})
})
return r
}

post := func(r *gin.Engine, body string) int {
req := httptest.NewRequest(http.MethodPost, "/transactions", bytes.NewBufferString(body))
req.Header.Set("Content-Type", "application/json")
w := httptest.NewRecorder()
r.ServeHTTP(w, req)
return w.Code
}

store := &supervisorOverrideStore{grants: make(map[int64]supervisorOverrideGrant)}
payload := `{"kode_cabang":"PMR-007","items":[{"kode_produk":"SKU-1","qty":3}]}`

rNoShift := makeRouter(stubCashierCheckoutPolicyReader{
cfg:          domain.POSSettings{RequireShiftOpen: true, AllowNegativeStock: true},
hasOpenShift: false,
}, store)
if code := post(rNoShift, payload); code != http.StatusForbidden {
t.Fatalf("tanpa shift OPEN saat require_shift_open=true harus 403, dapat %d", code)
}

rWithShift := makeRouter(stubCashierCheckoutPolicyReader{
cfg:          domain.POSSettings{RequireShiftOpen: true, AllowNegativeStock: true},
hasOpenShift: true,
}, store)
if code := post(rWithShift, payload); code != http.StatusOK {
t.Fatalf("dengan shift OPEN harus 200, dapat %d", code)
}

rNegStrict := makeRouter(stubCashierCheckoutPolicyReader{
cfg:          domain.POSSettings{RequireShiftOpen: false, AllowNegativeStock: false},
hasOpenShift: true,
stockBySKU:   map[string]float64{"SKU-1": 1},
}, store)
if code := post(rNegStrict, payload); code != http.StatusForbidden {
t.Fatalf("stok kurang saat allow_negative_stock=false tanpa PIN harus 403, dapat %d", code)
}

store.Grant(21, "spv01", 5*time.Minute)
if code := post(rNegStrict, payload); code != http.StatusOK {
t.Fatalf("stok kurang dengan PIN Atasan harus 200, dapat %d", code)
}
if code := post(rNegStrict, payload); code != http.StatusForbidden {
t.Fatalf("transaksi berikutnya tanpa PIN baru harus 403, dapat %d", code)
}

rNegAllow := makeRouter(stubCashierCheckoutPolicyReader{
cfg:        domain.POSSettings{RequireShiftOpen: false, AllowNegativeStock: true},
stockBySKU: map[string]float64{"SKU-1": 0},
}, store)
if code := post(rNegAllow, payload); code != http.StatusOK {
t.Fatalf("stok 0 saat allow_negative_stock=true harus 200, dapat %d", code)
}
}