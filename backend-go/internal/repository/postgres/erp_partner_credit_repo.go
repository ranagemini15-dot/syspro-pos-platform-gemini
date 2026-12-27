package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func (r *ERPWorkflowRepository) ListCustomerCreditProfiles(ctx context.Context, search, segment string, onlyHold bool, limit int) ([]domain.CustomerCreditProfile, error) {
	tenantID := resolveERPTenantID(ctx)
	if limit <= 0 || limit > 300 {
		limit = 100
	}

	conds := []string{"(c.tenant_id IS NULL OR c.tenant_id = $1)"}
	args := []any{tenantID}
	idx := 2

	if v := strings.TrimSpace(search); v != "" {
		conds = append(conds, fmt.Sprintf("(c.kode_customer ILIKE $%d OR c.nama_customer ILIKE $%d OR COALESCE(c.telepon_customer,'') ILIKE $%d OR COALESCE(c.npwp,'') ILIKE $%d)", idx, idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	if v := strings.ToUpper(strings.TrimSpace(segment)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(COALESCE(c.customer_segment, 'RETAIL')) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if onlyHold {
		conds = append(conds, "COALESCE(c.is_credit_hold, FALSE) = TRUE")
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			c.customer_id,
			c.kode_customer,
			c.nama_customer,
			COALESCE(c.telepon_customer, ''),
			COALESCE(c.customer_segment, 'RETAIL'),
			COALESCE(c.credit_limit, 0)::float8,
			COALESCE(c.payment_term_days, 0),
			COALESCE(c.is_credit_hold, FALSE),
			COALESCE(c.credit_hold_reason, ''),
			COALESCE(c.npwp, ''),
			COALESCE(c.is_pkp, FALSE),
			c.default_price_list_id,
			COALESCE(ar.open_ar, 0)::float8
		FROM public.t_customer c
		LEFT JOIN (
			SELECT oi.partner_id, SUM(oi.remaining_amount) AS open_ar
			FROM public.t_acc_open_item oi
			WHERE oi.tenant_id = $1
			  AND UPPER(oi.partner_type) = 'CUSTOMER'
			  AND oi.status IN ('OPEN', 'PARTIAL')
			GROUP BY oi.partner_id
		) ar ON ar.partner_id = c.kode_customer
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY COALESCE(c.is_credit_hold, FALSE) DESC, COALESCE(c.credit_limit, 0) DESC, c.nama_customer ASC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.CustomerCreditProfile
	for rows.Next() {
		var p domain.CustomerCreditProfile
		if err := rows.Scan(
			&p.CustomerID, &p.KodeCustomer, &p.NamaCustomer, &p.TeleponCustomer,
			&p.CustomerSegment, &p.CreditLimit, &p.PaymentTermDays,
			&p.IsCreditHold, &p.CreditHoldReason, &p.NPWP, &p.IsPKP,
			&p.DefaultPriceListID, &p.OpenARBalance,
		); err != nil {
			return nil, err
		}
		if p.CreditLimit > 0 {
			p.AvailableCredit = p.CreditLimit - p.OpenARBalance
		}
		out = append(out, p)
	}
	if out == nil {
		out = []domain.CustomerCreditProfile{}
	}
	return out, rows.Err()
}

func (r *ERPWorkflowRepository) GetCustomerCreditProfileByID(ctx context.Context, customerID int64) (*domain.CustomerCreditProfile, error) {
	tenantID := resolveERPTenantID(ctx)
	var p domain.CustomerCreditProfile
	err := r.pool.QueryRow(ctx, `
		SELECT
			c.customer_id,
			c.kode_customer,
			c.nama_customer,
			COALESCE(c.telepon_customer, ''),
			COALESCE(c.customer_segment, 'RETAIL'),
			COALESCE(c.credit_limit, 0)::float8,
			COALESCE(c.payment_term_days, 0),
			COALESCE(c.is_credit_hold, FALSE),
			COALESCE(c.credit_hold_reason, ''),
			COALESCE(c.npwp, ''),
			COALESCE(c.is_pkp, FALSE),
			c.default_price_list_id,
			COALESCE((
				SELECT SUM(oi.remaining_amount)
				FROM public.t_acc_open_item oi
				WHERE oi.tenant_id = $2
				  AND UPPER(oi.partner_type) = 'CUSTOMER'
				  AND oi.partner_id = c.kode_customer
				  AND oi.status IN ('OPEN', 'PARTIAL')
			), 0)::float8
		FROM public.t_customer c
		WHERE c.customer_id = $1 AND (c.tenant_id IS NULL OR c.tenant_id = $2)
	`, customerID, tenantID).Scan(
		&p.CustomerID, &p.KodeCustomer, &p.NamaCustomer, &p.TeleponCustomer,
		&p.CustomerSegment, &p.CreditLimit, &p.PaymentTermDays,
		&p.IsCreditHold, &p.CreditHoldReason, &p.NPWP, &p.IsPKP,
		&p.DefaultPriceListID, &p.OpenARBalance,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if p.CreditLimit > 0 {
		p.AvailableCredit = p.CreditLimit - p.OpenARBalance
	}
	return &p, nil
}

func (r *ERPWorkflowRepository) UpdateCustomerCreditProfile(ctx context.Context, customerID int64, in domain.CustomerCreditUpdateInput) (*domain.CustomerCreditProfile, error) {
	tenantID := resolveERPTenantID(ctx)
	seg := strings.ToUpper(strings.TrimSpace(in.CustomerSegment))
	if seg == "" {
		seg = "RETAIL"
	}
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_customer
		SET credit_limit = $1,
			payment_term_days = $2,
			is_credit_hold = $3,
			credit_hold_reason = NULLIF($4, ''),
			npwp = NULLIF($5, ''),
			is_pkp = $6,
			customer_segment = $7,
			default_price_list_id = $8
		WHERE customer_id = $9 AND (tenant_id IS NULL OR tenant_id = $10)
	`,
		in.CreditLimit, in.PaymentTermDays, in.IsCreditHold, strings.TrimSpace(in.CreditHoldReason),
		strings.TrimSpace(in.NPWP), in.IsPKP, seg, in.DefaultPriceListID,
		customerID, tenantID,
	)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrNotFound
	}
	return r.GetCustomerCreditProfileByID(ctx, customerID)
}

func (r *ERPWorkflowRepository) ListSupplierTaxProfiles(ctx context.Context, search string, limit int) ([]domain.SupplierTaxBankProfile, error) {
	tenantID := resolveERPTenantID(ctx)
	if limit <= 0 || limit > 300 {
		limit = 100
	}

	conds := []string{"(s.tenant_id IS NULL OR s.tenant_id = $1)"}
	args := []any{tenantID}
	idx := 2

	if v := strings.TrimSpace(search); v != "" {
		conds = append(conds, fmt.Sprintf("(s.kode_suplier ILIKE $%d OR s.nama_suplier ILIKE $%d OR COALESCE(s.npwp,'') ILIKE $%d OR COALESCE(s.bank_account_no,'') ILIKE $%d)", idx, idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			s.kode_suplier,
			s.nama_suplier,
			COALESCE(s.kota_suplier, ''),
			COALESCE(s.telepon_suplier, ''),
			COALESCE(s.payment_terms_days, 30),
			COALESCE(s.npwp, ''),
			COALESCE(s.is_pkp, FALSE),
			COALESCE(s.default_wht_code, 'NONE'),
			COALESCE(s.default_wht_rate, 0)::float8,
			COALESCE(s.bank_name, ''),
			COALESCE(s.bank_account_no, ''),
			COALESCE(s.bank_account_name, ''),
			COALESCE(s.credit_limit, 0)::float8,
			COALESCE(ap.open_ap, 0)::float8
		FROM public.t_suplier s
		LEFT JOIN (
			SELECT oi.partner_id, SUM(oi.remaining_amount) AS open_ap
			FROM public.t_acc_open_item oi
			WHERE oi.tenant_id = $1
			  AND UPPER(oi.partner_type) = 'SUPPLIER'
			  AND oi.status IN ('OPEN', 'PARTIAL')
			GROUP BY oi.partner_id
		) ap ON ap.partner_id = s.kode_suplier
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY s.nama_suplier ASC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.SupplierTaxBankProfile
	for rows.Next() {
		var p domain.SupplierTaxBankProfile
		if err := rows.Scan(
			&p.KodeSuplier, &p.NamaSuplier, &p.KotaSuplier, &p.TeleponSuplier,
			&p.PaymentTermsDays, &p.NPWP, &p.IsPKP,
			&p.DefaultWHTCode, &p.DefaultWHTRate,
			&p.BankName, &p.BankAccountNo, &p.BankAccountName,
			&p.CreditLimit, &p.OpenAPBalance,
		); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	if out == nil {
		out = []domain.SupplierTaxBankProfile{}
	}
	return out, rows.Err()
}

func (r *ERPWorkflowRepository) UpdateSupplierTaxProfile(ctx context.Context, kodeSuplier string, in domain.SupplierTaxBankUpdateInput) (*domain.SupplierTaxBankProfile, error) {
	tenantID := resolveERPTenantID(ctx)
	code := strings.TrimSpace(kodeSuplier)
	wht := strings.ToUpper(strings.TrimSpace(in.DefaultWHTCode))
	if wht == "" {
		wht = "NONE"
	}
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_suplier
		SET npwp = NULLIF($1, ''),
			is_pkp = $2,
			default_wht_code = $3,
			default_wht_rate = $4,
			bank_name = NULLIF($5, ''),
			bank_account_no = NULLIF($6, ''),
			bank_account_name = NULLIF($7, ''),
			credit_limit = $8
		WHERE kode_suplier = $9 AND (tenant_id IS NULL OR tenant_id = $10)
	`,
		strings.TrimSpace(in.NPWP), in.IsPKP, wht, in.DefaultWHTRate,
		strings.TrimSpace(in.BankName), strings.TrimSpace(in.BankAccountNo), strings.TrimSpace(in.BankAccountName),
		in.CreditLimit, code, tenantID,
	)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrNotFound
	}
	list, err := r.ListSupplierTaxProfiles(ctx, code, 50)
	if err != nil {
		return nil, err
	}
	for i := range list {
		if strings.EqualFold(list[i].KodeSuplier, code) {
			return &list[i], nil
		}
	}
	return nil, domain.ErrNotFound
}
