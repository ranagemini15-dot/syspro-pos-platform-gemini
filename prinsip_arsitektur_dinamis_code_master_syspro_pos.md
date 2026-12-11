# Prinsip Arsitektur Dinamis (`Config-Driven`) & Master Kode (`t_code_mstr`) — SYSPro Point of Sales

Dokumen ini menetapkan standar pengembangan **SYSPro Point of Sales** (`backend-go/`, `web-pos/`, `mobile-pos/`, dan PostgreSQL) agar seluruh nilai referensi, parameter kebijakan, kode klasifikasi, pemetaan akun, dan aturan bisnis yang berpotensi berubah dikelola secara **dinamis melalui database**, bukan di-*hardcode* di dalam kode program.

---

## 1. Filosofi Dasar: Anti-Hardcoding

1. **Perubahan Kebijakan Tanpa Bongkar Kode:**
   * Nilai operasional yang dapat berubah antar waktu, antar *tenant*, atau antar entitas/outlet (seperti batas waktu konfirmasi DP `H-N`, batas hari *packing list*, ambang batas toleransi selisih kas/opname, tarif pajak, status/alasan transaksi, metode pembayaran, maupun pemetaan akun jurnal) wajib dibaca dari tabel konfigurasi/referensi database.
   * Admin atau Finance cukup mengubah nilai tersebut melalui antarmuka Backoffice dengan jejak audit (`updated_by`, `updated_at`), tanpa perlu mengubah kode sumber maupun melakukan *build* dan rilis ulang aplikasi.
2. **Satu Sumber Kebenaran Lintas Kanal (`Single Source of Truth`):**
   * Baik **Backend Go**, **Web POS & Backoffice**, maupun **Mobile POS** merujuk pada tabel master kode dan konfigurasi aktif yang sama sehingga daftar pilihan (*dropdown*), label tampil, dan validasi server selalu seragam.

---

## 2. Batas Tegas: Data Dinamis vs. Invarian Sistem

Agar sistem tetap fleksibel namun tidak kehilangan integritas akuntansi dan keamanan, pemisahan diatur sebagai berikut:

| Kategori | Contoh Penerapan | Mekanisme Pengelolaan |
| :--- | :--- | :--- |
| **Dinamis via Tabel (`Code Master` / `Config`)** | • Kategori/alasan *Goods Issue* & *Complimentary* (`PROMO`, `GIFT`, `DAMAGE`, `SAMPLE`)<br>• Metode pembayaran & bank/EDC/QRIS<br>• Pemetaan akun jurnal (`t_acc_mapping`)<br>• Parameter kebijakan (`DP_CUTOFF_DAYS`, `PACKING_LIST_DAYS`, `IDLE_TIMEOUT_MIN`)<br>• Matriks menu & hak akses (`t_menu`, `t_role_menu_access`) | Disimpan di tabel database (`t_code_mstr`, `t_app_config`, `t_acc_mapping`), difilter dengan `is_active = TRUE`, serta mendukung *scope* `tenant_id` / `entity_id` (*NullMeansAll*). |
| **Invarian Arsitektur (Dikunci di Kode & DB Constraint)** | • Keseimbangan jurnal berpasangan ($\text{Total Debit} = \text{Total Kredit}$)<br>• *Immutability* jurnal berstatus `POSTED` (koreksi wajib lewat `REVERSAL`)<br>• Isolasi mutlak `tenant_id` & pemisahan database DEV vs PROD<br>• Otorisasi peran numerik (`role_id = 2` Kasir diblokir dari Backoffice/Akuntansi)<br>• *Snapshot* nilai historis pada faktur (HPP, harga, komisi, konsinyasi) | Ditegakkan melalui *constraint* PostgreSQL (`CHECK`, `UNIQUE`, `FK`), *middleware* RBAC, dan lapisan *service/repository* Go. |

---

## 3. Rancangan Standar Tabel `public.t_code_mstr`

Untuk menyatukan kode klasifikasi, status, alasan dokumen, dan parameter referensi yang dapat bertambah sewaktu-waktu, gunakan struktur tabel generik berikut:

```sql
CREATE TABLE IF NOT EXISTS public.t_code_mstr (
    code_id         BIGSERIAL PRIMARY KEY,
    tenant_id       BIGINT,                      -- NULL = berlaku global untuk semua tenant (NullMeansAll)
    entity_id       BIGINT,                      -- NULL = berlaku untuk semua entitas (PT/CV) di bawah tenant
    code_category   VARCHAR(50) NOT NULL,        -- Contoh: 'GI_REASON', 'EXPENSE_CAT', 'TAX_CODE', 'RECON_TYPE', 'POLICY_PARAM'
    code_key        VARCHAR(50) NOT NULL,        -- Kode teknis stabil, contoh: 'SPONSORSHIP', 'PPN_11', 'DP_CUTOFF_DAYS'
    code_label      VARCHAR(150) NOT NULL,       -- Label yang tampil di UI Web/Mobile
    code_value      TEXT,                        -- Nilai parameter (angka/teks/JSON) jika kategori berupa konfigurasi
    meta_json       JSONB NOT NULL DEFAULT '{}'::jsonb, -- Atribut tambahan (mis. default_cost_bearer, tax_rate, badge_color)
    sort_order      INT NOT NULL DEFAULT 10,
    is_system       BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE = kode inti yang dipakai engine, tidak boleh dihapus permanen
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by      VARCHAR(50),
    updated_by      VARCHAR(50)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_code_mstr_scope
    ON public.t_code_mstr (COALESCE(tenant_id, 0), COALESCE(entity_id, 0), code_category, code_key);

CREATE INDEX IF NOT EXISTS idx_code_mstr_lookup
    ON public.t_code_mstr (code_category, is_active, sort_order);
```

### Aturan Resolusi Prioritas (`NullMeansAll` Override)
Saat aplikasi mencari kode atau parameter untuk `(tenant_id = T, entity_id = E)`:
1. Prioritas 1: baris dengan `tenant_id = T` dan `entity_id = E` (paling spesifik).
2. Prioritas 2: baris dengan `tenant_id = T` dan `entity_id IS NULL` (default *tenant*).
3. Prioritas 3: baris dengan `tenant_id IS NULL` dan `entity_id IS NULL` (default sistem global).

---

## 4. Contoh Penerapan di Modul Akuntansi, POS, Event & SCM

| `code_category` | `code_key` | `code_label` | `code_value` / `meta_json` | Dampak Operasional |
| :--- | :--- | :--- | :--- | :--- |
| `POLICY_PARAM` | `DP_EVENT_CUTOFF_DAYS` | Batas Konfirmasi DP Event (H-N) | `code_value = "3"` | Mengatur batas hari pelunasan/konfirmasi DP Wisata Quran & Event tanpa ubah kode Go. |
| `POLICY_PARAM` | `PACKING_LIST_LEAD_DAYS` | Batas Hari Siap Packing List | `code_value = "2"` | Mengatur peringatan jadwal pengiriman stok event/cabang. |
| `GI_REASON` | `PROMO_EVENT` | Hadiah / Sampel Event | `{"cost_bearer":"INTERNAL","mapping_key":"PROMO_GIFT_EXPENSE"}` | Menentukan penanggung biaya dan akun beban jurnal *auto-posting* secara otomatis. |
| `GI_REASON` | `SUPPLIER_BONUS` | Bonus / Sampel Sponsor Supplier | `{"cost_bearer":"SUPPLIER","auto_post_gl":false}` | Mengecualikan barang sponsor supplier dari beban HPP internal perusahaan. |
| `TAX_CODE` | `PPN_STD` | PPN Keluaran Standar | `code_value = "11"`, `{"is_inclusive":true}` | Tarif PPN dapat diperbarui via master data bila regulasi pajak berubah. |
| `RECON_TYPE` | `EDC_QRIS_SETTLEMENT` | Settlement EDC / QRIS | `{"default_clearing":"PAYMENT_CLEARING"}` | Menjadi pilihan jenis rekonsiliasi beserta akun *clearing* bawaannya. |

---

## 5. Checklist Penerapan untuk Setiap Fitur Baru

1. **Identifikasi Variabel Bisnis:** Sebelum menulis konstanta angka/string di Go atau TypeScript, tanyakan apakah nilai tersebut bisa berubah karena kebijakan manajemen, perbedaan PT/CV, atau perubahan regulasi.
2. **Simpan & Seed secara Aditif:** Jika berpotensi berubah, daftarkan di `t_code_mstr` (atau tabel master spesifik seperti `t_acc_mapping`) melalui migrasi SQL aditif (`INSERT ... ON CONFLICT DO NOTHING`).
3. **Sediakan UI Pengelolaan di Backoffice:** Berikan form kelola di Backoffice khusus peran berwenang (`Admin` / `Developer` / `Finance`), dengan kunci `is_system = TRUE` pada kode inti agar tidak terhapus tidak sengaja.
4. **Sertakan Fallback Aman:** Di lapisan *service* Go, selalu sediakan nilai cadangan (*safe default*) dan pesan error yang jelas apabila baris konfigurasi belum terisi di database.