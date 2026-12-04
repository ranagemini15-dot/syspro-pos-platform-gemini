package postgres

import (
	"context"
	"crypto/md5"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"

	"syspro-pos/backend/internal/domain"
)

func (r *BackofficeRepository) ListStockLocations(ctx context.Context, kodeCabang string) ([]domain.StockLocationRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT sl.kode_cabang, sl.kode_produk, p.kode_barcode, COALESCE(p.nama_produk, sl.kode_produk),
		       COALESCE(sl.qty_fisik, 0)::float8, COALESCE(sl.qty_booked, 0)::float8,
		       (COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0))::float8,
		       sl.rak_display, COALESCE(p.harga, 0)::float8
		FROM public.t_stok_lokasi sl
		LEFT JOIN public.t_produk p ON p.kode_produk = sl.kode_produk
		WHERE $1 = '' OR LOWER(sl.kode_cabang) = LOWER($1)
		ORDER BY sl.kode_cabang ASC, p.nama_produk ASC
		LIMIT 5000
	`, strings.TrimSpace(kodeCabang))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.StockLocationRow, 0)
	for rows.Next() {
		var row domain.StockLocationRow
		if err := rows.Scan(&row.KodeCabang, &row.KodeProduk, &row.KodeBarcode, &row.NamaProduk, &row.QtyFisik, &row.QtyBooked, &row.QtyAvailable, &row.RakDisplay, &row.Harga); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if len(out) == 0 {
		pRows, pErr := r.pool.Query(ctx, `
			SELECT COALESCE(sp.kode_pameran, 'PAMERAN'), sp.kode_barang, p.kode_barcode,
			       COALESCE(p.nama_produk, sp.kode_barang),
			       COALESCE(sp.jumlah, 0)::float8, 0::float8, COALESCE(sp.jumlah, 0)::float8,
			       NULL::text, COALESCE(p.harga, 0)::float8
			FROM public.t_stok_pameran sp
			LEFT JOIN public.t_produk p ON p.kode_produk = sp.kode_barang
			WHERE $1 = '' OR LOWER(COALESCE(sp.kode_pameran, '')) = LOWER($1)
			ORDER BY sp.jumlah DESC, p.nama_produk ASC
			LIMIT 5000
		`, strings.TrimSpace(kodeCabang))
		if pErr == nil {
			defer pRows.Close()
			for pRows.Next() {
				var row domain.StockLocationRow
				if pRows.Scan(&row.KodeCabang, &row.KodeProduk, &row.KodeBarcode, &row.NamaProduk, &row.QtyFisik, &row.QtyBooked, &row.QtyAvailable, &row.RakDisplay, &row.Harga) == nil {
					out = append(out, row)
				}
			}
		}
	}
	return out, nil
}

func (r *BackofficeRepository) ListStockHistory(ctx context.Context, kodePameran string) ([]domain.StockHistoryRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(TO_CHAR(h.tanggal, 'YYYY-MM-DD HH24:MI'), ''),
		       COALESCE(h.no_transaksi, ''), COALESCE(h.kode_pameran, ''),
		       COALESCE(h.kode_produk, ''), COALESCE(p.nama_produk, h.kode_produk, ''),
		       COALESCE(h.jumlah, 0)::float8, COALESCE(h.keterangan, '')
		FROM public.t_stok_histori h
		LEFT JOIN public.t_produk p ON p.kode_produk = h.kode_produk
		WHERE $1 = '' OR LOWER(COALESCE(h.kode_pameran, '')) = LOWER($1)
		ORDER BY h.tanggal DESC NULLS LAST
		LIMIT 200
	`, strings.TrimSpace(kodePameran))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.StockHistoryRow, 0)
	for rows.Next() {
		var row domain.StockHistoryRow
		if err := rows.Scan(&row.Tanggal, &row.NoTransaksi, &row.KodePameran, &row.KodeProduk, &row.NamaProduk, &row.Jumlah, &row.Keterangan); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListPurchases(ctx context.Context) ([]domain.PembelianRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(no_faktur_beli, ''), COALESCE(TO_CHAR(tanggal, 'YYYY-MM-DD'), ''),
		       COALESCE(kode_cabang, ''), COALESCE(total_item, 0)::float8,
		       COALESCE(total_harga, 0)::float8, COALESCE(status, ''),
		       COALESCE(keterangan, ''), COALESCE(user_entry, '')
		FROM public.t_pembelian
		ORDER BY tanggal DESC NULLS LAST
		LIMIT 200
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.PembelianRow, 0)
	for rows.Next() {
		var row domain.PembelianRow
		if err := rows.Scan(&row.NoFakturBeli, &row.Tanggal, &row.KodeCabang, &row.TotalItem, &row.TotalHarga, &row.Status, &row.Keterangan, &row.UserEntry); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListReturns(ctx context.Context) ([]domain.ReturRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(nomor_retur, ''), COALESCE(TO_CHAR(tanggal, 'YYYY-MM-DD'), ''),
		       COALESCE(kode_pameran, ''), COALESCE(remark, ''), COALESCE(user_entry, '')
		FROM public.t_retur_master
		ORDER BY tanggal DESC NULLS LAST
		LIMIT 200
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.ReturRow, 0)
	for rows.Next() {
		var row domain.ReturRow
		if err := rows.Scan(&row.NomorRetur, &row.Tanggal, &row.KodePameran, &row.Remark, &row.UserEntry); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListSystemLogs(ctx context.Context) ([]domain.SystemLogRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(log_id, id, 0),
		       COALESCE(TO_CHAR(COALESCE(log_time, created_at), 'YYYY-MM-DD HH24:MI:SS'), ''),
		       COALESCE(username, ''),
		       COALESCE(module_name, ''),
		       COALESCE(event_category, ''),
		       COALESCE(event_description, ''),
		       COALESCE(error_message, '')
		FROM public.t_system_log
		ORDER BY COALESCE(log_time, created_at) DESC NULLS LAST
		LIMIT 150
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.SystemLogRow, 0)
	for rows.Next() {
		var row domain.SystemLogRow
		if err := rows.Scan(&row.LogID, &row.LogTime, &row.Username, &row.ModuleName, &row.EventCategory, &row.Description, &row.ErrorMessage); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func verifyStoredPassword(plain string, candidates ...*string) bool {
	isHex := func(s string) bool {
		for i := 0; i < len(s); i++ {
			c := s[i]
			if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
				return false
			}
		}
		return true
	}
	for _, candidate := range candidates {
		if candidate == nil || strings.TrimSpace(*candidate) == "" {
			continue
		}
		stored := strings.TrimSpace(*candidate)
		if strings.HasPrefix(stored, "$2a$") || strings.HasPrefix(stored, "$2b$") || strings.HasPrefix(stored, "$2y$") {
			if bcrypt.CompareHashAndPassword([]byte(stored), []byte(plain)) == nil {
				return true
			}
		} else if len(stored) == 64 && isHex(stored) {
			sum := sha256.Sum256([]byte(plain))
			if subtle.ConstantTimeCompare([]byte(strings.ToLower(stored)), []byte(hex.EncodeToString(sum[:]))) == 1 {
				return true
			}
		} else if len(stored) == 32 && isHex(stored) {
			sum := md5.Sum([]byte(plain))
			if subtle.ConstantTimeCompare([]byte(strings.ToLower(stored)), []byte(hex.EncodeToString(sum[:]))) == 1 {
				return true
			}
		} else if subtle.ConstantTimeCompare([]byte(stored), []byte(plain)) == 1 {
			return true
		}
	}
	return false
}

// ChangeOwnPassword ports frmChangePassword securely using bcrypt.
func (r *BackofficeRepository) ChangeOwnPassword(ctx context.Context, userID int64, oldPassword, newPassword, actor string) error {
	oldPw := strings.TrimSpace(oldPassword)
	newPw := strings.TrimSpace(newPassword)
	if len(newPw) < 4 {
		return fmt.Errorf("%w: password baru minimal 4 karakter", domain.ErrInvalidInput)
	}
	if oldPw == newPw {
		return fmt.Errorf("%w: password baru tidak boleh sama dengan password lama", domain.ErrInvalidInput)
	}

	var pwHash, pwLegacy *string
	err := r.pool.QueryRow(ctx, `
		SELECT password_hash, password
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1
	`, fmt.Sprintf("%d", userID)).Scan(&pwHash, &pwLegacy)
	if err != nil {
		if err == pgx.ErrNoRows {
			return domain.ErrNotFound
		}
		return err
	}

	if !verifyStoredPassword(oldPw, pwHash, pwLegacy) {
		return fmt.Errorf("%w: password lama tidak sesuai", domain.ErrInvalidCredentials)
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(newPw), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	hashedStr := string(hashed)
	_, err = r.pool.Exec(ctx, `
		UPDATE public.t_user
		SET password_hash = $2,
		    password = LEFT($2, 60),
		    updated_by = $3,
		    updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, fmt.Sprintf("%d", userID), hashedStr, truncateString(actor, 50))
	return err
}

// ChangeOwnPIN allows a logged-in user to update their 6-digit POS quick-login PIN after verifying current password.
func (r *BackofficeRepository) ChangeOwnPIN(ctx context.Context, userID int64, currentPassword, newPin, actor string) error {
	pin := strings.TrimSpace(newPin)
	if len(pin) != 6 {
		return fmt.Errorf("%w: PIN kasir harus tepat 6 digit angka", domain.ErrInvalidInput)
	}
	for i := 0; i < len(pin); i++ {
		if pin[i] < '0' || pin[i] > '9' {
			return fmt.Errorf("%w: PIN kasir hanya boleh berisi angka (0-9)", domain.ErrInvalidInput)
		}
	}

	uidStr := fmt.Sprintf("%d", userID)
	var pwHash, pwLegacy *string
	err := r.pool.QueryRow(ctx, `
		SELECT password_hash, password
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1
	`, uidStr).Scan(&pwHash, &pwLegacy)
	if err != nil {
		if err == pgx.ErrNoRows {
			return domain.ErrNotFound
		}
		return err
	}

	if !verifyStoredPassword(strings.TrimSpace(currentPassword), pwHash, pwLegacy) {
		return fmt.Errorf("%w: password saat ini tidak sesuai", domain.ErrInvalidCredentials)
	}

	var existingUser string
	dupErr := r.pool.QueryRow(ctx, `
		SELECT COALESCE(user_name, '')
		FROM public.t_user
		WHERE BTRIM(COALESCE(pin_code, '')) = $1
		  AND BTRIM(user_id::text) <> $2
		  AND `+sqlBoolExpr("active")+`
		LIMIT 1
	`, pin, uidStr).Scan(&existingUser)
	if dupErr == nil && existingUser != "" {
		return fmt.Errorf("%w: PIN 6 digit tersebut sudah digunakan oleh user lain, silakan pilih kombinasi lain", domain.ErrInvalidInput)
	}

	_, err = r.pool.Exec(ctx, `
		UPDATE public.t_user
		SET pin_code = $2,
		    updated_by = $3,
		    updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, uidStr, pin, truncateString(actor, 50))
	return err
}
