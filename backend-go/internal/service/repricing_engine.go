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
//  3. Tahap 1 (Item-Level): evaluates active applies_to IN ('product','category','all'), active employee
//     discount rules (with optional tiered auto-split), master product fallback, BOGO/Cross-Sell, and priority compounding
//  4. Tahap 2 (Invoice-Level): evaluates applies_to = 'invoice' (membership additional discount & cart thresholds)
//     compounded on top of Tahap 1 subtotal while honoring excluded_targets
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

	usedEmployeeQuota := make(map[string]float64, len(historyQty))
	for k, v := range historyQty {
		usedEmployeeQuota[k] = v
	}

	var grossSubtotal float64
	var itemDiscountTotal float64
	var bonusSavedTotal float64
	var primaryPromoID *int64
	var primaryEventID *int64

	type evalSegment struct {
		raw            domain.CartItemInput
		qty            float64
		empRule        *domain.DiscountRule
		empDiscPercent float64
		empSource      string
		isSplitLine    bool
		evaluateBogo   bool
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

		// Strictly rule-driven Employee discount: ONLY applies when an active employee rule exists in t_discount_rules.
		var activeEmpRule *domain.DiscountRule
		if isEmployee {
			activeEmpRule = findActiveEmployeeRuleForProduct(itemDiscountRules, prod, now, isFirstPurchase)
		}

		segments := make([]evalSegment, 0, 2)
		if isEmployee && activeEmpRule != nil {
			empTier1Pct := clampPct(activeEmpRule.DiscountValue)
			empTier2Pct := clampPct(activeEmpRule.SecondaryDiscountValue)
			hasTieredQuota := (activeEmpRule.MaxQuantity != nil && *activeEmpRule.MaxQuantity > 0) || empTier2Pct > 0

			if hasTieredQuota {
				empQuotaLimit := defaultEmployeeQuotaLimit
				if activeEmpRule.MaxQuantity != nil && *activeEmpRule.MaxQuantity > 0 {
					empQuotaLimit = float64(*activeEmpRule.MaxQuantity)
				}
				alreadyUsed := usedEmployeeQuota[prod.KodeProduk]
				remainingQuota := math.Max(0, empQuotaLimit-alreadyUsed)

				if remainingQuota > 0 && rawItem.Qty > remainingQuota {
					excessQty := roundMoney(rawItem.Qty - remainingQuota)
					segments = append(segments,
						evalSegment{
							raw:            rawItem,
							qty:            remainingQuota,
							empRule:        activeEmpRule,
							empDiscPercent: empTier1Pct,
							empSource:      fmt.Sprintf("%s (%.0f%%)", activeEmpRule.DiscountName, empTier1Pct),
							isSplitLine:    false,
							evaluateBogo:   true,
						},
						evalSegment{
							raw:            rawItem,
							qty:            excessQty,
							empRule:        activeEmpRule,
							empDiscPercent: empTier2Pct,
							empSource:      fmt.Sprintf("%s (Tier 2 %.0f%%)", activeEmpRule.DiscountName, empTier2Pct),
							isSplitLine:    true,
							evaluateBogo:   false,
						},
					)
					alerts = append(alerts, domain.CartAlert{
						Type:       "EMPLOYEE_QUOTA",
						Title:      "Auto-Split Kuota Karyawan",
						KodeProduk: prod.KodeProduk,
						Message: fmt.Sprintf(
							"%s dipecah otomatis: %.0f pcs @ diskon %.0f%% (sisa kuota) dan %.0f pcs @ diskon %.0f%% (kelebihan kuota).",
							prod.NamaProduk, remainingQuota, empTier1Pct, excessQty, empTier2Pct,
						),
					})
				} else if remainingQuota > 0 {
					segments = append(segments, evalSegment{
						raw:            rawItem,
						qty:            rawItem.Qty,
						empRule:        activeEmpRule,
						empDiscPercent: empTier1Pct,
						empSource:      fmt.Sprintf("%s (%.0f%%)", activeEmpRule.DiscountName, empTier1Pct),
						isSplitLine:    false,
						evaluateBogo:   true,
					})
					if alreadyUsed > 0 {
						alerts = append(alerts, domain.CartAlert{
							Type:       "EMPLOYEE_QUOTA",
							Title:      "Kuota Diskon Karyawan",
							KodeProduk: prod.KodeProduk,
							Message: fmt.Sprintf(
								"%s menggunakan sisa kuota karyawan %.0f/%.0f pcs @ %.0f%%.",
								prod.NamaProduk, rawItem.Qty, remainingQuota, empTier1Pct,
							),
						})
					}
				} else {
					segments = append(segments, evalSegment{
						raw:            rawItem,
						qty:            rawItem.Qty,
						empRule:        activeEmpRule,
						empDiscPercent: empTier2Pct,
						empSource:      fmt.Sprintf("%s (Tier 2 %.0f%%)", activeEmpRule.DiscountName, empTier2Pct),
						isSplitLine:    false,
						evaluateBogo:   true,
					})
					alerts = append(alerts, domain.CartAlert{
						Type:       "EMPLOYEE_QUOTA",
						Title:      fmt.Sprintf("Kuota %.0f%% Karyawan Habis", empTier1Pct),
						KodeProduk: prod.KodeProduk,
						Message: fmt.Sprintf(
							"Kuota %.0f%% untuk %s sudah terpakai (%.0f/%.0f pcs). Baris ini menggunakan diskon karyawan %.0f%%.",
							empTier1Pct, prod.NamaProduk, alreadyUsed, empQuotaLimit, empTier2Pct,
						),
					})
				}
				usedEmployeeQuota[prod.KodeProduk] = alreadyUsed + rawItem.Qty
			} else {
				// Single-tier active employee rule (tanpa batasan MaxQuantity & tanpa Tier 2)
				segments = append(segments, evalSegment{
					raw:            rawItem,
					qty:            rawItem.Qty,
					empRule:        activeEmpRule,
					empDiscPercent: empTier1Pct,
					empSource:      activeEmpRule.DiscountName,
					isSplitLine:    false,
					evaluateBogo:   true,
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

			// 5b. Active employee discount rule candidate (hanya aktif bila seg.empRule != nil dari t_discount_rules).
			if isEmployee && seg.empRule != nil && seg.empDiscPercent > 0 && seg.empDiscPercent <= 100 {
				meetsQty := int(rawItem.Qty) >= seg.empRule.MinQuantity
				meetsMin := seg.empRule.MinPurchaseAmount <= 0 || lineGross >= seg.empRule.MinPurchaseAmount
				if meetsQty && meetsMin {
					amt := roundMoney(lineGross * (seg.empDiscPercent / 100.0))
					pct := seg.empDiscPercent
					if seg.empRule.MaxDiscountAmount > 0 && amt > seg.empRule.MaxDiscountAmount {
						amt = seg.empRule.MaxDiscountAmount
						if lineGross > 0 {
							pct = roundMoney((amt / lineGross) * 100.0)
						}
					}
					if amt > lineGross {
						amt = lineGross
					}
					best = pickBestDiscount(best, discountCandidate{
						amount:         amt,
						percent:        clampPct(pct),
						source:         seg.empSource,
						priority:       effectivePriority(seg.empRule.Priority),
						isStackable:    seg.empRule.IsStackable,
						promotionID:    seg.empRule.PromotionID,
						discountRuleID: int64Ref(seg.empRule.DiscountID),
						eventID:        seg.empRule.EventID,
					})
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

				// Percentage/bulk employee rules are evaluated in step 5b (with optional tiered quota auto-split).
				if isEmployeeRule(rule) && !strings.EqualFold(rule.DiscountType, "fixed") {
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
				if int(seg.qty) < rule.MinQuantity {
					continue
				}
				if rule.MaxQuantity != nil && *rule.MaxQuantity > 0 && int(seg.qty) > *rule.MaxQuantity {
					continue
				}
				if rule.MinPurchaseAmount > 0 && lineGross < rule.MinPurchaseAmount {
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

			// Evaluate priority-ordered Item-Level DiscountRules:
			//   - Same priority tier: Best-Price wins (prevents accidental double discount)
			//   - Higher priority number (e.g. priority 2 after priority 1): compounds on remaining net if is_stackable = true
			lineLogs := make([]domain.AppliedDiscountLog, 0, 2)
			hasBaseRuleLayer := false
			for _, prio := range priorityOrder {
				tierRules := rulesByPriority[prio]
				if !hasBaseRuleLayer && prio <= 1 {
					for _, r := range tierRules {
						cand := evaluateDiscountRuleAmount(r, lineGross, seg.qty)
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
						cand := evaluateDiscountRuleAmount(r, remainingNet, seg.qty)
						tierBestStack = pickBestDiscount(tierBestStack, cand)
					} else {
						cand := evaluateDiscountRuleAmount(r, lineGross, seg.qty)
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
			hasActiveEmployeeDiscount := isEmployee && seg.empRule != nil && seg.empDiscPercent > 0
			if isMember && !hasActiveEmployeeDiscount {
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
				eligibleSubtotal := calcEligibleInvoiceSubtotal(pricedItems, productsMap, rule.ExcludedTargets)
				if eligibleSubtotal <= 0 {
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
				cand := evaluateDiscountRuleAmount(rule, baseForCalc, 1)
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

// findActiveEmployeeRuleForProduct strictly looks up an ACTIVE percentage/bulk employee rule from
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
		if dt != "percentage" && dt != "bulk_discount" {
			continue
		}
		if r.DiscountValue <= 0 {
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

func calcEligibleInvoiceSubtotal(
	pricedItems []domain.PricedCartItem,
	productsMap map[string]domain.Product,
	excludedTargets []string,
) float64 {
	var sum float64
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
		sum += it.Total
	}
	return roundMoney(sum)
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

func evaluateDiscountRuleAmount(rule domain.DiscountRule, baseAmount, qty float64) discountCandidate {
	var amt float64
	var pct float64

	switch strings.ToLower(rule.DiscountType) {
	case "percentage", "bulk_discount":
		pct = rule.DiscountValue
		amt = roundMoney(baseAmount * (pct / 100.0))
	case "fixed":
		amt = roundMoney(rule.DiscountValue * qty)
		if baseAmount > 0 {
			pct = roundMoney((amt / baseAmount) * 100.0)
		}
	}

	if rule.MaxDiscountAmount > 0 && amt > rule.MaxDiscountAmount {
		amt = rule.MaxDiscountAmount
		if baseAmount > 0 {
			pct = roundMoney((amt / baseAmount) * 100.0)
		}
	}
	if amt > baseAmount {
		amt = baseAmount
	}

	return discountCandidate{
		amount:         amt,
		percent:        clampPct(pct),
		source:         rule.DiscountName,
		priority:       effectivePriority(rule.Priority),
		isStackable:    rule.IsStackable,
		promotionID:    rule.PromotionID,
		discountRuleID: int64Ref(rule.DiscountID),
		eventID:        rule.EventID,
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
