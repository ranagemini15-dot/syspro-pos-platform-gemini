# Panduan Pengembangan: Paket Bundling BOM, Penyelarasan Analitik & QR Struk (v2.9-qr)

Dokumen ini merangkum arsitektur, skema database, aturan bisnis, implementasi kode (Backend Go, Frontend Web POS, Print Bridge), serta prosedur *deploy* aman untuk fitur **Paket Bundling BOM** dan **Generator Bitmap QR Struk** pada platform **SYSPro Point of Sales**.

---

## 1. Arsitektur & Skema Database

Seluruh perubahan skema bersifat **aditif dan *backward-compatible*** (aman dijalankan di produksi tanpa *table rewrite* pada PostgreSQL 11+).

* **File Migrasi DEV:** `backend-go/internal/database/migrations/000084_paket_bom_assembly.up.sql`
* **File Migrasi Produksi:** `dist/000084_prod_paket_bom_and_config.sql`

### 1.1 Perluasan Tabel Eksisting
1. **`public.t_paket`**
   * `sku_produk VARCHAR(50)` — SKU Parent yang disinkronkan ke `t_produk`.
   * `bundle_mode VARCHAR(20) DEFAULT 'PRE_ASSEMBLED'` — Mode stok: `'PRE_ASSEMBLED'` atau `'VIRTUAL'`.
   * `hpp_paket NUMERIC(18,2) DEFAULT 0` — Kalkulasi HPP dari total komponen BOM.
   * `allow_additional_discount BOOLEAN DEFAULT FALSE` — Proteksi anti *double-discount* (diskon karyawan/promo lain).
   * `allow_substitute BOOLEAN DEFAULT TRUE` — Mengizinkan substitusi komponen saat Generate Stok.
   * `is_active BOOLEAN DEFAULT TRUE`.
2. **`public.t_paket_detail`**
   * `allow_substitute BOOLEAN DEFAULT TRUE`, `is_optional BOOLEAN DEFAULT FALSE`, `allocated_pct NUMERIC(7,4) DEFAULT 0` (bobot alokasi omzet prorata).
3. **`public.t_penjualan_detail`**
   * `is_bundle_parent BOOLEAN DEFAULT FALSE` — Menandai baris utama paket (membawa harga jual & total).
   * `is_bundle_child BOOLEAN DEFAULT FALSE` — Menandai baris isi paket (`harga = 0`, `total = 0`, *read-only*).
   * `bundle_code VARCHAR(50)` & `bundle_parent_seq INTEGER` — Relasi induk–anak dalam 1 faktur.
   * `allocated_revenue NUMERIC(18,2) DEFAULT 0` — Alokasi omzet prorata internal untuk laporan & closing supplier.
   * `hpp_snapshot NUMERIC(18,2) DEFAULT 0` — Snapshot HPP saat transaksi terjadi.
4. **`public.t_app_config`**
   * Tipe kolom `config_value` diperlebar menjadi **`TEXT`** agar objek JSON `receipt.template_json` (~350+ karakter) tersimpan utuh dan tidak terpotong.

### 1.2 Tabel Baru
* **`public.t_paket_substitute`**: Daftar barang pengganti resmi per komponen BOM lengkap dengan `priority`, `qty_ratio`, dan `max_hpp_diff`.
* **`public.t_paket_assembly`** & **`public.t_paket_assembly_item`**: Header & rincian dokumen perakitan **`ASM-YYMM-XXXXX`** (Generate Stok Paket) dan pembongkaran **`DSM-YYMM-XXXXX`** (Disassembly), termasuk jejak audit substitusi aktual.

> **Catatan Penting (`t_stok_histori`):** Kolom `histori_oid` bertipe `UUID NOT NULL` tanpa default. Setiap `INSERT INTO public.t_stok_histori` **wajib** menyertakan `newUUIDv4()` (`$1::uuid`) dan memotong `keterangan` maksimal 100 karakter.

---

## 2. Manajemen BOM, Substitusi & Perakitan Stok

* **Backend:** `internal/domain/paket_bom_domain.go`, `internal/repository/postgres/paket_bom_repo.go`, `internal/handler/paket_bom_handler.go`
* **Frontend:** `web-pos/src/lib/backoffice/paketBomApi.ts`, `PaketBundlingView.tsx`, `PaketAssemblyModal.tsx`

### Aturan Utama
1. **Sinkronisasi Otomatis SKU & Barcode EAN-8:** Saat menyimpan paket (`UpsertPaketBundling`), sistem otomatis membuat/memperbarui baris SKU Parent di `public.t_produk` (`paket_produk = 'Y'`) dan men-generate barcode **EAN-8** (`2xxxxxxC`) secara otomatis bila belum ada.
2. **Engine Auto-Substitusi (`planGenerateAllocations`):**
   * Saat *Generate*, sistem mengecek stok cabang aktual. Jika stok komponen utama kurang dan substitusi aktif, sistem otomatis mengambil sisa kebutuhan dari daftar `t_paket_substitute` sesuai urutan `priority` (mendukung *auto-split* sebagian utama + sebagian substitusi, maupun *override* manual di UI).
   * HPP aktual hasil perakitan dihitung dari komponen fisik yang benar-benar terpakai dan disinkronkan ke `t_paket.hpp_paket` & `t_produk.hpp`.
3. **Mutasi Stok Atomik:** Generate (`ASM`) memotong stok komponen BOM & menambah stok SKU Paket; Bongkar (`DSM`) memotong stok SKU Paket & mengembalikan stok komponen BOM dalam 1 transaksi DB (`FOR UPDATE` pada `t_stok_lokasi`).

---

## 3. Alur Kasir POS, Repricing & Anti Double-Deduction

* **Backend Service:** `internal/service/repricing_bundle.go`, `repricing_engine.go` (`repriceCore`), `cmd/api/main.go` (`SetBundleProvider`)
* **Backend Repo:** `internal/repository/postgres/sales_bundle_helper.go`, `sales_checkout_repo.go`, `sales_query_repo.go`
* **Frontend POS:** `web-pos/src/types/pos.ts`, `CashierCartTablePanel.tsx`, `POSCashierPage.tsx`

### 3.1 Ekspansi Parent–Child & Anti Double-Discount
* Setiap kali SKU Paket masuk keranjang (via scan barcode EAN-8, Katalog Produk, atau Tab Paket), `RepricingEngine.Reprice` otomatis:
  1. Menyaring baris `is_bundle_child` kiriman klien agar tidak pernah duplikat.
  2. Menggabungkan kembali baris *auto-split* diskon karyawan (mis. `2 pcs @ 40%` + `8 pcs @ 30%`) menjadi 1 baris Parent utuh bila `allow_additional_discount = false`, mereset diskon tambahan, serta membersihkan `AppliedDiscounts` dan `Alerts` terkait.
  3. Menyisipkan baris Child (`is_bundle_child = true`, `harga = 0`, `total = 0`) tepat di bawah Parent dengan perhitungan `allocated_revenue` prorata yang totalnya tepat sama dengan total harga Parent.

### 3.2 Aturan Pemotongan & Pengembalian Stok (Checkout & Void)
Fungsi `shouldDeductSaleItemStock` dan `shouldRestoreVoidItemStockTx` menjamin **tidak ada *double deduction***:

| Mode Paket (`bundle_mode`) | Baris Parent (`PKT-...`) | Baris Child (Komponen BOM) |
| :--- | :--- | :--- |
| **`PRE_ASSEMBLED`** *(Default)* | **Potong / Kembalikan Stok** | **Dilewati** *(stok sudah dipotong saat Generate `ASM`)* |
| **`VIRTUAL`** | **Dilewati** | **Potong / Kembalikan Stok** *(saat terjual/void)* |
| **Produk Reguler** | **Potong / Kembalikan Stok** | — |

### 3.3 Perilaku UI Keranjang Kasir
* Baris Parent menampilkan badge **`PAKET`**.
* Baris Child tampil berindentasi (`└─ Nama Produk · Isi Paket`), harga & total **`Rp 0`**, bersifat ***read-only*** (tanpa tombol edit/hapus/diskon/hadiah), dilewati saat navigasi keyboard, dan tidak dihitung ganda pada indikator `totalQty`.
* Saat *recall* transaksi *Hold*, baris `is_bundle_child` disaring sebelum dimasukkan kembali ke keranjang agar di-ekspansi ulang secara bersih oleh server.

---

## 4. Penyelarasan Laporan, Closing Supplier & Analitik FSN

Agar omzet dan HPP rekonsiliasi 100% di seluruh modul tanpa penggandaan:

| Modul & File Repository | Baris yang Dihitung | Aturan Omzet / Nilai | Aturan HPP & Kuantitas |
| :--- | :--- | :--- | :--- |
| **Dashboard & Laporan Penjualan** (`dashboard_report_repo.go`) | Reguler + Parent (`is_bundle_child = FALSE`) | Omzet konsolidasi & Top Products memakai baris **Parent** | COGS & beban hadiah dihitung di **Parent** (`hpp_snapshot`) |
| **Laporan Penjualan per Supplier** (`dashboard_report_repo.go`, `scm_transfer_repo.go`) | Reguler + Child (`is_bundle_parent = FALSE`) | Baris Child memakai **`allocated_revenue`** (prorata) | HPP & Qty memakai komponen fisik (**`hpp_snapshot`**) |
| **Closing Supplier Konsinyasi** (`supplier_settlement_repo.go`) | Reguler + Child (`is_bundle_parent = FALSE`) | Basis `OMZET_MARGIN` memakai **`allocated_revenue`** Child | Basis `HPP` memakai **`hpp_snapshot`** Child; `supplier_settlement_id` hanya mengunci baris Child |
| **Komisi PIC Event** (`event_commission_repo.go`) | Reguler + Child (`is_bundle_parent = FALSE`) | Pemisahan *own-supplier* vs *non-supplier* memakai **`allocated_revenue`** | Menghindari omzet ganda antara Parent & Child |
| **Analitik FSN / Stock Intelligence** (`stock_intelligence_repo.go`) | Reguler + Child (`is_bundle_parent = FALSE`) & `paket_produk <> 'Y'` | — | Kecepatan jual (*velocity*) komponen mencakup eceran + isi paket; SKU Parent tidak dilabel *Dead Stock* |

---

## 5. Struk Thermal, PDF Digital & Print Bridge v2.9-qr

### 5.1 Persistensi Pengaturan Struk Global
* **Backend:** `internal/domain/receipt_template.go` (`ShowBundleItems`, `ShowEReceiptQR`) & `internal/repository/postgres/settings_repo.go` (`SavePOSSettings` menyimpan JSON ke `t_app_config` key `receipt.template_json`, `GetPOSSettings` selalu mengembalikan objek non-nil).
* **Frontend:** `web-pos/src/lib/receiptTemplate.ts`, `StoreIdentityAndReceiptPanel.tsx`, `SettingsToolsPage.tsx` (sinkronisasi `saveCachedReceiptTemplate` ke `localStorage`), dan `receiptLayout.ts`.
* **Toggle `show_bundle_items`:** Saat `ON`, mencetak baris anak berindentasi `  - 10x Nama Produk` di bawah Parent; saat `OFF`, hanya mencetak baris Parent.

### 5.2 Generator Bitmap QR Code (Thermal 1:1 dengan PDF)
* **Print Bridge Windows & macOS (`v2.9-qr`):**
  * File: `backend-go/cmd/print-bridge/qr_bitmap.go` & `backend-go/cmd/print-bridge-mac/qr_bitmap.go`.
  * Library: Pure-Go `github.com/skip2/go-qrcode` (mendukung `CGO_ENABLED=0` untuk *cross-compile* `.exe` & macOS).
  * **Jalur ESC/POS RAW (`receipt_common.go`):** Menggunakan raster monokrom **`GS v 0`** (`buildQREscPosRaster`) dengan skala modul integer + *quiet zone* 2 modul (lebar ~192 dot untuk 58mm, ~240 dot untuk 80mm).
  * **Jalur Windows GDI (`main.go`):** Menghasilkan PNG sementara (`buildQRPngBytes`) dan menggambarnya rata tengah dengan `InterpolationMode.NearestNeighbor` agar kotak QR tajam tanpa blur.
  * **Payload POS (`printBridge.ts`):** Mengirim `qr_url` penuh (`<origin>/e-receipt/<kode_penjualan>`) dan `origin_url` saat `show_ereceipt_qr` aktif.
* **PDF Struk Digital (`web-pos/src/lib/receiptPdf.ts`):**
  * Merender `QRCodeSVG` (`qrcode.react`) via `renderToStaticMarkup` ke Canvas (`imageSmoothingEnabled = false`) tepat di bawah teks `Struk Digital / Rating:`, sehingga tampilan PDF 1:1 identik dengan hasil cetak kertas thermal.

---

## 6. Prosedur Build, Deploy Produksi & Rollback

### 6.1 Verifikasi & Build Lokal
1. Jalankan seluruh unit test sebelum build:
   ```powershell
   cd D:\AntiGravity\syspro-pos-platform-gemini\backend-go
   go vet ./...
   go test ./internal/service -run "TestExpandBundleResult"
   go test ./internal/repository/postgres -run "TestPlanGenerateAllocations|TestShouldDeductSaleItemStock|TestBundleAnalyticsSQLAlignment"
   go test ./cmd/print-bridge/...
   ```
2. Jalankan `.\build-deploy.ps1` dari root repositori untuk menghasilkan:
   * `dist\backend\syspro-pos-api`
   * `dist\public_html-deploy.zip` (termasuk paket Print Bridge `v2.9-qr` Windows & macOS)
   * `dist\000084_prod_paket_bom_and_config.sql`
   * `dist\migrate-and-deploy-prod.sh`

### 6.2 Deploy Aman di VPS Produksi
1. Unggah keempat file di `dist\` ke VPS:
   * `syspro-pos-api` → `/home/syspropos/backend/syspro-pos-api.new`
   * `public_html-deploy.zip` → `/home/syspropos/public_html/public_html-deploy.zip`
   * `000084_prod_paket_bom_and_config.sql` → `/home/syspropos/`
   * `migrate-and-deploy-prod.sh` → `/home/syspropos/`
2. Jalankan via SSH:
   ```bash
   chmod +x /home/syspropos/migrate-and-deploy-prod.sh
   /home/syspropos/migrate-and-deploy-prod.sh
   ```
   *(Skrip otomatis melakukan backup penuh `pg_dump` ke `/home/syspropos/backups/`, menjalankan migrasi SQL dengan `lock_timeout = 5s`, memverifikasi skema, menukar binary backend, mengekstrak frontend, merestart PM2, dan mengecek `/api/v1/health`.)*
3. Update **Print Bridge** di PC Kasir ke **`v2.9-qr`** melalui menu **Backoffice → Pengaturan Hardware → Tab Printer Kasir**.

### 6.3 Rollback Darurat (< 10 Detik)
Karena migrasi `000084` sepenuhnya aditif, rollback aplikasi cukup mengembalikan binary backend sebelumnya:
```bash
cp -f /home/syspropos/backend/syspro-pos-api.bak /home/syspropos/backend/syspro-pos-api
chmod +x /home/syspropos/backend/syspro-pos-api
pm2 restart syspro-pos-api --update-env
```

---

## 7. Catatan Teknis (*Lessons Learned*)

1. **Aturan Package `internal/` Go:** Skrip runner Go sementara (mis. untuk eksekusi migrasi lokal) **harus** diletakkan di dalam modul (`backend-go/cmd/_tmp_...`), bukan di `%TEMP%`, agar diizinkan meng-import `internal/config`.
2. **Sinkronisasi Print Bridge Windows & macOS:** Setiap kali menambah file atau fungsi bersama yang dipanggil oleh `receipt_common.go` (seperti `qr_bitmap.go`), pastikan file tersebut juga disalin ke `backend-go/cmd/print-bridge-mac/` agar *cross-compile* `darwin/arm64` & `darwin/amd64` di `build-deploy.ps1` tidak gagal.
3. **PowerShell Interaktif:** Saat menempel skrip dengan blok `try / catch / finally` langsung ke terminal PowerShell, bungkus seluruh skrip dalam `& { ... }` dan letakkan `} catch {` serta `} finally {` pada baris yang sama dengan kurung kurawal penutupnya.