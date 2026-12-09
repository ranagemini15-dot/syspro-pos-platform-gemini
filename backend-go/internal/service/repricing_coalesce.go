package service

import (
"fmt"
"math"
"strings"

"syspro-pos/backend/internal/domain"
)

func int64PtrEqual(a, b *int64) bool {
if a == nil && b == nil {
return true
}
if a == nil || b == nil {
return false
}
return *a == *b
}

func isEmployeeDiscountRuleRef(r domain.DiscountRule) bool {
if r.IsEmployeeOnly {
return true
}
g := strings.ToLower(strings.TrimSpace(r.CustomerGroup))
return g == "employee" || g == "karyawan"
}

func isEmployeeWinningItem(it domain.PricedCartItem, empRuleIDs map[int64]bool) bool {
if it.DiscountRuleID != nil && empRuleIDs[*it.DiscountRuleID] {
return true
}
src := strings.TrimSpace(it.DiscountSource)
upper := strings.ToUpper(src)
if strings.HasPrefix(upper, "EMPLOYEE_") {
return true
}
return strings.Contains(strings.ToLower(src), "karyawan")
}

func canMergeSplitPair(prev, curr domain.PricedCartItem) bool {
if prev.IsPromoBonus || curr.IsPromoBonus || !curr.IsSplitLine {
return false
}
if !strings.EqualFold(strings.TrimSpace(prev.KodeProduk), strings.TrimSpace(curr.KodeProduk)) {
return false
}
if math.Abs(prev.Harga-curr.Harga) >= 0.005 {
return false
}
if math.Abs(prev.DiskonPersen-curr.DiskonPersen) >= 0.005 {
return false
}
if !strings.EqualFold(strings.TrimSpace(prev.DiscountSource), strings.TrimSpace(curr.DiscountSource)) {
return false
}
if strings.TrimSpace(prev.PromoLabel) != strings.TrimSpace(curr.PromoLabel) {
return false
}
if !int64PtrEqual(prev.DiscountRuleID, curr.DiscountRuleID) {
return false
}
if !int64PtrEqual(prev.PromotionID, curr.PromotionID) {
return false
}
if !int64PtrEqual(prev.EventID, curr.EventID) {
return false
}
return true
}

// coalesceSplitPricedItems merges adjacent auto-split segments back into a single line
// whenever a stronger product promo (e.g. 50%) beats both employee quota tiers (40% / 30%),
// updates item-stage discount audit logs, and drops stale employee-split alerts.
func coalesceSplitPricedItems(
items []domain.PricedCartItem,
alerts []domain.CartAlert,
logs []domain.AppliedDiscountLog,
itemRules []domain.DiscountRule,
) ([]domain.PricedCartItem, []domain.CartAlert, []domain.AppliedDiscountLog) {
if len(items) == 0 {
return items, alerts, logs
}

empRuleIDs := make(map[int64]bool)
for _, r := range itemRules {
if isEmployeeDiscountRuleRef(r) {
empRuleIDs[r.DiscountID] = true
}
}

merged := make([]domain.PricedCartItem, 0, len(items))
seqMap := make(map[int]int, len(items))

for idx, it := range items {
oldSeq := idx + 1
if len(merged) > 0 && canMergeSplitPair(merged[len(merged)-1], it) {
last := &merged[len(merged)-1]
last.Qty = roundMoney(last.Qty + it.Qty)
last.DiskonAngka = roundMoney(last.DiskonAngka + it.DiskonAngka)
last.Total = roundMoney(last.Total + it.Total)
if last.Qty > 0 {
last.HargaNet = roundMoney(last.Total / last.Qty)
}
last.IsSplitLine = false
seqMap[oldSeq] = len(merged)
} else {
merged = append(merged, it)
seqMap[oldSeq] = len(merged)
}
}

// Remap & gabungkan log diskon ITEM yang kini berada pada baris yang sama.
mergedLogs := make([]domain.AppliedDiscountLog, 0, len(logs))
logIdxByKey := make(map[string]int, len(logs))
for _, l := range logs {
if strings.EqualFold(l.ApplyStage, "ITEM") && l.SeqItem != nil {
if newSeq, ok := seqMap[*l.SeqItem]; ok {
s := newSeq
l.SeqItem = &s
}
kp := ""
if l.KodeProduk != nil {
kp = strings.ToUpper(strings.TrimSpace(*l.KodeProduk))
}
var did, pid, eid int64
if l.DiscountID != nil {
did = *l.DiscountID
}
if l.PromotionID != nil {
pid = *l.PromotionID
}
if l.EventID != nil {
eid = *l.EventID
}
key := fmt.Sprintf("%d|%s|%d|%d|%d|%d|%s", *l.SeqItem, kp, l.Priority, did, pid, eid, strings.ToLower(strings.TrimSpace(l.DiscountName)))
if pos, exists := logIdxByKey[key]; exists {
mergedLogs[pos].BaseAmount = roundMoney(mergedLogs[pos].BaseAmount + l.BaseAmount)
mergedLogs[pos].DiscountAmount = roundMoney(mergedLogs[pos].DiscountAmount + l.DiscountAmount)
continue
}
logIdxByKey[key] = len(mergedLogs)
}
mergedLogs = append(mergedLogs, l)
}

// Catat produk mana yang benar-benar memakai diskon karyawan atau masih memiliki baris split.
empUsedCodes := make(map[string]bool)
splitCodes := make(map[string]bool)
for _, it := range merged {
codeKey := strings.ToUpper(strings.TrimSpace(it.KodeProduk))
if codeKey == "" {
continue
}
if isEmployeeWinningItem(it, empRuleIDs) {
empUsedCodes[codeKey] = true
}
if it.IsSplitLine {
splitCodes[codeKey] = true
}
}

filteredAlerts := make([]domain.CartAlert, 0, len(alerts))
seenApplied := make(map[string]bool)
for _, a := range alerts {
codeKey := strings.ToUpper(strings.TrimSpace(a.KodeProduk))
if a.Type == "EMPLOYEE_QUOTA" && codeKey != "" && !empUsedCodes[codeKey] {
// Promo produk lebih besar mengalahkan diskon karyawan -> buang alert kuota karyawan yang tidak terpakai.
continue
}
if a.Type == "TIER_SPLIT" && codeKey != "" && !splitCodes[codeKey] {
continue
}
if a.Type == "APPLIED" && codeKey != "" {
k := codeKey + "|" + strings.ToLower(strings.TrimSpace(a.Title))
if seenApplied[k] {
continue
}
seenApplied[k] = true
}
filteredAlerts = append(filteredAlerts, a)
}

return merged, filteredAlerts, mergedLogs
}