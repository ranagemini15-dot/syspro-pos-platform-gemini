package postgres

import (
	"context"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

// GetSalesDetailGridReport returns the 14-column line-item "LAPORAN PENJUALAN TOKO" grid
// matching the Excel format (Nomor Transaksi, Tanggal, Kode Event, Nama Sales, Kategori Customer,
// Nama Customer, Kode Barang, Nama Barang, Qty, Harga, Diskon %, Total, Nama Suplier, Payment Type),
// with optional Return rows appended at the bottom.
// Built with strict tenant_id isolation, WIB dates, and DISTINCT ON anti-fan-out guards.
func (r *BackofficeRepository) GetSalesDetailGridReport(
	ctx context.Context,
	f domain.SalesDetailGridFilter,
) (*domain.SalesDetailGridResult, error) {
	start, end := normalizeDateRange(f.StartDate, f.EndDate)
	kp := strings.TrimSpace(f.KodePameran)
	sup := strings.TrimSpace(f.KodeSuplier)
	ev := strings.TrimSpace(f.KodeEvent)
	pm := strings.ToLower(strings.TrimSpace(f.PaymentMethod))
	q := strings.TrimSpace(f.Query)
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	query := `
		WITH event_dedup AS (
			SELECT DISTINCT ON (LOWER(BTRIM(COALESCE(kode_event, ''))))
				LOWER(BTRIM(COALESCE(kode_event, ''))) AS ev_key,
				kode_event,
				nama_event,
				event_sls_id
			FROM public.t_event
			WHERE NULLIF(BTRIM(COALESCE(kode_event, '')), '') IS NOT NULL
			  AND ($8::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $8::bigint)
			ORDER BY LOWER(BTRIM(COALESCE(kode_event, ''))), event_id DESC
		),
		cust_dedup AS (
			SELECT DISTINCT ON (LOWER(BTRIM(COALESCE(kode_customer, ''))))
				LOWER(BTRIM(COALESCE(kode_customer, ''))) AS cust_key,
				nama_customer,
				is_employee,
				is_institution,
				is_member
			FROM public.t_customer
			WHERE NULLIF(BTRIM(COALESCE(kode_customer, '')), '') IS NOT NULL
			ORDER BY LOWER(BTRIM(COALESCE(kode_customer, ''))), customer_id DESC
		),
		sup_dedup AS (
			SELECT DISTINCT ON (LOWER(BTRIM(COALESCE(kode_suplier, ''))))
				LOWER(BTRIM(COALESCE(kode_suplier, ''))) AS sup_key,
				kode_suplier,
				nama_suplier
			FROM public.t_suplier
			WHERE NULLIF(BTRIM(COALESCE(kode_suplier, '')), '') IS NOT NULL
			ORDER BY LOWER(BTRIM(COALESCE(kode_suplier, ''))), kode_suplier ASC
		),
		pay_agg AS (
			SELECT
				p.kode_penjualan,
				STRING_AGG(DISTINCT LOWER(BTRIM(COALESCE(NULLIF(p.payment_method, ''), 'cash'))), ',') AS raw_methods,
				STRING_AGG(DISTINCT
					CASE LOWER(BTRIM(COALESCE(NULLIF(p.payment_method, ''), 'cash')))
						WHEN 'cash' THEN 'Cash Payment'
						WHEN 'tunai' THEN 'Cash Payment'
						WHEN 'qris' THEN 'QRIS'
						WHEN 'transfer' THEN 'Bank Transfer'
						WHEN 'bank_transfer' THEN 'Bank Transfer'
						WHEN 'tf' THEN 'Bank Transfer'
						WHEN 'debit' THEN 'Debit Card'
						WHEN 'credit' THEN 'Credit Card'
						WHEN 'deduksi' THEN 'Deduksi'
						WHEN 'voucher' THEN 'Voucher'
						ELSE INITCAP(REPLACE(BTRIM(COALESCE(NULLIF(p.payment_method, ''), 'Cash Payment')), '_', ' '))
					END,
					' + '
				) AS pay_label
			FROM public.t_payment p
			WHERE LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
			GROUP BY p.kode_penjualan
		),
		sale_rows AS (
			SELECT
				1 AS sort_group,
				'SALE'::text AS row_type,
				COALESCE(m.kode_penjualan, '') AS nomor_transaksi,
				COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) AS tx_date,
				COALESCE(NULLIF(BTRIM(ev.nama_event), ''), NULLIF(BTRIM(m.event_code), ''), '') AS kode_event,
				COALESCE(NULLIF(BTRIM(m.event_code), ''), '') AS event_code_raw,
				COALESCE(NULLIF(BTRIM(sc.nama_customer), ''), NULLIF(BTRIM(s.employee_id), ''), '') AS nama_sales,
				CASE
					WHEN UPPER(BTRIM(COALESCE(c.is_employee::text, 'N'))) IN ('Y', '1', 'TRUE', 'T') THEN 'Pegawai'
					WHEN UPPER(BTRIM(COALESCE(c.is_institution::text, 'N'))) IN ('Y', '1', 'TRUE', 'T') THEN 'Institusi'
					WHEN UPPER(BTRIM(COALESCE(c.is_member::text, 'N'))) IN ('Y', '1', 'TRUE', 'T') THEN 'Member'
					ELSE 'Umum'
				END AS kategori_customer,
				COALESCE(NULLIF(BTRIM(m.cust_name), ''), NULLIF(BTRIM(c.nama_customer), ''), 'Umum') AS nama_customer,
				COALESCE(d.kode_produk, '') AS kode_barang,
				COALESCE(NULLIF(BTRIM(p.nama_produk), ''), d.kode_produk, '') AS nama_barang,
				COALESCE(d.jumlah, 0)::float8 AS qty,
				COALESCE(d.harga, 0)::float8 AS harga,
				COALESCE(d.diskon_persen, 0)::float8 AS diskon_persen,
				COALESCE(d.total, COALESCE(d.jumlah, 0) * COALESCE(d.harga, 0))::float8 AS total,
				COALESCE(UPPER(BTRIM(p.kode_suplier)), '') AS kode_suplier,
				COALESCE(NULLIF(BTRIM(sup.nama_suplier), ''), NULLIF(BTRIM(p.nama_suplier), ''), NULLIF(BTRIM(p.kode_suplier), ''), '') AS nama_suplier,
				COALESCE(NULLIF(BTRIM(pa.pay_label), ''), 'Cash Payment') AS payment_type,
				COALESCE(pa.raw_methods, 'cash') AS raw_methods,
				COALESCE(m.kode_pameran, '') AS kode_pameran,
				COALESCE(d.seq, 0)::int AS seq
			FROM public.t_penjualan_detail d
			INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
			LEFT JOIN public.t_produk p ON p.kode_produk = d.kode_produk
			LEFT JOIN sup_dedup sup ON sup.sup_key = LOWER(BTRIM(COALESCE(p.kode_suplier, '')))
			LEFT JOIN event_dedup ev ON ev.ev_key = LOWER(BTRIM(COALESCE(m.event_code, '')))
			LEFT JOIN public.t_sales s ON s.sales_id = COALESCE(m.pic_event_id, ev.event_sls_id, 0) AND COALESCE(m.pic_event_id, ev.event_sls_id, 0) > 0
			LEFT JOIN public.t_customer sc ON sc.customer_id = s.customer_id
			LEFT JOIN cust_dedup c ON c.cust_key = LOWER(BTRIM(COALESCE(m.cust_kode, '')))
			LEFT JOIN pay_agg pa ON pa.kode_penjualan = m.kode_penjualan
			WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
			  AND COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
			  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
			  AND ($4 = '' OR LOWER(BTRIM(COALESCE(p.kode_suplier, ''))) = LOWER($4) OR LOWER(COALESCE(sup.nama_suplier, p.nama_suplier, '')) ILIKE '%' || LOWER($4) || '%')
			  AND ($5 = '' OR LOWER(BTRIM(COALESCE(m.event_code, ''))) = LOWER($5) OR LOWER(COALESCE(ev.nama_event, '')) ILIKE '%' || LOWER($5) || '%')
			  AND ($6 = '' OR LOWER(COALESCE(pa.raw_methods, 'cash')) LIKE '%' || $6 || '%' OR LOWER(COALESCE(pa.pay_label, '')) LIKE '%' || $6 || '%')
			  AND ($8::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $8::bigint)
		),
		return_rows AS (
			SELECT
				2 AS sort_group,
				'RETURN'::text AS row_type,
				COALESCE(rm.nomor_retur, '') AS nomor_transaksi,
				rm.tanggal::date AS tx_date,
				''::text AS kode_event,
				''::text AS event_code_raw,
				''::text AS nama_sales,
				''::text AS kategori_customer,
				''::text AS nama_customer,
				COALESCE(rd.kode_produk, '') AS kode_barang,
				COALESCE(NULLIF(BTRIM(p.nama_produk), ''), rd.kode_produk, '') AS nama_barang,
				COALESCE(rd.jumlah, 0)::float8 AS qty,
				0::float8 AS harga,
				0::float8 AS diskon_persen,
				0::float8 AS total,
				COALESCE(UPPER(BTRIM(p.kode_suplier)), '') AS kode_suplier,
				COALESCE(NULLIF(BTRIM(sup.nama_suplier), ''), NULLIF(BTRIM(p.nama_suplier), ''), NULLIF(BTRIM(p.kode_suplier), ''), '') AS nama_suplier,
				COALESCE(NULLIF(BTRIM(rm.remark), ''), 'Retur/sponsor') AS payment_type,
				'retur'::text AS raw_methods,
				COALESCE(rm.kode_pameran, '') AS kode_pameran,
				COALESCE(rd.seq, 0)::int AS seq
			FROM public.t_retur_detail rd
			INNER JOIN public.t_retur_master rm ON rm.nomor_retur = rd.nomor_retur
			LEFT JOIN public.t_produk p ON p.kode_produk = rd.kode_produk
			LEFT JOIN sup_dedup sup ON sup.sup_key = LOWER(BTRIM(COALESCE(p.kode_suplier, '')))
			WHERE $9::boolean = TRUE
			  AND rm.tanggal::date BETWEEN $1::date AND $2::date
			  AND ($3 = '' OR LOWER(COALESCE(rm.kode_pameran, '')) = LOWER($3))
			  AND ($4 = '' OR LOWER(BTRIM(COALESCE(p.kode_suplier, ''))) = LOWER($4) OR LOWER(COALESCE(sup.nama_suplier, p.nama_suplier, '')) ILIKE '%' || LOWER($4) || '%')
			  AND $5 = ''
			  AND ($6 = '' OR $6 = 'retur' OR LOWER(COALESCE(rm.remark, 'retur/sponsor')) LIKE '%' || $6 || '%')
		),
		combined AS (
			SELECT * FROM sale_rows
			UNION ALL
			SELECT * FROM return_rows
		)
		SELECT
			row_type,
			nomor_transaksi,
			TO_CHAR(tx_date, 'YYYY-MM-DD') AS tanggal_iso,
			TO_CHAR(tx_date, 'DD/MM/YYYY') AS tanggal_id,
			kode_event,
			event_code_raw,
			nama_sales,
			kategori_customer,
			nama_customer,
			kode_barang,
			nama_barang,
			qty,
			harga,
			diskon_persen,
			total,
			kode_suplier,
			nama_suplier,
			payment_type,
			kode_pameran,
			seq
		FROM combined
		WHERE (
			$7 = ''
			OR nomor_transaksi ILIKE '%' || $7 || '%'
			OR kode_event ILIKE '%' || $7 || '%'
			OR nama_sales ILIKE '%' || $7 || '%'
			OR nama_customer ILIKE '%' || $7 || '%'
			OR kode_barang ILIKE '%' || $7 || '%'
			OR nama_barang ILIKE '%' || $7 || '%'
			OR nama_suplier ILIKE '%' || $7 || '%'
			OR payment_type ILIKE '%' || $7 || '%'
		)
		ORDER BY sort_group ASC, tx_date ASC, nomor_transaksi ASC, seq ASC, kode_barang ASC
		LIMIT 5000
	`

	rows, err := r.pool.Query(ctx, query, start, end, kp, sup, ev, pm, q, tenantFilter, f.IncludeReturns)
	if err != nil {
		return nil, fmt.Errorf("sales detail grid report: %w", err)
	}
	defer rows.Close()

	res := &domain.SalesDetailGridResult{
		StartDate: start,
		EndDate:   end,
		Items:     make([]domain.SalesDetailGridRow, 0),
	}
	txSet := make(map[string]struct{})

	for rows.Next() {
		var row domain.SalesDetailGridRow
		if err := rows.Scan(
			&row.RowType,
			&row.NomorTransaksi,
			&row.Tanggal,
			&row.TanggalID,
			&row.KodeEvent,
			&row.EventCodeRaw,
			&row.NamaSales,
			&row.KategoriCustomer,
			&row.NamaCustomer,
			&row.KodeBarang,
			&row.NamaBarang,
			&row.Qty,
			&row.Harga,
			&row.DiskonPersen,
			&row.Total,
			&row.KodeSuplier,
			&row.NamaSuplier,
			&row.PaymentType,
			&row.KodePameran,
			&row.Seq,
		); err != nil {
			return nil, fmt.Errorf("scan sales detail grid row: %w", err)
		}
		res.Items = append(res.Items, row)
		if row.RowType == "SALE" {
			res.Summary.SaleRowCount++
			res.Summary.TotalSaleQty += row.Qty
			gross := row.Qty * row.Harga
			res.Summary.TotalGross += gross
			res.Summary.TotalNet += row.Total
			if disc := gross - row.Total; disc > 0 {
				res.Summary.TotalDiscount += disc
			}
			if row.NomorTransaksi != "" {
				txSet[row.NomorTransaksi] = struct{}{}
			}
		} else {
			res.Summary.ReturnRowCount++
			res.Summary.TotalReturnQty += row.Qty
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	res.Summary.TotalRows = len(res.Items)
	res.Summary.SaleTxCount = len(txSet)
	res.Summary.TotalGross = math.Round(res.Summary.TotalGross*100) / 100
	res.Summary.TotalDiscount = math.Round(res.Summary.TotalDiscount*100) / 100
	res.Summary.TotalNet = math.Round(res.Summary.TotalNet*100) / 100
	return res, nil
}
