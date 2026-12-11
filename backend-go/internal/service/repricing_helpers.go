package service

import (
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

type discountCandidate struct {
	amount         float64
	percent        float64
	source         string
	priority       int
	isStackable    bool
	promotionID    *int64
	discountRuleID *int64
	eventID        *int64
}

func pickBestDiscount(curr, next discountCandidate) discountCandidate {
	if next.amount > curr.amount {
		return next
	}
	return curr
}

func combineDiscounts(base, extra discountCandidate, lineGross float64) discountCandidate {
	combinedAmt := roundMoney(math.Min(lineGross, base.amount+extra.amount))
	combinedPct := 0.0
	if lineGross > 0 {
		combinedPct = clampPct(roundMoney((combinedAmt / lineGross) * 100.0))
	}
	combinedSrc := extra.source
	if base.amount > 0 && base.source != "" && base.source != "MASTER_PRODUCT" {
		combinedSrc = fmt.Sprintf("%s + %s", base.source, extra.source)
	}
	promoID := base.promotionID
	if extra.promotionID != nil {
		promoID = extra.promotionID
	}
	eventID := base.eventID
	if extra.eventID != nil {
		eventID = extra.eventID
	}
	ruleID := base.discountRuleID
	if ruleID == nil {
		ruleID = extra.discountRuleID
	}
	return discountCandidate{
		amount:         combinedAmt,
		percent:        combinedPct,
		source:         combinedSrc,
		priority:       extra.priority,
		isStackable:    base.isStackable && extra.isStackable,
		promotionID:    promoID,
		discountRuleID: ruleID,
		eventID:        eventID,
	}
}

func makeItemDiscountLog(kodeProduk string, c discountCandidate, baseAmount float64) domain.AppliedDiscountLog {
	kp := kodeProduk
	return domain.AppliedDiscountLog{
		KodeProduk:     &kp,
		ApplyStage:     "ITEM",
		Priority:       effectivePriority(c.priority),
		DiscountID:     c.discountRuleID,
		PromotionID:    c.promotionID,
		EventID:        c.eventID,
		DiscountName:   c.source,
		BaseAmount:     roundMoney(baseAmount),
		DiscountAmount: roundMoney(c.amount),
	}
}

func effectivePriority(p int) int {
	if p <= 0 {
		return 1
	}
	return p
}

func calcEligibleInvoiceTotals(
	pricedItems []domain.PricedCartItem,
	productsMap map[string]domain.Product,
	excludedTargets []string,
) (subtotal float64, totalQty float64) {
	for _, it := range pricedItems {
		if it.IsPromoBonus || it.Total <= 0 {
			continue
		}
		var cat *string
		if p, ok := productsMap[it.KodeProduk]; ok {
			cat = p.Category
		}
		if isItemExcluded(excludedTargets, it.KodeProduk, cat) {
			continue
		}
		subtotal += it.Total
		totalQty += it.Qty
	}
	return roundMoney(subtotal), roundMoney(totalQty)
}

func isItemExcluded(excludedTargets []string, kodeProduk string, category *string) bool {
	if len(excludedTargets) == 0 {
		return false
	}
	catStr := ""
	if category != nil {
		catStr = strings.TrimSpace(*category)
	}
	for _, raw := range excludedTargets {
		t := strings.TrimSpace(raw)
		if t == "" {
			continue
		}
		if strings.EqualFold(t, kodeProduk) {
			return true
		}
		if catStr != "" && strings.EqualFold(t, catStr) {
			return true
		}
	}
	return false
}

func applyRounding(amount float64, mode string, unit float64) float64 {
	if unit <= 0 || strings.TrimSpace(mode) == "" {
		return roundMoney(amount)
	}
	switch strings.ToUpper(strings.TrimSpace(mode)) {
	case "UP", "CEIL":
		return roundMoney(math.Ceil(amount/unit) * unit)
	case "DOWN", "FLOOR":
		return roundMoney(math.Floor(amount/unit) * unit)
	case "NEAREST", "ROUND":
		return roundMoney(math.Round(amount/unit) * unit)
	default:
		return roundMoney(amount)
	}
}

func roundMoney(v float64) float64 {
	return math.Round(v*100) / 100
}

func clampPct(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

func int64Ref(v int64) *int64 { return &v }

func buildCartMergeKey(it domain.CartItemInput) string {
if it.IsComplimentary {
return "COMP|" + strings.ToUpper(it.KodeProduk) + "|" +
strings.ToUpper(strings.TrimSpace(it.ComplimentaryReason)) + "|" +
strings.ToUpper(strings.TrimSpace(it.CostBearer)) + "|" +
strings.TrimSpace(it.ComplimentaryApprovedBy)
}
	ov := "nil"
	if it.OverridePrice != nil {
		ov = fmt.Sprintf("%.2f", *it.OverridePrice)
	}
	md := "nil"
	if it.ManualDiscountPercent != nil {
		md = fmt.Sprintf("%.2f", *it.ManualDiscountPercent)
	}
	return fmt.Sprintf("%s|%s|%s", strings.ToUpper(it.KodeProduk), ov, md)
}

func normalizeCashRoundingConfig(mode string, unit float64) (string, float64) {
	m := strings.ToUpper(strings.TrimSpace(mode))
	if m == "NONE" || m == "OFF" {
		return "NONE", 0
	}
	if m == "" {
		m = "DOWN"
	}
	if unit <= 0 {
		unit = 100
	}
	return m, unit
}

// applyCashRounding rounds only the cash portion; skips rounding if rawCashDue < unit so tiny bills never become Rp 0.
func applyCashRounding(rawCashDue float64, mode string, unit float64) (rounded float64, diff float64) {
	rawCashDue = math.Round(rawCashDue)
	if rawCashDue <= 0 || strings.EqualFold(mode, "NONE") || unit <= 1 || rawCashDue < unit {
		return rawCashDue, 0
	}
	rounded = applyRounding(rawCashDue, mode, unit)
	if rounded <= 0 {
		return rawCashDue, 0
	}
	return rounded, roundMoney(rounded - rawCashDue)
}

type compiledDiscountRule struct {
rule           domain.DiscountRule
hasLinkedProds bool
linkedProdSet  map[string]struct{}
excludedSet    map[string]struct{}
}

func compileDiscountRules(rules []domain.DiscountRule) []compiledDiscountRule {
out := make([]compiledDiscountRule, 0, len(rules))
for _, r := range rules {
cr := compiledDiscountRule{rule: r}
if len(r.LinkedProductIDs) > 0 {
cr.hasLinkedProds = true
cr.linkedProdSet = make(map[string]struct{}, len(r.LinkedProductIDs))
for _, pid := range r.LinkedProductIDs {
if k := strings.ToUpper(strings.TrimSpace(pid)); k != "" {
cr.linkedProdSet[k] = struct{}{}
}
}
}
if len(r.ExcludedTargets) > 0 {
cr.excludedSet = make(map[string]struct{}, len(r.ExcludedTargets))
for _, ex := range r.ExcludedTargets {
if k := strings.ToUpper(strings.TrimSpace(ex)); k != "" {
cr.excludedSet[k] = struct{}{}
}
}
}
out = append(out, cr)
}
return out
}

func (cr compiledDiscountRule) matchesProduct(prod domain.Product) bool {
prodUpper := strings.ToUpper(strings.TrimSpace(prod.KodeProduk))
if len(cr.excludedSet) > 0 {
if _, excluded := cr.excludedSet[prodUpper]; excluded {
return false
}
if prod.Category != nil {
if catUpper := strings.ToUpper(strings.TrimSpace(*prod.Category)); catUpper != "" {
if _, excluded := cr.excludedSet[catUpper]; excluded {
return false
}
}
}
}
if cr.hasLinkedProds {
if _, ok := cr.linkedProdSet[prodUpper]; !ok {
return false
}
}
return ruleMatchesProduct(cr.rule, prod)
}

type compiledPromotionBenefit struct {
benefit        domain.PromotionBenefit
hasLinkedProds bool
linkedProdSet  map[string]struct{}
}

func compilePromotionBenefits(benefits []domain.PromotionBenefit) []compiledPromotionBenefit {
out := make([]compiledPromotionBenefit, 0, len(benefits))
for _, b := range benefits {
cb := compiledPromotionBenefit{benefit: b}
if len(b.LinkedProductIDs) > 0 {
cb.hasLinkedProds = true
cb.linkedProdSet = make(map[string]struct{}, len(b.LinkedProductIDs))
for _, pid := range b.LinkedProductIDs {
if k := strings.ToUpper(strings.TrimSpace(pid)); k != "" {
cb.linkedProdSet[k] = struct{}{}
}
}
}
out = append(out, cb)
}
return out
}

func (cb compiledPromotionBenefit) matchesProduct(prod domain.Product) bool {
if cb.hasLinkedProds {
if _, ok := cb.linkedProdSet[strings.ToUpper(strings.TrimSpace(prod.KodeProduk))]; !ok {
return false
}
}
return benefitMatchesProduct(cb.benefit, prod)
}
