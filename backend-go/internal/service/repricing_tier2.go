package service

import (
	"fmt"
	"math"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type evalSegment struct {
	raw               domain.CartItemInput
	qty               float64
	tieredRule        *domain.DiscountRule
	exhaustedRuleID   int64
	evaluatedEmpRuleID int64
	tierVal           float64
	tierSource        string
	useDirectTierEval bool
	priorHistoryQty   float64
	hasActiveEmpDisc  bool
	isSplitLine       bool
	evaluateBogo      bool
}

// buildItemSegments resolves active employee or qty-slab rules for one cart item
// and splits it into Tier 1 / Tier 2 segments when slab splitting applies.


func buildEmployeeExcessSegments(
rawItem domain.CartItemInput,
prod domain.Product,
excessQty float64,
promoRule *domain.DiscountRule,
promoTier2Val float64,
empRule *domain.DiscountRule,
getUsedQuota func(ruleID int64, kodeProduk string) float64,
addUsedQuota func(ruleID int64, kodeProduk string, delta float64),
) ([]evalSegment, []domain.CartAlert) {
unitBase := prod.Harga
if rawItem.OverridePrice != nil && *rawItem.OverridePrice > 0 {
unitBase = *rawItem.OverridePrice
}

promoT2Amt := 0.0
if promoTier2Val > 0 {
promoT2Amt, _ = computeSingleTierDiscount(promoRule.DiscountType, promoTier2Val, unitBase, 1, promoRule.MaxDiscountAmount)
}

eRule := *empRule
empT1Amt, _ := computeSingleTierDiscount(eRule.DiscountType, eRule.DiscountValue, unitBase, 1, eRule.MaxDiscountAmount)
empT2Amt := 0.0
if eRule.SecondaryDiscountValue > 0 {
empT2Amt, _ = computeSingleTierDiscount(eRule.DiscountType, eRule.SecondaryDiscountValue, unitBase, 1, eRule.MaxDiscountAmount)
}

makePromoT2Seg := func(qty float64) evalSegment {
return evalSegment{
raw:                rawItem,
qty:                qty,
tieredRule:         promoRule,
exhaustedRuleID:    promoRule.DiscountID,
evaluatedEmpRuleID: eRule.DiscountID,
tierVal:            promoTier2Val,
tierSource:         formatTierLabel(promoRule.DiscountName, promoRule.DiscountType, promoTier2Val, true),
hasActiveEmpDisc:   false,
isSplitLine:        true,
evaluateBogo:       false,
}
}

makeEmpSeg := func(qty float64, val float64, isTier2 bool) evalSegment {
return evalSegment{
raw:                rawItem,
qty:                qty,
tieredRule:         empRule,
exhaustedRuleID:    promoRule.DiscountID,
evaluatedEmpRuleID: eRule.DiscountID,
tierVal:            val,
tierSource:         formatTierLabel(eRule.DiscountName, eRule.DiscountType, val, isTier2),
hasActiveEmpDisc:   val > 0,
isSplitLine:        true,
evaluateBogo:       false,
}
}

t2Type, t2Val, t2Mode := resolveTier2Config(eRule)
hasLegacyEmpCap := t2Type == "none" && eRule.MaxQuantity != nil && *eRule.MaxQuantity > 0
isHistorySlab := (t2Type == "qty_history_quota" && t2Mode == "slab") || hasLegacyEmpCap

// Jika Tier 2 promo umum >= semua tier karyawan (mis. 45% vs 40%/30%), langsung pakai 1 baris Tier 2 promo tanpa memakan kuota karyawan.
if promoT2Amt > 0 && promoT2Amt >= empT1Amt && promoT2Amt >= empT2Amt {
return []evalSegment{makePromoT2Seg(excessQty)}, nil
}

segments := make([]evalSegment, 0, 2)
alerts := make([]domain.CartAlert, 0, 1)

if isHistorySlab {
quotaLimit := t2Val
if quotaLimit <= 0 && eRule.MaxQuantity != nil && *eRule.MaxQuantity > 0 {
quotaLimit = float64(*eRule.MaxQuantity)
}
if quotaLimit <= 0 {
quotaLimit = defaultEmployeeQuotaLimit
}
alreadyUsed := getUsedQuota(eRule.DiscountID, prod.KodeProduk)
remainingQuota := math.Max(0, quotaLimit-alreadyUsed)

if remainingQuota > 0 && excessQty > remainingQuota {
remExcess := roundMoney(excessQty - remainingQuota)
// Sub-segmen 1: dalam sisa kuota karyawan -> tandingkan Karyawan Tier 1 (40%) vs Promo Tier 2 (10%/35%)
if empT1Amt > promoT2Amt {
segments = append(segments, makeEmpSeg(remainingQuota, eRule.DiscountValue, false))
addUsedQuota(eRule.DiscountID, prod.KodeProduk, remainingQuota)
} else {
segments = append(segments, makePromoT2Seg(remainingQuota))
}
// Sub-segmen 2: di atas kuota karyawan -> tandingkan Karyawan Tier 2 (30%) vs Promo Tier 2 (10%/35%)
if empT2Amt > promoT2Amt {
segments = append(segments, makeEmpSeg(remExcess, eRule.SecondaryDiscountValue, true))
addUsedQuota(eRule.DiscountID, prod.KodeProduk, remExcess)
} else {
segments = append(segments, makePromoT2Seg(remExcess))
}
} else if remainingQuota > 0 {
if empT1Amt > promoT2Amt {
segments = append(segments, makeEmpSeg(excessQty, eRule.DiscountValue, false))
addUsedQuota(eRule.DiscountID, prod.KodeProduk, excessQty)
} else {
segments = append(segments, makePromoT2Seg(excessQty))
}
} else {
if empT2Amt > promoT2Amt {
segments = append(segments, makeEmpSeg(excessQty, eRule.SecondaryDiscountValue, true))
addUsedQuota(eRule.DiscountID, prod.KodeProduk, excessQty)
} else {
segments = append(segments, makePromoT2Seg(excessQty))
}
}
return segments, alerts
}

// Aturan karyawan non-slab (flat atau override)
priorHist := 0.0
if t2Type == "qty_history_quota" {
priorHist = getUsedQuota(eRule.DiscountID, prod.KodeProduk)
}
evalCand := evaluateDiscountRuleWithTier2(eRule, roundMoney(unitBase*excessQty), excessQty, roundMoney(unitBase*excessQty), excessQty, priorHist)
promoCandAmt := roundMoney(promoT2Amt * excessQty)
if evalCand.amount > promoCandAmt {
if t2Type == "qty_history_quota" {
addUsedQuota(eRule.DiscountID, prod.KodeProduk, excessQty)
}
segments = append(segments, evalSegment{
raw:                rawItem,
qty:                excessQty,
tieredRule:         empRule,
exhaustedRuleID:    promoRule.DiscountID,
evaluatedEmpRuleID: eRule.DiscountID,
useDirectTierEval:  true,
priorHistoryQty:    priorHist,
hasActiveEmpDisc:   eRule.DiscountValue > 0 || eRule.SecondaryDiscountValue > 0,
isSplitLine:        true,
evaluateBogo:       false,
})
} else {
segments = append(segments, makePromoT2Seg(excessQty))
}
return segments, alerts
}

func buildItemSegments(
rawItem domain.CartItemInput,
prod domain.Product,
fullLineGross float64,
itemDiscountRules []domain.DiscountRule,
customer *domain.Customer,
isMember, isEmployee, isInstitution bool,
now time.Time,
isFirstPurchase bool,
getUsedQuota func(ruleID int64, kodeProduk string) float64,
addUsedQuota func(ruleID int64, kodeProduk string, delta float64),
) ([]evalSegment, []domain.CartAlert) {
var empRule *domain.DiscountRule
if isEmployee {
empRule = findActiveEmployeeRuleForProduct(itemDiscountRules, prod, now, isFirstPurchase)
}
itemSlabRule := findActiveItemSlabRuleForProduct(
itemDiscountRules,
prod,
rawItem.Qty,
fullLineGross,
customer,
isMember,
isEmployee,
isInstitution,
now,
isFirstPurchase,
getUsedQuota,
)

var activeTieredRule *domain.DiscountRule
if empRule != nil && itemSlabRule != nil {
unitBase := prod.Harga
if unitBase <= 0 && rawItem.Qty > 0 {
unitBase = fullLineGross / rawItem.Qty
}
empUnitAmt, _ := computeSingleTierDiscount(empRule.DiscountType, empRule.DiscountValue, unitBase, 1, empRule.MaxDiscountAmount)
slabUnitAmt, _ := computeSingleTierDiscount(itemSlabRule.DiscountType, itemSlabRule.DiscountValue, unitBase, 1, itemSlabRule.MaxDiscountAmount)
if slabUnitAmt > empUnitAmt {
activeTieredRule = itemSlabRule
} else {
activeTieredRule = empRule
}
} else if empRule != nil {
activeTieredRule = empRule
} else {
activeTieredRule = itemSlabRule
}

if activeTieredRule == nil {
return []evalSegment{
{
raw:          rawItem,
qty:          rawItem.Qty,
evaluateBogo: true,
},
}, nil
}

rule := *activeTieredRule
empFlag := isEmployeeRule(rule)
t2Type, t2Val, t2Mode := resolveTier2Config(rule)
alertType := "TIER_SPLIT"
if empFlag {
alertType = "EMPLOYEE_QUOTA"
}

hasLegacyEmpCap := empFlag && t2Type == "none" && rule.MaxQuantity != nil && *rule.MaxQuantity > 0
isHistorySlab := (t2Type == "qty_history_quota" && t2Mode == "slab") || hasLegacyEmpCap
isTxQtySlab := t2Type == "qty_exceeds" && t2Mode == "slab" && t2Val > 0

segments := make([]evalSegment, 0, 3)
alerts := make([]domain.CartAlert, 0, 2)

switch {
case isHistorySlab:
quotaLimit := t2Val
if quotaLimit <= 0 && rule.MaxQuantity != nil && *rule.MaxQuantity > 0 {
quotaLimit = float64(*rule.MaxQuantity)
}
if quotaLimit <= 0 {
quotaLimit = defaultEmployeeQuotaLimit
}
alreadyUsed := getUsedQuota(rule.DiscountID, prod.KodeProduk)
remainingQuota := math.Max(0, quotaLimit-alreadyUsed)
t1Val := rule.DiscountValue
t2DiscVal := rule.SecondaryDiscountValue

if remainingQuota > 0 && rawItem.Qty > remainingQuota {
excessQty := roundMoney(rawItem.Qty - remainingQuota)
segments = append(segments, evalSegment{
raw:              rawItem,
qty:              remainingQuota,
tieredRule:       activeTieredRule,
tierVal:          t1Val,
tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t1Val, false),
hasActiveEmpDisc: empFlag && t1Val > 0,
isSplitLine:      false,
evaluateBogo:     true,
})
// Selalu tandingkan kelebihan kuota dengan diskon karyawan (Best-Price), meski Tier 2 promo > 0%
if !empFlag && empRule != nil {
exSegs, exAlerts := buildEmployeeExcessSegments(rawItem, prod, excessQty, activeTieredRule, t2DiscVal, empRule, getUsedQuota, addUsedQuota)
segments = append(segments, exSegs...)
alerts = append(alerts, exAlerts...)
} else {
segments = append(segments, evalSegment{
raw:              rawItem,
qty:              excessQty,
tieredRule:       activeTieredRule,
exhaustedRuleID:  rule.DiscountID,
tierVal:          t2DiscVal,
tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t2DiscVal, true),
hasActiveEmpDisc: empFlag && t2DiscVal > 0,
isSplitLine:      true,
evaluateBogo:     false,
})
}

excessLabel := formatTierValueShort(rule.DiscountType, t2DiscVal)
if t2DiscVal <= 0 || (!empFlag && empRule != nil) {
excessLabel = "Best-Price / Tier 2"
}
alerts = append(alerts, domain.CartAlert{
Type:       alertType,
Title:      buildSplitAlertTitle(empFlag, rule.DiscountName),
KodeProduk: prod.KodeProduk,
Message: fmt.Sprintf(
"%s dipecah otomatis: %.0f pcs @ %s (sisa kuota) dan %.0f pcs @ %s (kelebihan kuota).",
prod.NamaProduk,
remainingQuota,
formatTierValueShort(rule.DiscountType, t1Val),
excessQty,
excessLabel,
),
})
} else if remainingQuota > 0 {
segments = append(segments, evalSegment{
raw:              rawItem,
qty:              rawItem.Qty,
tieredRule:       activeTieredRule,
tierVal:          t1Val,
tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t1Val, false),
hasActiveEmpDisc: empFlag && t1Val > 0,
isSplitLine:      false,
evaluateBogo:     true,
})
if alreadyUsed > 0 {
alerts = append(alerts, domain.CartAlert{
Type:       alertType,
Title:      rule.DiscountName,
KodeProduk: prod.KodeProduk,
Message: fmt.Sprintf(
"%s menggunakan sisa kuota %.0f/%.0f pcs @ %s.",
prod.NamaProduk, rawItem.Qty, remainingQuota, formatTierValueShort(rule.DiscountType, t1Val),
),
})
}
} else {
if !empFlag && empRule != nil {
exSegs, exAlerts := buildEmployeeExcessSegments(rawItem, prod, rawItem.Qty, activeTieredRule, t2DiscVal, empRule, getUsedQuota, addUsedQuota)
if len(exSegs) > 0 {
exSegs[0].isSplitLine = false
exSegs[0].evaluateBogo = true
}
segments = append(segments, exSegs...)
alerts = append(alerts, exAlerts...)
} else {
segments = append(segments, evalSegment{
raw:              rawItem,
qty:              rawItem.Qty,
tieredRule:       activeTieredRule,
exhaustedRuleID:  rule.DiscountID,
tierVal:          t2DiscVal,
tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t2DiscVal, true),
hasActiveEmpDisc: empFlag && t2DiscVal > 0,
isSplitLine:      false,
evaluateBogo:     true,
})
}
excessLabel := formatTierValueShort(rule.DiscountType, t2DiscVal)
if t2DiscVal <= 0 || (!empFlag && empRule != nil) {
excessLabel = "Best-Price / Tier 2"
}
alerts = append(alerts, domain.CartAlert{
Type:       alertType,
Title:      fmt.Sprintf("Kuota %s Habis", formatTierValueShort(rule.DiscountType, t1Val)),
KodeProduk: prod.KodeProduk,
Message: fmt.Sprintf(
"Kuota %s untuk %s sudah terpakai (%.0f/%.0f pcs). Baris ini menggunakan %s.",
formatTierValueShort(rule.DiscountType, t1Val),
prod.NamaProduk,
alreadyUsed,
quotaLimit,
excessLabel,
),
})
}
addUsedQuota(rule.DiscountID, prod.KodeProduk, rawItem.Qty)

case isTxQtySlab:
t1Val := rule.DiscountValue
t2DiscVal := rule.SecondaryDiscountValue
if rawItem.Qty > t2Val {
excessQty := roundMoney(rawItem.Qty - t2Val)
segments = append(segments, evalSegment{
raw:              rawItem,
qty:              t2Val,
tieredRule:       activeTieredRule,
tierVal:          t1Val,
tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t1Val, false),
hasActiveEmpDisc: empFlag && t1Val > 0,
isSplitLine:      false,
evaluateBogo:     true,
})

// Selalu tandingkan kelebihan qty dengan diskon karyawan (Best-Price), meski Tier 2 promo > 0% (mis. 10% atau 35%)
if !empFlag && empRule != nil {
exSegs, exAlerts := buildEmployeeExcessSegments(rawItem, prod, excessQty, activeTieredRule, t2DiscVal, empRule, getUsedQuota, addUsedQuota)
segments = append(segments, exSegs...)
alerts = append(alerts, exAlerts...)
} else {
segments = append(segments, evalSegment{
raw:              rawItem,
qty:              excessQty,
tieredRule:       activeTieredRule,
exhaustedRuleID:  rule.DiscountID,
tierVal:          t2DiscVal,
tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t2DiscVal, true),
hasActiveEmpDisc: empFlag && t2DiscVal > 0,
isSplitLine:      true,
evaluateBogo:     false,
})
}

excessLabel := formatTierValueShort(rule.DiscountType, t2DiscVal)
if t2DiscVal <= 0 || (!empFlag && empRule != nil) {
excessLabel = "Best-Price / Tier 2"
}
alerts = append(alerts, domain.CartAlert{
Type:       alertType,
Title:      buildSplitAlertTitle(empFlag, rule.DiscountName),
KodeProduk: prod.KodeProduk,
Message: fmt.Sprintf(
"%s dipecah otomatis: %.0f pcs pertama @ %s (batas maks) dan %.0f pcs selanjutnya @ %s.",
prod.NamaProduk,
t2Val,
formatTierValueShort(rule.DiscountType, t1Val),
excessQty,
excessLabel,
),
})
} else {
segments = append(segments, evalSegment{
raw:              rawItem,
qty:              rawItem.Qty,
tieredRule:       activeTieredRule,
tierVal:          t1Val,
tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t1Val, false),
hasActiveEmpDisc: empFlag && t1Val > 0,
isSplitLine:      false,
evaluateBogo:     true,
})
}

default:
priorHist := 0.0
if t2Type == "qty_history_quota" {
priorHist = getUsedQuota(rule.DiscountID, prod.KodeProduk)
addUsedQuota(rule.DiscountID, prod.KodeProduk, rawItem.Qty)
if t2Val > 0 && priorHist+rawItem.Qty > t2Val {
alerts = append(alerts, domain.CartAlert{
Type:       alertType,
Title:      rule.DiscountName,
KodeProduk: prod.KodeProduk,
Message: fmt.Sprintf(
"Total akumulasi %.0f pcs melebihi batas %.0f pcs - seluruh baris %s menggunakan Tier 2 (%s).",
priorHist+rawItem.Qty, t2Val, prod.NamaProduk, formatTierValueShort(rule.DiscountType, rule.SecondaryDiscountValue),
),
})
}
}
segments = append(segments, evalSegment{
raw:               rawItem,
qty:               rawItem.Qty,
tieredRule:        activeTieredRule,
useDirectTierEval: true,
priorHistoryQty:   priorHist,
hasActiveEmpDisc:  empFlag && (rule.DiscountValue > 0 || rule.SecondaryDiscountValue > 0),
isSplitLine:       false,
evaluateBogo:      true,
})
}

return segments, alerts
}

func isEmployeeRule(r domain.DiscountRule) bool {
	if r.IsEmployeeOnly {
		return true
	}
	g := strings.ToLower(strings.TrimSpace(r.CustomerGroup))
	return g == "employee" || g == "karyawan"
}

func normalizeTier2Trigger(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "qty_exceeds":
		return "qty_exceeds"
	case "qty_history_quota":
		return "qty_history_quota"
	case "amount_lte":
		return "amount_lte"
	case "amount_gt":
		return "amount_gt"
	default:
		return "none"
	}
}

func normalizeTier2Mode(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), "override") {
		return "override"
	}
	return "slab"
}

// resolveTier2Config resolves the active Tier 2 trigger & mode purely from DB fields,
// with backward-compatible inference for existing employee rules whose tier2_trigger_type is empty.
func resolveTier2Config(r domain.DiscountRule) (triggerType string, triggerVal float64, applyMode string) {
dt := strings.ToLower(strings.TrimSpace(r.DiscountType))
if dt == "buy_x_get_y" {
return "none", 0, "slab"
}

triggerType = normalizeTier2Trigger(r.Tier2TriggerType)
applyMode = normalizeTier2Mode(r.Tier2ApplyMode)
triggerVal = r.Tier2TriggerValue
hasMaxQty := r.MaxQuantity != nil && *r.MaxQuantity > 0

if r.SecondaryDiscountValue <= 0 {
// Promo umum atau karyawan dengan batas max_quantity (Tier 2 = 0% / harga normal atau Best-Price):
// otomatis memakai auto-split slab agar pembelian melebihi batas tetap mendapat diskon pada qty awal.
if hasMaxQty {
if triggerType == "none" {
if isEmployeeRule(r) {
return "qty_history_quota", float64(*r.MaxQuantity), "slab"
}
return "qty_exceeds", float64(*r.MaxQuantity), applyMode
}
if triggerType == "qty_exceeds" || triggerType == "qty_history_quota" {
if triggerVal <= 0 {
triggerVal = float64(*r.MaxQuantity)
}
if triggerVal > 0 {
return triggerType, triggerVal, applyMode
}
}
return "none", 0, "slab"
}
if (triggerType == "qty_exceeds" || triggerType == "qty_history_quota") && triggerVal > 0 {
return triggerType, triggerVal, applyMode
}
return "none", 0, "slab"
}

if triggerType == "none" && strings.TrimSpace(r.Tier2TriggerType) == "" && isEmployeeRule(r) {
triggerType = "qty_history_quota"
applyMode = "slab"
}

if triggerType == "qty_exceeds" || triggerType == "qty_history_quota" {
if triggerVal <= 0 && hasMaxQty {
triggerVal = float64(*r.MaxQuantity)
}
if triggerVal <= 0 && triggerType == "qty_history_quota" && isEmployeeRule(r) {
triggerVal = defaultEmployeeQuotaLimit
}
}
return triggerType, triggerVal, applyMode
}

func formatTierValueShort(discountType string, val float64) string {
	if strings.EqualFold(strings.TrimSpace(discountType), "fixed") {
		return fmt.Sprintf("Rp %.0f", val)
	}
	return fmt.Sprintf("%.0f%%", clampPct(val))
}

func formatTierLabel(ruleName, discountType string, val float64, isTier2 bool) string {
	short := formatTierValueShort(discountType, val)
	if isTier2 {
		return fmt.Sprintf("%s (Tier 2 %s)", ruleName, short)
	}
	return fmt.Sprintf("%s (%s)", ruleName, short)
}

func buildSplitAlertTitle(isEmp bool, ruleName string) string {
	if isEmp {
		return "Auto-Split Kuota Karyawan"
	}
	return "Auto-Split Diskon Bertingkat: " + ruleName
}

// findActiveEmployeeRuleForProduct strictly looks up an ACTIVE non-BOGO employee rule from
// t_discount_rules (returned by FindActiveDiscountRules). Returns nil if no active rule exists,
// so disabling the rule in Backoffice immediately turns off employee discount in POS.
func findActiveEmployeeRuleForProduct(
	rules []domain.DiscountRule,
	prod domain.Product,
	now time.Time,
	isFirstPurchase bool,
) *domain.DiscountRule {
	var best *domain.DiscountRule
	for i := range rules {
		r := rules[i]
		if !isEmployeeRule(r) {
			continue
		}
		dt := strings.ToLower(strings.TrimSpace(r.DiscountType))
		if dt != "percentage" && dt != "bulk_discount" && dt != "fixed" {
			continue
		}
		if r.DiscountValue <= 0 && r.SecondaryDiscountValue <= 0 {
			continue
		}
		if !ruleMatchesDay(r.DiscountDay, now) {
			continue
		}
		if r.UsageLimit != nil && *r.UsageLimit > 0 && r.UsedCount >= *r.UsageLimit {
			continue
		}
		if r.IsFirstPurchase && !isFirstPurchase {
			continue
		}
		if !ruleMatchesProduct(r, prod) {
			continue
		}
		if best == nil || r.DiscountValue > best.DiscountValue {
			copyRule := r
			best = &copyRule
		}
	}
	return best
}

// findActiveItemSlabRuleForProduct finds an active non-employee item-level rule configured with
// qty-based Tier 2 slab mode (qty_exceeds or qty_history_quota) that actually requires splitting or quota tracking.
func findActiveItemSlabRuleForProduct(
	rules []domain.DiscountRule,
	prod domain.Product,
	qty float64,
	lineGross float64,
	customer *domain.Customer,
	isMember, isEmployee, isInstitution bool,
	now time.Time,
	isFirstPurchase bool,
	getUsedQuota func(ruleID int64, kodeProduk string) float64,
) *domain.DiscountRule {
	var best *domain.DiscountRule
	var bestEstAmt float64

	for i := range rules {
		r := rules[i]
		if isEmployeeRule(r) {
			continue
		}
		dt := strings.ToLower(strings.TrimSpace(r.DiscountType))
		if dt != "percentage" && dt != "bulk_discount" && dt != "fixed" {
			continue
		}
		t2Type, t2Val, t2Mode := resolveTier2Config(r)
		if t2Mode != "slab" || t2Val <= 0 || (t2Type != "qty_exceeds" && t2Type != "qty_history_quota") {
			continue
		}
		if !ruleMatchesDay(r.DiscountDay, now) {
			continue
		}
		if r.UsageLimit != nil && *r.UsageLimit > 0 && r.UsedCount >= *r.UsageLimit {
			continue
		}
		if r.IsFirstPurchase && !isFirstPurchase {
			continue
		}
		if !ruleMatchesProduct(r, prod) {
			continue
		}
		if !customerGroupMatches(r.CustomerGroup, customer, isMember, isEmployee, isInstitution) {
			continue
		}
		if int(qty) < r.MinQuantity {
			continue
		}
		if r.MinPurchaseAmount > 0 && lineGross < r.MinPurchaseAmount {
			continue
		}

		// Only trigger line-splitting when qty_history_quota applies or tx qty exceeds the slab threshold.
		if t2Type == "qty_exceeds" && qty <= t2Val {
			continue
		}

		prior := 0.0
		if t2Type == "qty_history_quota" {
			prior = getUsedQuota(r.DiscountID, prod.KodeProduk)
		}
		est := evaluateDiscountRuleWithTier2(r, lineGross, qty, lineGross, qty, prior)
		if best == nil || est.amount > bestEstAmt {
			copyRule := r
			best = &copyRule
			bestEstAmt = est.amount
		}
	}
	return best
}

func computeSingleTierDiscount(discountType string, val, baseAmount, fixedQty, maxDisc float64) (amt float64, pct float64) {
	switch strings.ToLower(strings.TrimSpace(discountType)) {
	case "percentage", "bulk_discount":
		pct = clampPct(val)
		amt = roundMoney(baseAmount * (pct / 100.0))
	case "fixed":
		amt = roundMoney(val * fixedQty)
		if baseAmount > 0 {
			pct = roundMoney((amt / baseAmount) * 100.0)
		}
	}
	if maxDisc > 0 && amt > maxDisc {
		amt = maxDisc
		if baseAmount > 0 {
			pct = roundMoney((amt / baseAmount) * 100.0)
		}
	}
	if amt > baseAmount {
		amt = baseAmount
		if baseAmount > 0 {
			pct = 100
		}
	}
	return roundMoney(amt), clampPct(pct)
}

// evaluateDiscountRuleWithTier2 evaluates any non-BOGO DiscountRule dynamically using Tier 1 (discount_value)
// and Tier 2 (secondary_discount_value) based on tier2_trigger_type, tier2_trigger_value, and tier2_apply_mode.
func evaluateDiscountRuleWithTier2(
	rule domain.DiscountRule,
	baseAmount float64,
	fixedMultiplierQty float64,
	totalEvalAmount float64,
	totalEvalQty float64,
	priorHistoryQty float64,
) discountCandidate {
	if baseAmount <= 0 {
		return discountCandidate{}
	}

	t2Type, t2Val, t2Mode := resolveTier2Config(rule)
	discType := strings.ToLower(strings.TrimSpace(rule.DiscountType))

	var amt float64
	var pct float64
	source := rule.DiscountName

	capAndReturn := func(rawAmt, rawPct float64, src string) discountCandidate {
		if rule.MaxDiscountAmount > 0 && rawAmt > rule.MaxDiscountAmount {
			rawAmt = rule.MaxDiscountAmount
			if baseAmount > 0 {
				rawPct = roundMoney((rawAmt / baseAmount) * 100.0)
			}
		}
		if rawAmt > baseAmount {
			rawAmt = baseAmount
			rawPct = 100
		}
		if rawPct == 0 && rawAmt > 0 && baseAmount > 0 {
			rawPct = roundMoney((rawAmt / baseAmount) * 100.0)
		}
		return discountCandidate{
			amount:         roundMoney(rawAmt),
			percent:        clampPct(rawPct),
			source:         src,
			priority:       effectivePriority(rule.Priority),
			isStackable:    rule.IsStackable,
			promotionID:    rule.PromotionID,
			discountRuleID: int64Ref(rule.DiscountID),
			eventID:        rule.EventID,
		}
	}

	switch t2Type {
	case "amount_lte":
		if t2Val > 0 && totalEvalAmount <= t2Val {
			amt, pct = computeSingleTierDiscount(discType, rule.SecondaryDiscountValue, baseAmount, fixedMultiplierQty, 0)
			source = formatTierLabel(rule.DiscountName, discType, rule.SecondaryDiscountValue, true)
			return capAndReturn(amt, pct, source)
		}
		amt, pct = computeSingleTierDiscount(discType, rule.DiscountValue, baseAmount, fixedMultiplierQty, 0)
		return capAndReturn(amt, pct, source)

	case "amount_gt":
		if t2Val > 0 && totalEvalAmount > t2Val {
			if t2Mode == "slab" && baseAmount > t2Val {
				base1 := t2Val
				base2 := roundMoney(baseAmount - t2Val)
				if discType == "fixed" {
					amt = roundMoney(rule.DiscountValue + rule.SecondaryDiscountValue)
				} else {
					amt = roundMoney(base1*(clampPct(rule.DiscountValue)/100.0) + base2*(clampPct(rule.SecondaryDiscountValue)/100.0))
				}
				if baseAmount > 0 {
					pct = roundMoney((amt / baseAmount) * 100.0)
				}
				source = fmt.Sprintf("%s (Slab Tier 2)", rule.DiscountName)
				return capAndReturn(amt, pct, source)
			}
			amt, pct = computeSingleTierDiscount(discType, rule.SecondaryDiscountValue, baseAmount, fixedMultiplierQty, 0)
			source = formatTierLabel(rule.DiscountName, discType, rule.SecondaryDiscountValue, true)
			return capAndReturn(amt, pct, source)
		}
		amt, pct = computeSingleTierDiscount(discType, rule.DiscountValue, baseAmount, fixedMultiplierQty, 0)
		return capAndReturn(amt, pct, source)

	case "qty_exceeds":
		if t2Val > 0 && totalEvalQty > t2Val {
			if t2Mode == "slab" && totalEvalQty > 0 {
				tier1Qty := math.Min(totalEvalQty, t2Val)
				tier2Qty := math.Max(0, totalEvalQty-tier1Qty)
				if discType == "fixed" {
					if fixedMultiplierQty == 1 && totalEvalQty > 1 {
						amt = roundMoney(rule.SecondaryDiscountValue)
					} else {
						amt = roundMoney(rule.DiscountValue*tier1Qty + rule.SecondaryDiscountValue*tier2Qty)
					}
				} else {
					base1 := roundMoney(baseAmount * (tier1Qty / totalEvalQty))
					base2 := roundMoney(baseAmount - base1)
					amt = roundMoney(base1*(clampPct(rule.DiscountValue)/100.0) + base2*(clampPct(rule.SecondaryDiscountValue)/100.0))
				}
				if baseAmount > 0 {
					pct = roundMoney((amt / baseAmount) * 100.0)
				}
				source = fmt.Sprintf("%s (Slab Tier 2)", rule.DiscountName)
				return capAndReturn(amt, pct, source)
			}
			amt, pct = computeSingleTierDiscount(discType, rule.SecondaryDiscountValue, baseAmount, fixedMultiplierQty, 0)
			source = formatTierLabel(rule.DiscountName, discType, rule.SecondaryDiscountValue, true)
			return capAndReturn(amt, pct, source)
		}
		amt, pct = computeSingleTierDiscount(discType, rule.DiscountValue, baseAmount, fixedMultiplierQty, 0)
		return capAndReturn(amt, pct, source)

	case "qty_history_quota":
		if t2Val > 0 && (priorHistoryQty+totalEvalQty) > t2Val {
			if t2Mode == "slab" && totalEvalQty > 0 {
				rem := math.Max(0, t2Val-priorHistoryQty)
				tier1Qty := math.Min(totalEvalQty, rem)
				tier2Qty := math.Max(0, totalEvalQty-tier1Qty)
				if discType == "fixed" {
					amt = roundMoney(rule.DiscountValue*tier1Qty + rule.SecondaryDiscountValue*tier2Qty)
				} else {
					base1 := roundMoney(baseAmount * (tier1Qty / totalEvalQty))
					base2 := roundMoney(baseAmount - base1)
					amt = roundMoney(base1*(clampPct(rule.DiscountValue)/100.0) + base2*(clampPct(rule.SecondaryDiscountValue)/100.0))
				}
				if baseAmount > 0 {
					pct = roundMoney((amt / baseAmount) * 100.0)
				}
				source = fmt.Sprintf("%s (Slab Tier 2)", rule.DiscountName)
				return capAndReturn(amt, pct, source)
			}
			amt, pct = computeSingleTierDiscount(discType, rule.SecondaryDiscountValue, baseAmount, fixedMultiplierQty, 0)
			source = formatTierLabel(rule.DiscountName, discType, rule.SecondaryDiscountValue, true)
			return capAndReturn(amt, pct, source)
		}
		amt, pct = computeSingleTierDiscount(discType, rule.DiscountValue, baseAmount, fixedMultiplierQty, 0)
		return capAndReturn(amt, pct, source)

	default:
		amt, pct = computeSingleTierDiscount(discType, rule.DiscountValue, baseAmount, fixedMultiplierQty, 0)
		return capAndReturn(amt, pct, source)
	}
}
