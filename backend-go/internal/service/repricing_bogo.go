package service

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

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

func splitTargetTokens(list []string, fallbackCSV string) []string {
	seen := make(map[string]struct{})
	out := make([]string, 0, len(list)+2)
	add := func(raw string) {
		t := strings.TrimSpace(raw)
		if t == "" {
			return
		}
		k := strings.ToUpper(t)
		if _, ok := seen[k]; !ok {
			seen[k] = struct{}{}
			out = append(out, t)
		}
	}
	for _, item := range list {
		for _, part := range strings.Split(item, ",") {
			add(part)
		}
	}
	if len(out) == 0 && strings.TrimSpace(fallbackCSV) != "" {
		for _, part := range strings.Split(fallbackCSV, ",") {
			add(part)
		}
	}
	return out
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
	prodClass := domain.NormalizeStockClassification(prod.StockClassification)
	prodCat := ""
	if prod.Category != nil {
		prodCat = strings.TrimSpace(*prod.Category)
	}

	matchAnyProduct := func(codes []string) bool {
		if len(codes) == 0 {
			return false
		}
		for _, c := range codes {
			if strings.EqualFold(c, prod.KodeProduk) {
				return true
			}
		}
		return false
	}
	matchAnyCategory := func(cats []string) bool {
		if prodCat == "" || len(cats) == 0 {
			return false
		}
		for _, c := range cats {
			if strings.EqualFold(c, prodCat) {
				return true
			}
		}
		return false
	}
	matchAnyClassification := func(classes []string) bool {
		if len(classes) == 0 {
			return false
		}
		for _, c := range classes {
			if domain.NormalizeStockClassification(c) == prodClass {
				return true
			}
		}
		return false
	}

	switch appliesTo {
	case "", "all":
		return true
	case "product":
		return matchAnyProduct(splitTargetTokens(rule.TargetProductCodes, target))
	case "category":
		return matchAnyCategory(splitTargetTokens(rule.TargetCategories, target))
	case "classification":
		return matchAnyClassification(splitTargetTokens(rule.TargetClassifications, target))
	case "classification_category":
		classes := splitTargetTokens(rule.TargetClassifications, "")
		cats := splitTargetTokens(rule.TargetCategories, "")
		if len(classes) == 0 && len(cats) == 0 {
			return false
		}
		if len(classes) > 0 && !matchAnyClassification(classes) {
			return false
		}
		if len(cats) > 0 && !matchAnyCategory(cats) {
			return false
		}
		return true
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
