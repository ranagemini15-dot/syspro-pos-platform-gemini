# Changelog Teknis — Printout Thermal, Template Struk Global & Kebijakan Kasir (9 Desember 2026)

Dokumen ini mencatat seluruh penyempurnaan Backend Go (`backend-go/`) dan Frontend Web-POS (`web-pos/`) pada siklus pembaruan **9 Desember 2026** tanpa perubahan destruktif pada skema database inti.

---

## 1. Format Metode Pembayaran & Nama Bank pada Printout Thermal

* **Tujuan:** Menampilkan metode pembayaran secara seragam dan jelas untuk rekonsiliasi kasir/EDC pada kertas thermal 58mm/78mm/80mm, PDF struk, Preview, maupun Bluetooth ESC/POS.
* **Format Standar:**
  * `cash` -> `Cash`
  * `credit_card` -> `CC (Nama Bank)` *(atau `CC` jika kosong)*
  * `debit_card` -> `Debit (Nama Bank)` *(atau `Debit` jika kosong)*
  * `qris` -> `QRIS`
  * `deduksi` -> `Deduksi`
  * `transfer` / `ewallet` -> `Transfer (Nama Bank)` / `E-Wallet (Nama Bank)`
* **Detail Teknis:**
  * Nama bank kartu dibersihkan otomatis dari prefiks/sufiks (`PT.`, `TBK`, `(PERSERO)`) dan akhiran EDC (`-> EDC ...`).
  * Dukungan *split payment* multi-bank melalui format tag di `t_penjualan_master.nama_bank` (contoh: `CC:CIMB NIAGA|DC:BCA`) tanpa migrasi tabel baru.
  * Baris yang melebihi lebar 32 kolom (58mm) otomatis dipecah menjadi 2 baris (`Label` di baris 1, `  Bayar   Rp ...` di baris 2).
* **File Terkait:**
  * Backend Go: `internal/domain/sales.go`, `internal/service/receipt_payment_enrich.go`, `internal/service/receipt_payment_enrich_test.go`, `internal/service/sales_service.go`, `cmd/print-bridge/payment_label.go`, `cmd/print-bridge/main.go`, `internal/handler/direct_print_payment_label.go`, `internal/handler/direct_print_handler.go`.
  * Frontend Web-POS: `src/types/pos.ts`, `src/lib/receiptPaymentLabel.ts`, `src/lib/receiptLayout.ts`, `src/lib/bluetoothPrinter.ts`, `src/components/PaymentModal.tsx`, `src/components/pos/payment/PostCheckoutReceiptView.tsx`.

---

## 2. Kustomisasi Template Struk Global (Standar Audit)

* **Penyimpanan Terpusat:** Disimpan sebagai JSON pada `public.t_app_config` dengan key `receipt.template_json` via `GetPOSSettings` / `SavePOSSettings`, sehingga otomatis tercatat di `public.t_audit_log`.
* **Pemisahan Audit Lock vs Opsional:**
  * **7 Elemen Wajib Audit (Terkunci ON):** Nama Toko/Entitas, No. Faktur & Tanggal/Waktu, Daftar Item/Qty/Harga/Subtotal, Diskon & Pembulatan Tunai (`!= 0`), GRAND TOTAL, Metode Pembayaran & Nominal, serta Watermark `*** COPY #N ***` & Blok TTD Deduksi Karyawan.
  * **12 Elemen Opsional:** Logo, Alamat/Telepon/Sub-Header, Nama Kasir, Mode Info Pelanggan (`hidden` / `name_only` / `code_and_name`), Kode Produk/SKU, Label `%` Diskon Item, Total Qty Item, Rincian Diskon per Layer, Nama Bank pada Metode Bayar, Footer, QR/Tautan E-Receipt, dan Gaya Garis Pemisah (`dash` / `equals` / `dot`).
* **3 Preset Cepat 1-Klik:** **Standar Audit**, **Hemat Kertas**, dan **Audit Lengkap**.
* **File Terkait:**
  * Backend Go: `internal/domain/receipt_template.go`, `internal/domain/receipt_template_test.go`, `internal/domain/paket_bc_domain.go`, `internal/repository/postgres/settings_repo.go`.
  * Frontend Web-POS: `src/lib/receiptTemplate.ts`, `src/lib/api.ts`, `src/lib/printBridge.ts`, `src/lib/receiptLayout.ts`, `src/lib/bluetoothPrinter.ts`.

---

## 3. Penyatuan Identitas & Logo Struk (Global + Override Opsional per Terminal) di `frmSettingToko`

* Penambahan `store_logo_url` (`t_app_config.config_key = 'store.logo_url'`) sebagai logo default seluruh terminal.
* Penggabungan **Identitas Global**, **Override Opsional per Terminal** (`t_terminal_setting`), **Template Struk Audit**, dan **1 Live Preview 1:1** (`58mm`/`80mm`, skenario `CC CIMB`, `Tunai + Pembulatan`, `Deduksi`) ke dalam `StoreIdentityAndReceiptPanel.tsx` di **Pengaturan -> Toko (`frmSettingToko`)**.
* Blok lama Identitas & Logo Struk serta Preview duplikat di `HardwareSettingsPanel.tsx` dipindahkan dan diganti kartu pengarah ke `/backoffice/settings/toko`.
* Resolusi *branding* di `printBridge.ts` mengikuti prioritas: **Override Terminal -> Fallback Identitas & Logo Global**.

---

## 4. Modal Seragam Diskon Item & Ubah Harga Kasir

* Seluruh `window.prompt` bawaan browser di layar kasir diganti dengan 2 modal touchscreen-friendly yang selaras dengan `GlobalDiscountModal`:
  * **`ItemDiscountModal.tsx`:** Switch **Persentase (%)** dan **Nominal (Rp)**, preset cepat (`5%..50%`), pratinjau subtotal baris *real-time*, blokir diskon manual `100%` (arahkan ke tombol Hadiah / Complimentary), dan tombol **Reset (0%)**.
  * **`PriceOverrideModal.tsx`:** Input harga baru (`Rp`), tombol penyesuaian cepat (`-5.000`, `-1.000`, `+1.000`, `+5.000`), pratinjau selisih & subtotal, blokir harga `Rp 0` (arahkan ke Hadiah / Complimentary), dan tombol **Harga Katalog** (`override_price = undefined`).

---

## 5. Penegakan Penuh Kebijakan Kasir (`frmSettingCashier`) & Otorisasi PIN Atasan

* **Pembatasan Role PIN Atasan (`auth_service.go`):** `VerifySupervisorPIN` menolak mutlak PIN milik Kasir (`role_id = 2`) dan menerima otorisasi dari Role Atas (Supervisor, Kepala Toko, Administrator `role_id = 1`, Developer `role_id = 99`).
* **Grant Otorisasi Sementara (`auth_handler.go` + middleware):** Verifikasi `/api/v1/auth/verify-pin` mencatat *grant* in-memory ber-TTL 15 menit yang otomatis dihapus (*consumed*) setelah transaksi checkout sukses.
* **Middleware Backend pada `router.go`:**
  * `POST /api/v1/pos/cart/reprice` -> `enforceManualDiscountPolicy`
  * `POST /api/v1/pos/transactions` (`txGroup.POST("")`) -> `enforceCashierCheckoutPolicies` + `enforceManualDiscountPolicy`
  * Kode error terstruktur: `SUPERVISOR_PIN_REQUIRED` (403), `SHIFT_REQUIRED` (403), dan `NEGATIVE_STOCK_FORBIDDEN` (403).
* **Sinkronisasi Frontend (`cashierPolicyCache.ts`, `POSCashierPage.tsx`, `PaymentModal.tsx`):**
  * Menegakkan `allow_manual_discount`, `max_cashier_discount_pct`, `allow_negative_stock`, `require_shift_open`, `auto_print_receipt`, dan `auto_kick_drawer` secara seragam (termasuk pembukaan laci kasir mandiri saat `auto_print_receipt = false` & `auto_kick_drawer = true`).

---

## 6. Verifikasi Otomatis

* Unit tests Go lulus: `TestEnrichReceiptPayments_SingleAndSplitBanks`, `TestReceiptTemplateConfig_NormalizeAndJSON`, `TestEnforceManualDiscountPolicy_WithSupervisorPinOverride`, dan `TestEnforceCashierCheckoutPolicies`.
* Verifikasi `go vet ./...`, `go build ./internal/... ./cmd/api/... ./cmd/print-bridge/...`, `npx tsc --noEmit`, dan `npm run build` lulus tanpa error.