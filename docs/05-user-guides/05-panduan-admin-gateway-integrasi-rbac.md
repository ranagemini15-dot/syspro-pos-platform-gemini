# 05. Panduan Admin, Payment Gateway, HRIS & RBAC

Panduan khusus Administrator (`role_id = 1`) dan Developer (`role_id = 99`) untuk konfigurasi keamanan enterprise, pembayaran digital, integrasi eksternal, dan isolasi hak akses.

## 1. Struktur Organisasi Multi-Tenant
Kelola hierarki 4-level di menu **Struktur Organisasi**:
`Tenant / Holding` (`/backoffice/company/tenant`) → `Entitas` (`/backoffice/company/entity`) → `Cabang` (`/backoffice/company/branch`) → `Outlet & Pameran` (`/backoffice/outlets`).

## 2. Konfigurasi Payment Gateway Dual-Mode (`/backoffice/settings/payment-gateway`)
* Pilih cakupan **Default Tenant** atau khusus per **Outlet**.
* Pilih provider: **Sandbox Simulator (Uji Coba)**, **Midtrans (Core API QRIS + Snap)**, atau **Xendit (QR Codes + Invoices)**.
* Masukkan kunci API (disimpan terenkripsi **AES-256-GCM** di database) dan salin **Webhook Callback URL** ke dashboard vendor:
  * Midtrans: `https://<domain>/api/v1/webhooks/payment/midtrans`
  * Xendit: `https://<domain>/api/v1/webhooks/payment/xendit`
* Atur saklar **LOKAL vs GATEWAY** secara terpisah untuk masing-masing metode (**QRIS**, **Kartu Kredit**, **Kartu Debit**, **E-Wallet**). Metode **Tunai** dan **Deduksi** selalu lokal.
* Pantau status pembayaran dan tautan faktur POS pada tab **Log Transaksi Gateway**.

## 3. Kebijakan Device Allowlist & Idle Timeout
* **Device Allowlist (`/backoffice/settings/device-allowlist`):** Gunakan alur aman: `AUDIT_ONLY` → klik **Auto-Import dari Sesi Aktif** → aktifkan **`STRICT`**.
* **Kebijakan Kasir & Idle Timeout (`/backoffice/settings/kasir`):** Atur batas diskon manual kasir, kewajiban buka shift (`require_shift_open`), dan durasi **Idle Auto-Logout Dinamis** (menit) yang berlaku di seluruh aplikasi.

## 4. Integrasi API & Sinkronisasi HRIS (`/backoffice/settings/integrations`)
* Buat **API Client Key** (`X-API-Key`) terisolasi per `tenant_id` untuk menghubungkan ERP/HRIS/CRM eksternal.
* Atur **HRIS Auto-Sync** untuk menyinkronkan data karyawan aktif/resign dan divisi ke `t_customer` secara otomatis dan idempoten.

## 5. Manajemen User, Role Access Matrix & Menu
* **Manajemen Pengguna (`/backoffice/users`):** Tambah akun karyawan/outsource (dengan masa berlaku `valid_until`), atur PIN 6-digit, serta tetapkan *Scope* organisasi (*NullMeansAll* untuk akses penuh di bawah level induknya).
* **Hak Akses & Role Matrix (`/backoffice/role-access`):** Atur *Portal Access Mode* (`BOTH`, `BACKOFFICE_ONLY`, `CASHIER_ONLY`), landing default, 9 izin khusus transaksi, serta matriks CRUD per menu.
* **Audit Trail & System Log (`/backoffice/settings/audit` & `/backoffice/settings/system-log`):** Telusuri seluruh aktivitas penting dan log error sistem (menu Developer Tools khusus `role_id = 99`).