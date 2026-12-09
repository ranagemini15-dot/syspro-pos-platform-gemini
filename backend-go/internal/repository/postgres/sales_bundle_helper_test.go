package postgres

import (
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestShouldDeductSaleItemStock_PreventDoubleDeduction(t *testing.T) {
	parentPre := domain.PricedCartItem{KodeProduk: "PKT-261200001", IsBundleParent: true, BundleMode: "PRE_ASSEMBLED"}
	childPre := domain.PricedCartItem{KodeProduk: "QRN-A", IsBundleChild: true, BundleMode: "PRE_ASSEMBLED"}
	if !shouldDeductSaleItemStock(parentPre) {
		t.Fatalf("PRE_ASSEMBLED parent harus memotong stok paket")
	}
	if shouldDeductSaleItemStock(childPre) {
		t.Fatalf("PRE_ASSEMBLED child TIDAK boleh memotong stok (anti double deduction)")
	}

	parentVirt := domain.PricedCartItem{KodeProduk: "PKT-V", IsBundleParent: true, BundleMode: "VIRTUAL"}
	childVirt := domain.PricedCartItem{KodeProduk: "QRN-A", IsBundleChild: true, BundleMode: "VIRTUAL"}
	if shouldDeductSaleItemStock(parentVirt) {
		t.Fatalf("VIRTUAL parent tidak boleh memotong stok")
	}
	if !shouldDeductSaleItemStock(childVirt) {
		t.Fatalf("VIRTUAL child harus memotong stok komponen")
	}
}
