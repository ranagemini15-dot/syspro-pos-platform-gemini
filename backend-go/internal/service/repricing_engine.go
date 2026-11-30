package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

// DisplayBroadcaster abstracts real-time Customer Display WebSocket broadcasting.
type DisplayBroadcaster interface {
	Broadcast(terminalID, eventType string, payload any) error
}

// CustomerPurchaseHistoryProvider is optionally implemented by PromoRepository to load
// non-cancelled historical purchases (COALESCE(status, 'N') <> 'C') per README §5.
type CustomerPurchaseHistoryProvider interface {
	GetCustomerValidPurchasedQty(ctx context.Context, custKode string, productCodes []string) (map[string]float64, error)
	HasCustomerValidPurchase(ctx context.Context, custKode string) (bool, error)
}

const (
	defaultEmployeeQuotaLimit = 2.0
	walkInCustomerCode        = "0.00.0000"
)

// RepricingEngine implements Bottom-Up Modular 2-Stage Compounding Cart Repricing (README §5):
//  1. Idempotent normalization (strips bonus rows & merges split lines)
//  2. Loads fresh prices/discounts from t_produk and customer profile/membership/history
//  3. Tahap 1 (Item-Level): evaluates active applies_to IN ('product','category','all'), dynamic Tier 2
//     triggers (qty_history_quota, qty_exceeds, amount_lte, amount_gt in slab/override mode),
//     master product fallback, BOGO/Cross-Sell, and priority compounding
//  4. Tahap 2 (Invoice-Level): evaluates applies_to = 'invoice' (membership additional discount & dynamic
//     Tier 2 thresholds) compounded on top of Tahap 1 subtotal while honoring excluded_targets
//  5. Records multi-layer audit logs (discount_id, promotion_id, event_id), computes fiscal totals, and broadcasts UPDATE_CART
type RepricingEngine struct {
	productRepo domain.ProductRepository
	promoRepo   domain.PromoRepository
	outletRepo  domain.OutletRepository
	pameranRepo domain.PameranRepository
	broadcaster DisplayBroadcaster
	nowFn       func() time.Time
}

func NewRepricingEngine(
	productRepo domain.ProductRepository,
	promoRepo domain.PromoRepository,
	outletRepo domain.OutletRepository,
	pameranRepo domain.PameranRepository,
	broadcaster DisplayBroadcaster,
) *RepricingEngine {
	return &RepricingEngine{
		productRepo: productRepo,
		promoRepo:   promoRepo,
		outletRepo:  outletRepo,
		pameranRepo: pameranRepo,
		broadcaster: broadcaster,
		nowFn:       time.Now,
	}
}

func (e *RepricingEngine) Reprice(ctx context.Context, input domain.RepriceCartInput) (*domain.RepriceCartResult, error) {
	now := e.nowFn()

	// Step 1: Idempotent normalization (README §5).
	baseItems := make([]domain.CartItemInput, 0, len(input.Items))
	mergeIndex := make(map[string]int, len(input.Items))
	codeSet := make(map[string]struct{}, len(input.Items))
	for _, it := range input.Items {
		if it.IsPromoBonus {
			continue
		}
		code := strings.TrimSpace(it.KodeProduk)
		if code == "" || it.Qty <= 0 {
			continue
		}
		it.KodeProduk = code
		it.IsSplitLine = false
		key := buildCartMergeKey(it)
		if idx, exists := mergeIndex[key]; exists {
			baseItems[idx].Qty = roundMoney(baseItems[idx].Qty + it.Qty)
		} else {
			mergeIndex[key] = len(baseItems)
			baseItems = append(baseItems, it)
		}
		codeSet[code] = struct{}{}
	}

	if len(baseItems) == 0 {
		empty := &domain.RepriceCartResult{
			Items:            []domain.PricedCartItem{},
			UpsellPrompts:    []domain.UpsellPrompt{},
			Alerts:           []domain.CartAlert{},
			AppliedDiscounts: []domain.AppliedDiscountLog{},
		}
		e.broadcastCart(input.TerminalID, empty)
		return empty, nil
	}

	// Step 2: Resolve customer context (member/tier/employee/institution) & valid purchase history.
	var customer *domain.Customer
	trimmedCust := strings.TrimSpace(input.CustKode)
	isWalkIn := trimmedCust == "" || trimmedCust == walkInCustomerCode
	if !isWalkIn {
		c, err := e.productRepo.FindCustomerByCode(ctx, trimmedCust)
		if err != nil && !errors.Is(err, domain.ErrNotFound) {
			return nil, err
		}
		customer = c
	}

	isMember := customer != nil && (customer.IsMember || customer.MembershipActive)
	isEmployee := (!isWalkIn && customer != nil && customer.IsEmployee) || input.IsEmployee
	isInstitution := customer != nil && customer.IsInstitution

	// Step 3: Batch-load products from t_produk & valid customer purchase history.
	codes := make([]string, 0, len(codeSet))
	for c := range codeSet {
		codes = append(codes, c)
	}

	historyQty := make(map[string]float64)
	isFirstPurchase := true
	if !isWalkIn && e.promoRepo != nil {
		if histProvider, ok := e.promoRepo.(CustomerPurchaseHistoryProvider); ok {
			if qMap, hErr := histProvider.GetCustomerValidPurchasedQty(ctx, trimmedCust, codes); hErr == nil && qMap != nil {
				historyQty = qMap
			}
			if hasPrior, fpErr := histProvider.HasCustomerValidPurchase(ctx, trimmedCust); fpErr == nil {
				isFirstPurchase = !hasPrior
			}
		}
	}

	branchCode := strings.TrimSpace(input.KodeCabang)
	if branchCode == "" {
		branchCode = strings.TrimSpace(input.KodePameran)
	}

	productsMap, err := e.productRepo.FindByKodeProdukBatch(ctx, codes, branchCode)
	if err != nil {
		return nil, err
	}
	for _, it := range baseItems {
		if _, ok := productsMap[it.KodeProduk]; !ok {
			return nil, fmt.Errorf("%w: product %q not found", domain.ErrNotFound, it.KodeProduk)
		}
	}

	// Step 4: Load active modular discount rules (3-path schedule inheritance), promo benefits, & voucher.
	locationCode := strings.TrimSpace(input.KodePameran)
	if locationCode == "" {
		locationCode = branchCode
	}

	var discountRules []domain.DiscountRule
	var promoBenefits []domain.PromotionBenefit
	var promoVoucher *domain.PromoCodeVoucher

	if e.promoRepo != nil {
		discountRules, err = e.promoRepo.FindActiveDiscountRules(ctx, now, locationCode, input.EventCode, input.PromoCode)
		if err != nil {
			return nil, err
		}
		promoBenefits, err = e.promoRepo.FindActivePromotionBenefits(ctx, now, locationCode, input.EventCode)
		if err != nil {
			return nil, err
		}
		if strings.TrimSpace(input.PromoCode) != "" {
			v, vErr := e.promoRepo.FindActivePromoCodeVoucher(ctx, now, input.PromoCode)
			if vErr != nil && !errors.Is(vErr, domain.ErrNotFound) {
				return nil, vErr
			}
			promoVoucher = v
		}
	}

	// Partition rules into Stage 1 (Item-Level) and Stage 2 (Invoice-Level) sorted by Priority ASC.
	itemDiscountRules := make([]domain.DiscountRule, 0, len(discountRules))
	invoiceDiscountRules := make([]domain.DiscountRule, 0)
	hasExplicitMemberInvoiceRule := false

	for _, r := range discountRules {
		if strings.EqualFold(strings.TrimSpace(r.AppliesTo), "invoice") {
			invoiceDiscountRules = append(invoiceDiscountRules, r)
			if isMember && isMemberOnlyGroup(r.CustomerGroup) &&
				customerGroupMatches(r.CustomerGroup, customer, isMember, isEmployee, isInstitution) {
				hasExplicitMemberInvoiceRule = true
			}
		} else {
			itemDiscountRules = append(itemDiscountRules, r)
		}
	}

	sort.SliceStable(itemDiscountRules, func(i, j int) bool {
		pi, pj := effectivePriority(itemDiscountRules[i].Priority), effectivePriority(itemDiscountRules[j].Priority)
		if pi != pj {
			return pi < pj
		}
		return itemDiscountRules[i].DiscountID < itemDiscountRules[j].DiscountID
	})
	sort.SliceStable(invoiceDiscountRules, func(i, j int) bool {
		pi, pj := effectivePriority(invoiceDiscountRules[i].Priority), effectivePriority(invoiceDiscountRules[j].Priority)
		if pi != pj {
			return pi < pj
		}
		return invoiceDiscountRules[i].DiscountID < invoiceDiscountRules[j].DiscountID
	})

	// Pre-fetch distinct BOGO gift products referenced by active rules/benefits.
	bogoCodeSet := make(map[string]struct{})
	for _, r := range itemDiscountRules {
		if r.BogoProductID != nil && *r.BogoProductID != "" {
			if _, ok := productsMap[*r.BogoProductID]; !ok {
				bogoCodeSet[*r.BogoProductID] = struct{}{}
			}
		}
	}
	for _, b := range promoBenefits {
		if b.BogoProductID != nil && *b.BogoProductID != "" {
			if _, ok := productsMap[*b.BogoProductID]; !ok {
				bogoCodeSet[*b.BogoProductID] = struct{}{}
			}
		}
	}
	if len(bogoCodeSet) > 0 {
		extraCodes := make([]string, 0, len(bogoCodeSet))
		for c := range bogoCodeSet {
			extraCodes = append(extraCodes, c)
		}
		if extraProds, extraErr := e.productRepo.FindByKodeProdukBatch(ctx, extraCodes, branchCode); extraErr == nil {
			for k, v := range extraProds {
				productsMap[k] = v
			}
		}
	}

	// =========================================================================
	// TAHAP 1: Evaluasi Diskon Level Item (applies_to IN 'product','category','all')
	// =========================================================================
	pricedItems := make([]domain.PricedCartItem, 0, len(baseItems)+2)
	bonusItems := make([]domain.PricedCartItem, 0)
	upsellPrompts := make([]domain.UpsellPrompt, 0)
	alerts := make([]domain.CartAlert, 0)
	appliedDiscounts := make([]domain.AppliedDiscountLog, 0)

	usedRuleQuota := make(map[string]float64)
	getUsedQuota := func(ruleID int64, kodeProduk string) float64 {
		key := fmt.Sprintf("%d:%s", ruleID, kodeProduk)
		if v, ok := usedRuleQuota[key]; ok {
			return v
		}
		return historyQty[kodeProduk]
	}
	addUsedQuota := func(ruleID int64, kodeProduk string, delta float64) {
		key := fmt.Sprintf("%d:%s", ruleID, kodeProduk)
		usedRuleQuota[key] = getUsedQuota(ruleID, kodeProduk) + delta
	}

	var grossSubtotal float64
	var itemDiscountTotal float64
	var bonusSavedTotal float64
	var primaryPromoID *int64
	var primaryEventID *int64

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

	cartProductMap := make(map[string]domain.Product, len(baseItems))
	for _, rawItem := range baseItems {
		if p, ok := productsMap[rawItem.KodeProduk]; ok {
			cartProductMap[strings.ToUpper(strings.TrimSpace(rawItem.KodeProduk))] = p
		}
	}

	for _, rawItem := range baseItems {
		prod := productsMap[rawItem.KodeProduk]
		unitPrice := prod.Harga
		if rawItem.OverridePrice != nil && *rawItem.OverridePrice >= 0 {
			unitPrice = *rawItem.OverridePrice
		}
		fullLineGross := roundMoney(unitPrice * rawItem.Qty)

		// Strictly rule-driven: resolve active employee rule or dynamic slab-splitting item rule from t_discount_rules.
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

		segments := make([]evalSegment, 0, 2)
		if activeTieredRule != nil {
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
		} else {
			segments = append(segments, evalSegment{
				raw:          rawItem,
				qty:          rawItem.Qty,
				evaluateBogo: true,
			})
		}

		for _, seg := range segments {
			lineGross := roundMoney(unitPrice * seg.qty)
			grossSubtotal += lineGross

			best := discountCandidate{priority: 1, isStackable: true}

			// 5a. Master product discount (t_produk.diskon — dipertahankan jika tidak ada promo lebih besar).
			if prod.Diskon > 0 && prod.Diskon <= 100 {
				amt := roundMoney(lineGross * (prod.Diskon / 100.0))
				best = pickBestDiscount(best, discountCandidate{
					amount:      amt,
					percent:     prod.Diskon,
					source:      "MASTER_PRODUCT",
					priority:    1,
					isStackable: true,
				})
			}

			// 5b. Pre-resolved active employee / slab-tiered rule candidate from t_discount_rules.
			if seg.tieredRule != nil {
				rule := *seg.tieredRule
				meetsQty := int(rawItem.Qty) >= rule.MinQuantity
				meetsMin := rule.MinPurchaseAmount <= 0 || fullLineGross >= rule.MinPurchaseAmount
				if meetsQty && meetsMin {
					var cand discountCandidate
					if seg.useDirectTierEval {
						cand = evaluateDiscountRuleWithTier2(rule, lineGross, seg.qty, fullLineGross, rawItem.Qty, seg.priorHistoryQty)
					} else if seg.tierVal > 0 {
						amt, pct := computeSingleTierDiscount(rule.DiscountType, seg.tierVal, lineGross, seg.qty, rule.MaxDiscountAmount)
						cand = discountCandidate{
							amount:         amt,
							percent:        pct,
							source:         seg.tierSource,
							priority:       effectivePriority(rule.Priority),
							isStackable:    rule.IsStackable,
							promotionID:    rule.PromotionID,
							discountRuleID: int64Ref(rule.DiscountID),
							eventID:        rule.EventID,
						}
					}
					if cand.amount > 0 {
						best = pickBestDiscount(best, cand)
					}
				}
			}

			// 5c. Explicit manual discount override (authorized at cashier).
			if seg.raw.ManualDiscountPercent != nil && *seg.raw.ManualDiscountPercent > 0 && *seg.raw.ManualDiscountPercent <= 100 {
				amt := roundMoney(lineGross * (*seg.raw.ManualDiscountPercent / 100.0))
				best = pickBestDiscount(best, discountCandidate{
					amount:      amt,
					percent:     *seg.raw.ManualDiscountPercent,
					source:      "MANUAL_DISCOUNT",
					priority:    1,
					isStackable: false,
				})
			}

			// 5d. Active Item-Level t_discount_rules grouped by priority for clean compounding.
			rulesByPriority := make(map[int][]domain.DiscountRule)
			priorityOrder := make([]int, 0)

			for _, rule := range itemDiscountRules {
				if seg.tieredRule != nil && rule.DiscountID == seg.tieredRule.DiscountID {
					continue
				}
				if !ruleMatchesDay(rule.DiscountDay, now) {
					continue
				}
				if rule.UsageLimit != nil && *rule.UsageLimit > 0 && rule.UsedCount >= *rule.UsageLimit {
					continue
				}
				if rule.IsFirstPurchase && !isFirstPurchase {
					continue
				}
				if !ruleMatchesProduct(rule, prod) {
					continue
				}

				// BOGO (buy_x_get_y) evaluation
				if strings.EqualFold(rule.DiscountType, "buy_x_get_y") {
					if !seg.evaluateBogo {
						continue
					}
					buyQty, freeQty := resolveBogoThresholds(rule.MinQuantity, rule.DiscountValue, rule.SecondaryDiscountValue)
					requiresMember := isMemberOnlyGroup(rule.CustomerGroup)

					if isEmployeeRule(rule) && !isEmployee {
						continue
					}
					if requiresMember && !isMember {
						msg := fmt.Sprintf("Produk %s ikut promo Beli %d Gratis %d khusus Member. Input member untuk mengaktifkan!", prod.NamaProduk, buyQty, freeQty)
						upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
							Type:           "MEMBER_BOGO_AVAILABLE",
							KodeProduk:     prod.KodeProduk,
							NamaProduk:     prod.NamaProduk,
							Title:          rule.DiscountName,
							Message:        msg,
							ActionLabel:    "Input Member",
							RequiresMember: true,
							PromotionID:    rule.PromotionID,
							DiscountRuleID: int64Ref(rule.DiscountID),
						})
						alerts = append(alerts, domain.CartAlert{
							Type:       "OFFER_BOGO",
							Title:      rule.DiscountName,
							KodeProduk: prod.KodeProduk,
							Message:    msg,
						})
						continue
					}
					if !customerGroupMatches(rule.CustomerGroup, customer, isMember, isEmployee, isInstitution) {
						continue
					}

					if int(rawItem.Qty) >= buyQty {
						sets := int(rawItem.Qty) / buyQty
						totalFree := float64(sets * freeQty)
						giftProd := prod
						if rule.BogoProductID != nil && *rule.BogoProductID != "" {
							if gp, ok := productsMap[*rule.BogoProductID]; ok {
								giftProd = gp
							}
						}
						label := fmt.Sprintf("[GRATIS B%dG%d]", buyQty, freeQty)
						if buyQty == 1 && freeQty == 1 {
							label = "[GRATIS B1G1]"
						}
						giftVal := roundMoney(giftProd.Harga * totalFree)
						bonusItems = append(bonusItems, domain.PricedCartItem{
							KodeProduk:     giftProd.KodeProduk,
							KodeBarcode:    giftProd.KodeBarcode,
							NamaProduk:     giftProd.NamaProduk,
							Satuan:         giftProd.Satuan,
							Qty:            totalFree,
							Harga:          0,
							DiskonPersen:   100,
							DiskonAngka:    giftVal,
							HargaNet:       0,
							Total:          0,
							IsPromoBonus:   true,
							PromoLabel:     label,
							DiscountSource: rule.DiscountName,
							PromotionID:    rule.PromotionID,
							DiscountRuleID: int64Ref(rule.DiscountID),
							EventID:        rule.EventID,
						})
						bonusSavedTotal += giftVal
						alerts = append(alerts, domain.CartAlert{
							Type:       "APPLIED",
							Title:      rule.DiscountName,
							KodeProduk: giftProd.KodeProduk,
							Message:    fmt.Sprintf("Bonus BOGO ditambahkan: %.0f pcs %s %s.", totalFree, giftProd.NamaProduk, label),
						})
					} else if buyQty-int(rawItem.Qty) == 1 {
						msg := fmt.Sprintf("Tambah 1 %s lagi untuk mendapatkan Gratis %d (%s)!", prod.NamaProduk, freeQty, rule.DiscountName)
						upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
							Type:           "BOGO_ALMOST_MET",
							KodeProduk:     prod.KodeProduk,
							NamaProduk:     prod.NamaProduk,
							Title:          rule.DiscountName,
							Message:        msg,
							ActionLabel:    fmt.Sprintf("+%d Gratis", freeQty),
							AddQty:         1,
							RequiresMember: requiresMember,
							PromotionID:    rule.PromotionID,
							DiscountRuleID: int64Ref(rule.DiscountID),
						})
						alerts = append(alerts, domain.CartAlert{
							Type:       "UPSELL",
							Title:      rule.DiscountName,
							KodeProduk: prod.KodeProduk,
							Message:    msg,
						})
					}
					continue
				}

				// Non-BOGO employee rules are evaluated exclusively in step 5b (supporting all Tier 2 triggers).
				if isEmployeeRule(rule) {
					continue
				}
				if !customerGroupMatches(rule.CustomerGroup, customer, isMember, isEmployee, isInstitution) {
					if isMemberOnlyGroup(rule.CustomerGroup) && !isMember && !hasUpsellForRule(upsellPrompts, rule.DiscountID, prod.KodeProduk) {
						msg := fmt.Sprintf("Produk %s memiliki diskon khusus Member (%s). Input / daftar member sekarang!", prod.NamaProduk, rule.DiscountName)
						upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
							Type:           "MEMBER_BENEFIT_OFFER",
							KodeProduk:     prod.KodeProduk,
							NamaProduk:     prod.NamaProduk,
							Title:          rule.DiscountName,
							Message:        msg,
							ActionLabel:    "Cari / Daftar Member",
							RequiresMember: true,
							PromotionID:    rule.PromotionID,
							DiscountRuleID: int64Ref(rule.DiscountID),
						})
					}
					continue
				}
				if int(rawItem.Qty) < rule.MinQuantity {
					continue
				}
				t2Type, _, _ := resolveTier2Config(rule)
				hasQtyTier2 := t2Type == "qty_exceeds" || t2Type == "qty_history_quota"
				if !hasQtyTier2 && rule.MaxQuantity != nil && *rule.MaxQuantity > 0 && int(rawItem.Qty) > *rule.MaxQuantity {
					continue
				}
				if rule.MinPurchaseAmount > 0 && fullLineGross < rule.MinPurchaseAmount {
					continue
				}

				p := effectivePriority(rule.Priority)
				if _, exists := rulesByPriority[p]; !exists {
					priorityOrder = append(priorityOrder, p)
				}
				rulesByPriority[p] = append(rulesByPriority[p], rule)
			}
			sort.Ints(priorityOrder)

			// 5e. Legacy/Direct t_promotion_benefits (where pb.discount_id IS NULL: cross-sell, legacy BOGO/discount).
			var memberExtraBenefits []domain.PromotionBenefit
			for _, benefit := range promoBenefits {
				crossSell := isCrossSellBenefit(benefit)
				memberOnly := isMemberBenefit(benefit)

				if crossSell {
					bogoCode := strings.TrimSpace(*benefit.BogoProductID)
					bogoKey := strings.ToUpper(bogoCode)
					isTriggerA := benefitMatchesProduct(benefit, prod)
					isCompanionB := strings.EqualFold(prod.KodeProduk, bogoCode)

					if isTriggerA && seg.evaluateBogo {
						if !benefitMatchesCustomer(benefit, customer) {
							if memberOnly && !isMember && !hasUpsellForPromotion(upsellPrompts, benefit.PromotionID, prod.KodeProduk) {
								bName := resolveBenefitProductName(benefit, productsMap)
								msg := buildMemberCrossSellPrompt(prod.NamaProduk, bName, benefit)
								upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
									Type:           "MEMBER_BENEFIT_OFFER",
									KodeProduk:     prod.KodeProduk,
									NamaProduk:     prod.NamaProduk,
									Title:          benefit.PromotionName,
									Message:        msg,
									ActionLabel:    "Cari / Daftar Member",
									RequiresMember: true,
									PromotionID:    int64Ref(benefit.PromotionID),
								})
								alerts = append(alerts, domain.CartAlert{
									Type:       "UPSELL",
									Title:      benefit.PromotionName,
									KodeProduk: prod.KodeProduk,
									Message:    msg,
								})
							}
						} else if _, companionInCart := cartProductMap[bogoKey]; !companionInCart {
							if !hasUpsellForPromotion(upsellPrompts, benefit.PromotionID, bogoCode) {
								bName := resolveBenefitProductName(benefit, productsMap)
								msg, actionLbl := buildCrossSellOfferPrompt(prod.NamaProduk, bName, benefit)
								upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
									Type:        "CROSS_SELL_OFFER",
									KodeProduk:  bogoCode,
									NamaProduk:  bName,
									Title:       benefit.PromotionName,
									Message:     msg,
									ActionLabel: actionLbl,
									AddQty:      1,
									PromotionID: int64Ref(benefit.PromotionID),
								})
								alerts = append(alerts, domain.CartAlert{
									Type:       "OFFER_BOGO",
									Title:      benefit.PromotionName,
									KodeProduk: bogoCode,
									Message:    msg,
								})
							}
						}
					}

					if isCompanionB && benefitMatchesCustomer(benefit, customer) && hasAnyTriggerInCart(benefit.LinkedProductIDs, cartProductMap) {
						if benefit.MinPurchaseAmount > 0 && lineGross < benefit.MinPurchaseAmount {
							continue
						}
						best = pickBestDiscount(best, evalPromotionBenefitDiscount(benefit, lineGross, seg.qty))
					}
					continue
				}

				if !benefitMatchesProduct(benefit, prod) {
					continue
				}

				if !benefitMatchesCustomer(benefit, customer) {
					if memberOnly && !isMember && !hasUpsellForPromotion(upsellPrompts, benefit.PromotionID, prod.KodeProduk) {
						msg := buildMemberDiscountPrompt(prod.NamaProduk, benefit)
						upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
							Type:           "MEMBER_BENEFIT_OFFER",
							KodeProduk:     prod.KodeProduk,
							NamaProduk:     prod.NamaProduk,
							Title:          benefit.PromotionName,
							Message:        msg,
							ActionLabel:    "Cari / Daftar Member",
							RequiresMember: true,
							PromotionID:    int64Ref(benefit.PromotionID),
						})
						alerts = append(alerts, domain.CartAlert{
							Type:       "UPSELL",
							Title:      benefit.PromotionName,
							KodeProduk: prod.KodeProduk,
							Message:    msg,
						})
					}
					continue
				}

				if benefit.MinPurchaseAmount > 0 && lineGross < benefit.MinPurchaseAmount {
					continue
				}

				if memberOnly && strings.EqualFold(benefit.BenefitType, "discount") {
					memberExtraBenefits = append(memberExtraBenefits, benefit)
					continue
				}

				switch strings.ToLower(benefit.BenefitType) {
				case "discount":
					best = pickBestDiscount(best, evalPromotionBenefitDiscount(benefit, lineGross, seg.qty))
				case "bogo":
					if !seg.evaluateBogo {
						continue
					}
					if rawItem.Qty >= 2 {
						freeQty := math.Floor(rawItem.Qty / 2.0)
						giftProd := prod
						if benefit.BogoProductID != nil && *benefit.BogoProductID != "" {
							if gp, ok := productsMap[*benefit.BogoProductID]; ok {
								giftProd = gp
							}
						}
						if !hasBonusForPromotion(bonusItems, benefit.PromotionID, giftProd.KodeProduk) {
							giftVal := roundMoney(giftProd.Harga * freeQty)
							bonusItems = append(bonusItems, domain.PricedCartItem{
								KodeProduk:     giftProd.KodeProduk,
								KodeBarcode:    giftProd.KodeBarcode,
								NamaProduk:     giftProd.NamaProduk,
								Satuan:         giftProd.Satuan,
								Qty:            freeQty,
								Harga:          0,
								DiskonPersen:   100,
								DiskonAngka:    giftVal,
								HargaNet:       0,
								Total:          0,
								IsPromoBonus:   true,
								PromoLabel:     "[GRATIS B1G1]",
								DiscountSource: benefit.PromotionName,
								PromotionID:    int64Ref(benefit.PromotionID),
								EventID:        benefit.EventID,
							})
							bonusSavedTotal += giftVal
							alerts = append(alerts, domain.CartAlert{
								Type:       "APPLIED",
								Title:      benefit.PromotionName,
								KodeProduk: giftProd.KodeProduk,
								Message:    fmt.Sprintf("Bonus BOGO %s diterapkan: gratis %.0f pcs %s.", benefit.PromotionName, freeQty, giftProd.NamaProduk),
							})
						}
					} else if rawItem.Qty == 1 && !hasUpsellForPromotion(upsellPrompts, benefit.PromotionID, prod.KodeProduk) {
						msg := fmt.Sprintf("Bu/Pak, tambah 1 %s lagi untuk promo %s (Beli 1 Gratis 1)!", prod.NamaProduk, benefit.PromotionName)
						upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
							Type:        "BOGO_ALMOST_MET",
							KodeProduk:  prod.KodeProduk,
							NamaProduk:  prod.NamaProduk,
							Title:       benefit.PromotionName,
							Message:     msg,
							ActionLabel: "+1 Gratis",
							AddQty:      1,
							PromotionID: int64Ref(benefit.PromotionID),
						})
						alerts = append(alerts, domain.CartAlert{
							Type:       "OFFER_BOGO",
							Title:      benefit.PromotionName,
							KodeProduk: prod.KodeProduk,
							Message:    msg,
						})
					}
				}
			}

			// Evaluate priority-ordered Item-Level DiscountRules (with dynamic Tier 2 support):
			//   - Same priority tier: Best-Price wins (prevents accidental double discount)
			//   - Higher priority number (e.g. priority 2 after priority 1): compounds on remaining net if is_stackable = true
			lineLogs := make([]domain.AppliedDiscountLog, 0, 2)
			hasBaseRuleLayer := false
			for _, prio := range priorityOrder {
				tierRules := rulesByPriority[prio]
				if !hasBaseRuleLayer && prio <= 1 {
					for _, r := range tierRules {
						cand := evaluateDiscountRuleWithTier2(r, lineGross, seg.qty, fullLineGross, rawItem.Qty, historyQty[prod.KodeProduk])
						best = pickBestDiscount(best, cand)
					}
					hasBaseRuleLayer = true
					continue
				}

				remainingNet := math.Max(0, roundMoney(lineGross-best.amount))
				var tierBestStack discountCandidate
				var tierBestExclusive discountCandidate
				for _, r := range tierRules {
					if r.IsStackable && best.isStackable && best.amount > 0 {
						cand := evaluateDiscountRuleWithTier2(r, remainingNet, seg.qty, fullLineGross, rawItem.Qty, historyQty[prod.KodeProduk])
						tierBestStack = pickBestDiscount(tierBestStack, cand)
					} else {
						cand := evaluateDiscountRuleWithTier2(r, lineGross, seg.qty, fullLineGross, rawItem.Qty, historyQty[prod.KodeProduk])
						tierBestExclusive = pickBestDiscount(tierBestExclusive, cand)
					}
				}

				if tierBestStack.amount > 0 && (best.amount+tierBestStack.amount) >= tierBestExclusive.amount {
					if len(lineLogs) == 0 && best.amount > 0 {
						lineLogs = append(lineLogs, makeItemDiscountLog(prod.KodeProduk, best, lineGross))
					}
					lineLogs = append(lineLogs, makeItemDiscountLog(prod.KodeProduk, tierBestStack, remainingNet))
					best = combineDiscounts(best, tierBestStack, lineGross)
				} else if tierBestExclusive.amount > best.amount {
					best = tierBestExclusive
					lineLogs = lineLogs[:0]
				}
			}

			// 5f. Stack Legacy Member Benefit (pb.discount_id IS NULL) or t_membership tier fallback
			//     (skip when an active employee discount was applied or when an explicit Stage 2 Invoice Member rule is active).
			if isMember && !seg.hasActiveEmpDisc {
				remainingNet := math.Max(0, roundMoney(lineGross-best.amount))
				var bestMemberExtra discountCandidate
				for _, mb := range memberExtraBenefits {
					cand := evalPromotionBenefitDiscount(mb, remainingNet, seg.qty)
					bestMemberExtra = pickBestDiscount(bestMemberExtra, cand)
				}
				if bestMemberExtra.amount == 0 && !hasExplicitMemberInvoiceRule && customer != nil && customer.MembershipActive && customer.MembershipDiscount > 0 {
					tierAmt := roundMoney(remainingNet * (customer.MembershipDiscount / 100.0))
					tierLabel := "Benefit Member"
					if customer.MembershipName != nil && strings.TrimSpace(*customer.MembershipName) != "" {
						tierLabel = "Benefit Member " + strings.TrimSpace(*customer.MembershipName)
					}
					bestMemberExtra = discountCandidate{
						amount:      tierAmt,
						percent:     clampPct(customer.MembershipDiscount),
						source:      tierLabel,
						priority:    2,
						isStackable: true,
					}
				}
				if bestMemberExtra.amount > 0 {
					if len(lineLogs) == 0 && best.amount > 0 {
						lineLogs = append(lineLogs, makeItemDiscountLog(prod.KodeProduk, best, lineGross))
					}
					lineLogs = append(lineLogs, makeItemDiscountLog(prod.KodeProduk, bestMemberExtra, remainingNet))
					best = combineDiscounts(best, bestMemberExtra, lineGross)
				}
			}

			if len(lineLogs) == 0 && best.amount > 0 && best.source != "" && best.source != "MASTER_PRODUCT" {
				lineLogs = append(lineLogs, makeItemDiscountLog(prod.KodeProduk, best, lineGross))
			}

			lineDiscAmt := roundMoney(math.Min(best.amount, lineGross))
			lineNetTotal := roundMoney(lineGross - lineDiscAmt)
			unitNet := 0.0
			if seg.qty > 0 {
				unitNet = roundMoney(lineNetTotal / seg.qty)
			}
			discPct := best.percent
			if discPct == 0 && lineGross > 0 && lineDiscAmt > 0 {
				discPct = clampPct(roundMoney((lineDiscAmt / lineGross) * 100.0))
			}

			if lineDiscAmt > 0 && best.source != "" && best.source != "MASTER_PRODUCT" && !strings.HasPrefix(best.source, "EMPLOYEE_") {
				alerts = append(alerts, domain.CartAlert{
					Type:       "APPLIED",
					Title:      best.source,
					KodeProduk: prod.KodeProduk,
					Message:    fmt.Sprintf("Diskon %s (%.0f%%) diterapkan pada %s.", best.source, discPct, prod.NamaProduk),
				})
			}

			if primaryPromoID == nil && best.promotionID != nil {
				primaryPromoID = best.promotionID
			}
			if primaryEventID == nil && best.eventID != nil {
				primaryEventID = best.eventID
			}

			itemDiscountTotal += lineDiscAmt
			seqNum := len(pricedItems) + 1
			for i := range lineLogs {
				s := seqNum
				lineLogs[i].SeqItem = &s
				appliedDiscounts = append(appliedDiscounts, lineLogs[i])
			}

			pricedItems = append(pricedItems, domain.PricedCartItem{
				KodeProduk:     prod.KodeProduk,
				KodeBarcode:    prod.KodeBarcode,
				NamaProduk:     prod.NamaProduk,
				Satuan:         prod.Satuan,
				Qty:            seg.qty,
				Harga:          unitPrice,
				DiskonPersen:   clampPct(discPct),
				DiskonAngka:    lineDiscAmt,
				HargaNet:       unitNet,
				Total:          lineNetTotal,
				IsPromoBonus:   false,
				IsSplitLine:    seg.isSplitLine,
				DiscountSource: best.source,
				PromotionID:    best.promotionID,
				DiscountRuleID: best.discountRuleID,
				EventID:        best.eventID,
			})
		}
	}

	// Append BOGO bonus rows after paid lines and assign sequential seq numbers.
	allItems := append(pricedItems, bonusItems...)
	for i := range allItems {
		allItems[i].Seq = i + 1
	}

	// =========================================================================
	// TAHAP 2: Evaluasi Diskon Level Invoice (applies_to = 'invoice', Compounding)
	// =========================================================================
	netAfterItemDisc := roundMoney(grossSubtotal - itemDiscountTotal)
	var cartDiscountTotal float64
	var appliedPromoCode string
	appliedPromoID := primaryPromoID
	appliedEventID := primaryEventID

	if netAfterItemDisc > 0 && len(invoiceDiscountRules) > 0 {
		invByPriority := make(map[int][]domain.DiscountRule)
		invPrioOrder := make([]int, 0)

		for _, rule := range invoiceDiscountRules {
			if !ruleMatchesDay(rule.DiscountDay, now) {
				continue
			}
			if rule.UsageLimit != nil && *rule.UsageLimit > 0 && rule.UsedCount >= *rule.UsageLimit {
				continue
			}
			if rule.IsFirstPurchase && !isFirstPurchase {
				continue
			}
			if isEmployeeRule(rule) && !isEmployee {
				continue
			}
			if !customerGroupMatches(rule.CustomerGroup, customer, isMember, isEmployee, isInstitution) {
				if isMemberOnlyGroup(rule.CustomerGroup) && !isMember {
					msg := fmt.Sprintf("Tersedia tambahan diskon Member (%s) di akhir transaksi! Sudah jadi member?", rule.DiscountName)
					upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
						Type:           "MEMBER_BENEFIT_OFFER",
						Title:          rule.DiscountName,
						Message:        msg,
						ActionLabel:    "Cari / Daftar Member",
						RequiresMember: true,
						PromotionID:    rule.PromotionID,
						DiscountRuleID: int64Ref(rule.DiscountID),
					})
				}
				continue
			}
			p := effectivePriority(rule.Priority)
			if _, exists := invByPriority[p]; !exists {
				invPrioOrder = append(invPrioOrder, p)
			}
			invByPriority[p] = append(invByPriority[p], rule)
		}
		sort.Ints(invPrioOrder)

		invLogs := make([]domain.AppliedDiscountLog, 0)
		invAllowStack := true

		for _, prio := range invPrioOrder {
			remainingCartNet := math.Max(0, roundMoney(netAfterItemDisc-cartDiscountTotal))
			if remainingCartNet <= 0 {
				break
			}

			var tierBest discountCandidate
			var tierBaseAmt float64
			for _, rule := range invByPriority[prio] {
				eligibleSubtotal, eligibleQty := calcEligibleInvoiceTotals(pricedItems, productsMap, rule.ExcludedTargets)
				if eligibleSubtotal <= 0 {
					continue
				}
				if int(eligibleQty) < rule.MinQuantity {
					continue
				}
				t2Type, _, _ := resolveTier2Config(rule)
				hasQtyTier2 := t2Type == "qty_exceeds" || t2Type == "qty_history_quota"
				if !hasQtyTier2 && rule.MaxQuantity != nil && *rule.MaxQuantity > 0 && int(eligibleQty) > *rule.MaxQuantity {
					continue
				}

				effectiveBase := eligibleSubtotal
				if cartDiscountTotal > 0 && netAfterItemDisc > 0 {
					ratio := remainingCartNet / netAfterItemDisc
					effectiveBase = roundMoney(eligibleSubtotal * ratio)
				}
				if effectiveBase > remainingCartNet {
					effectiveBase = remainingCartNet
				}

				if rule.MinPurchaseAmount > 0 && eligibleSubtotal < rule.MinPurchaseAmount {
					diff := roundMoney(rule.MinPurchaseAmount - eligibleSubtotal)
					if diff > 0 && diff <= rule.MinPurchaseAmount*0.5 {
						msg := fmt.Sprintf("Tambah belanja Rp %.0f lagi untuk mendapatkan %s!", diff, rule.DiscountName)
						upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
							Type:           "MIN_PURCHASE_ALMOST_MET",
							Title:          rule.DiscountName,
							Message:        msg,
							ActionLabel:    "Tambah Item",
							PromotionID:    rule.PromotionID,
							DiscountRuleID: int64Ref(rule.DiscountID),
						})
					}
					continue
				}

				baseForCalc := effectiveBase
				if !rule.IsStackable || !invAllowStack {
					baseForCalc = math.Min(eligibleSubtotal, netAfterItemDisc)
				}
				cand := evaluateDiscountRuleWithTier2(rule, baseForCalc, 1, eligibleSubtotal, eligibleQty, 0)
				if cand.amount > tierBest.amount {
					tierBest = cand
					tierBaseAmt = baseForCalc
				}
			}

			if tierBest.amount <= 0 {
				continue
			}

			if cartDiscountTotal == 0 || (tierBest.isStackable && invAllowStack) {
				appliedAmt := roundMoney(math.Min(tierBest.amount, remainingCartNet))
				cartDiscountTotal = roundMoney(cartDiscountTotal + appliedAmt)
				invAllowStack = invAllowStack && tierBest.isStackable
				invLogs = append(invLogs, domain.AppliedDiscountLog{
					ApplyStage:     "INVOICE",
					Priority:       tierBest.priority,
					DiscountID:     tierBest.discountRuleID,
					PromotionID:    tierBest.promotionID,
					EventID:        tierBest.eventID,
					DiscountName:   tierBest.source,
					BaseAmount:     tierBaseAmt,
					DiscountAmount: appliedAmt,
				})
				alerts = append(alerts, domain.CartAlert{
					Type:    "CART_BENEFIT",
					Title:   tierBest.source,
					Message: fmt.Sprintf("Diskon invoice %s aktif — potongan Rp %.0f (bertingkat dari Rp %.0f).", tierBest.source, appliedAmt, tierBaseAmt),
				})
				if appliedPromoID == nil && tierBest.promotionID != nil {
					appliedPromoID = tierBest.promotionID
				}
				if appliedEventID == nil && tierBest.eventID != nil {
					appliedEventID = tierBest.eventID
				}
			} else if tierBest.amount > cartDiscountTotal {
				cartDiscountTotal = roundMoney(math.Min(tierBest.amount, netAfterItemDisc))
				invAllowStack = false
				invLogs = []domain.AppliedDiscountLog{
					{
						ApplyStage:     "INVOICE",
						Priority:       tierBest.priority,
						DiscountID:     tierBest.discountRuleID,
						PromotionID:    tierBest.promotionID,
						EventID:        tierBest.eventID,
						DiscountName:   tierBest.source,
						BaseAmount:     tierBaseAmt,
						DiscountAmount: cartDiscountTotal,
					},
				}
				if tierBest.promotionID != nil {
					appliedPromoID = tierBest.promotionID
				}
				if tierBest.eventID != nil {
					appliedEventID = tierBest.eventID
				}
			}
		}

		appliedDiscounts = append(appliedDiscounts, invLogs...)
	}

	// Step 6: Cart-level promo voucher from t_promotions (if applicable).
	remainingBeforeVoucher := math.Max(0, roundMoney(netAfterItemDisc-cartDiscountTotal))
	if promoVoucher != nil && remainingBeforeVoucher > 0 {
		eligible := true
		if promoVoucher.IsEmployeeOnly && !isEmployee {
			eligible = false
		}
		if promoVoucher.MembershipID != nil {
			if customer == nil || customer.MembershipID == nil || *customer.MembershipID != *promoVoucher.MembershipID || !customer.MembershipActive {
				eligible = false
			}
		}
		if eligible && remainingBeforeVoucher >= promoVoucher.MinPurchase {
			var voucherDisc float64
			switch strings.ToLower(promoVoucher.DiscountType) {
			case "percentage":
				voucherDisc = roundMoney(remainingBeforeVoucher * (promoVoucher.DiscountValue / 100.0))
			case "fixed":
				voucherDisc = roundMoney(promoVoucher.DiscountValue)
			}
			if promoVoucher.MaxDiscount > 0 && voucherDisc > promoVoucher.MaxDiscount {
				voucherDisc = promoVoucher.MaxDiscount
			}
			if voucherDisc > remainingBeforeVoucher {
				voucherDisc = remainingBeforeVoucher
			}
			if voucherDisc > 0 {
				cartDiscountTotal = roundMoney(cartDiscountTotal + voucherDisc)
				appliedPromoCode = promoVoucher.PromotionCode
				appliedPromoID = int64Ref(promoVoucher.PromotionID)
				appliedDiscounts = append(appliedDiscounts, domain.AppliedDiscountLog{
					ApplyStage:     "INVOICE",
					Priority:       50,
					PromotionID:    int64Ref(promoVoucher.PromotionID),
					DiscountName:   promoVoucher.PromotionName,
					BaseAmount:     remainingBeforeVoucher,
					DiscountAmount: voucherDisc,
				})
				alerts = append(alerts, domain.CartAlert{
					Type:    "CART_BENEFIT",
					Title:   promoVoucher.PromotionName,
					Message: fmt.Sprintf("Voucher %s aktif — potongan keranjang Rp %.0f.", promoVoucher.PromotionCode, voucherDisc),
				})
			}
		} else if eligible && promoVoucher.MinPurchase > 0 && remainingBeforeVoucher < promoVoucher.MinPurchase {
			diff := roundMoney(promoVoucher.MinPurchase - remainingBeforeVoucher)
			msg := fmt.Sprintf("Tambah belanja Rp %.0f lagi untuk mengaktifkan kode promo %s!", diff, promoVoucher.PromotionCode)
			upsellPrompts = append(upsellPrompts, domain.UpsellPrompt{
				Type:        "MIN_PURCHASE_ALMOST_MET",
				Title:       promoVoucher.PromotionName,
				Message:     msg,
				ActionLabel: "Tambah Item",
				PromotionID: int64Ref(promoVoucher.PromotionID),
			})
			alerts = append(alerts, domain.CartAlert{
				Type:    "UPSELL",
				Title:   promoVoucher.PromotionName,
				Message: msg,
			})
		}
	}

	// Step 6b: Cashier Global Note Discount (% or Fixed Rp, authorized via Supervisor PIN).
	remainingBeforeGlobal := math.Max(0, roundMoney(netAfterItemDisc-cartDiscountTotal))
	if remainingBeforeGlobal > 0 && (input.GlobalDiscountPercent > 0 || input.GlobalDiscountAmount > 0) {
		var globalDisc float64
		if input.GlobalDiscountPercent > 0 {
			pct := math.Min(100, math.Max(0, input.GlobalDiscountPercent))
			globalDisc += roundMoney(remainingBeforeGlobal * (pct / 100.0))
		}
		if input.GlobalDiscountAmount > 0 {
			globalDisc += roundMoney(input.GlobalDiscountAmount)
		}
		if globalDisc > remainingBeforeGlobal {
			globalDisc = remainingBeforeGlobal
		}
		if globalDisc > 0 {
			cartDiscountTotal = roundMoney(cartDiscountTotal + globalDisc)
			appliedDiscounts = append(appliedDiscounts, domain.AppliedDiscountLog{
				ApplyStage:     "INVOICE",
				Priority:       99,
				DiscountName:   "Diskon Nota Global",
				BaseAmount:     remainingBeforeGlobal,
				DiscountAmount: globalDisc,
			})
			alerts = append(alerts, domain.CartAlert{
				Type:    "CART_BENEFIT",
				Title:   "Diskon Nota Global",
				Message: fmt.Sprintf("Potongan nota global aktif sebesar Rp %.0f.", globalDisc),
			})
		}
	}

	// Step 7: Tax & Service Charge (TANPA pembulatan kelipatan di keranjang — Cash Rounding hanya di tahap pembayaran Tunai).
	taxRate, serviceRate, isTaxIncluded, roundingMode, roundingVal := e.resolveFiscalConfig(ctx, input.KodePameran, input.KodeCabang)
	taxableBase := roundMoney(netAfterItemDisc - cartDiscountTotal)
	serviceCharge := roundMoney(taxableBase * (serviceRate / 100.0))

	var taxAmount float64
	if taxRate > 0 {
		if isTaxIncluded {
			taxAmount = roundMoney((taxableBase + serviceCharge) - ((taxableBase + serviceCharge) / (1.0 + taxRate/100.0)))
		} else {
			taxAmount = roundMoney((taxableBase + serviceCharge) * (taxRate / 100.0))
		}
	}

	rawGrandTotal := taxableBase + serviceCharge
	if !isTaxIncluded {
		rawGrandTotal += taxAmount
	}
	exactGrandTotal := math.Round(rawGrandTotal)
	roundingMode, roundingVal = normalizeCashRoundingConfig(roundingMode, roundingVal)

	if netAfterItemDisc > 0 && (taxAmount > 0 || serviceCharge > 0) {
		for i := range allItems {
			if allItems[i].IsPromoBonus || allItems[i].Total <= 0 {
				continue
			}
			ratio := allItems[i].Total / netAfterItemDisc
			allItems[i].TaxAmount = roundMoney(taxAmount * ratio)
			allItems[i].ServiceCharge = roundMoney(serviceCharge * ratio)
		}
	}

	totalDiscount := roundMoney(itemDiscountTotal + cartDiscountTotal)
	totalSaved := roundMoney(totalDiscount + bonusSavedTotal)

	res := &domain.RepriceCartResult{
		Items:             allItems,
		Customer:          customer,
		AppliedPromoCode:  appliedPromoCode,
		AppliedPromoID:    appliedPromoID,
		AppliedEventID:    appliedEventID,
		Subtotal:          roundMoney(grossSubtotal),
		ItemDiscountTotal: roundMoney(itemDiscountTotal),
		CartDiscountTotal: roundMoney(cartDiscountTotal),
		TotalDiscount:     totalDiscount,
		TaxAmount:         taxAmount,
		ServiceCharge:     serviceCharge,
		RoundingAmount:    0,
		RoundingMode:      roundingMode,
		RoundingValue:     roundingVal,
		GrandTotal:        exactGrandTotal,
		TotalSaved:        totalSaved,
		UpsellPrompts:     upsellPrompts,
		Alerts:            alerts,
		AppliedDiscounts:  appliedDiscounts,
	}

	e.broadcastCart(input.TerminalID, res)
	return res, nil
}

func (e *RepricingEngine) broadcastCart(terminalID string, res *domain.RepriceCartResult) {
	if e.broadcaster == nil || strings.TrimSpace(terminalID) == "" || res == nil {
		return
	}
	_ = e.broadcaster.Broadcast(strings.TrimSpace(terminalID), "UPDATE_CART", map[string]any{
		"items":          res.Items,
		"subtotal":       res.Subtotal,
		"total_discount": res.TotalDiscount,
		"tax_amount":     res.TaxAmount,
		"service_charge": res.ServiceCharge,
		"grand_total":    res.GrandTotal,
		"total_saved":    res.TotalSaved,
	})
}

func (e *RepricingEngine) resolveFiscalConfig(ctx context.Context, kodePameran, kodeCabang string) (taxRate, svcRate float64, taxIncluded bool, roundingMode string, roundingVal float64) {
	if e.pameranRepo != nil && strings.TrimSpace(kodePameran) != "" {
		if p, err := e.pameranRepo.FindByKodePameran(ctx, kodePameran); err == nil && p != nil {
			rm := ""
			if p.RoundingMode != nil {
				rm = *p.RoundingMode
			}
			return p.TaxRate, p.ServiceChargeRate, p.IsTaxIncluded, rm, p.RoundingValue
		}
	}
	if e.outletRepo != nil && strings.TrimSpace(kodeCabang) != "" {
		if o, err := e.outletRepo.FindByCodeOrID(ctx, kodeCabang, nil); err == nil && o != nil {
			return o.TaxRate, o.ServiceChargeRate, false, "", 0
		}
	}
	return 0, 0, false, "", 0
}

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
						// Invoice-level flat fixed discount switches to Tier 2 when qty threshold exceeded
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

func resolveBogoThresholds(minQty int, discVal, secDiscVal float64) (buyQty, freeQty int) {
	buyQty = minQty
	if buyQty <= 1 && discVal >= 1 {
		buyQty = int(discVal)
	}
	if buyQty < 1 {
		buyQty = 2
	}
	freeQty = int(secDiscVal)
	if freeQty < 1 {
		freeQty = 1
	}
	return buyQty, freeQty
}

func ruleMatchesProduct(rule domain.DiscountRule, prod domain.Product) bool {
	if isItemExcluded(rule.ExcludedTargets, prod.KodeProduk, prod.Category) {
		return false
	}
	if len(rule.LinkedProductIDs) > 0 {
		for _, pid := range rule.LinkedProductIDs {
			if strings.EqualFold(strings.TrimSpace(pid), prod.KodeProduk) {
				return true
			}
		}
		return false
	}

	appliesTo := strings.ToLower(strings.TrimSpace(rule.AppliesTo))
	target := ""
	if rule.TargetID != nil {
		target = strings.TrimSpace(*rule.TargetID)
	}

	switch appliesTo {
	case "", "all":
		return true
	case "product":
		return target != "" && strings.EqualFold(target, prod.KodeProduk)
	case "category":
		if prod.Category == nil || target == "" {
			return false
		}
		return strings.EqualFold(target, strings.TrimSpace(*prod.Category))
	default:
		return target == "" || strings.EqualFold(target, prod.KodeProduk)
	}
}

func benefitMatchesProduct(benefit domain.PromotionBenefit, prod domain.Product) bool {
	if len(benefit.LinkedProductIDs) == 0 {
		return true
	}
	for _, pid := range benefit.LinkedProductIDs {
		if strings.EqualFold(strings.TrimSpace(pid), prod.KodeProduk) {
			return true
		}
	}
	return false
}

func benefitMatchesCustomer(benefit domain.PromotionBenefit, cust *domain.Customer) bool {
	if len(benefit.LinkedCustomerIDs) == 0 {
		if isMemberBenefit(benefit) {
			return cust != nil && (cust.IsMember || cust.MembershipActive)
		}
		return true
	}
	for _, raw := range benefit.LinkedCustomerIDs {
		cid := strings.TrimSpace(raw)
		upper := strings.ToUpper(cid)
		if upper == "ALL" {
			return true
		}
		if cust == nil {
			continue
		}
		if (upper == "MEMBER" || upper == "ALL_MEMBER") && (cust.IsMember || cust.MembershipActive) {
			return true
		}
		if (upper == "EMPLOYEE" || upper == "KARYAWAN") && cust.IsEmployee {
			return true
		}
		if strings.EqualFold(cid, cust.KodeCustomer) || cid == strconv.FormatInt(cust.CustomerID, 10) {
			return true
		}
		if cust.MembershipName != nil && strings.EqualFold(cid, strings.TrimSpace(*cust.MembershipName)) {
			return true
		}
	}
	return false
}

func isMemberBenefit(b domain.PromotionBenefit) bool {
	if b.PromotionTypeID == 2 || strings.Contains(strings.ToLower(b.PromotionTypeName), "member") {
		return true
	}
	for _, cid := range b.LinkedCustomerIDs {
		u := strings.ToUpper(strings.TrimSpace(cid))
		if u == "MEMBER" || u == "ALL_MEMBER" || u == "SILVER" || u == "GOLD" || u == "PLATINUM" {
			return true
		}
	}
	return false
}

func isMemberOnlyGroup(group string) bool {
	switch strings.ToLower(strings.TrimSpace(group)) {
	case "member", "all_member", "silver", "gold", "platinum", "vip":
		return true
	default:
		return false
	}
}

func isCrossSellBenefit(b domain.PromotionBenefit) bool {
	if b.BogoProductID == nil || strings.TrimSpace(*b.BogoProductID) == "" {
		return false
	}
	if len(b.LinkedProductIDs) == 0 {
		return false
	}
	targetB := strings.TrimSpace(*b.BogoProductID)
	for _, pid := range b.LinkedProductIDs {
		if strings.EqualFold(strings.TrimSpace(pid), targetB) {
			return false
		}
	}
	return true
}

func hasAnyTriggerInCart(triggerProductIDs []string, cart map[string]domain.Product) bool {
	for _, pid := range triggerProductIDs {
		if _, ok := cart[strings.ToUpper(strings.TrimSpace(pid))]; ok {
			return true
		}
	}
	return false
}

func resolveBenefitProductName(b domain.PromotionBenefit, productsMap map[string]domain.Product) string {
	if b.BogoProductName != nil && strings.TrimSpace(*b.BogoProductName) != "" {
		return strings.TrimSpace(*b.BogoProductName)
	}
	if b.BogoProductID != nil {
		code := strings.TrimSpace(*b.BogoProductID)
		if gp, ok := productsMap[code]; ok && gp.NamaProduk != "" {
			return gp.NamaProduk
		}
		return code
	}
	return "Produk Promo"
}

func evalPromotionBenefitDiscount(benefit domain.PromotionBenefit, baseAmount, qty float64) discountCandidate {
	var amt float64
	var pct float64
	if strings.EqualFold(benefit.BenefitType, "bogo") && benefit.DiscountPercentage == 0 && benefit.DiscountFixedAmount == 0 {
		pct = 100
		amt = roundMoney(baseAmount)
	} else if benefit.DiscountPercentage > 0 {
		pct = benefit.DiscountPercentage
		amt = roundMoney(baseAmount * (pct / 100.0))
	} else if benefit.DiscountFixedAmount > 0 {
		amt = roundMoney(benefit.DiscountFixedAmount * qty)
		if baseAmount > 0 {
			pct = roundMoney((amt / baseAmount) * 100.0)
		}
	}
	if benefit.MaxDiscountAmount > 0 && amt > benefit.MaxDiscountAmount {
		amt = benefit.MaxDiscountAmount
	}
	if amt > baseAmount {
		amt = baseAmount
	}
	return discountCandidate{
		amount:      amt,
		percent:     clampPct(pct),
		source:      benefit.PromotionName,
		priority:    1,
		isStackable: true,
		promotionID: int64Ref(benefit.PromotionID),
		eventID:     benefit.EventID,
	}
}

func buildCrossSellOfferPrompt(triggerName, targetName string, b domain.PromotionBenefit) (string, string) {
	if strings.EqualFold(b.BenefitType, "bogo") && (b.DiscountPercentage == 0 || b.DiscountPercentage >= 100) {
		return fmt.Sprintf(
			"Bu/Pak, karena membeli %s, tersedia promo %s — GRATIS %s! Mau ditambahkan sekarang?",
			triggerName, b.PromotionName, targetName,
		), fmt.Sprintf("+ Tambah %s (GRATIS)", targetName)
	}
	if b.DiscountPercentage > 0 {
		return fmt.Sprintf(
			"Bu/Pak, karena membeli %s, jika membeli %s maka %s mendapat diskon %.0f%%! Mau ditambahkan?",
			triggerName, targetName, targetName, b.DiscountPercentage,
		), fmt.Sprintf("+ Tambah (Diskon %.0f%%)", b.DiscountPercentage)
	}
	if b.DiscountFixedAmount > 0 {
		return fmt.Sprintf(
			"Bu/Pak, karena membeli %s, jika membeli %s maka hemat Rp %.0f untuk %s! Mau ditambahkan?",
			triggerName, targetName, b.DiscountFixedAmount, targetName,
		), fmt.Sprintf("+ Tambah (-Rp %.0f)", b.DiscountFixedAmount)
	}
	return fmt.Sprintf(
		"Bu/Pak, karena membeli %s, tersedia program promo %s untuk produk %s!",
		triggerName, b.PromotionName, targetName,
	), "+ Tambah Produk Promo"
}

func buildMemberCrossSellPrompt(triggerName, targetName string, b domain.PromotionBenefit) string {
	if b.DiscountPercentage > 0 {
		return fmt.Sprintf(
			"Bu/Pak, produk %s memiliki promo khusus Member (%s): beli %s diskon %.0f%%! Sudah jadi member? Cari nomor HP atau daftar cepat sekarang.",
			triggerName, b.PromotionName, targetName, b.DiscountPercentage,
		)
	}
	return fmt.Sprintf(
		"Bu/Pak, produk %s memiliki promo khusus Member (%s) untuk %s! Sudah jadi member?",
		triggerName, b.PromotionName, targetName,
	)
}

func buildMemberDiscountPrompt(productName string, b domain.PromotionBenefit) string {
	if b.DiscountPercentage > 0 {
		return fmt.Sprintf(
			"Bu/Pak, pembelian %s memiliki Benefit Member (%s) — tambahan diskon %.0f%%! Sudah jadi member? Cari no. HP atau daftar cepat sekarang.",
			productName, b.PromotionName, b.DiscountPercentage,
		)
	}
	if b.DiscountFixedAmount > 0 {
		return fmt.Sprintf(
			"Bu/Pak, pembelian %s memiliki Benefit Member (%s) — potongan tambahan Rp %.0f! Sudah jadi member?",
			productName, b.PromotionName, b.DiscountFixedAmount,
		)
	}
	return fmt.Sprintf(
		"Bu/Pak, produk %s memiliki Benefit Member (%s)! Sudah jadi member?",
		productName, b.PromotionName,
	)
}

func customerGroupMatches(group string, cust *domain.Customer, isMember, isEmployee, isInstitution bool) bool {
	g := strings.ToLower(strings.TrimSpace(group))
	switch g {
	case "", "all":
		return true
	case "member", "all_member":
		return isMember
	case "employee", "karyawan":
		return isEmployee
	case "institution", "instansi":
		return isInstitution
	default:
		if !isMember || cust == nil || cust.MembershipName == nil {
			return false
		}
		return strings.EqualFold(strings.TrimSpace(*cust.MembershipName), g)
	}
}

func ruleMatchesDay(discountDay string, now time.Time) bool {
	day := strings.ToLower(strings.TrimSpace(discountDay))
	if day == "" || day == "all" {
		return true
	}
	enDay := strings.ToLower(now.Weekday().String())
	idDay := map[time.Weekday]string{
		time.Sunday:    "minggu",
		time.Monday:    "senin",
		time.Tuesday:   "selasa",
		time.Wednesday: "rabu",
		time.Thursday:  "kamis",
		time.Friday:    "jumat",
		time.Saturday:  "sabtu",
	}[now.Weekday()]

	for _, token := range strings.Split(day, ",") {
		t := strings.TrimSpace(token)
		if t == enDay || t == idDay || (len(enDay) >= 3 && t == enDay[:3]) {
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

func hasBonusForPromotion(items []domain.PricedCartItem, promoID int64, kodeProduk string) bool {
	for _, it := range items {
		if it.PromotionID != nil && *it.PromotionID == promoID && it.KodeProduk == kodeProduk {
			return true
		}
	}
	return false
}

func hasUpsellForPromotion(prompts []domain.UpsellPrompt, promoID int64, kodeProduk string) bool {
	for _, p := range prompts {
		if p.PromotionID != nil && *p.PromotionID == promoID && p.KodeProduk == kodeProduk {
			return true
		}
	}
	return false
}

func hasUpsellForRule(prompts []domain.UpsellPrompt, ruleID int64, kodeProduk string) bool {
	for _, p := range prompts {
		if p.DiscountRuleID != nil && *p.DiscountRuleID == ruleID && p.KodeProduk == kodeProduk {
			return true
		}
	}
	return false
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

// ResolveCashRounding returns the active cash-only rounding rule (default: DOWN per Rp 100).
func (e *RepricingEngine) ResolveCashRounding(ctx context.Context, kodePameran, kodeCabang string) (string, float64) {
	_, _, _, mode, val := e.resolveFiscalConfig(ctx, kodePameran, kodeCabang)
	return normalizeCashRoundingConfig(mode, val)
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
