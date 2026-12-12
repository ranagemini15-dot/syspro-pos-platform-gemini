# SYSPro Point of Sales — Multi-Tenant POS, Backoffice & Open Integration Platform

**SYSPro Point of Sales** (`ranagemini15-dot/syspro-pos-platform-gemini`) adalah platform migrasi aplikasi kasir ritel & pameran dari desktop VB.NET + PostgreSQL menuju arsitektur modern **Multi-Tenant** berbasis **Backend Golang (`backend-go/`)**, **PostgreSQL**, **Web POS & Backoffice PWA (`web-pos/`)**, **Local Print Bridge Windows/macOS**, dan **Mobile POS (`mobile-pos/`)**.

---

## 1. Struktur Monorepo, Sumber Referensi & Indeks Dokumentasi

### A. Struktur Workspace

```text
D:\AntiGravity\syspro-pos-platform-gemini\
├── README.md                                      # Panduan utama, standar bisnis & standar UI/UX proyek
├── GEMINI.md                                      # Agent Skill & instruksi wajib workspace Antigravity
├── backend-go/                                    # REST API, Repricing Engine, WebSocket CFD & Print Bridge (Go 1.23+ / Gin / pgx/v5)
├── web-pos/                                       # Web POS Kasir & Backoffice (React + TypeScript + Vite PWA + Tailwind CSS)
├── mobile-pos/                                    # Aplikasi Mobile POS Pameran (Flutter + Kamera ML Kit + Bluetooth ESC/POS + SQLite)
└── docs/
    ├── README.md                                  # Indeks navigasi seluruh dokumentasi teknis
    ├── 01-architecture/                           # Blueprint migrasi, skema DB & riwayat refactoring modular Fase 4
    ├── 02-api-integrations/                       # Kontrak REST API POS/Backoffice & Open Integration Hub (HRIS)
    └── 03-operations-deploy/                      # Alur Git/GitHub, build paket distribusi & deploy produksi
```

### B. Sumber Referensi Legacy Desktop (`syspro_net`)

* **Lokasi Kode Referensi:**
  * `D:\Rana Nugraha\Documents\Visual Studio 2022\PointOfSales2022WebApiCorlabVer2NullMeansAll` *(acuan utama aturan POS & semantik `NullMeansAll`)*
  * `D:\Rana Nugraha\Documents\Visual Studio 2022\SYSPro_Manufacturing_WebAPI_de24_2026116` *(acuan standar ERP, template form & laporan)*
* **Tech Stack Legacy:** Visual Basic .NET (.NET Framework 4.7.2), DevExpress WinForms, PostgreSQL.
* **Peran:** Sumber rujukan *business logic*, rumus kalkulasi, alur approval dokumen, query SQL asli, dan tata letak struk/laporan.

### C. Indeks Dokumentasi Teknis (`docs/`)

| Kategori | Dokumen | Cakupan Utama |
| :--- | :--- | :--- |
| **Arsitektur & Skema** | [`docs/01-architecture/system-blueprint-and-migration.md`](docs/01-architecture/system-blueprint-and-migration.md) | Blueprint migrasi, peta menu `t_menu`, catatan tipe data PostgreSQL, & migrasi aditif `000001`–`000024` |
| **Arsitektur & Skema** | [`docs/01-architecture/modular-refactoring-history.md`](docs/01-architecture/modular-refactoring-history.md) | Dokumentasi dekomposisi modular (*god-file refactoring*) Fase 4A–4K di `backend-go` dan `web-pos` |
| **Arsitektur & Skema** | [`docs/01-architecture/hris-dual-track-users-and-pic-architecture.md`](docs/01-architecture/hris-dual-track-users-and-pic-architecture.md) | Sinkronisasi otomatis HRIS (`emp_mstr`), *Dual-Track User* (`EMPLOYEE`/`OUTSOURCE`), & Master PIC (`t_sales`) |
| **API & Integrasi** | [`docs/02-api-integrations/pos-and-backoffice-api.md`](docs/02-api-integrations/pos-and-backoffice-api.md) | Kontrak lengkap endpoint Auth, Sesi Kasir, WebSocket CFD, POS Core, Repricing, QRIS, & Backoffice |
| **API & Integrasi** | [`docs/02-api-integrations/open-integration-hub-hris.md`](docs/02-api-integrations/open-integration-hub-hris.md) | Spesifikasi Multi-Tenant Open API Gateway, `X-API-Key`, & sinkronisasi karyawan HRIS |
| **Operasional & Deploy** | [`docs/03-operations-deploy/git-workflow-and-commit.md`](docs/03-operations-deploy/git-workflow-and-commit.md) | Aturan `.gitignore`, *Conventional Commits*, dan skrip PowerShell verifikasi + push GitHub |
| **Operasional & Deploy** | [`docs/03-operations-deploy/production-deploy-and-distribution.md`](docs/03-operations-deploy/production-deploy-and-distribution.md) | Pemisahan `DEV`/`PROD`, build Print Bridge Win/macOS, pengemasan `dist/`, & deploy Virtualmin |

---

## Branch Pengembangan & Review Kode (`accounting`)

* **Branch aktif pengembangan, audit kode & pengukuran aplikasi:** `accounting` (`origin/accounting`) — dipakai sebagai patokan utama untuk seluruh fitur Akuntansi Enterprise (`t_acc_*`), *Code Master* dinamis (`public.t_lookup` + `public.t_app_config`), dan integrasi jurnal otomatis lintas modul[cite: 4, 10].
* **Alur Push Harian:** Pastikan branch aktif berada di `accounting` (`git checkout Accounting`) sebelum menjalankan `.\git-push.ps1` agar perubahan terdorong ke `origin/Accounting` tanpa menyentuh `main` secara prematur.
* **Penggabungan ke `main`:** Dilakukan melalui *Pull Request* setelah seluruh verifikasi (`go vet`, `go build`, `go test`, `npm run build`) dan uji alur *Unposted → Posting → Endbook* lulus di lingkungan DEV.

---

## 2. Arsitektur Multi-Tenant & Konfigurasi Database

### A. Hierarki Multi-Tenant 4 Tingkat & `NullMeansAll`

```text
Tenant (t_org_tenant) ──▶ Entity (t_org_entity) ──▶ Branch (t_org_branch) ──▶ Outlet / Pameran (t_org_outlet / t_pameran)
```

* Setiap entitas bisnis dan kredensial integrasi eksternal (`t_integration_clients`) wajib terisolasi per `tenant_id`.
* Dalam `public.t_user_scope`, nilai `NULL` pada `entity_id`, `branch_id`, atau `outlet_id` berarti akses penuh ke seluruh sub-unit di bawah level induknya **di dalam `tenant_id` yang sama** (*NullMeansAll*).

### B. Konfigurasi Database Pengembangan Lokal (`backend-go/.env`)

| Parameter | Nilai Konfigurasi (`DEV`) | Keterangan |
| :--- | :--- | :--- |
| **DB Host / Port** | `localhost` : `5434` *(atau `5449`)* | Server PostgreSQL lokal |
| **DB Name** | `db_syaamil_store_20240307_dev` | Database target pengembangan (`PROD`: `db_syaamil_store_20240307_comp`) |
| **Username / Password** | `postgres` / `bangkar` | Kredensial database lokal |
| **SSL Mode** | `disable` | Khusus lingkungan pengembangan lokal |

```env
APP_ENV=development
APP_PORT=8080
DB_HOST=localhost
DB_PORT=5434
DB_USER=postgres
DB_PASSWORD=bangkar
DB_NAME=db_syaamil_store_20240307_dev
DATABASE_URL=postgres://postgres:bangkar@localhost:5434/db_syaamil_store_20240307_dev?sslmode=disable
```

> **Catatan Keselarasan Skema PostgreSQL:**
>
> * `t_user.user_id` dan `t_user_scope.user_id` bertipe `INTEGER`, sedangkan `t_sesi_kasir.user_id` bertipe `VARCHAR(50)` (wajib konversi eksplisit ke string saat query/insert sesi kasir).
> * `t_pameran` menggunakan `kode_pameran` (`VARCHAR(50)`) sebagai `PRIMARY KEY` dan `pameran_id` (`INTEGER`) sebagai *unique index*.
> * `t_promotion_assignment` menyimpan `promotion_id` pada kolom `kode_pameran` dan kode lokasi/cabang pada kolom `location_code`.

---

## 3. Aturan Keamanan Peran & Hak Akses (Role Isolation)

Setiap endpoint API dan antarmuka Web/Mobile wajib memisahkan level otoritas secara ketat menggunakan nilai numerik `role_id` (dilarang mengandalkan pencocokan string nama role):

1. **Developer / Super Admin (`role_id = 99`):**
   * Satu-satunya role yang diizinkan mengelola lintas-tenant, mengakses **Developer Mode / Maintenance Console**, pengaturan teknis database/API sistem, serta mengelola entri role `99` di manajemen hak akses.
   * Dilarang melakukan *hardcode* debug `role_id = 99` pada sesi login non-developer.
2. **Administrator (`role_id = 1`):**
   * Memiliki akses administrasi operasional **di dalam tenant miliknya** (manajemen user/role non-developer, master data, laporan, API Key integrasi, serta pengaturan hardware & komunikasi), tetapi **tidak** memicu mode *Super Developer Maintenance*.
3. **Kasir (`role_id = 2`) & Role Operasional Lainnya:**
   * **Ditolak mutlak (`403 FORBIDDEN`)** dari halaman manajemen hak akses/user (`frmSettingAkses`) dan tab pengaturan teknis sistem/DB/accounting/komunikasi.
   * Hanya diizinkan mengakses layar transaksi POS, sesi kasir miliknya, dan pengaturan perangkat lokal kasir (Printer Kasir, Printer Label, Customer Display, Cash Drawer).

---

## 4. Aturan Scan Barcode & Pencarian Produk

* **Scan Cepat 100% via `kode_barcode`:** Pencarian scan barcode utama hanya mencocokkan kolom `t_produk.kode_barcode` pada produk berstatus aktif (`status_aktif = 'Y'`), tanpa *fallback* otomatis ke `kode_isbn` atau `kode_produk` agar tidak terjadi salah scan barang.
* **Multiplier Kuantitas:** Input scanner mendukung format `qty*barcode` (contoh: `5*20004224` otomatis menambahkan `5` pcs produk dengan `kode_barcode = '20004224'`).
* **Identitas Keranjang:** Pencocokan item di keranjang dan detail penjualan (`t_penjualan_detail`) tetap menggunakan `kode_produk` sebagai kunci utama sambil membawa informasi `kode_barcode`.

---

## 5. Arsitektur & Aturan Pricing: Diskon, Promo, Event & Member

Evaluasi harga keranjang (`POST /api/v1/pos/cart/reprice`) bersifat **idempoten** dan **order-independent** menggunakan arsitektur **Bottom-Up Modular 3-Level**:

### A. Hierarki 3-Level (Bottom-Up Flow)

1. **Level 1 — Aturan Diskon (`t_discount_rules`):** Mesin kalkulasi murni (*reusable*) berisi rumus potongan, syarat minimal belanja/kuantitas, target (`applies_to`: `'product'`, `'category'`, `'all'`, atau `'invoice'`), pemicu Tier 2, dan segmen pelanggan (`customer_group`). Tanggal/jam bersifat *nullable* (diisi hanya untuk diskon mandiri berbatas waktu).
2. **Level 2 — Program Promo (`t_promotion` + `t_promotion_benefits`):** Wadah penawaran yang membungkus satu atau lebih aturan diskon via `t_promotion_benefits.discount_id`, mengatur jadwal *evergreen* (`end_date` nullable), hari berulang (`active_days` JSONB), jam *Flash Sale/Happy Hour* (`start_time`/`end_time`), dan lokasi via `t_promotion_assignment`.
3. **Level 3 — Event (`t_event` + `t_event_promotion`):** Wadah kampanye dengan `event_start_date` dan `event_end_date` wajib (`NOT NULL`). Berlaku **Pewarisan Jadwal Mutlak (*Date Inheritance*)**: jika event berakhir atau nonaktif, promo di dalamnya otomatis berhenti meskipun `end_date` promo masih panjang.

### B. Penyesuaian Skema DDL PostgreSQL (Acuan 3-Level Modular)

```sql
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
  ADD CONSTRAINT fk_event_promo_event FOREIGN KEY (event_id)
    REFERENCES public.t_event(event_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT uq_event_promotion_pair UNIQUE (event_id, promotion_id);
```

### C. Urutan Evaluasi & Kalkulasi Keranjang (`cart/reprice`)

1. **Profil Pelanggan & Riwayat Valid:** Memuat `t_customer` + `t_customer_membership` (`is_employee`, `is_member`, `customer_group`, `total_points`, `cashback_balance`). Penghitungan kuota wajib mengecualikan transaksi batal (`COALESCE(status, 'N') <> 'C'`).
2. **Tahap 1 — Diskon Level Item (`applies_to IN ('product', 'category', 'all')`):**
   * **Auto-Split Kuota Karyawan:** Maksimal **2 pcs per produk @ 40%**, selebihnya **> 2 pcs @ 30%** (otomatis memecah baris jika melewati sisa kuota dan menggabungkannya kembali bila pelanggan diubah ke `Umum / 0.00.0000`).
   * **Best-Price Rule:** Membandingkan Diskon Mandiri, Promo Mandiri, Promo Event, dan mempertahankan `t_produk.diskon` bawaan bila tidak ada promo lebih besar.
3. **Tahap 2 — Diskon Level Invoice (`applies_to = 'invoice'`):**
   * Dihitung secara **majemuk (*compounding*)** dari subtotal setelah Tahap 1 (contoh: `Rp100.000 - 10% = Rp90.000 → Diskon Member 5% = Rp85.500`), dengan mengecualikan item margin tipis (`excluded_targets`).
   * **Cash-Only Rounding:** Pembulatan nominal (`rounding_amount`) hanya berlaku pada pembayaran Tunai (`CASH`); non-tunai tetap eksak Rp 1.
4. **Notifikasi Kasir, BOGO & Audit Log:** Mengembalikan `alerts` (`EMPLOYEE_QUOTA`, `APPLIED`, `OFFER_BOGO`, `CART_BENEFIT`, `UPSELL`), baris bonus BOGO (`diskon 100%`, `harga_net = 0`), serta menyimpan log sumber diskon (`discount_id`, `promotion_id`, `event_id`) ke `t_penjualan_discount_log`.

---

## 6. Standar Cetak Label Barcode TSPL (2 Kolom 33×15 mm)

Untuk cetak label rak/produk menggunakan printer thermal TSPL (203 DPI):

* **Judul Produk Maksimal 2 Baris:** Judul panjang otomatis dibungkus (*word-wrap*) maksimal **2 baris**; teks berlebih dipotong aman agar tidak menyeberang ke kolom sebelahnya atau menabrak barcode.
* **Proporsi Vertikal Seimbang:**
  * *Judul 1 Baris:* Judul `Y = 6`, Barcode `Y = 21` (tinggi `50` dot), Kode `Y = 74`, Harga `Y = 89`.
  * *Judul 2 Baris:* Judul baris 1 `Y = 6`, baris 2 `Y = 19`, Barcode `Y = 34` (tinggi `42` dot), Kode `Y = 79`, Harga `Y = 94`.

---

## 7. Standarisasi Frontend: Template, Komponen Reusable & Hooks

Seluruh modul frontend di `web-pos/` dibangun menggunakan **3 Template Utama**, standar performa grid, dukungan **Light & Dark Mode**, dan **Custom Hooks**:

### A. 3 Template Utama (`web-pos/src/components/templates/`)

1. **`FormTemplateMaster`:** Form master data tunggal tanpa sub-tabel bersarang (CRUD lifecycle, *inline filter*, pagination/virtual scroll, export, keyboard shortcuts).
2. **`FormTemplateMasterDetail`:** Form transaksi operasional berjenjang header + detail rows (multi-sub-tab, auto-kalkulasi subtotal/diskon/PPN/grand total, inline editing detail grid, panel status/approval).
3. **`FormTemplateMasterDetailListNoDetail`:** Modul transaksi/monitoring terpadu dalam satu grid tanpa panel sub-detail terpisah.

### B. Daftar Komponen Reusable (`web-pos/src/components/common/` & `layout/`)

| Komponen | Lokasi File | Kegunaan & Peran Utama |
| :--- | :--- | :--- |
| **`DataGridTable`** | `common/DataGridTable` | Grid data berperforma tinggi (*inline filter row*, resizable/sortable, virtual scroll, multi-select, sub-row expansion). |
| **`DataGridHeader`** | `common/DataGridHeader` | Header kolom dengan indikator sorting, resize lebar kolom, dan alignment teks/nominal uang. |
| **`GridToolbar`** | `common/GridToolbar` | Toolbar aksi: Tambah, Edit, Hapus, Refresh, Filter Toggle, Export Excel, dan Print. |
| **`GridTypeDropdown`** | `common/GridTypeDropdown` | Switcher tipe view tabel instan (*Standard Grid*, *Master-Detail*, *Report View*). |
| **`LookupPicker`** | `common/LookupPicker` | Input pencarian relasi data dengan modal popup, autocomplete, & navigasi keyboard. |
| **`AccountLookupModal`** | `common/AccountLookupModal` | Modal lookup rekening / Chart of Accounts (COA) dengan filter grup & hierarki akun. |
| **`ItemLookupModal`** | `common/ItemLookupModal` | Modal lookup barang/produk beserta stok, satuan (UOM), dan harga. |
| **`TreeParentPicker`** | `common/TreeParentPicker` | Selektor hierarki pohon (*tree view*) untuk menu bertingkat dan struktur organisasi. |
| **`MoneyInput`** | `common/MoneyInput` | Input angka keuangan dengan *thousand separator*, desimal, dan validasi nilai. |
| **`FormActionBar`** | `common/FormActionBar` | Bar tombol navigasi form (Simpan, Edit, Batal, Kembali, Cetak, status dokumen). |
| **`FormActionSidebar`** | `common/FormActionSidebar` | Sidebar kanan form untuk akses cepat aksi transaksi, riwayat singkat, & approval. |
| **`FormBalanceBadge`** | `common/FormBalanceBadge` | Badge visual keseimbangan debit vs kredit / kasir (hijau = *Balance*, merah = selisih). |
| **`FormSubTabs`** | `common/FormSubTabs` | Tab internal form transaksi untuk membagi bagian rincian. |
| **`ReportGridTab`** | `common/ReportGridTab` | Tab laporan & rekapitulasi terintegrasi di dalam modul terkait. |
| **`PrintDocumentViewer`** | `common/PrintDocumentViewer` | Standar resmi print out React murni (*height-budget pagination*, A5/A4, Cetak & Export PDF). |
| **`ThemeSelector`** | `common/ThemeSelector` | Pemilih tema aplikasi (Light, Dark, dan aksen warna enterprise). |
| **`ModuleHelpModal`** | `common/ModuleHelpModal` | Modal dialog bantuan interaktif (*in-app help*) di dalam form. |
| **`ModuleGuideTabPane`** | `common/ModuleGuideTabPane` | Tab panduan SOP operasional dan petunjuk pengisian modul. |
| **`LoadingSpinner`** | `common/LoadingSpinner` | Indikator visual loading saat request API/database berjalan. |
| **`MainLayout`** | `layout/MainLayout` | Shell layout utama: sidebar menu bertingkat (`t_menu`), multi-tab, dan breadcrumb. |
| **`ThemeMenuDropdown`** | `layout/ThemeMenuDropdown` | Kontrol ganti tema cepat pada navbar atas. |
| **`UserMenuDropdown`** | `layout/UserMenuDropdown` | Profil user, hak akses grup/area, dan logout aman. |

### C. Standar Performa Grid & Custom Hooks (`web-pos/src/hooks/`)

* **Performa & Tema:** Wajib menyediakan *Inline Column Filter Row* di baris pertama grid, *Lazy Load & Virtual Scrolling* untuk ribuan baris data, serta dukungan penuh **Light & Dark Mode**.
* **Custom Hooks:** `useFormShortcuts` (`Ctrl+S`, `F2`–`F4`, `Esc`), `useDataGrid` (sorting, filtering, multi-row selection, pagination), `useExternalFilter` (sinkronisasi pencarian/filter lintas komponen), dan `useCartRepricingSync`.

---

## 8. Perintah Cepat Pengembangan & Verifikasi

```powershell
# Jalankan Backend Go (:8080) + Frontend Web POS (:5173)
.\start-dev.ps1

# Verifikasi Backend Go
go -C backend-go vet ./...
go -C backend-go build ./...
go -C backend-go test -count=1 ./...

# Verifikasi Frontend Web POS
npm --prefix web-pos run build
```

<!-- BRANCH_ACCOUNTING_POLICY -->
---

## Branch Pengembangan & Review Kode (`accounting`)

* **Branch aktif pengembangan, audit kode & pengukuran aplikasi:** `accounting` (`origin/accounting`) — dipakai sebagai patokan utama untuk seluruh fitur Akuntansi Enterprise (`t_acc_*`), *Code Master* dinamis (`public.t_lookup` + `public.t_app_config`), dan integrasi jurnal otomatis lintas modul.
* **Alur Push Harian:** Pastikan branch aktif berada di `accounting` (`git checkout accounting`) sebelum menjalankan `.\git-push.ps1` agar perubahan terdorong ke `origin/accounting` tanpa menyentuh `main` secara prematur.
* **Penggabungan ke `main`:** Dilakukan melalui *Pull Request* setelah seluruh verifikasi (`go vet`, `go build`, `go test`, `npm run build`) dan uji alur *Unposted -> Posting -> Endbook* lulus di lingkungan DEV.
