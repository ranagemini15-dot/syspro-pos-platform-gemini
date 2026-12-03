# Spesifikasi Teknis: Multi-Tenant Open Integration Hub & Sinkronisasi HRIS

Dokumen ini merupakan spesifikasi resmi untuk membangun gerbang integrasi terbuka (**API-First / Open Integration Gateway**) di **SYSPro Point of Sales** yang terisolasi per **Tenant (`tenant_id`)**, serta mengintegrasikan data karyawan aktif dari **HRIS** secara aman, atomik, dan *idempotent*.

---

## 1. Prinsip Arsitektur Open Integration

1. **Multi-Tenant API Isolation (`tenant_id`):** Setiap kredensial API (`t_integration_clients`) wajib terikat ke satu `tenant_id` tertentu. Data karyawan HRIS maupun *event webhook* otomatis diproses hanya di dalam ruang lingkup `tenant_id` pemilik API Key tersebut.
2. **No Direct DB-to-DB Coupling:** POS tidak melakukan *query* langsung ke server database HRIS. Seluruh pertukaran data eksternal melewati gerbang REST API terstandar (`/api/v1/integrations/...`).
3. **Single Source of Truth:** HRIS menjadi sumber kebenaran status aktif/resign dan divisi karyawan. Data di-*upsert* ke `public.t_customer` di database POS sehingga operasional kasir tetap berjalan cepat dan tahan gangguan jaringan.
4. **Role Isolation:** Manajemen API Key dan monitoring log integrasi hanya diizinkan untuk **Administrator (`role_id = 1`)** di dalam tenant-nya dan **Developer (`role_id = 99`)**.

---

## 2. Migrasi Database (`000020_open_integration_hub.up.sql`)

```sql
BEGIN;

-- 1. Registry Klien Integrasi Eksternal Multi-Tenant (HRIS, ERP, E-Commerce, CRM)
CREATE TABLE IF NOT EXISTS public.t_integration_clients (
    client_id       SERIAL PRIMARY KEY,
    tenant_id       BIGINT NOT NULL REFERENCES public.t_org_tenant(tenant_id),
    client_code     VARCHAR(50) NOT NULL UNIQUE,
    client_name     VARCHAR(120) NOT NULL,
    system_type     VARCHAR(30) NOT NULL DEFAULT 'HRIS', -- 'HRIS', 'ERP', 'ECOMMERCE', 'WEBHOOK'
    api_key_prefix  VARCHAR(16) NOT NULL,
    api_key_hash    TEXT NOT NULL,
    scopes          TEXT[] NOT NULL DEFAULT ARRAY['hris:write'],
    webhook_url     TEXT,
    webhook_secret  TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    last_used_at    TIMESTAMP WITH TIME ZONE,
    created_by      VARCHAR(64),
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_t_integration_clients_tenant
    ON public.t_integration_clients (tenant_id, is_active);

-- 2. Audit Log & Idempotency Integrasi Eksternal per Tenant
CREATE TABLE IF NOT EXISTS public.t_integration_logs (
    log_id            BIGSERIAL PRIMARY KEY,
    tenant_id         BIGINT NOT NULL REFERENCES public.t_org_tenant(tenant_id),
    client_code       VARCHAR(50) NOT NULL,
    idempotency_key   VARCHAR(120),
    direction         VARCHAR(15) NOT NULL DEFAULT 'INBOUND', -- 'INBOUND' | 'OUTBOUND'
    endpoint          VARCHAR(200) NOT NULL,
    http_status       INT NOT NULL,
    total_received    INT NOT NULL DEFAULT 0,
    total_inserted    INT NOT NULL DEFAULT 0,
    total_updated     INT NOT NULL DEFAULT 0,
    total_deactivated INT NOT NULL DEFAULT 0,
    request_summary   JSONB,
    response_body     JSONB,
    error_message     TEXT,
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_t_integration_logs_client_idem
    ON public.t_integration_logs (tenant_id, client_code, idempotency_key)
    WHERE idempotency_key IS NOT NULL AND idempotency_key <> '';

CREATE INDEX IF NOT EXISTS idx_t_integration_logs_tenant_created
    ON public.t_integration_logs (tenant_id, created_at DESC);

-- 3. Kolom Metadata Sinkronisasi & Tenant pada Master Pelanggan / Karyawan (t_customer)
ALTER TABLE public.t_customer
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id),
    ADD COLUMN IF NOT EXISTS sync_source VARCHAR(50),
    ADD COLUMN IF NOT EXISTS external_employee_id VARCHAR(80),
    ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMP WITH TIME ZONE;

CREATE INDEX IF NOT EXISTS idx_t_customer_tenant_employee_sync
    ON public.t_customer (tenant_id, is_employee, sync_source);

COMMIT;
```

---

## 3. Kontrak API Gateway (`HRIS ↔ SYSPro POS`)

### A. Autentikasi Mesin-ke-Mesin (`middleware/api_key.go`)
* **Header Wajib:**
  * `X-API-Key: syspro_live_<prefix>_<secret>`
  * `X-Idempotency-Key: <batch-id-atau-uuid>`
* **Resolusi Konteks:** Middleware memvalidasi SHA-256 `X-API-Key` terhadap `t_integration_clients` (`is_active = TRUE`), memverifikasi `scopes`, lalu menyuntikkan `tenant_id` dan `client_code` ke `gin.Context`.

### B. Inbound Endpoint: Sinkronisasi Karyawan HRIS
* **Endpoint:** `POST /api/v1/integrations/hris/employees/sync` (Scope: `hris:write`)
* **Payload Kanonik:**
```json
{
  "sync_mode": "incremental",
  "source_system": "HRIS-CORP",
  "employees": [
    {
      "nik": "20240115",
      "full_name": "Ahmad Fauzi",
      "department": "Produksi & Gudang",
      "phone": "081234567890",
      "status": "ACTIVE"
    },
    {
      "nik": "20210902",
      "full_name": "Rina Marlina",
      "department": "Marketing",
      "phone": "081987654321",
      "status": "INACTIVE"
    }
  ]
}
```
* **Aturan Eksekusi Atomik (`database.WithTx`):**
  1. **Idempotensi:** Jika `(tenant_id, client_code, X-Idempotency-Key)` sudah tercatat dengan `http_status = 200`, langsung kembalikan `response_body` sebelumnya.
  2. **Status `ACTIVE`:** Upsert ke `public.t_customer` (`tenant_id = ctx.TenantID`, `kode_customer = UPPER(BTRIM(nik))`, `nama_customer`, `remark = LEFT(department, 40)`, `telepon_customer` dinormalisasi ke `08...`, `is_employee = 'Y'`, `sync_source`, `last_synced_at = NOW()`). Jika ada kode sementara `CST-...` pada tenant tersebut dengan nama/telepon yang cocok, kodenya dimigrasikan ke NIK beserta riwayat di `t_penjualan_master.cust_kode`.
  3. **Status `INACTIVE` (Resign):** Mengubah `is_employee = 'N'` di `t_customer` (hak diskon karyawan & deduksi gaji langsung tercabut tanpa menghapus riwayat faktur), serta otomatis menonaktifkan akun login kasir di `public.t_user` (`active = 'N'`) pada `tenant_id` terkait jika NIK cocok dengan `user_name` / `kode_user`.
  4. **Mode `full_snapshot`:** Seluruh karyawan aktif di `t_customer` milik `tenant_id` tersebut yang tidak tercantum sebagai `ACTIVE` pada payload otomatis ditandai `is_employee = 'N'`.

### C. Outbound Webhook (`SYSPro POS → HRIS / Payroll`)
* Saat transaksi menggunakan metode pembayaran **Deduksi / Potong Gaji HRD** berhasil disimpan atau di-*void*, backend mengirim event HTTP POST ber-HMAC (`X-SYSPro-Signature`) ke `webhook_url` klien HRIS pada `tenant_id` terkait berisi nomor faktur, NIK karyawan, nama, departemen, nominal deduksi, dan waktu transaksi WIB.

### D. Manajemen Backoffice (`role_id IN (1, 99)`)
* `GET /api/v1/backoffice/integrations/clients` & `POST /api/v1/backoffice/integrations/clients`
* `PATCH /api/v1/backoffice/integrations/clients/:id/toggle`
* `GET /api/v1/backoffice/integrations/logs`
* Pada `CustomerMasterSection.tsx` (`web-pos`), baris karyawan yang memiliki `sync_source` menampilkan badge **Tersinkron HRIS** dan mengunci *read-only* kolom identitas HRIS (`kode_customer`, `nama_customer`, `remark`, `is_employee`).