# Dokumentasi Implementasi: Integrasi HRIS, Dual-Track User Pameran & Arsitektur Master PIC (`t_sales`)

Dokumen ini merangkum seluruh analisis sistem, keputusan arsitektur, migrasi skema database (`000020`–`000024`), penguatan keamanan RBAC Multi-Tenant, integrasi otomatis **HRIS (`emp_mstr`)**, pola **Dual-Track User (`EMPLOYEE` vs `OUTSOURCE`)**, hingga standarisasi **Master PIC Event & Pembawa Rombongan (`t_sales`)** pada platform **SYSPro Point of Sales**.

---

## 1. Konteks Bisnis & Pola Arsitektur (*Party–Role Separation*)

Dalam operasional ritel dan pameran Syaamil / SYSPro POS terdapat tiga peran manusia/mitra yang memiliki siklus hidup dan hak finansial berbeda:

1. **Karyawan sebagai Pelanggan (`public.t_customer` dengan `is_employee = 'Y'`):**
   - Berhak atas kuota diskon karyawan (**maks. 2 pcs/item @ 40%**, selebihnya **30%**) dan metode pembayaran **Deduksi (Potong Gaji)**.
   - Sumber kebenaran tunggal (*Single Source of Truth*) berasal **100% dari database HRIS (`public.emp_mstr`)** — hanya karyawan berstatus aktif yang dipertahankan sebagai `is_employee = 'Y'`.
2. **Operator Aplikasi / Kasir (`public.t_user` — *Dual-Track*):**
   - Mayoritas operator adalah **Karyawan Internal (`EMPLOYEE`)**, namun saat pameran/bazar sering digunakan **Tenaga Outsource / SPG Harian (`OUTSOURCE`)** yang tidak tercatat di HRIS dan tidak boleh menerima diskon karyawan/deduksi gaji.
3. **PIC Event, Wiraniaga & Pembawa Rombongan (`public.t_sales`):**
   - Penerima atribusi omzet & komisi penjualan event/rombongan.
   - Bisa berupa **Karyawan Internal (`KARYAWAN`)** maupun **Pihak Eksternal (`MITRA_EKSTERNAL`, `TOUR_LEADER`, `OUTSOURCE_EO`)** seperti Ketua Majelis Taklim, Guide Wisata, Guru Pendamping, atau Koordinator EO yang **tidak memerlukan akun login POS**.

### Diagram Relasi & Pemisahan Peran

```text
HRIS Server (vsu_20260305.public.emp_mstr)
   │
   │  Auto-Sync Terjadwal / Full Snapshot (Hanya emp_active = 'Y')
   ▼
public.t_customer (is_employee = 'Y', sync_source = 'HRIS-VSU', Read-Only di POS)
   │
   ├──────────────────────────────────────────┐
   ▼                                          ▼
1. OPERATOR LOGIN (public.t_user)          2. MASTER PIC & WIRANIAGA (public.t_sales)
   ├── EMPLOYEE   (Tertaut employee_nik)      ├── KARYAWAN         (Tertaut customer karyawan HRIS)
   ├── OUTSOURCE  (Wajib valid_until &        ├── MITRA_EKSTERNAL  (Pembawa rombongan / Ketua MT)
   │               terkunci 1 Outlet/Pameran) ├── TOUR_LEADER      (Guide bus / wisata)
   └── SYSTEM     (Developer role_id = 99)    └── OUTSOURCE_EO     (Koordinator agensi event)
```

---

## 2. Open Integration Hub & Sinkronisasi Otomatis HRIS

### A. Pemetaan Aktual Database HRIS (`public.emp_mstr`)
Berdasarkan audit langsung terhadap server HRIS (`server.syaamilgroup.id:5432`, database `vsu_20260305`):
- **Kunci NIK Kanonik POS:** Menggunakan `emp_nik_old` (contoh: `1.12.0205`, karena `emp_nik_new` kosong pada data eksisting), dengan *fallback* `emp_nik_new` atau `emp_id::text`.
- **Nama Lengkap:** Menggunakan `emp_fname` secara langsung (kolom `emp_mname` dan `emp_lname` di `emp_mstr` berisi nama panggilan/alias).
- **Unit / Divisi:** `COALESCE(NULLIF(emp_divisi, '-'), NULLIF(emp_departemen, '-'))` disimpan ke `t_customer.remark`.
- **Nomor WhatsApp / Telepon:** `COALESCE(emp_hp_wa, emp_hp, emp_telp_rumah)` dinormalisasi ke format `08...`.
- **Filter Karyawan Aktif:** `UPPER(BTRIM(COALESCE(emp_active, 'N'))) = 'Y' AND (emp_tgl_keluar IS NULL OR emp_tgl_keluar > CURRENT_DATE)`.
- **Kompatibilitas Mesin PostgreSQL HRIS:** Menggunakan ekspresi `($2::int * INTERVAL '1 minute')` (bukan `make_interval`) agar kompatibel dengan versi PostgreSQL lawas (`< 9.5`) di server HRIS.

### B. Dua Jalur Sinkronisasi Tanpa Intervensi Manual File `.env`
1. **UI-Driven Auto-Sync Scheduler (Direkomendasikan — Zero Manual Config):**
   - Dikelola langsung dari Backoffice: **Pengaturan Toko & Perangkat → Integrasi API & HRIS → tab Sinkronisasi Otomatis HRIS** (`/backoffice/settings/integrations`).
   - Konfigurasi disimpan per `tenant_id` di tabel `public.t_hris_sync_config`; password DB HRIS dienkripsi dengan **AES-256-GCM** menggunakan turunan SHA-256 dari `JWT_SECRET` (`password_enc`) dan tidak pernah dikembalikan dalam *plaintext* ke browser.
   - Mendukung tombol **Tes Koneksi HRIS**, **Sinkronisasi Penuh Sekarang (`full_snapshot`)**, **Sinkronisasi Perubahan (`incremental`)**, serta *background scheduler* otomatis di proses API Go (`hris_connector.go`).
2. **Open API Gateway (`X-API-Key`) & CLI Connector (`cmd/hris-sync`):**
   - Endpoint inbound standar: `POST /api/v1/integrations/hris/employees/sync` dengan header `X-API-Key` (diverifikasi SHA-256 terhadap `t_integration_clients`) dan `X-Idempotency-Key` (`t_integration_logs`).
   - CLI opsional `backend-go/cmd/hris-sync` tersedia untuk kebutuhan *cron* eksternal terpisah.

### C. Perilaku Rekonsiliasi & Hasil Sinkronisasi Aktual
- **Karyawan Baru (`ACTIVE`):** Otomatis masuk ke `public.t_customer` sebagai `is_employee = 'Y'` (dan memigrasikan kode sementara `CST-...` ke NIK resmi bila nama/telepon cocok).
- **Karyawan Resign / Keluar (`INACTIVE` atau tidak ada di `full_snapshot`):**
  - `t_customer.is_employee` otomatis dicabut menjadi `'N'` (riwayat faktur tetap utuh).
  - Akun login `t_user` bertipe `EMPLOYEE` dengan `employee_nik` terkait otomatis dinonaktifkan (`active = 'N'`).
  - Profil PIC `t_sales` bertipe `KARYAWAN` terkait otomatis dinonaktifkan (`is_active = false`).
- **Proteksi Data Master:** Baris pelanggan yang memiliki `sync_source` menampilkan badge **Tersinkron HRIS** dan dikunci *read-only* di UI maupun *repository* (`UpsertCustomer` menolak perubahan NIK, nama, divisi, dan flag `is_employee`).
- **Outbound Webhook Deduksi:** Transaksi kasir dengan metode bayar `DEDUKSI` otomatis mengirim webhook bertanda tangan `X-SYSPro-Signature` (HMAC-SHA256) pada saat *checkout* (`sale.deduksi.created`) dan *void* (`sale.deduksi.voided`).
- **Hasil Uji Live Perdana (`vsu_20260305` → `db_syaamil_store_20240307_dev`):**
  `[full_snapshot] Diterima 478 | Baru 180 | Diperbarui 298 | Dicabut 134`.

---

## 3. Manajemen Pengguna *Dual-Track* (`public.t_user`)

Untuk mengakomodasi tenaga kasir/SPG outsource saat pameran tanpa mengotori data karyawan HRIS, tabel `public.t_user` diperluas pada migrasi `000024`:

| Tipe Akun (`user_type`) | Peruntukan | Aturan & Guardrail Otomatis |
| :--- | :--- | :--- |
| **`EMPLOYEE`** *(Default)* | Karyawan internal perusahaan | Dipilih melalui **Lookup Karyawan Aktif HRIS** di form user (`employee_nik` terisi otomatis). Otomatis `active = 'N'` jika karyawan resign di HRIS. |
| **`OUTSOURCE`** | Kasir / SPG harian lepas pameran | Tidak punya `employee_nik` (tidak dapat diskon karyawan/deduksi). **Wajib** memiliki `valid_until` (ditolak otomatis `403 USER_EXPIRED` saat Login/PIN/Refresh setelah pukul `23:59:59 WIB`), dilarang memegang role Admin (`1`) atau Developer (`99`), **wajib** dikunci ke Outlet/Pameran spesifik (dilarang *NullMeansAll*), dan mencatat `supervisor_nik` (karyawan tetap penanggung jawab). |
| **`SYSTEM`** | Akun teknis / Developer (`role_id = 99`) | Hanya dapat ditetapkan oleh Developer (`role_id = 99`); bebas dari masa kedaluwarsa pameran maupun penonaktifan sinkronisasi HRIS. |

---

## 4. Arsitektur Master PIC Event, Wiraniaga & Pembawa Rombongan (`public.t_sales`)

### A. Hubungan Menu "Data Karyawan & Wiraniaga" vs `public.t_sales`
- Menu warisan **Data Karyawan & Wiraniaga** (`/backoffice/master/karyawan`, `frmMasterWiraniaga`) membaca `public.t_customer` dengan filter `is_employee = 'Y'` (daftar karyawan aktif hasil sinkronisasi HRIS).
- Sementara data **Wiraniaga / Sales / PIC Event & Pembawa Rombongan** disimpan secara terstruktur di tabel **`public.t_sales`**, dan dikelola melalui **Manajemen Diskon, Promo & Event → tab Master PIC & Rombongan** (`/backoffice/promos?tab=pics`).

### B. Skema Aktual Tabel `public.t_sales` (Pasca Migrasi `000024`)

```sql
CREATE TABLE public.t_sales (
  sales_id SERIAL,
  customer_id INTEGER NOT NULL,
  employee_id TEXT,
  commission_rate NUMERIC(5,2),
  assigned_area TEXT,
  hire_date DATE NOT NULL,
  sales_target NUMERIC(12,2) DEFAULT 0,
  total_sales NUMERIC(12,2) DEFAULT 0,
  last_sale_date DATE,
  manager_id INTEGER,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  pic_type VARCHAR(20) DEFAULT 'KARYAWAN'::character varying NOT NULL,
  default_commission_pct NUMERIC(5,2) DEFAULT 0 NOT NULL,
  payout_method VARCHAR(30) DEFAULT 'TRANSFER'::character varying,
  bank_account_info VARCHAR(150),
  tenant_id BIGINT,
  organization_name VARCHAR(120),
  phone VARCHAR(30),
  notes VARCHAR(255),
  CONSTRAINT t_sales_customer_id_key UNIQUE(customer_id),
  CONSTRAINT t_sales_pkey PRIMARY KEY(sales_id),
  CONSTRAINT t_sales_fk FOREIGN KEY (customer_id)
    REFERENCES public.t_customer(customer_id) ON DELETE CASCADE,
  CONSTRAINT t_sales_manager_id_fkey FOREIGN KEY (manager_id)
    REFERENCES public.t_sales(sales_id) ON DELETE SET NULL,
  CONSTRAINT t_sales_tenant_id_fkey FOREIGN KEY (tenant_id)
    REFERENCES public.t_org_tenant(tenant_id)
);

CREATE INDEX idx_t_sales_pic_type ON public.t_sales USING btree (pic_type, is_active);
CREATE INDEX idx_t_sales_tenant_id ON public.t_sales USING btree (tenant_id);
CREATE UNIQUE INDEX uq_t_sales_id ON public.t_sales USING btree (sales_id);
```

### C. Standarisasi Tipe PIC (`pic_type`) & Pencairan Komisi (`payout_method`)
- **`KARYAWAN`:** Tertaut ke `t_customer` karyawan aktif HRIS (`is_employee = 'Y'`). Mendukung pencairan `TRANSFER`, `TUNAI`, atau `PAYROLL`.
- **`MITRA_EKSTERNAL`:** Pembawa rombongan eksternal (Ketua Majelis Taklim, Kepala Sekolah/Guru Pendamping, Komunitas). Sistem otomatis membuatkan profil `t_customer` non-karyawan (`PIC-XXXXX`, `is_employee = 'N'`) tanpa perlu akun login POS.
- **`TOUR_LEADER`:** Pemandu wisata / kru bus rombongan (umumnya menggunakan `payout_method = 'TUNAI'` untuk pencairan komisi di hari yang sama sebelum rombongan pulang).
- **`OUTSOURCE_EO`:** Koordinator agensi / Event Organizer eksternal.

### D. Kontrak Endpoint REST API Master PIC & Laporan Komisi
| Method & Endpoint | Akses RBAC | Fungsi Utama |
| :--- | :--- | :--- |
| `GET /api/v1/backoffice/pics` | Backoffice (`!= role 2`) | Daftar PIC per `tenant_id` (filter `q`, `pic_type`, `only_active`). |
| `POST /api/v1/backoffice/pics` | `can_give_discount` | Buat baru / edit profil PIC (`KARYAWAN` maupun `MITRA_EKSTERNAL` / `TOUR_LEADER` / `OUTSOURCE_EO`). |
| `PATCH /api/v1/backoffice/pics/:id/status` | `can_give_discount` | Aktifkan / nonaktifkan PIC (`t_sales.is_active`). |
| `GET /api/v1/backoffice/reports/event-commissions` | Backoffice (`!= role 2`) | Rekap komisi PIC per event & sesi jam, mendukung filter `kode_event`, `sales_id`, dan `pic_type` (`KARYAWAN`, `EKSTERNAL`, `MITRA_EKSTERNAL`, `TOUR_LEADER`, `OUTSOURCE_EO`). |

---

## 5. Rekapitulasi Migrasi Skema & Penguatan Sistem (`000020`–`000024`)

| Versi Migrasi | File Migrasi | Ringkasan Perubahan |
| :--- | :--- | :--- |
| **`000020`** | `000020_schema_integrity_and_pricing_constraints` | Penambahan PK pada `t_sesi_kasir` & `t_user_scope`, unique pair `uq_event_promotion_pair`, penghapusan FK duplikat `t_promotion_benefits`, dan drop kolom usang `t_discount_rules.promotion_id`. |
| **`000021`** | `000021_multi_tenant_and_open_integration_hub` | Penambahan kolom aditif `tenant_id` pada 18 tabel inti, pembuatan `t_integration_clients` & `t_integration_logs`, serta metadata sinkronisasi HRIS pada `t_customer`. |
| **`000022`** | `000022_add_open_integration_menu` | Registrasi menu Backoffice `menu_id = 92` (**Integrasi API & HRIS**, `/backoffice/settings/integrations`) khusus role `{1, 99}`. |
| **`000023`** | `000023_hris_connector_config` | Tabel `public.t_hris_sync_config` untuk penyimpanan terenkripsi koneksi DB HRIS & jadwal *auto-sync* per `tenant_id`. |
| **`000024`** | `000024_dual_track_users_and_pic_types` | Kolom *Dual-Track* pada `public.t_user` (`user_type`, `employee_nik`, `valid_until`, `supervisor_nik`, `external_note`) serta metadata organisasi & `tenant_id` pada `public.t_sales`. |

### Penguatan Tambahan yang Disertakan
- **Isolasi RBAC Ketat:** `POST /api/v1/backoffice/org/tenants` dikunci khusus Developer (`role_id = 99`); seluruh rute operasional `GET` Backoffice menerapkan `RequireBackofficeAccess()` sehingga Kasir (`role_id = 2`) ditolak (`403`).
- **Quick Portal Switcher (`Alt+P`):** Tombol & pintasan global `Alt+P` untuk berpindah cepat antara layar **Kasir POS** dan **Backoffice** sambil mengingat halaman terakhir bagi role yang memiliki akses ganda (`BOTH`).
- **Perbaikan Teknis DB:** Query CTE `nextval` pada `system_log_repo.go` (`t_system_log`) serta perbaikan join `c.kode_customer` pada `event_commission_repo.go`.

---

## 6. Peta File Kode Sumber Utama

### Backend (`backend-go/`)
- Domain & Validasi: `internal/domain/auth.go`, `internal/domain/pic.go`, `internal/domain/integration.go`, `internal/domain/hris_connector.go`, `internal/domain/tenant_context.go`, `internal/domain/user_pic_test.go`
- Middleware: `internal/middleware/auth.go`, `internal/middleware/rbac.go`, `internal/middleware/api_key.go`
- Repository PostgreSQL: `internal/repository/postgres/integration_repo.go`, `internal/repository/postgres/hris_config_repo.go`, `internal/repository/postgres/user_role_repo.go`, `internal/repository/postgres/user_repo.go`, `internal/repository/postgres/pic_repo.go`, `internal/repository/postgres/event_commission_repo.go`
- Service & Scheduler: `internal/service/hris_connector.go`, `internal/service/auth_service.go`, `internal/service/sales_service.go`
- Handler & CLI: `internal/handler/integration_handler.go`, `internal/handler/pic_handler.go`, `cmd/hris-sync/main.go`

### Frontend (`web-pos/`)
- API Client: `src/lib/backoffice/integrationApi.ts`, `src/lib/backoffice/picApi.ts`, `src/lib/backoffice/usersOrgRbacApi.ts`, `src/lib/backoffice/salesReportApi.ts`
- Integrasi HRIS & Pelanggan: `src/components/backoffice/HRISAutoSyncTab.tsx`, `src/components/backoffice/IntegrationHubPanel.tsx`, `src/components/backoffice/CustomerMasterSection.tsx`
- Dual-Track Users: `src/components/backoffice/users/UserTrackSelectorCard.tsx`, `src/components/backoffice/users/UserFormSection.tsx`, `src/components/backoffice/users/UsersMasterGrid.tsx`, `src/pages/backoffice/UsersRbacPage.tsx`
- Master PIC & Laporan Komisi: `src/components/backoffice/promos/MasterPICsTab.tsx`, `src/components/backoffice/promos/MasterEventsTab.tsx`, `src/pages/backoffice/PromosEventsPage.tsx`, `src/components/backoffice/reports/EventCommissionsTab.tsx`, `src/pages/backoffice/SalesReportPage.tsx`
