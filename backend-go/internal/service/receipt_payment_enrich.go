package service

import (
"strings"

"syspro-pos/backend/internal/domain"
)

func receiptNormPayMethod(raw string) string {
s := strings.ToLower(strings.TrimSpace(raw))
switch {
case s == "" || s == "cash" || s == "tunai":
return domain.PaymentMethodCash
case s == "credit_card" || s == "cc" || strings.Contains(s, "kredit") || strings.Contains(s, "credit"):
return domain.PaymentMethodCreditCard
case s == "debit_card" || s == "dc" || strings.Contains(s, "debit"):
return domain.PaymentMethodDebitCard
case s == "qris" || strings.Contains(s, "qris"):
return domain.PaymentMethodQRIS
case s == "deduksi" || strings.Contains(s, "deduksi") || strings.Contains(s, "potong") || strings.Contains(s, "payroll") || strings.Contains(s, "gaji"):
return domain.PaymentMethodDeduksi
case s == "transfer" || s == "tf" || strings.Contains(s, "transfer") || strings.Contains(s, "va"):
return domain.PaymentMethodTransfer
case s == "ewallet" || s == "ew" || s == "e-wallet" || strings.Contains(s, "wallet"):
return domain.PaymentMethodEWallet
default:
return s
}
}

func cleanReceiptBankNameGo(raw string) string {
s := strings.TrimSpace(raw)
if s == "" {
return ""
}
if idx := strings.Index(s, "->"); idx > 0 {
s = strings.TrimSpace(s[:idx])
}
return s
}

func enrichReceiptPayments(payments []domain.SalePayment, masterBank *string) []domain.SalePayment {
if len(payments) == 0 {
return payments
}
out := make([]domain.SalePayment, len(payments))
copy(out, payments)

rawMaster := ""
if masterBank != nil {
rawMaster = strings.TrimSpace(*masterBank)
}
if rawMaster == "" {
return out
}

perMethodBanks := map[string][]string{}
hasTagged := false
for _, part := range strings.Split(rawMaster, "|") {
part = strings.TrimSpace(part)
if k, v, ok := strings.Cut(part, ":"); ok {
mk := receiptNormPayMethod(k)
bv := cleanReceiptBankNameGo(v)
if mk != "" && bv != "" {
perMethodBanks[mk] = append(perMethodBanks[mk], bv)
hasTagged = true
}
}
}

if hasTagged {
usedIdx := map[string]int{}
for i := range out {
if out[i].NamaBank != nil && strings.TrimSpace(*out[i].NamaBank) != "" {
continue
}
mk := receiptNormPayMethod(out[i].PaymentMethod)
if list := perMethodBanks[mk]; len(list) > 0 {
idx := usedIdx[mk]
if idx >= len(list) {
idx = len(list) - 1
}
usedIdx[mk] = idx + 1
b := list[idx]
out[i].NamaBank = &b
}
}
return out
}

cleanMaster := cleanReceiptBankNameGo(rawMaster)
if cleanMaster == "" {
return out
}
for i := range out {
if out[i].NamaBank != nil && strings.TrimSpace(*out[i].NamaBank) != "" {
continue
}
mk := receiptNormPayMethod(out[i].PaymentMethod)
if mk == domain.PaymentMethodCreditCard ||
mk == domain.PaymentMethodDebitCard ||
mk == domain.PaymentMethodTransfer ||
mk == domain.PaymentMethodEWallet {
b := cleanMaster
out[i].NamaBank = &b
}
}
return out
}