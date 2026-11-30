<<<<<<< HEAD
# syspro-pos-platform-gemini
Platform migrasi **SYSPro Point of Sales** dari aplikasi desktop VB.NET
=======
# SYSPro POS Platform

Platform migrasi **SYSPro Point of Sales** dari aplikasi desktop VB.NET + PostgreSQL ke arsitektur **Web & Mobile** modern dengan backend **Golang**.

## Struktur Workspace

```text
syspro-pos-platform/
├── backend-go/   # REST API & WebSocket real-time hub (Golang + Gin + pgx/v5)
├── web-pos/      # Aplikasi Web POS & Backoffice (React/Next.js + TypeScript)
├── mobile-pos/   # Aplikasi Mobile POS Pameran (Flutter)
└── docs/         # Dokumentasi arsitektur, kontrak API, dan skema DDL PostgreSQL
```

## Tahap 1 — Pondasi Backend & Auth/Sesi Kasir
- Setup Clean Architecture di `backend-go/`
- Koneksi `pgxpool` ke database PostgreSQL eksisting SYSPro (tanpa mengubah skema inti)
- Modul Autentikasi, RBAC (`t_user_role`), Multi-Scope (`t_user_scope`), Outlet & Pameran (`t_org_outlet`, `t_pameran`), serta Sesi Kasir (`t_sesi_kasir`)
- Lihat [docs/api-stage1.md](docs/api-stage1.md) untuk kontrak API Tahap 1.
# SYSPro Point of Sales — Panduan Migrasi & Standar Bisnis (Web & Mobile)

Dokumen ini menjadi panduan utama pengembangan dan migrasi **SYSPro Point of Sales** menuju arsitektur modern berbasis **Golang Backend + PostgreSQL + Web POS/Backoffice + Mobile POS**, lengkap dengan standar arsitektur, konfigurasi lingkungan, aturan bisnis, dan standar UI/UX komponen frontend.

---

## 1. Arsitektur, Direktori Utama & Sumber Referensi

### A. Struktur Monorepo Target
* **`backend-go/` (`syspro-pos-api`):** REST API & WebSocket real-time hub menggunakan Go (`1.22+`), router `chi`/`gin`, dan driver `jackc/pgx/v5/pgxpool`.
* **`web-pos/` (`syspro-pos-web`):** Aplikasi kasir Web & Backoffice (React + TypeScript + Vite PWA + Tailwind CSS + TanStack Query).
* **`mobile-pos/` (`syspro-pos-mobile`):** Aplikasi kasir pameran/lapangan (Flutter dengan kamera barcode, cetak Bluetooth ESC/POS, dan antrean offline SQLite).
* **`docs/`:** Spesifikasi arsitektur (`spesifikasi_migrasi_syspro_pos_antigravity_blueprint.md`) dan skema DDL PostgreSQL.

### B. Sumber Referensi Legacy & Proses Bisnis
1. **Legacy Desktop System (`syspro_net`):**
   * **Lokasi Kode:** `D:\Rana Nugraha\Documents\Visual Studio 2022\PointOfSales2022WebApiCorlabVer2NullMeansAll`
   * **Tech Stack:** Visual Basic .NET (.NET Framework 4.7.2), DevExpress WinForms, PostgreSQL.
   * **Peran:** Sumber referensi utama *business logic*, rumus kalkulasi, alur approval dokumen, query SQL asli, dan desain layout laporan/struk yang direplikasi ke sistem Web & Mobile.
---

## 2. Konfigurasi Database & Lingkungan Pengembangan

Koneksi database PostgreSQL pengembangan dan migrasi diarahkan ke instance berikut:

| Parameter | Nilai Konfigurasi | Keterangan |
| :--- | :--- | :--- |
| **DB Host** | `localhost` | Server database lokal |
| **DB Port** | `5434` | Port PostgreSQL aktif |
| **DB Name** | `db_syaamil_store_20240308_20260520` | Database target SYSPro POS |
| **Username** | `postgres` | Superuser database pengembangan |
| **Password** | `bangkar` | Kredensial autentikasi database |
| **SSL Mode** | `disable` | Khusus lingkungan pengembangan lokal |

**Contoh `DATABASE_URL` untuk `backend-go/.env`:**
```env
APP_PORT=8080
DB_HOST=localhost
DB_PORT=5434
DB_USER=postgres
DB_PASSWORD=bangkar
DB_NAME=db_syaamil_store_20240308_20260520
DATABASE_URL=postgres://postgres:bangkar@localhost:5434/db_syaamil_store_20240308_20260520?sslmode=disable
```

> **Catatan Keselarasan Skema PostgreSQL:**
> * `t_user.user_id` dan `t_user_scope.user_id` bertipe `INTEGER`, sedangkan `t_sesi_kasir.user_id` bertipe `VARCHAR(50)` (wajib konversi ke string saat query/insert sesi kasir).
> * `t_pameran` menggunakan `kode_pameran` (`VARCHAR(50)`) sebagai `PRIMARY KEY` dan `pameran_id` (`INTEGER`) sebagai *unique index*.
> * `t_promotion_assignment` menyimpan `promotion_id` pada kolom `kode_pameran` dan kode lokasi/cabang pada kolom `location_code`.

---

## 3. Aturan Keamanan Peran & Hak Akses (Role Isolation)

Setiap endpoint API dan antarmuka Web/Mobile wajib memisahkan level otoritas secara ketat menggunakan nilai numerik `role_id` (dilarang mengandalkan pencocokan string nama role):

1. **Developer / Super Admin (`role_id = 99`):**
   * Satu-satunya role yang diizinkan mengakses **Developer Mode / Maintenance Console**, pengaturan teknis database/API sistem, serta mengelola entri role `99` di manajemen hak akses.
   * Dilarang melakukan *hardcode* debug `role_id = 99` pada sesi login non-developer.
2. **Administrator (`role_id = 1`):**
   * Memiliki akses administrasi operasional (manajemen user/role non-developer, master data, laporan, serta pengaturan hardware & komunikasi), tetapi **tidak** memicu mode atau indikator *Super Developer Maintenance*.
3. **Kasir (`role_id = 2`) & Role Operasional Lainnya:**
   * **Ditolak mutlak** dari halaman manajemen hak akses/user (`frmSettingAkses`) dan tab pengaturan teknis sistem/DB/accounting/komunikasi.
   * Hanya diizinkan mengakses layar transaksi POS, sesi kasir miliknya, dan pengaturan perangkat lokal kasir (Printer Kasir, Printer Label, Customer Display, Cash Drawer).

---

## 4. Aturan Scan Barcode & Pencarian Produk

* **Scan Cepat 100% via `kode_barcode`:** Pencarian scan barcode utama hanya mencocokkan kolom `t_produk.kode_barcode` pada produk berstatus aktif (`status_aktif = 'Y'`), tanpa *fallback* otomatis ke `kode_isbn` atau `kode_produk` agar tidak terjadi salah scan barang.
* **Multiplier Kuantitas:** Input scanner mendukung format `qty*barcode` (contoh: `5*20004224` otomatis menambahkan `5` pcs produk dengan `kode_barcode = '20004224'`).
* **Identitas Keranjang:** Pencocokan item di keranjang dan detail penjualan (`t_penjualan_detail`) tetap menggunakan `kode_produk` sebagai kunci utama sambil membawa informasi `kode_barcode`.

---


##5. Arsitektur & Aturan Pricing: Diskon, Promo, Event & Member

Evaluasi harga keranjang (POST /api/v1/pos/cart/reprice) bersifat idempoten (menormalkan baris pecahan dan menghapus baris bonus otomatis sebelum menghitung ulang) menggunakan arsitektur Bottom-Up Modular yang memisahkan mesin hitung potongan harga dari wadah pemasaran dan jadwal kampanye.

A. Hirarki & Alur Pembuatan (Bottom-Up Flow)

Tampilkan Kode
Download diagram SVG
1. Level 1: Aturan Diskon (t_discount_rules) — Mesin Kalkulasi
	• Berisi rumus murni potongan harga, syarat minimal belanja/kuantitas, target (applies_to: 'product', 'category', 'all', atau 'invoice'), dan segmen pelanggan (customer_group).
	• Bersifat reusable dan dapat berjalan mandiri tanpa terikat promo maupun event.
	• Kolom tanggal/jam (discount_start_date, discount_end_date, discount_start_time, discount_end_time) bersifat Nullable (diisi hanya untuk diskon mandiri yang berbatas waktu).
2. Level 2: Promo (t_promotion + t_promotion_benefits) — Wadah Penawaran & Jadwal
	• Membungkus satu atau lebih aturan diskon/benefit melalui tabel jembatan t_promotion_benefits (kolom discount_id merujuk ke t_discount_rules.discount_id untuk tipe 'discount'/'bogo', atau NULL untuk 'cashback'/'free_shipping'/'voucher').
	• Mengatur jadwal spesifik: start_date (wajib), end_date (nullable; NULL berarti evergreen / berlaku terus-menerus), active_days (JSONB array hari berulang, misal ["FRI"]), start_time, dan end_time (Flash Sale / Happy Hour).
	• Dapat berjalan mandiri (tanpa masuk ke t_event_promotion) atau dikaitkan ke dalam event, serta difilter berdasarkan lokasi/pameran melalui t_promotion_assignment.
3. Level 3: Event (t_event + t_event_promotion) — Momentum & Tema Acara
	• Wadah kampanye besar dengan event_start_date dan event_end_date yang wajib (NOT NULL).
	• Pewarisan Jadwal Mutlak (Date Inheritance): Jika promo terikat pada event melalui t_event_promotion, jadwal event menjadi batas mutlak—jika event berakhir atau nonaktif, promo di dalamnya otomatis berhenti meskipun end_date promo masih panjang.

B. Penyesuaian Skema DDL PostgreSQL

sql
-- 1. Primary Key & Mandatory Dates pada Event
ALTER TABLE public.t_event
  ADD CONSTRAINT pk_t_event PRIMARY KEY (event_id),
  ALTER COLUMN event_start_date SET NOT NULL,
  ALTER COLUMN event_end_date SET NOT NULL;

-- 2. Jadikan t_discount_rules Mandiri & Reusable
ALTER TABLE public.t_discount_rules
  ADD CONSTRAINT pk_t_discount_rules PRIMARY KEY (discount_id),
  DROP COLUMN IF EXISTS promotion_id,
  ALTER COLUMN discount_start_date DROP NOT NULL,
  ALTER COLUMN discount_end_date DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS discount_start_time TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS discount_end_time TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS priority INTEGER DEFAULT 1;

-- 3. Fleksibilitas Jadwal Evergreen, Hari Berulang & Jam pada t_promotion
ALTER TABLE public.t_promotion
  ADD CONSTRAINT pk_t_promotion PRIMARY KEY (promotion_id),
  ALTER COLUMN end_date DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS active_days JSONB DEFAULT '["MON","TUE","WED","THU","FRI","SAT","SUN"]'::jsonb,
  ADD COLUMN IF NOT EXISTS start_time TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS end_time TIME WITHOUT TIME ZONE;

-- 4. Jembatan Promo -> Discount Rules pada t_promotion_benefits
ALTER TABLE public.t_promotion_benefits
  ADD CONSTRAINT pk_t_promotion_benefits PRIMARY KEY (benefit_id),
  ADD COLUMN IF NOT EXISTS discount_id INTEGER,
  ALTER COLUMN benefit_type_id DROP NOT NULL,
  ADD CONSTRAINT fk_promo_benefits_discount FOREIGN KEY (discount_id)
    REFERENCES public.t_discount_rules(discount_id)
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Jembatan Event <-> Promo pada t_event_promotion
ALTER TABLE public.t_event_promotion
  ADD CONSTRAINT pk_t_event_promotion PRIMARY KEY (event_promo_id),
  ALTER COLUMN event_id SET NOT NULL,
Gunakan kode dengan hati-hati.
ADD CONSTRAINT fk_event_promo_event FOREIGN KEY (event_id)
REFERENCES public.t_event(event_id)
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT uq_event_promotion_pair UNIQUE (event_id, promotion_id);

### C. Urutan Evaluasi & Kalkulasi Keranjang (`cart/reprice`)

1. **Profil Pelanggan & Riwayat Valid:**
   * Memuat profil dari `t_customer` + `t_customer_membership` (`is_employee`, `is_member`, `is_institution`, `customer_group`, `total_points`, `cashback_balance`, serta cek transaksi pertama `is_first_purchase`).
   * Penghitungan riwayat pembelian kuota pelanggan wajib mengecualikan transaksi yang dibatalkan (`COALESCE(status, 'N') <> 'C'`).
2. **Tahap 1 — Diskon Level Item (`applies_to IN ('product', 'category', 'all')`):**
   * **Aturan Diskon Bertingkat Karyawan (*Auto-Split Line*):** Membaca aturan khusus karyawan dari `t_discount_rules` (`is_employee_only = TRUE`) atau fallback standar: **maksimal 2 pcs per produk mendapat diskon 40%**, dan **kelebihannya (> 2 pcs) mendapat diskon 30%**. Jika membeli melebihi sisa kuota 40% (misal sisa 1 pcs, beli 3 pcs), sistem memecah otomatis menjadi **1 pcs @ 40%** dan **2 pcs @ 30%** (dan menggabungkannya kembali jika pelanggan diganti ke `Umum / 0.00.0000`).
   * **Evaluasi Multi-Sumber & Best-Price Rule:** Mengevaluasi aturan aktif dari `t_discount_rules` (via Diskon Mandiri, Promo Mandiri, atau Promo Event). Jika tidak ada promo maupun diskon khusus yang lebih besar, sistem wajib mempertahankan diskon bawaan master produk (`t_produk.diskon` / `base_diskon`) tanpa meresetnya ke nol.
3. **Tahap 2 — Diskon Tambahan Membership & Total Transaksi (`applies_to = 'invoice'`):**
   * **Diskon Member Level Invoice (Default):** Dihitung secara **majemuk (bertingkat / compounding)** dari **Total Subtotal Keranjang** setelah seluruh diskon level item selesai dikalkulasi (bukan dijumlahkan langsung persentasenya).
     * *Contoh:* Harga Awal Rp100.000 - Diskon Produk/Event 10% = Subtotal Rp90.000 → Diskon Member Invoice 5% (Rp4.500) = **Rp85.500**.
   * **Pengecualian Margin (*Exclusion*):** Produk/kategori dengan margin tipis yang dikecualikan tidak ikut dihitung ke dalam dasar pengenaan diskon invoice member.
   * **Diskon Member Level Item (Opsional):** Jika aturan member dikonfigurasi dengan `applies_to = 'product'` atau `'category'`, potongan diterapkan langsung pada baris item terkait di Tahap 1 sesuai `priority` dan flag `is_stackable`.
4. **Notifikasi Kasir, BOGO & Audit Log Transaksi:**
   * Menghasilkan daftar `alerts` terstruktur (`EMPLOYEE_QUOTA`, `APPLIED`, `OFFER_BOGO`, `CART_BENEFIT`, `UPSELL`) untuk ditampilkan ke kasir, termasuk opsi menambahkan baris barang gratis BOGO (`diskon 100%`, `harga_net = 0`) agar stok ikut terpotong akurat.
   * Saat simpan transaksi, sistem wajib mencatat referensi sumber diskon (`discount_id`, `promotion_id` [nullable], dan `event_id` [nullable]) pada detail/header transaksi untuk audit akuntansi dan laporan performa kampanye.

---

## 6. Standar Cetak Label Barcode TSPL (2 Kolom 33×15 mm)

Untuk cetak label rak/produk menggunakan printer thermal TSPL (203 DPI):

* **Judul Produk Maksimal 2 Baris:** Judul panjang otomatis dibungkus (*word-wrap*) menjadi maksimal **2 baris**; teks melebihi 2 baris dipotong aman agar tidak menyeberang ke kolom label sebelahnya atau menabrak barcode.
* **Proporsi Vertikal Seimbang:**
  * *Judul 1 Baris:* Judul di `Y = 6`, Barcode di `Y = 21` (tinggi `50` dot), Kode di `Y = 74`, Harga di `Y = 89`.
  * *Judul 2 Baris:* Judul baris 1 di `Y = 6`, baris 2 di `Y = 19`, Barcode di `Y = 34` (tinggi `42` dot), Kode di `Y = 79`, Harga di `Y = 94`.

---

## 7. Standarisasi Frontend: Template, Komponen Reusable & Hooks

Untuk menjaga konsistensi UI/UX, performa tinggi, dan kecepatan *development*, seluruh modul frontend di `web-pos/` dibangun menggunakan arsitektur berbasis komponen, **3 Template Utama**, standar performa grid, dan **Custom Hooks**.

### 📐 3 Template Utama (Pondasi Form Developer)
Lokasi: `web-pos/src/components/templates/`

1. **`FormTemplateMaster.jsx` (Template Master Data Standar)**
   * **Tujuan:** Digunakan untuk form data master tunggal tanpa sub-tabel relasi bersarang (misal: *Partner/Customer/Vendor*, *Chart of Accounts*, *Produk/Part Number*, *Expense Master*).
   * **Fitur Bawaan:** Manajemen lifecycle CRUD (Tambah, Edit, Hapus, Simpan, Batal), *inline filter* kolom otomatis, pagination/virtual scroll, export data, serta integrasi keyboard shortcut.
2. **`FormTemplateMasterDetail.jsx` (Template Transaksi Master-Detail)**
   * **Tujuan:** Digunakan untuk transaksi operasional berjenjang yang memiliki dokumen induk (*header*) dan daftar rincian barang/beban (*detail rows*), seperti *Penjualan POS*, *Sales Order*, *Purchase Order*, *Requisition*, *Cash In/Out*, dan *Voucher*.
   * **Fitur Bawaan:** Navigasi multi-sub-tab (rincian item, alamat pengiriman, terms of payment, approval routing), auto-kalkulasi (subtotal, diskon, PPN, grand total), inline editing detail grid, serta panel aksi status/approval.
3. **`FormTemplateMasterDetailListNoDetail.jsx` (Template Master-Detail Terpadu Satu List)**
   * **Tujuan:** Digunakan untuk modul transaksi atau monitoring yang menggabungkan informasi master beserta atribut relasinya dalam satu grid tampilan terpadu tanpa memerlukan panel sub-detail terpisah (misal: *Standard Transaction*, monitoring rekap kasir/jurnal, atau daftar mutasi cepat).
   * **Fitur Bawaan:** Mode seleksi ringkas, filter inline cepat, integrasi action toolbar, dan preview cetak ringkasan tanpa navigasi berbelit.

### 🧰 Daftar Komponen Reusable & Kegunaannya
Lokasi: `web-pos/src/components/common/` & `web-pos/src/components/layout/`

| Komponen | Lokasi File | Kegunaan & Peran Utama |
| :--- | :--- | :--- |
| **`DataGridTable`** | `common/DataGridTable.jsx` | Grid tabel data utama berperforma tinggi. Mendukung *inline filter row*, resizable & sortable columns, virtual scroll, multi-select, dan sub-row expansion. |
| **`DataGridHeader`** | `common/DataGridHeader.jsx` | Header kolom grid dengan indikator sorting dinamis, penyesuaian lebar kolom, serta alignment teks dan nominal uang. |
| **`GridToolbar`** | `common/GridToolbar.jsx` | Toolbar aksi di atas tabel: tombol Tambah, Edit, Hapus, Refresh, Filter Toggle, Export Excel, dan Print. |
| **`GridTypeDropdown`** | `common/GridTypeDropdown.jsx` | Dropdown di sudut kanan atas untuk beralih tipe view tabel secara instan (*Standard Grid*, *Master-Detail*, *Report View*) ala ERPNext. |
| **`LookupPicker`** | `common/LookupPicker.jsx` | Komponen input pencarian relasi data pintar dilengkapi modal popup, autocomplete, keyboard navigation, dan pemetaan multi-kolom otomatis. |
| **`AccountLookupModal`** | `common/AccountLookupModal.jsx` | Modal lookup khusus pencarian rekening / Chart of Accounts (COA) dengan filter grup akun dan hierarki akun keuangan. |
| **`ItemLookupModal`** | `common/ItemLookupModal.jsx` | Modal lookup khusus pencarian barang, inventory, atau part number beserta informasi stok, satuan unit (UOM), dan harga. |
| **`TreeParentPicker`** | `common/TreeParentPicker.jsx` | Komponen selektor berbasis hierarki pohon (tree view) untuk struktur menu bertingkat, struktur organisasi, dan pengelompokan akun. |
| **`MoneyInput`** | `common/MoneyInput.jsx` | Input angka khusus transaksi keuangan dengan pemisah ribuan otomatis (*thousand separator*), format desimal, dan validasi nilai. |
| **`FormActionBar`** | `common/FormActionBar.jsx` | Bar tombol navigasi form: Simpan, Edit, Batal, Kembali, Cetak, dan indikator status dokumen. |
| **`FormActionSidebar`** | `common/FormActionSidebar.jsx` | Sidebar vertikal di sisi kanan form untuk akses cepat aksi transaksi, riwayat singkat, dan status approval. |
| **`FormBalanceBadge`** | `common/FormBalanceBadge.jsx` | Badge visual indikator keseimbangan debit vs kredit pada jurnal/kasir (indikator hijau jika *Balance*, merah jika terjadi selisih). |
| **`FormSubTabs`** | `common/FormSubTabs.jsx` | Komponen tab internal di form transaksi untuk membagi bagian rincian (misal: Rincian Barang, Alamat, Termin, Biaya Tambahan). |
| **`ReportGridTab`** | `common/ReportGridTab.jsx` | Tab terintegrasi untuk menyajikan laporan dan rekapitulasi data langsung di dalam modul terkait tanpa membuka menu terpisah. |
| **`PrintDocumentViewer`** | `common/PrintDocumentViewer.jsx` | Komponen **standar resmi print out** berbasis React murni (tanpa DevExpress): mendukung *height-budget pagination*, pilihan kertas A5 Landscape / A5 Rotated / A4 Portrait, Cetak Dokumen, Export PDF, dan cetakan gabungan multi-dokumen (lihat `PRINT_OUT_STANDARD.md`). |
| **`ThemeSelector`** | `common/ThemeSelector.jsx` | Komponen pemilih tema aplikasi (Light, Dark, dan tema aksen warna enterprise) secara interaktif. |
| **`ModuleHelpModal`** | `common/ModuleHelpModal.jsx` | Modal dialog bantuan interaktif dan dokumentasi alur kerja modul langsung di dalam form (*in-app help*). |
| **`ModuleGuideTabPane`** | `common/ModuleGuideTabPane.jsx` | Tab panduan SOP operasional dan petunjuk pengisian modul untuk memandu pengguna baru. |
| **`LoadingSpinner`** | `common/LoadingSpinner.jsx` | Indikator visual loading yang halus saat proses request API atau operasi database sedang berjalan. |
| **`MainLayout`** | `layout/MainLayout.jsx` | Shell layout utama sistem web: sidebar menu navigasi bertingkat, sistem tab multi-dokumen (seperti tab web browser), dan breadcrumb. |
| **`ThemeMenuDropdown`** | `layout/ThemeMenuDropdown.jsx` | Menu kontrol tema di navbar atas untuk kemudahan akses penggantian tema kapan saja. |
| **`UserMenuDropdown`** | `layout/UserMenuDropdown.jsx` | Menu profil user di navbar, menampilkan nama user, hak akses grup/area, serta opsi logout aman. |

### ⚡ Standar Performa Grid & Tema UI
* **Inline Column Filter Row di Awal Grid:** Baris filter khusus disematkan langsung di baris pertama header grid untuk penyaringan instan per kolom (kode, tanggal, partner, status) tanpa membuka dialog filter terpisah.
* **Lazy Load & Virtual Scrolling:** Grid tabel wajib menerapkan *lazy loading* dan *virtualized scrolling* agar mampu memuat ribuan hingga puluhan ribu baris transaksi tanpa lag dan menjaga penggunaan memori browser tetap ringan.
* **Dukungan Multi-Theme (Light & Dark Mode):** Seluruh komponen wajib mengikuti token tema agar mendukung mode terang (*Light*) maupun mode gelap (*Dark*) secara konsisten.

### 🪝 Custom Hooks Standar Pengembang
Lokasi: `web-pos/src/hooks/`

* **`useFormShortcuts.js`:** Hook terpusat untuk mendengarkan tombol shortcut keyboard (`Ctrl+S`, `F2`, `F3`, `F4`, `Esc`) agar pengguna dapat beroperasi penuh tanpa mouse.
* **`useDataGrid.js`:** Hook pengelola state tabel data (sorting, inline filtering, multi-row selection, dan lazy loading pagination).
* **`useExternalFilter.js`:** Hook utilitas untuk sinkronisasi pencarian cepat dan parameter filter eksternal antar komponen.
>>>>>>> f326bd4 (first commit)
