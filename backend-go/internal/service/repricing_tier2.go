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
	var activeTieredRule *domain.DiscountRule
	if isEmployee {
		activeTieredRule = findActiveEmployeeRuleForProduct(itemDiscountRules, prod, now, isFirstPurchase)
	}
	if activeTieredRule == nil {
		activeTieredRule = findActiveItemSlabRuleForProduct(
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

	// Legacy employee rule cap: MaxQuantity > 0 without Tier 2 (excess falls back to 0% / MASTER_PRODUCT).
	hasLegacyEmpCap := empFlag && t2Type == "none" && rule.MaxQuantity != nil && *rule.MaxQuantity > 0
	isHistorySlab := (t2Type == "qty_history_quota" && t2Mode == "slab") || hasLegacyEmpCap
	isTxQtySlab := t2Type == "qty_exceeds" && t2Mode == "slab" && t2Val > 0

	segments := make([]evalSegment, 0, 2)
	alerts := make([]domain.CartAlert, 0, 1)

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
			segments = append(segments,
				evalSegment{
					raw:              rawItem,
					qty:              remainingQuota,
					tieredRule:       activeTieredRule,
					tierVal:          t1Val,
					tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t1Val, false),
					hasActiveEmpDisc: empFlag && t1Val > 0,
					isSplitLine:      false,
					evaluateBogo:     true,
				},
				evalSegment{
					raw:              rawItem,
					qty:              excessQty,
					tieredRule:       activeTieredRule,
					tierVal:          t2DiscVal,
					tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t2DiscVal, true),
					hasActiveEmpDisc: empFlag && t2DiscVal > 0,
					isSplitLine:      true,
					evaluateBogo:     false,
				},
			)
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
					formatTierValueShort(rule.DiscountType, t2DiscVal),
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
			segments = append(segments, evalSegment{
				raw:              rawItem,
				qty:              rawItem.Qty,
				tieredRule:       activeTieredRule,
				tierVal:          t2DiscVal,
				tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t2DiscVal, true),
				hasActiveEmpDisc: empFlag && t2DiscVal > 0,
				isSplitLine:      false,
				evaluateBogo:     true,
			})
			alerts = append(alerts, domain.CartAlert{
				Type:       alertType,
				Title:      fmt.Sprintf("Kuota %s Habis", formatTierValueShort(rule.DiscountType, t1Val)),
				KodeProduk: prod.KodeProduk,
				Message: fmt.Sprintf(
					"Kuota %s untuk %s sudah terpakai (%.0f/%.0f pcs). Baris ini menggunakan Tier 2 (%s).",
					formatTierValueShort(rule.DiscountType, t1Val),
					prod.NamaProduk,
					alreadyUsed,
					quotaLimit,
					formatTierValueShort(rule.DiscountType, t2DiscVal),
				),
			})
		}
		addUsedQuota(rule.DiscountID, prod.KodeProduk, rawItem.Qty)

	case isTxQtySlab:
		t1Val := rule.DiscountValue
		t2DiscVal := rule.SecondaryDiscountValue
		if rawItem.Qty > t2Val {
			excessQty := roundMoney(rawItem.Qty - t2Val)
			segments = append(segments,
				evalSegment{
					raw:              rawItem,
					qty:              t2Val,
					tieredRule:       activeTieredRule,
					tierVal:          t1Val,
					tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t1Val, false),
					hasActiveEmpDisc: empFlag && t1Val > 0,
					isSplitLine:      false,
					evaluateBogo:     true,
				},
				evalSegment{
					raw:              rawItem,
					qty:              excessQty,
					tieredRule:       activeTieredRule,
					tierVal:          t2DiscVal,
					tierSource:       formatTierLabel(rule.DiscountName, rule.DiscountType, t2DiscVal, true),
					hasActiveEmpDisc: empFlag && t2DiscVal > 0,
					isSplitLine:      true,
					evaluateBogo:     false,
				},
			)
			alerts = append(alerts, domain.CartAlert{
				Type:       alertType,
				Title:      buildSplitAlertTitle(empFlag, rule.DiscountName),
				KodeProduk: prod.KodeProduk,
				Message: fmt.Sprintf(
					"%s dipecah otomatis: %.0f pcs pertama @ %s dan %.0f pcs selanjutnya @ %s.",
					prod.NamaProduk,
					t2Val,
					formatTierValueShort(rule.DiscountType, t1Val),
					excessQty,
					formatTierValueShort(rule.DiscountType, t2DiscVal),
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
		// Single-tier employee rule OR employee rule with override / amount_lte / amount_gt trigger.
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
						"Total akumulasi %.0f pcs melebihi batas %.0f pcs — seluruh baris %s menggunakan Tier 2 (%s).",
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
	if dt == "buy_x_get_y" || r.SecondaryDiscountValue <= 0 {
		return "none", 0, "slab"
	}
	triggerType = normalizeTier2Trigger(r.Tier2TriggerType)
	applyMode = normalizeTier2Mode(r.Tier2ApplyMode)
	triggerVal = r.Tier2TriggerValue

	if triggerType == "none" && strings.TrimSpace(r.Tier2TriggerType) == "" && isEmployeeRule(r) {
		triggerType = "qty_history_quota"
		applyMode = "slab"
	}

	if triggerType == "qty_exceeds" || triggerType == "qty_history_quota" {
		if triggerVal <= 0 && r.MaxQuantity != nil && *r.MaxQuantity > 0 {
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
