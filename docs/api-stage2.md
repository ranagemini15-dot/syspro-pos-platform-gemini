# Dokumentasi API — Tahap 2 (Core POS Engine: Scan, Repricing, QRIS & Transaksi Atomik)

Semua endpoint di bawah ini memerlukan header `Authorization: Bearer <access_token>`.

## 1. Produk & Pelanggan
- **`GET /api/v1/pos/products/scan?code=5*20004224&kode_cabang=OUT01`**
  - Mendukung sintaks pengali `qty*barcode` (contoh `5*20004224` -> `qty: 5`, `code: "20004224"`).
  - Prioritas pencarian pada `t_produk` (`status_aktif = 'Y'`): `kode_barcode` -> `kode_isbn` -> `kode_produk`, dilengkapi informasi stok dari `t_stok_lokasi` (`qty_fisik`, `qty_booked`, `qty_available`, `rak_display`).
- **`GET /api/v1/pos/products/search?q=algoritma&category=&kode_cabang=OUT01&limit=30&offset=0`**
  - Pencarian katalog aktif berdasarkan `kode_barcode`, `kode_produk`, `kode_isbn`, atau `nama_produk`.
- **`GET /api/v1/pos/customers/search?q=budi&limit=25`**
  - Pencarian `t_customer` + status keanggotaan dari `t_customer_membership` (`is_member`, `is_employee`, `membership_active`, `total_points`, `cashback_balance`).

## 2. Reactive Cart Repricing Engine
- **`POST /api/v1/pos/cart/reprice`**
  - Menghapus baris bonus promo lama (`is_promo_bonus = true`) secara otomatis (*order-independent*).
  - Mengevaluasi harga master `t_produk`, diskon master, diskon karyawan, `t_discount_rules`, `t_promotion` + `t_promotion_assignment` (kosong = GLOBAL) + `t_promotion_benefits` + `t_promotion_products` + `t_promotion_customers`, `t_event_promotion`, serta voucher `t_promotions`.
  - Menerapkan aturan **Best-Price** per baris, menyisipkan baris bonus BOGO otomatis (`harga = 0`, `diskon_persen = 100`, `is_promo_bonus = true`, label `[GRATIS B1G1]`), dan mengembalikan `upsell_prompts` saat syarat BOGO/member hampir terpenuhi.
  - Jika `terminal_id` diisi, otomatis mengirim event `UPDATE_CART` ke WebSocket `/ws/display/:terminal_id`.

## 3. QRIS Dinamis (EMVCo CRC16-CCITT)
- **`POST /api/v1/pos/qris/generate`**
  - Request: `{ "bank_qris_raw": "...", "amount": 125000, "terminal_id": "TERM-01" }`
  - Mengubah Tag `01` menjadi `12` (dinamis), menyisipkan Tag `54` (nominal), menghitung ulang Tag `63` (CRC16-CCITT `0x1021` / `0xFFFF`), dan broadcast `SHOW_QRIS` ke Customer Display.

## 4. Transaksi Penjualan, Hold, Void & Struk
- **`POST /api/v1/pos/transactions`** *(wajib header `X-Idempotency-Key`)*
  - Menghitung ulang keranjang di server (anti-tampering), memvalidasi pembayaran, membuat nomor faktur atomik `PJL-yyMMxxxxx` (`pg_advisory_xact_lock`), menyimpan `t_penjualan_master`, `t_penjualan_detail`, `t_payment` (metode `qris` otomatis dipetakan ke `ewallet` sesuai CHECK constraint), memotong stok `t_stok_lokasi` (`FOR UPDATE`) + mencatat audit `t_stok_histori`, menambahkan `t_sesi_kasir.total_penjualan_sistem`, serta broadcast `HIDE_QRIS` & `TX_DONE`.
- **`POST /api/v1/pos/transactions/hold`** & **`GET /api/v1/pos/transactions/hold`**
  - Menyimpan dan mengambil kembali transaksi sementara (`status = 'H'`, `payment_status = 'HOLD'`) tanpa memotong stok.
- **`POST /api/v1/pos/transactions/:id/void`**
  - Mengubah `t_penjualan_master.status = 'C'` & `payment_status = 'VOID'`, membatalkan `t_payment`, mencatat audit ke `t_transaction_cancel`, dan mengembalikan stok secara atomik ke `t_stok_lokasi` + `t_stok_histori`.
- **`GET /api/v1/pos/transactions/:id/receipt?kode_cabang=OUT01`**
  - Mengembalikan payload JSON struk terstruktur (header/footer outlet atau pameran, item, pembayaran, kembalian) untuk Local Print Bridge & printer Bluetooth Mobile POS.
