package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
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
	bundleRepo BundleBOMProvider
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

func (e *RepricingEngine) repriceCore(ctx context.Context, input domain.RepriceCartInput) (*domain.RepriceCartResult, error) {
	var paymentRuleAlerts []domain.CartAlert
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

	discountRules, paymentRuleAlerts = filterDiscountRulesByPaymentContext(discountRules, input)
	for _, r := range discountRules {
		if !ruleMatchesDay(r.DiscountDay, now) {
			continue
		}
		if r.UsageLimit != nil && *r.UsageLimit > 0 && r.UsedCount >= *r.UsageLimit {
			continue
		}
		if r.IsFirstPurchase && !isFirstPurchase {
			continue
		}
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

	compiledItemRules := compileDiscountRules(itemDiscountRules)
	compiledBenefits := compilePromotionBenefits(promoBenefits)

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

	// Build fast rule lookup map for HPP margin-floor protection
	ruleByID := make(map[int64]domain.DiscountRule, len(discountRules))
	for _, r := range discountRules {
		ruleByID[r.DiscountID] = r
	}

	// =========================================================================
	// TAHAP 1: Evaluasi Diskon Level Item (applies_to IN 'product','category','all')
	// =========================================================================
	pricedItems := make([]domain.PricedCartItem, 0, len(baseItems)+2)
	bonusItems := make([]domain.PricedCartItem, 0)
	upsellPrompts := make([]domain.UpsellPrompt, 0)
	alerts := make([]domain.CartAlert, 0)
	alerts = append(alerts, paymentRuleAlerts...)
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

	cartProductMap := make(map[string]domain.Product, len(baseItems))
	for _, rawItem := range baseItems {
		if p, ok := productsMap[rawItem.KodeProduk]; ok {
			cartProductMap[strings.ToUpper(strings.TrimSpace(rawItem.KodeProduk))] = p
		}
	}

	for _, rawItem := range baseItems {
prod := productsMap[rawItem.KodeProduk]

// Guardrail Enterprise: blokir celah diskon manual 100% (wajib gunakan Jalur Complimentary / Free Gift)
if !rawItem.IsComplimentary && !rawItem.IsPromoBonus &&
rawItem.ManualDiscountPercent != nil && *rawItem.ManualDiscountPercent >= 100 {
return nil, fmt.Errorf(
"%w: diskon manual 100%% dinonaktifkan (USE_COMPLIMENTARY_FLOW) - gunakan fitur Tandai Sebagai Hadiah (Complimentary) ber-PIN Supervisor",
domain.ErrInvalidInput,
)
}

// Jalur 1: Complimentary / Free Gift / GWP (Rp 0, terpisah dari omzet & diskon reguler)
if rawItem.IsComplimentary {
if !domain.IsValidComplimentaryReason(rawItem.ComplimentaryReason) {
return nil, fmt.Errorf("%w: kode alasan hadiah (complimentary_reason) tidak valid untuk SKU %s", domain.ErrInvalidInput, rawItem.KodeProduk)
}
if !domain.IsValidCostBearer(rawItem.CostBearer) {
return nil, fmt.Errorf("%w: penanggung beban (cost_bearer: INTERNAL/SUPPLIER) wajib dipilih untuk SKU %s", domain.ErrInvalidInput, rawItem.KodeProduk)
}
reasonCode := strings.ToUpper(strings.TrimSpace(rawItem.ComplimentaryReason))
bearerCode := strings.ToUpper(strings.TrimSpace(rawItem.CostBearer))
pricedItems = append(pricedItems, domain.PricedCartItem{
KodeProduk:              prod.KodeProduk,
KodeBarcode:             prod.KodeBarcode,
NamaProduk:              prod.NamaProduk,
StockClassification: domain.NormalizeStockClassification(prod.StockClassification),
Satuan:                  prod.Satuan,
Qty:                     rawItem.Qty,
Harga:                   prod.Harga,
DiskonPersen:            0,
DiskonAngka:             0,
HargaNet:                0,
Total:                   0,
TaxAmount:               0,
ServiceCharge:           0,
IsPromoBonus:            false,
IsComplimentary:         true,
ComplimentaryReason:     reasonCode,
CostBearer:              bearerCode,
ComplimentaryApprovedBy: strings.TrimSpace(rawItem.ComplimentaryApprovedBy),
ComplimentaryNote:       strings.TrimSpace(rawItem.ComplimentaryNote),
HPPSnapshot:             prod.HPP,
PromoLabel:              domain.ComplimentaryReceiptLabel,
DiscountSource:          domain.DiscountSourceComplimentary,
})
alerts = append(alerts, domain.CartAlert{
Type:       "APPLIED",
Title:      "Hadiah / Complimentary",
KodeProduk: prod.KodeProduk,
Message:    fmt.Sprintf("%s x%.0f ditandai [HADIAH / FREE GIFT] (%s | Beban: %s).", prod.NamaProduk, rawItem.Qty, reasonCode, bearerCode),
})
continue
}
		unitPrice := prod.Harga
		if rawItem.OverridePrice != nil && *rawItem.OverridePrice >= 0 {
			unitPrice = *rawItem.OverridePrice
		}
		fullLineGross := roundMoney(unitPrice * rawItem.Qty)

		segments, segAlerts := buildItemSegments(
			rawItem, prod, fullLineGross, itemDiscountRules,
			customer, isMember, isEmployee, isInstitution,
			now, isFirstPurchase, getUsedQuota, addUsedQuota,
		)
		alerts = append(alerts, segAlerts...)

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
			if seg.raw.ManualDiscountPercent != nil && *seg.raw.ManualDiscountPercent > 0 && *seg.raw.ManualDiscountPercent < 100 {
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

			for _, cr := range compiledItemRules {
				rule := cr.rule
				if seg.tieredRule != nil && rule.DiscountID == seg.tieredRule.DiscountID {
					continue
				}
			if seg.exhaustedRuleID > 0 && rule.DiscountID == seg.exhaustedRuleID {
				continue
			}
			if seg.evaluatedEmpRuleID > 0 && rule.DiscountID == seg.evaluatedEmpRuleID {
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
				if !cr.matchesProduct(prod) {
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
							StockClassification: domain.NormalizeStockClassification(giftProd.StockClassification),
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
			for _, cb := range compiledBenefits {
				benefit := cb.benefit
				crossSell := isCrossSellBenefit(benefit)
				memberOnly := isMemberBenefit(benefit)

				if crossSell {
					bogoCode := strings.TrimSpace(*benefit.BogoProductID)
					bogoKey := strings.ToUpper(bogoCode)
					isTriggerA := cb.matchesProduct(prod)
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

				if !cb.matchesProduct(prod) {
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
								StockClassification: domain.NormalizeStockClassification(giftProd.StockClassification),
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

			// Proteksi Margin HPP (Floor Price Guard): jika aturan diskon memiliki min_margin_pct > 0
			// dan produk memiliki HPP > 0, pastikan harga jual neto tidak turun di bawah HPP * (1 + min_margin_pct/100).
			if best.discountRuleID != nil && prod.HPP > 0 && seg.qty > 0 && lineDiscAmt > 0 {
				if appliedRule, ok := ruleByID[*best.discountRuleID]; ok && appliedRule.MinMarginPct != nil && *appliedRule.MinMarginPct > 0 {
					minMargin := *appliedRule.MinMarginPct
					floorUnit := roundMoney(prod.HPP * (1.0 + minMargin/100.0))
					floorTotal := roundMoney(floorUnit * seg.qty)
					if lineNetTotal < floorTotal && lineGross > floorTotal {
						lineDiscAmt = roundMoney(lineGross - floorTotal)
						lineNetTotal = floorTotal
						unitNet = floorUnit
						discPct = clampPct(roundMoney((lineDiscAmt / lineGross) * 100.0))
						alerts = append(alerts, domain.CartAlert{
							Type:       "WARNING",
							Title:      "Proteksi Margin HPP",
							KodeProduk: prod.KodeProduk,
							Message:    fmt.Sprintf("Diskon %s disesuaikan ke %.1f%% agar harga jual tidak di bawah batas margin %.1f%% HPP.", prod.NamaProduk, discPct, minMargin),
						})
					}
				}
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
				StockClassification: domain.NormalizeStockClassification(prod.StockClassification),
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
	pricedItems, alerts, appliedDiscounts = coalesceSplitPricedItems(pricedItems, alerts, appliedDiscounts, itemDiscountRules)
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

// ResolveCashRounding returns the active cash-only rounding rule (default: DOWN per Rp 100).
func (e *RepricingEngine) ResolveCashRounding(ctx context.Context, kodePameran, kodeCabang string) (string, float64) {
	_, _, _, mode, val := e.resolveFiscalConfig(ctx, kodePameran, kodeCabang)
	return normalizeCashRoundingConfig(mode, val)
}
