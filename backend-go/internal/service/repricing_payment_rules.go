package service

import (
"fmt"
"strings"

"syspro-pos/backend/internal/domain"
)

func normalizePaymentMethodKey(raw string) string {
s := strings.ToLower(strings.TrimSpace(raw))
switch {
case s == "":
return ""
case s == "cash" || s == "tunai":
return domain.PaymentMethodCash
case s == "credit_card" || s == "cc" || strings.Contains(s, "kredit") || strings.Contains(s, "credit"):
return domain.PaymentMethodCreditCard
case s == "debit_card" || s == "dc" || strings.Contains(s, "debit"):
return domain.PaymentMethodDebitCard
case s == "qris" || strings.Contains(s, "qris"):
return domain.PaymentMethodQRIS
case s == "transfer" || strings.Contains(s, "transfer") || strings.Contains(s, "va"):
return domain.PaymentMethodTransfer
case s == "ewallet" || s == "e-wallet" || strings.Contains(s, "wallet"):
return domain.PaymentMethodEWallet
case s == "deduksi" || strings.Contains(s, "deduksi") || strings.Contains(s, "potong") || strings.Contains(s, "payroll") || strings.Contains(s, "gaji"):
return domain.PaymentMethodDeduksi
default:
return s
}
}

func normalizeBankTokens(bankCode, namaBank string) []string {
tokens := make([]string, 0, 4)
add := func(v string) {
v = strings.ToUpper(strings.TrimSpace(v))
if v != "" {
tokens = append(tokens, v)
}
}
add(bankCode)
add(namaBank)

combined := strings.ToUpper(strings.TrimSpace(bankCode + " " + namaBank))
switch {
case strings.Contains(combined, "CIMB") || bankCode == "022":
add("CIMB")
add("022")
case strings.Contains(combined, "BCA") || strings.Contains(combined, "CENTRAL ASIA") || bankCode == "014":
add("BCA")
add("014")
case strings.Contains(combined, "MANDIRI") || bankCode == "008":
add("MANDIRI")
add("008")
case strings.Contains(combined, "BNI") || strings.Contains(combined, "NEGARA INDONESIA") || bankCode == "009":
add("BNI")
add("009")
case strings.Contains(combined, "BRI") || strings.Contains(combined, "RAKYAT INDONESIA") || bankCode == "002":
add("BRI")
add("002")
case strings.Contains(combined, "BSI") || strings.Contains(combined, "SYARIAH INDONESIA") || bankCode == "451":
add("BSI")
add("451")
}
return tokens
}

func isNumericOnly(s string) bool {
if s == "" {
return false
}
for _, r := range s {
if r < '0' || r > '9' {
return false
}
}
return true
}

func bankMatchesAllowed(legBankCode, legNamaBank string, allowedBanks []string) bool {
cleanAllowed := make([]string, 0, len(allowedBanks))
for _, rawAllowed := range allowedBanks {
if want := strings.ToUpper(strings.TrimSpace(rawAllowed)); want != "" {
cleanAllowed = append(cleanAllowed, want)
}
}
if len(cleanAllowed) == 0 {
return true
}
legTokens := normalizeBankTokens(legBankCode, legNamaBank)
if len(legTokens) == 0 {
return false
}
for _, want := range cleanAllowed {
wantNumeric := isNumericOnly(want)
for _, tok := range legTokens {
if tok == want {
return true
}
if !wantNumeric && !isNumericOnly(tok) && strings.Contains(tok, want) {
return true
}
}
}
return false
}

func normalizePaymentContextLegs(in domain.RepriceCartInput) []domain.PaymentContextInput {
legs := make([]domain.PaymentContextInput, 0, len(in.Payments)+1)
if len(in.Payments) > 0 {
for _, p := range in.Payments {
m := normalizePaymentMethodKey(p.PaymentMethod)
if m == "" {
continue
}
legs = append(legs, domain.PaymentContextInput{
PaymentMethod: m,
BankCode:      strings.TrimSpace(p.BankCode),
NamaBank:      strings.TrimSpace(p.NamaBank),
Amount:        p.Amount,
})
}
return legs
}
if m := normalizePaymentMethodKey(in.PaymentMethod); m != "" {
legs = append(legs, domain.PaymentContextInput{
PaymentMethod: m,
BankCode:      strings.TrimSpace(in.BankCode),
NamaBank:      strings.TrimSpace(in.NamaBank),
})
}
return legs
}

func legMatchesAnyAllowedRule(leg domain.PaymentContextInput, allowed []domain.PaymentRuleCondition) bool {
for _, cond := range allowed {
condMethod := normalizePaymentMethodKey(cond.Method)
if condMethod == "" {
continue
}
if leg.PaymentMethod == condMethod && bankMatchesAllowed(leg.BankCode, leg.NamaBank, cond.BankCodes) {
return true
}
}
return false
}

func formatPaymentRuleSummary(rule domain.DiscountRule) string {
parts := make([]string, 0, len(rule.AllowedPaymentRules))
for _, cond := range rule.AllowedPaymentRules {
m := strings.ToUpper(strings.TrimSpace(cond.Method))
if len(cond.BankCodes) > 0 {
parts = append(parts, fmt.Sprintf("%s (%s)", m, strings.Join(cond.BankCodes, "/")))
} else {
parts = append(parts, m)
}
}
return strings.Join(parts, " / ")
}

func ruleMatchesPaymentContext(
rule domain.DiscountRule,
in domain.RepriceCartInput,
) (eligible bool, deferredInfo string, rejectedReason string) {
hasAllowed := len(rule.AllowedPaymentRules) > 0
hasExcluded := len(rule.ExcludedPaymentMethods) > 0
if !hasAllowed && !hasExcluded {
return true, "", ""
}

legs := normalizePaymentContextLegs(in)
if len(legs) == 0 {
if hasAllowed {
summary := formatPaymentRuleSummary(rule)
return false, fmt.Sprintf("Tersedia %s bila bayar penuh via %s.", rule.DiscountName, summary), ""
}
return true, "", ""
}

if hasExcluded {
for _, leg := range legs {
for _, exRaw := range rule.ExcludedPaymentMethods {
if leg.PaymentMethod == normalizePaymentMethodKey(exRaw) {
return false, "", fmt.Sprintf("%s tidak berlaku untuk pembayaran %s.", rule.DiscountName, strings.ToUpper(leg.PaymentMethod))
}
}
}
}

if hasAllowed {
for _, leg := range legs {
if !legMatchesAnyAllowedRule(leg, rule.AllowedPaymentRules) {
summary := formatPaymentRuleSummary(rule)
return false, "", fmt.Sprintf("%s hanya berlaku untuk pembayaran penuh (100%%) via %s.", rule.DiscountName, summary)
}
}
}

return true, "", ""
}

func filterDiscountRulesByPaymentContext(
rules []domain.DiscountRule,
in domain.RepriceCartInput,
) ([]domain.DiscountRule, []domain.CartAlert) {
hasPaymentSelected := len(normalizePaymentContextLegs(in)) > 0
filtered := make([]domain.DiscountRule, 0, len(rules))
alerts := make([]domain.CartAlert, 0)
for _, r := range rules {
ok, info, reject := ruleMatchesPaymentContext(r, in)
if !ok {
if info != "" {
alerts = append(alerts, domain.CartAlert{
Type:    "PAYMENT_PROMO_INFO",
Title:   r.DiscountName,
Message: info,
})
} else if reject != "" && hasPaymentSelected {
alerts = append(alerts, domain.CartAlert{
Type:    "PAYMENT_RULE_EXCLUDED",
Title:   r.DiscountName,
Message: reject,
})
}
continue
}
filtered = append(filtered, r)
}
return filtered, alerts
}

func buildPaymentContextFromCheckout(in CreateTransactionInput) []domain.PaymentContextInput {
if len(in.Payments) > 0 {
out := make([]domain.PaymentContextInput, 0, len(in.Payments))
for _, p := range in.Payments {
m := normalizePaymentMethodKey(p.PaymentMethod)
namaBank := strings.TrimSpace(p.NamaBank)
if namaBank == "" && len(in.Payments) == 1 && m != domain.PaymentMethodCreditCard && m != domain.PaymentMethodDebitCard {
namaBank = strings.TrimSpace(in.NamaBank)
}
out = append(out, domain.PaymentContextInput{
PaymentMethod: m,
BankCode:      strings.TrimSpace(p.BankCode),
NamaBank:      namaBank,
Amount:        p.Amount,
})
}
return out
}
if strings.TrimSpace(in.PaymentMethod) != "" {
return []domain.PaymentContextInput{{
PaymentMethod: normalizePaymentMethodKey(in.PaymentMethod),
NamaBank:      strings.TrimSpace(in.NamaBank),
Amount:        in.Uang,
}}
}
return nil
}