package postgres

import (
	"context"
	"regexp"
	"strings"

	"syspro-pos/backend/internal/domain"
)

var (
	reNonDigits = regexp.MustCompile(`\D+`)
	reMultiWS   = regexp.MustCompile(`\s+`)
)

// NormalizeCustomerUpsert cleans customer code, name, phone masking, and remark before saving.
func (r *BackofficeRepository) NormalizeCustomerUpsert(in *domain.CustomerUpsertInput) {
	if in == nil {
		return
	}
	in.KodeCustomer = strings.TrimSpace(in.KodeCustomer)
	in.NamaCustomer = reMultiWS.ReplaceAllString(strings.TrimSpace(in.NamaCustomer), " ")
	in.AlamatCustomer = strings.TrimSpace(in.AlamatCustomer)

	// Normalisasi Telepon/WA: buang masking (-, _, spasi), ubah 628... -> 08..., kosongkan jika < 9 digit
	digits := reNonDigits.ReplaceAllString(strings.TrimSpace(in.TeleponCustomer), "")
	switch {
	case len(digits) < 9:
		in.TeleponCustomer = ""
	case strings.HasPrefix(digits, "62") && len(digits) >= 10:
		in.TeleponCustomer = "0" + digits[2:]
	default:
		in.TeleponCustomer = digits
	}

	// Batasi remark sesuai VARCHAR(40) di public.t_customer
	rem := []rune(strings.TrimSpace(in.Remark))
	if len(rem) > 40 {
		rem = rem[:40]
	}
	in.Remark = string(rem)
}

// GetCustomerCodeByID returns existing kode_customer before an edit so code changes can cascade.
func (r *BackofficeRepository) GetCustomerCodeByID(ctx context.Context, customerID int64) (string, error) {
	if customerID <= 0 {
		return "", nil
	}
	var code string
	err := r.pool.QueryRow(ctx, `SELECT COALESCE(kode_customer, '') FROM public.t_customer WHERE customer_id = $1 LIMIT 1`, customerID).Scan(&code)
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(code), nil
}

// SyncCustomerCodeInSales cascades kode_customer rename (e.g. CST-... -> NIK) to sales history.
func (r *BackofficeRepository) SyncCustomerCodeInSales(ctx context.Context, oldCode, newCode string) error {
	oldClean := strings.TrimSpace(oldCode)
	newClean := strings.TrimSpace(newCode)
	if oldClean == "" || newClean == "" || strings.EqualFold(oldClean, newClean) {
		return nil
	}
	_, err := r.pool.Exec(ctx, `
UPDATE public.t_penjualan_master
SET cust_kode = $2
WHERE LOWER(BTRIM(COALESCE(cust_kode, ''))) = LOWER($1)
`, oldClean, newClean)
	return err
}
