package handler

import (
"bytes"
"strings"
)

func normPayMethodDP(raw string) string {
s := strings.ToLower(strings.TrimSpace(raw))
switch {
case s == "" || s == "cash" || s == "tunai" || s == "01":
return "cash"
case s == "credit_card" || s == "cc" || s == "02" || strings.Contains(s, "kredit") || strings.Contains(s, "credit"):
return "credit_card"
case s == "debit_card" || s == "dc" || s == "03" || strings.Contains(s, "debit"):
return "debit_card"
case s == "qris" || s == "06" || strings.Contains(s, "qris"):
return "qris"
case s == "deduksi" || s == "04" || strings.Contains(s, "deduksi") || strings.Contains(s, "potong") || strings.Contains(s, "payroll") || strings.Contains(s, "gaji"):
return "deduksi"
case s == "transfer" || s == "tf" || s == "05" || strings.Contains(s, "transfer") || strings.Contains(s, "va"):
return "transfer"
case s == "ewallet" || s == "ew" || s == "e-wallet" || strings.Contains(s, "wallet"):
return "ewallet"
default:
return s
}
}

func cleanBankNameDP(raw string) string {
s := strings.TrimSpace(raw)
if s == "" {
return ""
}
if idx := strings.Index(s, "->"); idx > 0 {
s = strings.TrimSpace(s[:idx])
}
up := strings.ToUpper(s)
for _, pfx := range []string{"PT. ", "PT "} {
if strings.HasPrefix(up, pfx) {
s = strings.TrimSpace(s[len(pfx):])
up = strings.ToUpper(s)
}
}
for _, sfx := range []string{" (PERSERO) TBK.", " (PERSERO) TBK", " TBK.", " TBK", " (PERSERO)"} {
if strings.HasSuffix(up, sfx) {
s = strings.TrimSpace(s[:len(s)-len(sfx)])
up = strings.ToUpper(s)
}
}
return strings.Join(strings.Fields(s), " ")
}

func formatPayLabelDP(rawMethod, bankName string) string {
m := normPayMethodDP(rawMethod)
b := cleanBankNameDP(bankName)
switch m {
case "cash":
return "Cash"
case "credit_card":
if b != "" {
return "CC (" + b + ")"
}
return "CC"
case "debit_card":
if b != "" {
return "Debit (" + b + ")"
}
return "Debit"
case "qris":
return "QRIS"
case "deduksi":
return "Deduksi"
case "transfer":
if b != "" {
return "Transfer (" + b + ")"
}
return "Transfer"
case "ewallet":
if b != "" {
return "E-Wallet (" + b + ")"
}
return "E-Wallet"
default:
return strings.ToUpper(strings.TrimSpace(rawMethod))
}
}

func writeDirectPrintPaymentLines(buf *bytes.Buffer, receipt map[string]any, width int) {
masterBank := strings.TrimSpace(mapString(receipt, "nama_bank"))
tagged := map[string][]string{}
hasTagged := false
if strings.Contains(masterBank, ":") {
for _, part := range strings.Split(masterBank, "|") {
if k, v, ok := strings.Cut(strings.TrimSpace(part), ":"); ok {
mk := normPayMethodDP(k)
bv := cleanBankNameDP(v)
if mk != "" && bv != "" {
tagged[mk] = append(tagged[mk], bv)
hasTagged = true
}
}
}
}

rawPayments, _ := receipt["payments"].([]any)
uangDiterima := mapFloat(receipt, "uang_diterima")
kembalian := mapFloat(receipt, "kembalian")

type row struct {
label  string
amount float64
isCash bool
isDed  bool
}
rows := make([]row, 0, len(rawPayments)+1)
usedTag := map[string]int{}

if len(rawPayments) == 0 {
amt := uangDiterima
if amt <= 0 {
amt = mapFloat(receipt, "grand_total")
}
rows = append(rows, row{label: "Cash", amount: amt, isCash: true})
} else {
isSingleCash := len(rawPayments) == 1
if isSingleCash {
if p0, ok := rawPayments[0].(map[string]any); ok {
isSingleCash = normPayMethodDP(mapString(p0, "payment_method")) == "cash"
} else {
isSingleCash = false
}
}
for _, rawP := range rawPayments {
p, ok := rawP.(map[string]any)
if !ok {
continue
}
m := normPayMethodDP(mapString(p, "payment_method"))
needsBank := m == "credit_card" || m == "debit_card" || m == "transfer" || m == "ewallet"
bank := cleanBankNameDP(mapString(p, "nama_bank"))
if bank == "" && needsBank {
if hasTagged {
if list := tagged[m]; len(list) > 0 {
idx := usedTag[m]
if idx >= len(list) {
idx = len(list) - 1
}
usedTag[m] = idx + 1
bank = list[idx]
}
} else if masterBank != "" {
bank = cleanBankNameDP(masterBank)
}
}
amt := mapFloat(p, "amount")
if isSingleCash && uangDiterima > 0 {
amt = uangDiterima
}
rows = append(rows, row{
label:  formatPayLabelDP(m, bank),
amount: amt,
isCash: m == "cash",
isDed:  m == "deduksi",
})
}
}

hasCash := false
isPureDeduksi := len(rows) > 0
for _, r := range rows {
if r.isCash {
hasCash = true
}
if !r.isDed {
isPureDeduksi = false
}
amtStr := formatIDRInt(r.amount)
if len(r.label)+1+len(amtStr) <= width {
buf.WriteString(padLR(r.label, amtStr, width))
} else {
lbl := r.label
if len(lbl) > width {
lbl = lbl[:width]
}
buf.WriteString(lbl + "\n")
buf.WriteString(padLR("  Bayar", amtStr, width))
}
}
if !isPureDeduksi {
if len(rows) > 1 {
buf.WriteString(padLR("Total Bayar", formatIDRInt(uangDiterima), width))
}
if hasCash || kembalian > 0 {
buf.WriteString(padLR("Kembali", formatIDRInt(kembalian), width))
}
}
}