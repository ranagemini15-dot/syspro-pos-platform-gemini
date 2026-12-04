# Arsitektur Organisasi Multi-Tenant Hierarkis (SYSPro POS)

> **Status:** Acuan Resmi Arsitektur Multi-Tenant (`000028` & `000029`+)  
> **Cakupan:** Hierarki `Tenant → Entity → Branch → Outlet/Pameran → Terminal`, Composite Tenant Integrity, *Single Source of Truth* (SSOT) Lokasi POS, Semantik `NullMeansAll`, dan Isolasi RBAC.

---

## 1. Gambaran Umum & Diagram Hierarki

SYSPro Point of Sales mengadopsi model **Multi-Tenant Hierarkis 5-Tingkat** berbasis isolasi `tenant_id` di tingkat database PostgreSQL maupun layer aplikasi (JWT / API Key context):

```mermaid
flowchart TD
    T["1. TENANT (public.t_org_tenant)<br/>Batas Isolasi SaaS, Branding/Logo, Tema Default, HRIS & API Keys<br/>Contoh: SYAAMIL GROUP (SYGMA)"]
    E["2. ENTITY / PT (public.t_org_entity)<br/>Badan Hukum, NPWP, Status PKP, Pembukuan & COA<br/>Contoh: SEA, SDI, Region Jabar/Jatim"]
    B["3. BRANCH / REGION (public.t_org_branch)<br/>Cabang Operasional, Area Manajerial & Cost Center<br/>Contoh: BRC030 Pusat, BR_BDG Bandung, BR_JKT Jakarta"]
    O["4. OUTLET / LOKASI POS (public.t_org_outlet — SSOT)<br/>Tipe: STORE | EXHIBITION | WAREHOUSE | ONLINE<br/>Struk, Pajak, Rounding, Shift Policy, Periode Pameran"]
    TRM["5. TERMINAL POS (public.t_terminal)<br/>Perangkat Kasir Fisik/PWA, Printer Thermal, Laci, CFD<br/>Contoh: POS-WEB-01, POS-PMR-01"]
    LEG["Legacy Compatibility Bridge (public.t_pameran)<br/>Auto-Sync 1-Arah dari t_org_outlet (kode_pameran = outlet_code)<br/>Menjaga kompatibilitas faktur & stok historis"]

    T -->|"FK (tenant_id)"| E
    E -->|"Composite FK (tenant_id, entity_id)"| B
    B -->|"Composite FK (tenant_id, branch_id)"| O
    O -->|"FK (outlet_id)"| TRM
    O -.->|"Atomic Auto-Sync"| LEG
```

---

## 2. Pembagian Tanggung Jawab per Level

| Level | Tabel Utama | Kunci Integritas | Tanggung Jawab Bisnis & Teknis |
|---|---|---|---|
| **1. Tenant** | `public.t_org_tenant` | `PK (tenant_id)` | Batas mutlak isolasi data antar perusahaan/holding (*workspace* SaaS). Menyimpan branding (`logo_url`, `app_title`, `app_subtitle`), tema default (`default_theme_mode`, `default_theme_preset`), integrasi eksternal (`t_integration_clients`, `t_hris_sync_config`), dan mata uang dasar. |
| **2. Entity (PT/Unit)** | `public.t_org_entity` | `PK (entity_id)`, `UQ (tenant_id, entity_id)`, `FK (tenant_id)` | Batas legal & perpajakan (**NPWP**, **Legal Name**, **PKP**). Menjadi dasar konsolidasi laporan omzet/pajak/akuntansi per entitas hukum. |
| **3. Branch (Cabang/Region)** | `public.t_org_branch` | `PK (branch_id)`, `UQ (tenant_id, branch_id)`, `Composite FK (tenant_id, entity_id)` | Pengelompokan area/regional dan *Cost Center* (`HQ`, `REGIONAL`, `RETAIL`). Memungkinkan manajer wilayah memegang akses ke seluruh outlet di bawah cabangnya via `NullMeansAll`. Tenant sederhana cukup memiliki 1 *Default HQ Branch*. |
| **4. Outlet / Lokasi POS (SSOT)** | `public.t_org_outlet` | `PK (outlet_id)`, `UQ (tenant_id, outlet_id)`, `UQ (tenant_id, outlet_code)`, `Composite FK (tenant_id, branch_id)` | **Single Source of Truth (SSOT)** untuk seluruh titik operasional dengan kolom `outlet_type`: `STORE` (Toko permanen), `EXHIBITION` (Booth pameran/bazar dengan `opened_date`/`closed_date`), `WAREHOUSE` (Gudang), `ONLINE` (Kanal digital). Menyimpan pengaturan operasional lengkap: `tax_rate`, `service_charge_rate`, `is_tax_included`, `rounding_mode`, `rounding_value`, `use_sesi_kasir`, `receipt_header/2`, `receipt_footer/2`, `alamat`, `kota`. |
| **5. Terminal** | `public.t_terminal` | `PK (terminal_id)`, `FK (outlet_id)` | Identitas perangkat kasir (`POS-WEB-01`, `POS-PMR-01`) yang mengikat pengaturan printer thermal/label, laci kasir, dan *Customer Facing Display* (`t_terminal_setting`). |

---

## 3. Prinsip Isolasi & Integritas Multi-Tenant

### 3.1 Composite Tenant Foreign Keys (Zero Cross-Tenant Drift)
Untuk mencegah kebocoran hubungan induk-anak lintas tenant (seperti anomali legacy di mana `t_org_entity` memiliki `tenant_id` berbeda dari `t_org_branch`), PostgreSQL menegakkan **Composite Foreign Key**:
- `t_org_entity` memiliki `UNIQUE (tenant_id, entity_id)` dan `FK (tenant_id) REFERENCES t_org_tenant(tenant_id)`.
- `t_org_branch` memiliki `UNIQUE (tenant_id, branch_id)` dan `FK (tenant_id, entity_id) REFERENCES t_org_entity(tenant_id, entity_id)`.
- `t_org_outlet` memiliki `UNIQUE (tenant_id, outlet_id)` dan `FK (tenant_id, branch_id) REFERENCES t_org_branch(tenant_id, branch_id)` serta `FK (tenant_id, entity_id) REFERENCES t_org_entity(tenant_id, entity_id)`.

Dengan constraint ini, **secara fisik mustahil** menautkan cabang/outlet Tenant A ke entitas milik Tenant B.

### 3.2 Aturan Isolasi Query di Backend Go (`pgx/v5`)
1. **Super Developer (`role_id = 99`):** Dapat melihat & mengelola lintas tenant, serta membuat/mengedit record `t_org_tenant`.
2. **Administrator (`role_id = 1`):**
   - Semua query baca (`GetOrgHierarchy`, `ListOutlets`, `ListPameran`, dll.) **wajib terfilter ke `tenant_id` dari JWT context**.
   - Dapat mengelola **Branding & Logo Tenant miliknya sendiri** (`PUT /api/v1/backoffice/org/tenants/:id/branding`, `POST /api/v1/backoffice/org/tenants/:id/logo`), serta CRUD Entity, Branch, dan Outlet **hanya di dalam `tenant_id` miliknya**.
3. **Derive `tenant_id` & `entity_id` dari Induk:**
   - Saat `UpsertBranch`, `tenant_id` selalu diturunkan dan divalidasi dari `t_org_entity.tenant_id`.
   - Saat `UpsertOutlet`, `tenant_id` dan `entity_id` selalu diturunkan dan divalidasi dari `t_org_branch` → `t_org_entity`.

### 3.3 Semantik `NullMeansAll` pada `public.t_user_scope`
Setiap baris `t_user_scope (user_id, tenant_id, entity_id, branch_id, outlet_id, role_id)` mengikuti aturan:
- `tenant_id` **selalu mengikat batas tenant** (hanya `role_id = 99` yang boleh lintas tenant).
- `entity_id = NULL` → akses penuh ke seluruh Entitas, Cabang, dan Outlet di dalam `tenant_id` tersebut.
- `entity_id = X, branch_id = NULL` → akses penuh ke seluruh Cabang & Outlet di bawah Entitas `X`.
- `branch_id = Y, outlet_id = NULL` → akses penuh ke seluruh Outlet di bawah Cabang `Y`.
- `outlet_id = Z` → akses terbatas hanya pada Outlet `Z`.

---

## 4. Strategi Unifikasi `t_org_outlet` ↔ `t_pameran` (Backward-Compatible SSOT)

Sebelumnya, aplikasi memiliki dua master lokasi yang tumpang tindih (`t_org_outlet` dan `t_pameran`). Mulai migrasi **`000029`**:

1. **`t_org_outlet` menjadi Single Source of Truth (SSOT)** untuk semua lokasi penjualan (`STORE`, `EXHIBITION`, `WAREHOUSE`, `ONLINE`).
2. **Bridge Otomatis 1-Arah (`t_org_outlet` → `t_pameran`):**
   - `t_pameran` memiliki kolom `outlet_id BIGINT REFERENCES public.t_org_outlet(outlet_id)`.
   - Setiap operasi `UpsertOutlet` otomatis menjalankan `INSERT ... ON CONFLICT / UPDATE` pada `t_pameran` dengan `kode_pameran = outlet_code`, menyinkronkan nama, pajak, service charge, rounding, header/footer struk, `tenant_id`, dan `outlet_id` dalam 1 transaksi atomik.
   - Operasi legacy `UpsertPameran` tetap didukung dan ikut menyinkronkan kembali ke `t_org_outlet` bila padanan `outlet_code` ada.
3. **Snapshot Hierarki pada Transaksi (`public.t_penjualan_master`):**
   - `t_penjualan_master` menyimpan `tenant_id`, `entity_id`, `branch_id`, `outlet_id` selain `kode_pameran`.
   - Setiap checkout POS otomatis mengisi keempat kolom tersebut berdasarkan lokasi aktif agar pelaporan konsolidasi per **Tenant / PT (NPWP) / Region / Outlet** akurat dan cepat menggunakan index B-Tree.
4. **Satu Pemilih Lokasi di UI Kasir POS:**
   - Kasir hanya perlu memilih **1 Lokasi Aktif** (Toko atau Pameran) pada antarmuka POS; sistem otomatis mengisi `outlet_id`, `kode_cabang`, dan `kode_pameran` secara sinkron di belakang layar.

---

## 5. Peta Migrasi Terkait
- **`000021_multi_tenant_and_open_integration_hub`** — Fondasi `tenant_id` multi-tenant & Open Integration Hub.
- **`000027_optimize_pk_fk_and_indexes`** — 100% PK, FK `t_user_scope`, dan *leading index* `tenant_id`.
- **`000028_tenant_branding_and_themes`** — Logo, judul aplikasi, dan tema default per tenant di `t_org_tenant`.
- **`000029_unify_multitenant_org_hierarchy`** — Perbaikan orphan `t_org_entity`, Composite Tenant FK, kolom SSOT di `t_org_outlet`, relasi `t_pameran.outlet_id`, dan kolom hierarki (`entity_id`, `branch_id`, `outlet_id`) pada `t_penjualan_master`.
- **`000030_org_level_branding_and_receipt_cascade`** — Penambahan `logo_url`, `alamat`, `phone` pada `t_org_entity` serta `logo_url` & `phone` pada `t_org_outlet` untuk *Cascading Receipt Resolution*.
- **`000031_multitenant_operational_and_master_scoping`** — Penambahan `tenant_id` pada tabel master bersama (`t_kategori`, `t_suplier`, `t_satuan`, `t_paket`, `t_pay_methode`, `t_app_config`, `t_cfd_ticker`, `t_cfd_template`), `tenant_id + entity_id` pada `t_bank`, serta *snapshot* 4-level (`tenant_id, entity_id, branch_id, outlet_id`) pada tabel operasional (`t_sesi_kasir`, `t_arus_kas`, `t_stok_lokasi`, `t_stok_histori`, `t_pembelian`, `t_retur_master`, `t_pengeluaran`, `t_terminal`, `t_terminal_setting`, `t_cfd_feedback`).
- **`000032_entity_scoping_and_warehouse_foundation`** — Penambahan *Cakupan Berjenjang* (`entity_id` opsional) pada `t_produk`, `t_kategori`, `t_suplier`, `t_paket`, serta targeting 4-level (`entity_id`, `branch_id`, `outlet_id`) pada `t_discount_rules`, `t_promotion`, `t_event`; ditambah fondasi multi-gudang (`t_inv_warehouse` ↔ `t_org_outlet.default_warehouse_id`).

---

## 8. Standar Bahasa UI: **Cakupan Berjenjang (*Hierarchical Scope*)**

> [!IMPORTANT]
> Istilah teknis basis data seperti `NULL` atau `NullMeansAll` **dilarang ditampilkan di antarmuka pengguna (UI)**. Untuk pengguna operasional (Admin Toko, Staff Gudang, Supervisor, Kasir), gunakan istilah bisnis **Cakupan Kepemilikan** (*Ownership Scope*) yang langsung mudah dipahami:

| Representasi Database | Label Profesional di UI (Dropdown / Form) | Badge Singkat di Tabel | Siapa yang Bisa Memilih? |
| :--- | :--- | :--- | :--- |
| `entity_id = NULL` | **Semua PT (Berlaku Lintas Entitas / Holding)** | `Semua PT` | Hanya Holding Admin / Super Admin |
| `entity_id = X`, `branch_id = NULL` | **Khusus PT [Nama PT] (Semua Cabang)** | `PT [Kode/Nama]` | Holding Admin & Admin PT X |
| `branch_id = Y`, `outlet_id = NULL` | **Khusus Cabang [Nama Cabang] (Semua Outlet)** | `Cab. [Nama]` | Admin PT X & Supervisor Cabang Y |
| `outlet_id = Z` | **Khusus Outlet [Nama Outlet]** | `[Kode Outlet]` | Admin & Supervisor terkait |

* **Proteksi Anti-Salah Pilih (*Auto-Lock Scope*):** Bila pengguna yang login hanya memiliki akses 1 PT (mis. Admin PT Baju), pilihan **Cakupan Kepemilikan** saat membuat data baru otomatis dikunci ke PT miliknya agar produk/promo tidak pernah tidak sengaja bocor ke PT lain (mis. PT Sayur).

---

## 9. Matriks Kepemilikan Data ERP/POS & Model Multi-Gudang

### A. Matriks Kepemilikan per Kelompok Tabel

| Kategori Kepemilikan | Kolom Hierarki | Tabel Utama SYSPro POS | Prinsip Desain |
| :--- | :--- | :--- | :--- |
| **1. Referensi Global Sistem** | *Tanpa `tenant_id`* | `t_menu`, `t_bank_kode`, `t_lookup`, `t_app_version`, `t_discount_type`, `t_promotion_type` | Standar referensi bersama lintas tenant. |
| **2. Ekosistem Holding Bersama** | **`tenant_id`** *(Lintas PT)* | `t_customer`, `t_membership`, `t_satuan`, `t_pay_methode`, `t_app_config`, `t_cfd_ads`, `t_cfd_ticker`, `t_hris_sync_config`, `t_integration_clients` | 1 akun pelanggan/member & poin loyalti berlaku lintas PT dalam 1 Holding (seperti ekosistem MAPClub/Allo). |
| **3. Katalog & Keuangan per PT (Cakupan Berjenjang)** | **`tenant_id` + `entity_id`** *(kosong = Semua PT, terisi = Khusus PT)* | `t_produk`, `t_kategori`, `t_suplier`, `t_paket`, `t_bank` (Rekening & QRIS) | Lini bisnis berbeda (mis. PT Baju vs PT Sayur) terisolasi 100%; katalog bersama Holding cukup diset **Semua PT**. Variasi harga per cabang/toko menggunakan *Price List Cascade* (`t_price_list`). |
| **4. Promo & Event (Targeting 4-Level)** | **`tenant_id` + `entity_id` + `branch_id` + `outlet_id`** *(semua opsional)* | `t_discount_rules`, `t_promotion`, `t_event` | Fleksibel untuk promo akbar Holding, promo khusus 1 PT, promo 1 Cabang, atau promo 1 Booth Pameran. |
| **5. Gudang & Lokasi Stok** | **`tenant_id` + `entity_id` (Wajib)** + `branch_id` + `outlet_id` *(opsional)* | `t_inv_warehouse` ↔ `t_org_outlet.default_warehouse_id` | Stok adalah aset neraca milik 1 PT. Mendukung 4 tipe: `CENTRAL_DC` (Pusat PT), `BRANCH_WH` (Cabang), `STORE_STOCK` (Toko), dan `EXHIBITION_STOCK` (Pameran/Transit). |
| **6. Operasional & Transaksi Lokasi** | **4-Level Wajib (*Immutable Snapshot*)** | `t_penjualan_master`, `t_sesi_kasir`, `t_arus_kas`, `t_stok_lokasi`, `t_stok_histori`, `t_pembelian`, `t_retur_master`, `t_pengeluaran`, `t_terminal`, `t_terminal_setting`, `t_cfd_feedback` | Laporan konsolidasi Holding / PT / Cabang / Outlet cepat dan historinya tidak bergeser bila outlet berpindah cabang. |
| **7. Tabel Anak / Detail** | **Ikut Header via FK** | `t_penjualan_detail`, `t_payment`, `t_penjualan_discount_log`, `t_pembelian_detail`, `t_retur_detail`, `t_paket_detail`, `t_customer_membership` | Terikat kuat ke tabel induknya via Foreign Key tanpa duplikasi 4 kolom org. |

### B. Aturan Mutasi Stok Lintas Level
1. **Dalam PT yang sama (`entity_id` sama):** Mutasi dari `CENTRAL_DC` → `BRANCH_WH` → `STORE_STOCK` / `EXHIBITION_STOCK` dicatat sebagai **Transfer Stok Internal** (bukan penjualan, tidak kena PPN, HPP tetap).
2. **Antar PT berbeda (`entity_id` berbeda):** Perpindahan barang (mis. PT Distribusi ke PT Retail) dicatat sebagai **Transaksi *Inter-Company*** (Penjualan di PT pengirim & Pembelian di PT penerima karena beda NPWP dan neraca akuntansi).

---

## 7. Peran Logo per Level & *Cascading Receipt Resolution*

Agar tidak terjadi input ganda antara **Company Setup** dan **Konfigurasi Printer Kasir (Printer Nota)** (`t_pos_hardware_config`), identitas visual dan header/footer struk mengikuti hierarki warisan (*cascading inheritance*) dari level paling spesifik ke paling umum:

| Level Organisasi | Identitas & Logo | Peran Tampil |
| :--- | :--- | :--- |
| **1. Tenant (`t_org_tenant`)** | **Logo Holding** (`logo_url`), `brand_name`, tema default | Sidebar Backoffice, Layar Login, Topbar Kasir, Favicon, dan *fallback* terakhir logo struk. |
| **2. Entity / PT (`t_org_entity`)** | **Logo PT** (`logo_url`), `legal_name`, `npwp`, `alamat`, `phone` | Dokumen legal/B2B, laporan keuangan per PT, baris **Legal PT + NPWP** otomatis saat outlet berstatus PKP (`is_pkp = TRUE`), serta *fallback* logo struk jika Store tidak memiliki logo sendiri. |
| **3. Branch / Cabang (`t_org_branch`)** | **Identitas Cabang** (`branch_code`, `branch_name`, `cost_center_code`) | Tidak menggunakan logo. Digunakan untuk konsolidasi wilayah, transfer stok, dan scope supervisor regional. |
| **4. Outlet / Store / Pameran (`t_org_outlet` → auto-sync `t_pameran`)** | **Logo Store** (`logo_url`), `outlet_name`, `alamat`, `kota`, `phone`, `receipt_header/2`, `receipt_footer/2` | **Sumber Utama Struk Belanja** (Thermal 58/80mm, Bluetooth, E-Receipt, WhatsApp, Customer Display). Cukup diinput 1x di `t_org_outlet` (otomatis disinkronkan ke `t_pameran`). |

### Prioritas Resolusi Struk (*Cascading Fallback + Optional Terminal Override*)

Field `logo_url`, `shop_name_header`, `shop_address_header`, dan `footer_message` pada **Konfigurasi Printer Kasir (Printer Nota)** bersifat **Override Opsional** (biarkan kosong untuk mewarisi otomatis dari Master Organisasi):

1. **Logo Struk:** `Printer Nota Override` → `Store (t_org_outlet.logo_url)` → `Entity / PT (t_org_entity.logo_url)` → `Tenant / Holding (t_org_tenant.logo_url)`
2. **Nama / Header Struk:** `Printer Nota Override (shop_name_header)` → `Outlet (receipt_header → outlet_name)` → `Entity (entity_name)` → `Tenant (brand_name)`
3. **Alamat & Telepon Struk:** `Printer Nota Override (shop_address_header)` → `Outlet (receipt_header_2 / alamat + kota + phone)` → `Entity (alamat + phone)`
4. **Baris Legal PKP / NPWP:** Jika `outlet.is_pkp = TRUE`, otomatis tampilkan `entity.legal_name` dan `NPWP: entity.npwp` dari `t_org_entity`.
5. **Footer Struk:** `Printer Nota Override (footer_message)` → `Outlet (receipt_footer / receipt_footer_2)` → default sistem.
