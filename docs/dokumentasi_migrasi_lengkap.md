# Dokumentasi Lengkap Migrasi SYSPro POS Platform

> **Tanggal Pembaruan:** 28 November 2026  
> **Workspace:** `d:\AntiGravity\syspro-pos-platform`  
> **Sumber Referensi Legacy:** `D:\Rana Nugraha\Documents\Visual Studio 2022\PointOfSales2022WebApiCorlabVer2NullMeansAll`  
> **Blueprint & Standar Bisnis:** [README.md](../README.md) & [spesifikasi_migrasi_syspro_pos_antigravity_blueprint.md](spesifikasi_migrasi_syspro_pos_antigravity_blueprint.md)

---

## 1. Ringkasan Eksekutif & Status Progres

Proyek ini memigrasikan aplikasi desktop **SYSPro Point of Sales** (VB.NET + DevExpress WinForms + PostgreSQL) ke platform **Web & Mobile POS + Backoffice** modern berbasis **Golang (`backend-go/`)** dan **React 19 + TypeScript + Vite 6 + Tailwind CSS (`web-pos/`)**, terhubung langsung ke database PostgreSQL eksisting tanpa mengubah/menghapus skema tabel inti.

| Tahap | Ruang Lingkup | Status | Dokumen Kontrak |
| :--- | :--- | :---: | :--- |
| **Tahap 1** | Pondasi Backend Go (Clean Architecture), Auth Username & PIN 6-Digit, Compact JWT (`MenuPerms` bitmask anti-HTTP 431), RBAC, Multi-Scope `NullMeansAll`, Sesi Kasir (`t_sesi_kasir`), WebSocket Hub | **Selesai & Terverifikasi** | [api-stage1.md](api-stage1.md) |
| **Tahap 2** | Core POS Engine: Scan 100% `kode_barcode` (`qty*barcode`), Repricing Idempoten, Auto-Split Kuota Karyawan 40%/30%, **Skema Promo 6-Tabel (`t_promotion*`: Produk Mandiri, Benefit Member Stacking, Promo Event, Cross-Sell Beli A → Diskon B, BOGO)**, QRIS EMVCo CRC16-CCITT, Checkout Atomik, **Deduksi (Potong Gaji Karyawan)**, Akumulasi Poin Loyalty, Hold/Recall, Void + Rollback Stok | **Selesai & Terverifikasi** | [api-stage2.md](api-stage2.md) |
| **Tahap 3** | Web POS Kasir Modern (`POSCashierPage`, Quick-Pick Catalog, Split Payment, Pembayaran Dinamis `t_pay_methode`, Deduksi Potong Gaji + Bukti TTD HRD, Bank `t_bank` + 111 `t_bank_kode`, Store vs Event/PIC/Promo, CRM Cari No. HP & Quick-Add Member, Pop-up Penawaran Promo Otomatis, Audio Feedback, Dark Mode, `React.lazy` + Vite `manualChunks`), Customer Display (`/display/:terminalId`), Local Print Bridge (ESC/POS + Slip Potong Gaji + Cash Drawer + TSPL 2-Kolom 33×15 mm) | **Selesai & Terverifikasi** | — |
| **Tahap 4** | Mobile POS Pameran (Flutter + Kamera Barcode + Bluetooth ESC/POS + SQLite Offline) | **Placeholder (`mobile-pos/`)** | — |
| **Tahap 5** | Backoffice Web Dinamis dari `public.t_menu` (53 menu + `web_route`), `frmPenjualanPameran`, `frmMasterUser`, `frmMasterMenu`, `frmSettingAkses`, Company Setup, **Setting Payment Dinamis (`t_pay_methode`)**, **Master Bank & QRIS (`t_bank` + `t_bank_kode`)**, **Program Promosi 6-Tabel (`t_promotion*`)**, Standarisasi 3 Template + 19 Komponen `common/` + 3 `layout/` + 3 Hooks + Dark Mode | **Selesai & Terverifikasi** | [api-backoffice.md](api-backoffice.md) |

---

## 2. Konfigurasi Database Target & Migrasi Skema Aditif

### A. Koneksi PostgreSQL Live (`backend-go/.env`)
| Parameter | Nilai |
| :--- | :--- |
| **Host / Port** | `localhost:5434` |
| **Database** | `db_syaamil_store_20240308_20260520` |
| **User / Password** | `postgres` / `bangkar` |
| **SSL Mode** | `disable` (pengembangan lokal) |

### B. Fakta Skema Eksisting yang Ditangani Khusus di Repository Go
1. **`public.t_user.user_id`** bertipe `VARCHAR`, sedangkan **`t_user_scope.user_id`** bertipe `INT4` dan **`t_sesi_kasir.user_id`** bertipe `VARCHAR`. Repository menggunakan helper `sqlInt64Expr(col)` dan `BTRIM(user_id::text) = $1`.
2. **`public.t_user.password` (`varchar`) vs `password_hash` (`text`)**: Selalu gunakan cast eksplisit `$n::varchar` dan `$n::text` untuk menghindari `SQLSTATE 42P08`.
3. **`public.t_user.active`** bertipe `CHAR(1)` dengan nilai campuran `'1'` dan `'Y'`. Seluruh query boolean menggunakan helper `sqlBoolExpr(col)`.
4. **`public.t_user_role`** & **`public.t_promotion_type`** tidak memiliki `UNIQUE CONSTRAINT` pada ID — seeding/upsert menggunakan `UPDATE` lalu `INSERT` atau `INSERT ... SELECT ... WHERE NOT EXISTS`.
5. **`public.t_penjualan_detail.payment_method`** & **`t_payment.payment_method`**: Diperluas via Migrasi `000004` menjadi `IN ('cash','credit_card','debit_card','ewallet','transfer','qris','deduksi')`.
6. **`public.t_penjualan_master.kode_payment`**: Memetakan `t_lookup.lookup_id` (`category = 'payment_method'`, mis. `1=cash`, `27=QRIS`, `28=deduksi`) sekaligus sinkron dengan `public.t_pay_methode.payment_active = 'Y'/'N'`.
7. **`public.t_penjualan_master.cust_phone`** bertipe `NUMERIC(15,0)` dan **`nomor_rekening`** bertipe `NUMERIC(16,0)` — disanitasi ke digit saja sebelum simpan.
8. **`public.t_promotion_assignment`** menyimpan `promotion_id` pada kolom `kode_pameran` dan kode cabang/lokasi pada `location_code` (kosong = GLOBAL).
9. **`public.t_event_promotion`** bisa berisi `event_code = NULL` dengan `event_id` terisi — query `promo_repo.go` mencocokkan baik `ep.event_code` maupun join `t_event.kode_event`.
10. **`public.t_promotion_type.promotion_type_name`** bertipe `VARCHAR(20)`.

### C. Daftar Migrasi Aditif (Aman & Idempoten)
1. [`000001_pos_platform_extensions.up.sql`](../backend-go/internal/database/migrations/000001_pos_platform_extensions.up.sql): `t_api_idempotency`, `t_penjualan_master.idempotency_key`, indeks unik sesi kasir aktif.
2. [`000002_sync_missing_pos_schema.up.sql`](../backend-go/internal/database/migrations/000002_sync_missing_pos_schema.up.sql): `t_org_outlet.use_sesi_kasir`, `t_produk.kode_barcode`, `t_produk.nama_suplier`, `t_document_settings`, `t_jns_transaksi`, `t_perjanjian`.
3. [`000003_add_web_route_to_t_menu.up.sql`](../backend-go/internal/database/migrations/000003_add_web_route_to_t_menu.up.sql): Menambahkan kolom `web_route VARCHAR(255)` dan `is_web_enabled BOOLEAN NOT NULL DEFAULT TRUE` ke `public.t_menu` serta mengisi rute web untuk seluruh 53 baris menu (7 folder induk + 46 halaman).
4. [`000004_enable_deduksi_and_qris_payment.up.sql`](../backend-go/internal/database/migrations/000004_enable_deduksi_and_qris_payment.up.sql): Memperluas CHECK constraint `payment_method` pada `t_payment` & `t_penjualan_detail` agar mendukung `'deduksi'` dan `'qris'`, serta memastikan baris `04 - Deduksi` & `06 - QRIS` ada di `public.t_pay_methode`.
5. [`000005_seed_promotion_types.up.sql`](../backend-go/internal/database/migrations/000005_seed_promotion_types.up.sql): Seed 4 tipe promosi standar pada `public.t_promotion_type` (`1: Promo Produk`, `2: Benefit Member`, `3: Promo Event`, `4: Cross-Sell / Bundle`).

### D. Akun & Data Seed Pengembangan
- **Super Admin (`go -C backend-go run ./cmd/seedadmin`):**
  - Username: `admin` | Password: `admin123` (`bcrypt`) | PIN 6-Digit: `123456` | `role_id = 99` (`Super Admin`) | Scope Tenant `1` (`NullMeansAll`) | 53 menu aktif di `t_role_menu_access`.
- **Promo, Event & Member Simulasi (`go -C backend-go run ./cmd/seedpromo`):**
  - Event Aktif: `EVT-2611-DEMO` (**Bazaar Akhir Tahun Syaamil 2026**, `event_end_date = +30 hari`, PIC: **Muhammad Dzikri**).
  - Member CRM Contoh: `CST-2611-MEM1` (**Ibu Siti Aminah**, HP **`081234567890`** / `6281234567890`, Tier **Silver 5%**, 250 poin).
  - 5 Program Promosi Live:
    1. **Promo Produk**: `ALHIFZ-A4-HIJAU` (barcode `20000028`) diskon `10%`.
    2. **Benefit Member**: `ALHIFZ-A4-HIJAU` (`20000028`) & `ALHIFZ-A4-NAVY` (`20000035`) tambahan diskon **`+10%`** khusus Member (`t_promotion_customers = 'MEMBER'`).
    3. **Cross-Sell (Beli A → Diskon B)**: Beli `ALHIFZ-A4-HIJAU` (`20000028`) → **`BI-40RMWYDS` (`20000066`, Buku Rahasia Wanita Surga) diskon `30%`** (otomatis memunculkan pop-up penawaran kasir!).
    4. **Promo Event**: Khusus `EVT-2611-DEMO` → `HIFZ-A4-PERJUZ` (`20000219`) diskon `20%` (tidak aktif di mode Store!).
    5. **BOGO B1G1**: `HIFZ-A5-JUNIOR-HIJAU` (`20000226`) Beli 1 Gratis 1 (`qty=1` pop-up `+1 Gratis`, `qty=2` baris bonus `Rp 0`).

---

## 3. Arsitektur Backend Golang (`backend-go/`)

```text
backend-go/
├── cmd/
│   ├── api/main.go               # Server HTTP Gin + WebSocket Display Hub (:8080)
│   ├── dbcheck/main.go           # Verifikasi 31 query live ke PostgreSQL
│   ├── seedadmin/main.go         # Seeder Super Admin (role_id=99), role 1/2 & 53 akses menu
│   └── seedpromo/main.go         # Seeder Promo 6-tabel, Event aktif, Member Silver + 7 Simulasi Live
└── internal/
    ├── config/                   # Loader .env & konfigurasi DB/JWT/CORS
    ├── database/                 # pgxpool + WithTx helper + SQL migrations (000001–000005)
    ├── domain/                   # Entitas domain (auth, outlet, product, promo, sales, session, backoffice)
    ├── middleware/               # JWTAuth, CORS, Logger, Idempotency, RBAC & RequireRoleIDs
    ├── repository/postgres/      # User, Outlet, Pameran, Session, Product, Promo, Sales, Backoffice, MenuModules
    ├── service/                  # AuthService, JWTManager (compact mp bitmask), SessionService, ProductService, RepricingEngine, QRISService, SalesService
    └── handler/                  # Router & HTTP/WS Handlers
```

### Aturan Bisnis & Operasional Kritis yang Diterapkan
1. **Role Isolation Ketat (`role_id` Numerik — `README §3`) & Compact JWT (Anti-HTTP 431):**
   - `RoleIDDeveloper = 99`, `RoleIDAdmin = 1`, `RoleIDCashier = 2`.
   - Untuk mencegah HTTP `431 Request Header Fields Too Large`, payload JWT tidak lagi menyematkan array struct `MenuAccess` — non-developer memakai peta bitmask 4-bit ringkas `mp` (`map[int64]uint8`), sedangkan `role_id = 99` mengosongkan `mp` sepenuhnya (ukuran token terjamin `< 4 KB`, diuji di `auth_service_test.go`).
2. **Scan Barcode 100% via `kode_barcode` (`README §4`):**
   - `FindByScanCode` ketat mencocokkan `BTRIM(COALESCE(p.kode_barcode, '')) = $1` pada `status_aktif = 'Y'` tanpa fallback ke `kode_isbn`/`kode_produk`, mendukung multiplier `qty*barcode`.
3. **Pembayaran Dinamis (`t_pay_methode`), Deduksi Potong Gaji, & Bank (`t_bank` + `t_bank_kode`):**
   - Kasir POS memuat `GET /api/v1/pos/payment-config` yang hanya menampilkan metode pembayaran berstatus `payment_active = 'Y'` di `public.t_pay_methode`, rekening/QRIS aktif dari `public.t_bank` (termasuk `bank_qris_raw` EMVCo asli), serta 111 kode bank Indonesia dari `public.t_bank_kode`.
   - **Deduksi (Potong Gaji Karyawan)**: Validasi server-side di `SalesService.CreateFinalSale` mewajibkan `cust_kode` berstatus karyawan (`is_employee = true`), `kembalian = 0` pada deduksi murni, tidak membuka laci kasir, menyimpan metadata periode & skema cicilan (`1x/2x/3x`) ke `keterangan`, serta mencetak blok **Bukti Potong Gaji & TTD Karyawan** pada struk thermal untuk arsip HRD/Payroll.
4. **Store vs Event (`event_end_date >= CURRENT_DATE`), PIC Event, & CRM Member:**
   - Default penjualan adalah **Store** (`kode_sales_type = 18`). Saat kasir berpindah ke **Event** / **Pameran**, kasir memilih Event dari `public.t_event` (difilter ketat `COALESCE(event_end_date, event_start_date) >= CURRENT_DATE AND event_closed_at IS NULL`), memuat **PIC Event** (`t_sales` → `t_customer`), **Promo Event** (`t_event_promotion` → `t_promotion`), dan tombol **"Cek Sesi Event"** (`POST /api/v1/pos/events/check-session`).
   - **CRM Member & Loyalty**: Pencarian telepon menormalisasi format `08...` ↔ `628...` otomatis; pendaftaran cepat kasir (`POST /api/v1/pos/customers/quick-add`) membuat kode `CST-yyMMxxxxx` di `t_customer` + mengaktifkan tier `Basic` di `t_customer_membership`; setiap transaksi member otomatis memperbarui `last_trans`, `total_spent`, `total_points`, dan log `t_customer_loyalty_points`.
5. **Repricing Engine 6-Tabel (`t_promotion*`), Cross-Sell (A → B), Member Extra Stacking, & Kuota Karyawan:**
   - **Idempoten & Order-Independent**: Baris bonus dihapus & baris pecahan disatukan sebelum reprice; urutan scan A→B maupun B→A menghasilkan harga identik.
   - **Cross-Sell (`t_promotion_products` A → `t_promotion_benefits.bogo_product_id` B)**: Jika A masuk keranjang dan B belum ada, engine menghasilkan `UpsellPrompt` (`CROSS_SELL_OFFER`) siap baca kasir; jika B ditambahkan, diskon `X%` / gratis langsung diterapkan ke B.
   - **Member Extra Stacking**: Jika produk sudah punya Promo Produk **dan** pelanggan adalah Member yang memiliki Benefit Member (`t_promotion_customers = 'MEMBER'` / `t_promotion_type = 2` / `t_membership.discount_percentage`), tambahan diskon Member ditumpuk secara proporsional. Jika pelanggan belum Member, muncul `MEMBER_BENEFIT_OFFER`.
   - **Auto-Split Kuota Karyawan**: Maks 2 pcs @ `40%`, selebihnya @ `30%` mengecualikan transaksi batal (`status <> 'C'`).

---

## 4. Arsitektur Frontend Web POS & Backoffice (`web-pos/`)

### A. POS Cashier Modern & Optimasi Performa
- **[POSCashierPage.tsx](../web-pos/src/pages/POSCashierPage.tsx)**:
  - Quick-Pick Product Catalog panel (filter kategori + 1-klik tambah keranjang), jam digital real-time, input Catatan Faktur, tombol **Struk Terakhir** (`lastReceipt` dipertahankan saat `clearCart`), tombol **Laci Kas**, **Audio Feedback** Web Audio API ([posAudio.ts](../web-pos/src/lib/posAudio.ts)) + mute toggle, manual discount `%` ber-PIN Supervisor, dan Dark Mode penuh.
  - Panel **Member / CRM** (*"Ibu/Bapak sudah jadi member?"* — Cari No. HP `F6` + Daftar Cepat) dan panel **Tipe Penjualan** (`Store` default vs `Event`/`Pameran` + PIC Event + Promo Event).
- **[PaymentModal.tsx](../web-pos/src/components/PaymentModal.tsx)**:
  - Metode bayar dinamis dari `t_pay_methode`, **Split Payment (Bayar Campuran)**, alur lengkap **Deduksi (Potong Gaji)** dengan inline pencarian karyawan + periode + tenor cicilan + slip TTD HRD, QRIS dinamis menggunakan `bank_qris_raw` live dari `t_bank`, selector 111 bank `t_bank_kode`, touch numpad, pecahan cepat, dan shortcut `Ctrl+Enter` / `Esc`.
- **[PromoOfferModal.tsx](../web-pos/src/components/PromoOfferModal.tsx)**: Pop-up otomatis saat scan produk pemicu promo atau memilih Member dengan tombol aksi 1-klik (`+ Tambah Produk B (Diskon X%)`, `Cari / Daftar Member`, `+1 Gratis`) dan de-duplikasi per sesi keranjang.
- **[EventPickerModal.tsx](../web-pos/src/components/EventPickerModal.tsx)** & **[CustomerSearchModal.tsx](../web-pos/src/components/CustomerSearchModal.tsx)**: Modal pilih Event aktif (`event_end_date >= hari ini` + Cek Sesi Event) & modal CRM 2-tab (Cari No. Telepon + Quick-Add Member baru).
- **Optimasi Bundle ([App.tsx](../web-pos/src/App.tsx) & [vite.config.ts](../web-pos/vite.config.ts))**: Seluruh halaman Backoffice & Customer Display menggunakan `React.lazy` + `<Suspense>` serta `manualChunks` (`vendor-react`, `vendor-query`, `vendor-icons`, `vendor-qr`) — bundle utama hanya ~355 kB (`gzip ~100 kB`) tanpa peringatan chunk.

### B. Standarisasi Template, Komponen, Multi-Theme & Hooks (`README §7`)
- **Custom Hooks:** `useFormShortcuts.ts`, `useDataGrid.ts`, `useExternalFilter.ts`, `useBarcodeScanner.ts`.
- **3 Template Utama:** `FormTemplateMaster.tsx`, `FormTemplateMasterDetail.tsx`, `FormTemplateMasterDetailListNoDetail.tsx`.
- **19 Komponen `common/`** + **3 Komponen `layout/`** (`MainLayout` dengan fallback 3-lapis untuk menu dinamis `t_menu.web_route`, `ThemeMenuDropdown`, `UserMenuDropdown`) + **Light & Dark Mode** (`themeStore.ts`).

### C. Local Print Bridge (`web-pos/print-bridge/server.mjs` — `127.0.0.1:9100`)
- `POST /print/receipt`: ESC/POS thermal + rincian metode pembayaran + **blok Bukti Potong Gaji & TTD Karyawan** otomatis saat ada pembayaran `deduksi` + pulsa Cash Drawer (`ESC p 0 25 250`) khusus transaksi tunai.
- `POST /print/closing`: Rekap closing shift kasir.
- `POST /print/label`: Label rak **TSPL 2 Kolom 33×15 mm (203 DPI)** (`README §6`, word-wrap maks 2 baris).
- `POST /drawer/open`: Pulsa buka laci kasir.

### D. Pemetaan Lengkap 53 Menu `public.t_menu` → `web_route`
Seluruh 53 baris `public.t_menu` (7 grup induk + 46 halaman) menyimpan kolom `web_route` dan `is_web_enabled` secara eksplisit di database:

| Grup Induk (`t_menu`) | Legacy `menu_url` / `form_name` | `web_route` | Komponen Halaman |
| :--- | :--- | :--- | :--- |
| **Master Data** (`5`) | `Retail.frmProduk` | `/backoffice/produk` | `MasterProductsPage.tsx` |
| **Master Data** (`5`) | `Retail.frmPrintTagPrice` | `/backoffice/print-tag-price` | `PrintTagPricePage.tsx` |
| **Master Data** (`5`) | `Retail.frmMasterMember`, `frmMasterWiraniaga` | `/backoffice/master/pelanggan`, `/karyawan` | `MasterEntitiesPage.tsx` |
| **Master Data** (`5`) | `frmMasterKategori`, `frmMasterSuplier` | `/backoffice/master/kategori`, `/supplier` | `MasterEntitiesPage.tsx` |
| **Master Data** (`5`) | `Retail.frmMasterBank` (`t_bank` + `t_bank_kode` + auto-parse QRIS) | `/backoffice/master/bank` | `MasterEntitiesPage.tsx` |
| **Master Data** (`5`) | `Retail.frmSettingPayment` (`t_pay_methode` toggle dinamis) | `/backoffice/master/payment` | `MasterEntitiesPage.tsx` |
| **Promosi & Event** (`35`) | `Retail.frmMasterPromosiNew` (6-tabel `t_promotion*` + `t_discount_rules`), `frmMasterEvent` | `/backoffice/promos` | `PromosEventsPage.tsx` |
| **Company Setup** (`40`) | `frmMasterTenant`, `frmMasterEntity`, `frmMasterBranch` | `/backoffice/company/:level` | `CompanySetupPage.tsx` |
| **Company Setup** (`40`) | `Retail.frmMasterOutlet` | `/backoffice/outlets` | `OutletsPameranPage.tsx` |
| **Transaksi** (`6`) | `Retail.frmPenjualanPameran` | `/backoffice/penjualan-pameran` | `PenjualanPameranPage.tsx` |
| **Transaksi** (`6`) | `frmPembelian`, `frmReturPameran`, `frmStokOpname`, `frmMasterPaket*` | `/backoffice/transaksi/*` | `InventoryOpsPage.tsx` |
| **Laporan** (`7`) | `frmReportPenjualan*`, `Reatil.frmReportPenjualanAvg`, `frmReportProfit`, `frmReportHutang` | `/backoffice/reports` | `SalesReportPage.tsx` |
| **Laporan** (`7`) | `frmReportStok`, `frmHistoryStok` | `/backoffice/reports/stok`, `/history-stok` | `InventoryOpsPage.tsx` |
| **Laporan** (`7`) | `Retail.frmDashboard` | `/backoffice` | `BackofficeDashboardPage.tsx` |
| **Pengaturan** (`8`) | `Retail.frmMasterMenu` | `/backoffice/menus` | `MasterMenuPage.tsx` |
| **Pengaturan** (`8`) | `frmSettingToko`, `Global`, `Hardware`, `CFD`, `MasterTerminal`, `AdminSettingKasir`, `EntryUpdate` | `/backoffice/settings/:section` | `SettingsToolsPage.tsx` |
| **Administrator & Tools** (`9`) | `Retail.frmMasterUser` | `/backoffice/users` | `UsersRbacPage.tsx` |
| **Administrator & Tools** (`9`) | `Retail.frmSettingAkses` | `/backoffice/role-access` | `RoleAccessMatrixPage.tsx` |
| **Administrator & Tools** (`9`) | `frmChangePassword`, `frmSystemLog`, `frmBackupDB`, `frmRestoreDB` | `/backoffice/settings/:section` | `SettingsToolsPage.tsx` |

---

## 5. Catatan Bug & Perbaikan Selama Migrasi

1. **HTTP `431 Request Header Fields Too Large` pada Vite proxy:** Disebabkan embedding 106 struct `MenuAccess` ke dalam JWT. Diperbaiki dengan compact 4-bit bitmask `MenuPerms` (`mp`) & auto-logout token basi `> 6144` byte di `api.ts`/`backofficeApi.ts`.
2. **`SQLSTATE 42P08` (`inconsistent types deduced`) pada `t_user.password` & `password_hash`:** Diperbaiki dengan cast eksplisit `$n::varchar` / `$n::text`.
3. **Kolom `t_menu` tanpa `web_route` sehingga Super Admin hanya melihat Dashboard:** Diperbaiki lewat migrasi `000003`, backfill 53 baris `t_menu`, dan 3-tier menu loader di `MainLayout.tsx`.
4. **CHECK constraint `t_payment` menolak `'deduksi'` / `'qris'`:** Diperbaiki via migrasi aditif `000004`.
5. **`t_event` lama melewati `event_end_date` masih muncul di picker:** Diperbaiki dengan filter `COALESCE(event_end_date, event_start_date) >= CURRENT_DATE AND event_closed_at IS NULL` di backend & frontend.
6. **`t_event_promotion` dengan `event_code = NULL`:** Diperbaiki di `promo_repo.go` dengan join `t_event` melalui `ep.event_id = e.event_id`.
7. **`t_promotion_type.promotion_type_name` `varchar(20)` & tanpa PK:** Diperbaiki dengan nama `<= 20` karakter dan query idempoten `WHERE NOT EXISTS`.
8. **Port `8080`/`5173` bentrok:** Ditangani oleh `Stop-PortListener` di [`start-dev.ps1`](../start-dev.ps1).

---

## 6. Panduan Menjalankan & Verifikasi

### Menjalankan Lingkungan Pengembangan
```powershell
# Jalankan Backend Go (:8080) + Frontend Web POS (:5173):
.\start-dev.ps1

# Opsional: ikut jalankan Local Print Bridge (:9100):
.\start-dev.ps1 -WithPrintBridge
```

- **Login Kasir / Backoffice:** `http://localhost:5173/login` (PIN `123456` atau Password `admin` / `admin123`)
- **Layar Kasir POS:** `http://localhost:5173/pos`
- **Backoffice Dinamis:** `http://localhost:5173/backoffice`
- **Customer Display:** `http://localhost:5173/display/POS-WEB-01`

### Perintah Seed & Verifikasi Teknis
```powershell
# Seed ulang Super Admin (role_id=99) & 53 akses menu
go -C backend-go run ./cmd/seedadmin

# Seed data promo 6-tabel, event aktif, member Silver & jalankan 7 simulasi live
go -C backend-go run ./cmd/seedpromo

# Terapkan optimasi FK/Index/Function (000007) & seed data mandatory (t_pameran, t_terminal, t_kategori, t_suplier, t_stok_lokasi, t_cfd_*)
go -C backend-go run ./cmd/seedmandatory

# Backend build, vet, & seluruh unit test (termasuk Cross-Sell, Member Stacking, Employee Auto-Split, JWT < 4KB)
go -C backend-go build ./...
go -C backend-go vet ./...
go -C backend-go test -v ./internal/service/... ./internal/handler/... ./internal/middleware/...

# Uji 31 query repository langsung terhadap PostgreSQL live
go -C backend-go run ./cmd/dbcheck

# Frontend TypeScript check & production build
npm --prefix web-pos run typecheck
npm --prefix web-pos run build

# Syntax check Local Print Bridge
node --check web-pos/print-bridge/server.mjs
```

### Status Data Live Terverifikasi (`cmd/dbcheck`)
- `public.t_menu`: **53 menu aktif** (`web_route` terisi lengkap) | `public.t_role_menu_access`: **53 akses role 99**
- Organisasi: **1 Tenant**, **4 Entitas**, **12 Cabang**, **5 Outlet**
- Master Data: **675 Produk aktif (`status_aktif = 'Y'`)**, **428 Pelanggan**, **9 User**, **1 Bank aktif (`t_bank`)**, **111 Kode Bank (`t_bank_kode`)**, **6 Metode Pembayaran aktif (`t_pay_methode`)**
- Promosi & Event: **4 Tipe Promosi (`t_promotion_type`)**, **5 Program Promosi aktif (`t_promotion*`)**, **1 Event aktif (`EVT-2611-DEMO`)**, **1 PIC Event (`Muhammad Dzikri`)**
- Optimasi & Fitur Modern POS (Paket A, B, C & Foto Produk):
  - **Migrasi `000006`–`000008`:** Kolom `t_produk.image_url` + upload foto produk + default SVG; **24 Unique Index**, **19 Foreign Key**, **19 B-Tree Index**, **3 PostgreSQL Functions** (`fn_normalize_phone_id`, `fn_get_available_stock`, `fn_touch_updated_at`); pembersihan **49 tabel duplikat 0-row** (tersisa **92 tabel aktif** dengan `t_audit_log` & `t_broadcast_msg` teroptimasi).
  - **Paket A:** Live Stock Sync (`t_stok_lokasi` + `t_stok_pameran`), Tukar Poin (`1 poin = Rp 100`) & Cashback + Auto-Upgrade Tier, Kas Shift (`t_arus_kas`) + Z-Report Kalkulator Pecahan Rupiah, Struk WhatsApp 1-Klik.
  - **Paket B:** Dashboard Eksekutif (Grafik Harian, Profit/HPP, Stok Kritis), Retur Penjualan, Stok Opname, Pembelian, Paket Bundling (`t_paket`), Rekap Potong Gaji HRD (Export CSV), & Komisi PIC Event (`t_sales_event_commission`).
  - **Paket C:** Smart CFD Signage (`t_cfd_ads`, `t_cfd_ticker`, `t_broadcast_msg`), Enterprise Audit Trail (`t_audit_log`), Command Palette (`Ctrl+K`), dan Offline-First PWA (`sw.js` + `offlineQueue.ts`).
