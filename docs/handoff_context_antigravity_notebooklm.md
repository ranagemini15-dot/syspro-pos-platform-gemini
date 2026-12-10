# SYSPro Point of Sales — Handoff Context (Gemini <-> Antigravity)

> **Cara Pakai Dokumen Ini:**
> 1. **Sebagai Jembatan Konteks:** Simpan file ini di `D:\AntiGravity\syspro-pos-platform-gemini\docs\HANDOFF_CONTEXT.md` dan unggah/perbarui juga sebagai sumber di NotebookLM **SYSPro Point of Sales**.
> 2. **Arah Gemini -> Antigravity:** Setiap kali ada rencana fitur/perbaikan baru dari Gemini, tempelkan spesifikasinya di bagian **Antrean Tugas Aktif**, lalu perintahkan agen Antigravity: *"Baca `docs/HANDOFF_CONTEXT.md` dan kerjakan tugas aktif."*
> 3. **Arah Antigravity -> Gemini:** Setelah selesai mengubah kode, minta agen Antigravity memperbarui bagian **Log Perubahan Terakhir** di bawah, lalu sinkronkan ulang file ini ke NotebookLM.

---

## 1. Profil Proyek & Aturan Keselamatan Lingkungan

| Parameter | Lingkungan Lokal (DEV) | Lingkungan VPS (PRODUKSI) |
| :--- | :--- | :--- |
| **Root Repositori** | `D:\AntiGravity\syspro-pos-platform-gemini` | `/home/syspropos/` |
| **Backend Go** | `backend-go/` (`go run ./cmd/api`) | `/home/syspropos/backend/syspro-pos-api` (PM2) |
| **Frontend Web POS** | `web-pos/` (Vite + React + TypeScript) | `/home/syspropos/public_html/` |
| **Database PostgreSQL** | `localhost:5434/db_syaamil_store_20240307_dev` | `db_syaamil_store_20240307_comp` |
| **Print Bridge** | `C:\SYSPro-PrintBridge\print-bridge.exe` (`:9100`, `v2.9-qr`) | Didistribusikan via `/downloads/` |

### Aturan Keras (*Guardrails*) untuk Semua Agen
1. **Dilarang keras** mengarahkan skrip migrasi lokal ke `db_syaamil_store_20240307_comp` (`APP_ENV=production`).
2. **Kolom `t_stok_histori.histori_oid`:** Bertipe `UUID NOT NULL` tanpa default. Setiap `INSERT` wajib menyertakan `newUUIDv4()` (`$1::uuid`) dan `keterangan` maksimal 100 karakter.
3. **Sinkronisasi Print Bridge Windows & macOS:** Setiap menambah file/fungsi bersama yang dipanggil oleh `receipt_common.go` (seperti `qr_bitmap.go`), **wajib** disalin juga ke `backend-go/cmd/print-bridge-mac/` agar `build-deploy.ps1` (*cross-compile* `darwin/arm64` & `darwin/amd64`) tidak gagal.
4. **Package `internal/` Go:** Skrip runner Go sementara harus berada di dalam modul (`backend-go/cmd/_tmp_...`), bukan di `%TEMP%`.
5. **Kolom `t_app_config.config_value`:** Wajib bertipe `TEXT` agar JSON `receipt.template_json` tersimpan utuh.

---

## 2. Ringkasan Arsitektur Terkini (Paket Bundling BOM & QR Struk v2.9-qr)

### A. Skema Database (`000084_paket_bom_assembly.up.sql`)
* **`t_paket`:** `sku_produk`, `bundle_mode` (`PRE_ASSEMBLED` | `VIRTUAL`), `hpp_paket`, `allow_additional_discount`, `allow_substitute`, `is_active`.
* **`t_paket_detail`:** `allow_substitute`, `is_optional`, `allocated_pct`.
* **`t_paket_substitute`:** Daftar barang pengganti resmi per komponen BOM (`priority`, `qty_ratio`, `max_hpp_diff`).
* **`t_paket_assembly` & `t_paket_assembly_item`:** Dokumen Generate (`ASM-YYMM-XXXXX`) & Bongkar (`DSM-YYMM-XXXXX`) stok paket.
* **`t_penjualan_detail`:** `is_bundle_parent`, `is_bundle_child`, `bundle_code`, `bundle_parent_seq`, `allocated_revenue`, `hpp_snapshot`.

### B. Aturan Bisnis Inti
1. **Master Paket & Generate Stok (`paket_bom_repo.go`):**
   * Simpan paket otomatis sinkron ke `t_produk` (`paket_produk = 'Y'`) + auto-generate barcode **EAN-8**.
   * `planGenerateAllocations` mendukung *auto-split* substitusi sesuai prioritas jika stok utama kurang, dan mutasi stok dieksekusi atomik (`FOR UPDATE`).
2. **Kasir POS & Repricing (`repricing_bundle.go`, `sales_bundle_helper.go`):**
   * SKU Paket otomatis diekspansi menjadi **1 Parent** (harga paket) + **N Child** (`Rp 0`, *read-only*, berindentasi `└─ Isi Paket`).
   * Jika `allow_additional_discount = false`, baris *auto-split* diskon karyawan digabung kembali dan diskon tambahan dihapus.
   * **Anti *Double Deduction* (Checkout & Void):** Mode `PRE_ASSEMBLED` hanya memotong/mengembalikan stok **Parent** (Child dilewati); mode `VIRTUAL` hanya memotong/mengembalikan stok **Child** (Parent dilewati).
3. **Penyelarasan Laporan, Closing Supplier & FSN:**
   * **Dashboard & Laporan Penjualan (`dashboard_report_repo.go`):** Hitung **Reguler + Parent** (`is_bundle_child = FALSE`) untuk omzet & COGS agar tidak dobel.
   * **Laporan Supplier, Closing Konsinyasi & Komisi PIC (`dashboard_report_repo.go`, `supplier_settlement_repo.go`, `scm_transfer_repo.go`, `event_commission_repo.go`):** Hitung **Reguler + Child** (`is_bundle_parent = FALSE`), memakai `allocated_revenue` untuk omzet/margin dan `hpp_snapshot` untuk HPP.
   * **Analitik FSN (`stock_intelligence_repo.go`):** Hitung **Reguler + Child** (`is_bundle_parent = FALSE`) dan kecualikan SKU Parent (`paket_produk <> 'Y'`).
4. **Struk Thermal, PDF Digital & Print Bridge `v2.9-qr`:**
   * Persistensi `receipt.template_json` di `settings_repo.go` (`show_bundle_items`, `show_ereceipt_qr`).
   * **Print Bridge (`cmd/print-bridge/qr_bitmap.go` & `cmd/print-bridge-mac/qr_bitmap.go`):** Pure-Go `github.com/skip2/go-qrcode`, raster ESC/POS `GS v 0` untuk jalur RAW dan PNG `NearestNeighbor` untuk Windows GDI.
   * **PDF Struk (`web-pos/src/lib/receiptPdf.ts`):** Render `QRCodeSVG` tajam (`imageSmoothingEnabled = false`) 1:1 dengan kertas thermal.

---

## 3. Daftar File Kunci

* **Backend Go:**
  * `backend-go/internal/domain/paket_bom_domain.go`, `promo.go`, `sales.go`, `receipt_template.go`
  * `backend-go/internal/repository/postgres/paket_bom_repo.go`, `sales_bundle_helper.go`, `sales_checkout_repo.go`, `sales_query_repo.go`, `settings_repo.go`
  * `backend-go/internal/repository/postgres/dashboard_report_repo.go`, `supplier_settlement_repo.go`, `scm_transfer_repo.go`, `event_commission_repo.go`, `stock_intelligence_repo.go`
  * `backend-go/internal/service/repricing_bundle.go`, `repricing_engine.go`
  * `backend-go/internal/handler/paket_bom_handler.go`, `router.go`
  * `backend-go/cmd/print-bridge/qr_bitmap.go`, `receipt_common.go`, `main.go`
  * `backend-go/cmd/print-bridge-mac/qr_bitmap.go`, `receipt_common.go`
* **Frontend Web POS:**
  * `web-pos/src/lib/backoffice/paketBomApi.ts`, `web-pos/src/lib/backofficeApi.ts`
  * `web-pos/src/components/backoffice/inventory/PaketBundlingView.tsx`, `PaketAssemblyModal.tsx`
  * `web-pos/src/components/pos/CashierCartTablePanel.tsx`, `web-pos/src/pages/POSCashierPage.tsx`
  * `web-pos/src/lib/receiptTemplate.ts`, `receiptLayout.ts`, `receiptPdf.ts`, `printBridge.ts`
* **Deploy Produksi:**
  * `dist/000084_prod_paket_bom_and_config.sql`
  * `dist/migrate-and-deploy-prod.sh`

---

## 4. Perintah Verifikasi Standar

```powershell
# Backend Go (vet + unit test bundling & QR)
cd D:\AntiGravity\syspro-pos-platform-gemini\backend-go
go vet ./...
go test ./internal/service -run "TestExpandBundleResult"
go test ./internal/repository/postgres -run "TestPlanGenerateAllocations|TestShouldDeductSaleItemStock|TestBundleAnalyticsSQLAlignment"
go test ./cmd/print-bridge/...

# Frontend Web POS
cd D:\AntiGravity\syspro-pos-platform-gemini\web-pos
npx tsc --noEmit
npm run build
```

---

## 5. Antrean Tugas Aktif (Diisi untuk Agen Antigravity)

- [ ] *(Contoh: Tambahkan fitur X pada halaman Y...)*
- [ ] Verifikasi pasca-deploy produksi VPS (`pm2 status`, `/api/v1/health`, dan update Print Bridge `v2.9-qr` di PC kasir).

---

## 6. Log Perubahan Terakhir (Diperbarui oleh Antigravity Setelah Selesai)

### [2026-12-10] Rilis Paket Bundling BOM + Penyelarasan Analitik + QR Struk v2.9-qr
* **Status:** Lulus `go vet`, unit test, `tsc --noEmit`, `npm run build`, dan `build-deploy.ps1` (termasuk `print-bridge-mac` `arm64`/`amd64`).
* **Catatan:** Siap aktivasi di VPS Produksi menggunakan `dist/migrate-and-deploy-prod.sh`.