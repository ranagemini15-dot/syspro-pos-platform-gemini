# Blueprint Arsitektur & Dokumentasi Migrasi — SYSPro Point of Sales

> **Workspace Utama:** `D:\AntiGravity\syspro-pos-platform-gemini`  
> **Repositori GitHub:** `https://github.com/ranagemini15-dot/syspro-pos-platform-gemini.git`  
> **Referensi Legacy Desktop:** `D:\Rana Nugraha\Documents\Visual Studio 2022\PointOfSales2022WebApiCorlabVer2NullMeansAll` & `SYSPro_Manufacturing_WebAPI_de24_2026116`

---

## 1. Tujuan & Prinsip Arsitektur

1. **Multi-Tenant & API-First (`Single Source of Truth`):** Seluruh logika bisnis (autentikasi, RBAC, isolasi `tenant_id`, sesi kasir, repricing keranjang/promo 2-tahap, mutasi stok, penomoran faktur, dan QRIS) terpusat di **Backend Golang (`backend-go/`)** agar perhitungan 100% konsisten lintas Web POS, Mobile POS, dan Open Integration Hub.
2. **Kompatibilitas Skema PostgreSQL Eksisting:** Berjalan langsung di atas database PostgreSQL SYSPro dengan migrasi aditif non-breaking (`000001`–`000020`).
3. **Semantik `NullMeansAll`:** Merujuk pada proyek referensi `PointOfSales2022WebApiCorlabVer2NullMeansAll`, nilai `NULL` atau kosong pada filter wilayah (`entity_id`, `branch_id`, `outlet_id`) maupun filter laporan mencakup seluruh entitas yang diizinkan di dalam `tenant_id` pengguna.
4. **Order-Independent Reactive Repricing:** Kasir dapat melakukan scan barang terlebih dahulu lalu memilih member, event, atau voucher belakangan—server mengevaluasi ulang seluruh keranjang secara deterministik.
5. **Offline-Resilient:** Mendukung antrean transaksi lokal (PWA / SQLite Mobile POS) dengan `X-Idempotency-Key` untuk kondisi pameran/bazaar tanpa internet stabil.

---

## 2. Tech Stack & Struktur Monorepo

### A. Backend (`backend-go/` — `syspro-pos-api`)
* **Bahasa & Framework:** Go `1.23+`, `gin-gonic/gin`, `jackc/pgx/v5/pgxpool`
* **Autentikasi:** Compact JWT (bitmask izin menu 4-bit `mp` agar ukuran token `< 4 KB` dan mencegah HTTP `431`) + `X-API-Key` untuk integrasi mesin-ke-mesin per `tenant_id`
* **Real-Time Display:** WebSocket hub per room `terminal_id` / `outlet_code` (`/ws/display/:terminal_id`)

### B. Web POS & Backoffice (`web-pos/` — `syspro-pos-web`)
* **Framework:** React + TypeScript + Vite PWA + Tailwind CSS + TanStack Query + Zustand
* **Hardware Bridge (`print-bridge/` & `print-bridge-mac/` — `127.0.0.1:9100`):** Cetak struk thermal ESC/POS (58/78/80 mm) + logo raster, slip ganda deduksi potong gaji HRD, *cash drawer* (khusus tunai), dan label rak barcode TSPL 2 kolom (`33×15 mm`, 203 DPI).

### C. Mobile POS (`mobile-pos/`)
* **Framework:** Flutter (Android & iOS) — scan barcode kamera ML Kit, cetak Bluetooth ESC/POS, dan antrean offline SQLite.

---

## 3. Konfigurasi Database & Fakta Skema PostgreSQL Aktual

### Koneksi Environment
| Parameter | Development (`APP_ENV=development`) | Production (`APP_ENV=production`) |
| :--- | :--- | :--- |
| **Host / Port** | `localhost:5434` *(atau `5449`)* | `server.syaamilgroup.id:5449` |
| **Database** | `db_syaamil_store_20240308_20260520` *(atau `_new`)* | `db_syaamil_store_20240307_comp` |
| **User** | `postgres` | `postgres` |

### Anomali & Konvensi Tipe Data PostgreSQL yang Wajib Diperhatikan
1. **`user_id` lintas tabel:** `public.t_user.user_id` dan `t_user_scope.user_id` bertipe `INTEGER`, sedangkan `t_sesi_kasir.user_id` bertipe `VARCHAR(50)`. Selalu gunakan `BTRIM(user_id::text) = $1` / `strconv.FormatInt(userID, 10)`.
2. **`t_user.password` (`varchar`) vs `password_hash` (`text`):** Gunakan cast eksplisit `$n::varchar` dan `$n::text` untuk menghindari `SQLSTATE 42P08`.
3. **`t_user.active`:** Bertipe `CHAR(1)` dengan nilai campuran `'1'` dan `'Y'`.
4. **`t_user_role` & `t_promotion_type`:** Tidak memiliki `UNIQUE CONSTRAINT` bawaan pada ID — gunakan pola `UPDATE` lalu `INSERT ... WHERE NOT EXISTS`.
5. **`t_payment.payment_method` & `t_penjualan_detail.payment_method`:** Mendukung `'cash'`, `'credit_card'`, `'debit_card'`, `'ewallet'`, `'transfer'`, `'qris'`, dan `'deduksi'`.
6. **`t_penjualan_master.cust_phone` (`NUMERIC(15,0)`) & `nomor_rekening` (`NUMERIC(16,0)`):** Sanitasi ke digit murni sebelum penyimpanan.
7. **`t_promotion_assignment`:** Menyimpan `promotion_id` pada kolom `kode_pameran` dan kode cabang/lokasi pada `location_code` (kosong = GLOBAL).
8. **`t_event_promotion`:** Dapat memiliki `event_code = NULL` dengan `event_id` terisi — selalu join `t_event` via `ep.event_id = e.event_id`.
9. **`t_promotion_type.promotion_type_name`:** Maksimal `VARCHAR(20)`.

---

## 4. Ringkasan Migrasi SQL Aditif & Optimasi

* **`000001`–`000002`:** `t_api_idempotency`, `t_penjualan_master.idempotency_key`, indeks unik sesi kasir aktif, `t_org_outlet.use_sesi_kasir`, `t_produk.kode_barcode`, `t_document_settings`.
* **`000003`–`000005`:** Kolom `web_route` & `is_web_enabled` pada `t_menu` (53 menu), dukungan metode bayar `'deduksi'` & `'qris'`, serta seed 4 `t_promotion_type`.
* **`000006`–`000008`:** Kolom `t_produk.image_url`, 24 Unique Index, 19 Foreign Key, 19 B-Tree Index, 3 fungsi PostgreSQL (`fn_normalize_phone_id`, `fn_get_available_stock`, `fn_touch_updated_at`), serta pembersihan 49 tabel duplikat 0-row (menyisakan 92 tabel aktif).
* **`000019`:** Event multi-sesi harian (`is_all_day`, `event_start_time`, `event_end_time`, `cancel_reason`), `t_sales.pic_type` & `default_commission_pct`, serta snapshot komisi PIC (`pic_event_id`, `pic_commission_pct`, `pic_commission_amount`) dan `rounding_amount` di `t_penjualan_master`.
* **`000020`:** Multi-Tenant Open Integration Hub (`t_integration_clients`, `t_integration_logs`, serta metadata sinkronisasi HRIS pada `t_customer`).

---

## 5. Pemetaan Lengkap 53 Menu `public.t_menu` → `web_route`

| Grup Induk (`t_menu`) | Legacy `menu_url` / `form_name` | `web_route` | Komponen Halaman |
| :--- | :--- | :--- | :--- |
| **Master Data** (`5`) | `Retail.frmProduk` | `/backoffice/produk` | `MasterProductsPage.tsx` |
| **Master Data** (`5`) | `Retail.frmPrintTagPrice` | `/backoffice/print-tag-price` | `PrintTagPricePage.tsx` |
| **Master Data** (`5`) | `Retail.frmMasterMember`, `frmMasterWiraniaga` | `/backoffice/master/pelanggan`, `/karyawan` | `MasterEntitiesPage.tsx` |
| **Master Data** (`5`) | `frmMasterKategori`, `frmMasterSuplier` | `/backoffice/master/kategori`, `/supplier` | `MasterEntitiesPage.tsx` |
| **Master Data** (`5`) | `Retail.frmMasterBank` (`t_bank` + `t_bank_kode`) | `/backoffice/master/bank` | `MasterEntitiesPage.tsx` |
| **Master Data** (`5`) | `Retail.frmSettingPayment` (`t_pay_methode`) | `/backoffice/master/payment` | `MasterEntitiesPage.tsx` |
| **Promosi & Event** (`35`) | `Retail.frmMasterPromosiNew`, `frmMasterEvent` | `/backoffice/promos` | `PromosEventsPage.tsx` |
| **Company Setup** (`40`) | `frmMasterTenant`, `frmMasterEntity`, `frmMasterBranch` | `/backoffice/company/:level` | `CompanySetupPage.tsx` |
| **Company Setup** (`40`) | `Retail.frmMasterOutlet` | `/backoffice/outlets` | `OutletsPameranPage.tsx` |
| **Transaksi** (`6`) | `Retail.frmPenjualanPameran` | `/backoffice/penjualan-pameran` | `PenjualanPameranPage.tsx` |
| **Transaksi** (`6`) | `frmPembelian`, `frmReturPameran`, `frmStokOpname`, `frmMasterPaket*` | `/backoffice/transaksi/*` | `InventoryOpsPage.tsx` |
| **Laporan** (`7`) | `frmReportPenjualan*`, `frmReportProfit`, `frmReportHutang` | `/backoffice/reports` | `SalesReportPage.tsx` |
| **Laporan** (`7`) | `frmReportStok`, `frmHistoryStok` | `/backoffice/reports/stok`, `/history-stok` | `InventoryOpsPage.tsx` |
| **Laporan** (`7`) | `Retail.frmDashboard` | `/backoffice` | `BackofficeDashboardPage.tsx` |
| **Pengaturan** (`8`) | `Retail.frmMasterMenu` | `/backoffice/menus` | `MasterMenuPage.tsx` |
| **Pengaturan** (`8`) | `frmSettingToko`, `Global`, `Hardware`, `CFD`, `MasterTerminal` | `/backoffice/settings/:section` | `SettingsToolsPage.tsx` |
| **Administrator & Tools** (`9`) | `Retail.frmMasterUser` | `/backoffice/users` | `UsersRbacPage.tsx` |
| **Administrator & Tools** (`9`) | `Retail.frmSettingAkses` | `/backoffice/role-access` | `RoleAccessMatrixPage.tsx` |
| **Administrator & Tools** (`9`) | `frmChangePassword`, `frmSystemLog`, `frmBackupDB`, `frmRestoreDB` | `/backoffice/settings/:section` | `SettingsToolsPage.tsx` |