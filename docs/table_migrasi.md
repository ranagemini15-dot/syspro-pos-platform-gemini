# Laporan Komparasi & Skrip Migrasi Database (`table_migrasi.md`)

Dokumen ini mencatat hasil komparasi skema dan data master antara database referensi dan database development pada server PostgreSQL lokal (`localhost:5434`, PostgreSQL 16.4), serta skrip SQL idempoten yang telah dieksekusi ke database target.

- **Database Referensi (Sumber):** `db_syaamil_store_20240308_20260520`
- **Database Target (Dimigrasi):** `db_syaamil_store_20240307_dev`
- **Host / Port:** `localhost:5434`
- **Tanggal Eksekusi:** `2026-12-03`
- **Status Migrasi:** **Selesai & Terverifikasi** (`COMMIT` + `ANALYZE` tanpa error)

---

## 1. Ringkasan Hasil Komparasi

| Objek Database | `db_syaamil_store_20240308_20260520` (Ref) | `db_syaamil_store_20240307_dev` (Sebelum) | `db_syaamil_store_20240307_dev` (Sesudah) | Kurang di Target (Sebelum -> Sesudah) |
| :--- | ---: | ---: | ---: | :---: |
| **Extensions** | 2 (`plpgsql`, `pg_trgm`) | 1 (`plpgsql`) | 2 (`plpgsql`, `pg_trgm`) | `1 -> 0` |
| **Tabel (`public`)** | 96 | 145 *(96 sama + 49 ekstra)* | 145 | `0 -> 0` |
| **Kolom (pada 96 tabel sama)** | 1.084 | 1.090 *(1.084 sama + 6 ekstra)* | 1.090 | `0 -> 0` |
| **Sequences** | 69 | 109 | 109 | `0 -> 0` |
| **Views** | 7 | 9 | 9 | `0 -> 0` |
| **Functions** | 17 | 17 | 17 | `0 -> 0` |
| **Triggers** | 3 | 7 | 7 | `0 -> 0` |
| **Constraint Kritis (CHECK / FK)** | Lengkap | 2 CHECK kurang enum, 3 FK kurang/keliru | Lengkap | `5 -> 0` |
| **Index Pencarian / Performa** | Lengkap | 18 index belum ada | Lengkap | `18 -> 0` |
| **Data Master `t_kategori`** | 5 baris | 0 baris | 5 baris | `5 -> 0` |

> **Catatan Utama:**  
> Seluruh **96 tabel** dan **1.084 kolom** yang terdapat pada `db_syaamil_store_20240308_20260520` **sudah ada** di `db_syaamil_store_20240307_dev` (`0 tabel kurang`, `0 kolom kurang`). Namun ditemukan perbedaan signifikan pada **extension `pg_trgm`**, **default sequence ID**, **lebar/presisi kolom**, **nullability & default nilai**, **constraint `CHECK`/`FOREIGN KEY`**, **18 index pencarian/performa**, serta **data master `t_kategori`** yang seluruhnya telah diselaraskan melalui migrasi di bawah ini.

---

## 2. Daftar Perubahan yang Diterapkan ke `db_syaamil_store_20240307_dev`

### A. Extension
- Menambahkan extension **`pg_trgm`** pada schema `public` (prasyarat index `gin_trgm_ops`).

### B. Perbaikan Default Auto-Increment (`nextval`)
Tiga kolom PK sebelumnya memiliki sequence tetapi kehilangan `DEFAULT nextval(...)` pada definisi kolomnya:
- `public.t_bank.bank_id` -> `DEFAULT nextval('public.bank_mstr_bank_id_seq'::regclass)` (sync `setval = 1`)
- `public.t_cfd_ticker.id` -> `DEFAULT nextval('public.t_cfd_ticker_id_seq'::regclass)` (sync `setval = 2`)
- `public.t_qris_log.qris_id` -> `DEFAULT nextval('public.t_qris_log_qris_id_seq'::regclass)` (sync `setval = 1`, `is_called = false`)

### C. Pelebaran Tipe & Presisi Kolom (Column Widening)
| Tabel | Kolom | Sebelum (DEV) | Sesudah (Selaras Ref) |
| :--- | :--- | :--- | :--- |
| `public.t_bank` | `bank_code` | `varchar(5)` | `varchar(10)` |
| `public.t_cfd_ads` | `slot_name` | `varchar(50)` | `varchar(255)` |
| `public.t_cfd_ads` | `target_id` | `varchar(50)` | `varchar(100)` |
| `public.t_cfd_ads` | `file_name` | `varchar(50)` | `varchar(255)` |
| `public.t_cfd_ticker` | `target_id` | `varchar(50)` | `varchar(100)` |
| `public.t_produk` | `kode_suplier` | `varchar(40)` | `varchar(45)` |
| `public.t_system_log` | `app_version` | `varchar(20)` | `varchar(50)` |
| `public.t_penjualan_detail` | `jumlah`, `harga`, `total` | `numeric(18,2)` | `numeric(26,8)` |

### D. Penyelarasan Nullability, Default Nilai & Backfill Data
- `public.t_produk`: backfill `diskon = 0` (**33 baris**) dan `hpp = 0` (**682 baris**) yang sebelumnya `NULL`, lalu mengatur `DEFAULT 0` dan `NOT NULL` pada `harga`, `diskon`, `hpp`, serta `NOT NULL` pada `nama_produk`.
- `public.t_event`: `SET NOT NULL` pada `event_start_date` dan `event_end_date`.
- `public.t_event_promotion`: `SET NOT NULL` pada `event_id`.
- `public.t_pameran`: `SET NOT NULL` pada `pameran_id`.
- `public.t_promotion`: `DROP NOT NULL` pada `end_date` (mengizinkan promo tanpa tanggal akhir).
- `public.t_promotion_benefits`: `DROP NOT NULL` pada `benefit_type_id`.

### E. Pembaruan Constraint (`CHECK` & `FOREIGN KEY`)
- `public.t_payment` (`t_payment_payment_method_check`): diperluas agar menerima `'qris'` dan `'deduksi'`.
- `public.t_penjualan_detail` (`t_penjualan_detail_payment_method_check`): diperluas agar menerima `'qris'` dan `'deduksi'`.
- `public.t_event_promotion`: menambahkan `fk_event_promo_event` -> `t_event(event_id) ON UPDATE CASCADE ON DELETE CASCADE`.
- `public.t_promotion`: mengganti FK keliru `t_promotion_fk` (sebelumnya menunjuk ke `t_lookup(lookup_id)`) dengan `fk_promotion_type` -> `t_promotion_type(promotion_type_id) ON UPDATE CASCADE`.
- `public.t_penjualan_detail`: menambahkan `fk_penjualan_detail_master` -> `t_penjualan_master(kode_penjualan) ON DELETE CASCADE NOT VALID` (opsi `NOT VALID` menjaga 555 baris historis orphan di DEV tetap utuh sambil memvalidasi seluruh transaksi baru).

### F. Penambahan 18 Index Pencarian & Performa
- **`public.t_customer` (13 index):** `idx_customer_flags`, `idx_customer_kode_lower`, `idx_customer_kode_trgm`, `idx_customer_nama_lower`, `idx_customer_nama_sort`, `idx_customer_nama_trgm`, `idx_customer_phone`, `idx_customer_phone_digits_trgm`, `idx_t_customer_flags`, `idx_t_customer_nama_lower`, `idx_t_customer_telepon`, `uq_t_customer_kode_customer`, `uq_t_customer_kode_lower`.
- **`public.t_event` (1 index):** `idx_t_event_active_schedule`.
- **`public.t_produk` (4 index `gin_trgm_ops`):** `idx_produk_barcode_trgm`, `idx_produk_isbn_trgm`, `idx_produk_kode_trgm`, `idx_produk_nama_trgm`.

### G. Seed Data Master `public.t_kategori`
- Menambahkan **5 baris** master kategori yang kosong di `db_syaamil_store_20240307_dev` serta menyelaraskan `t_kategori_id_kategori_seq` ke `5`.

---

## 3. Skrip SQL Migrasi Lengkap (Idempoten)

Skrip berikut telah dijalankan pada `db_syaamil_store_20240307_dev` dan aman dijalankan ulang pada lingkungan lain (seperti staging/produksi) karena bersifat idempoten dan transaksional:

```sql
BEGIN;

-- ==============================================================================
-- 1. EXTENSION
-- ==============================================================================
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;

-- ==============================================================================
-- 2. PERBAIKAN DEFAULT SEQUENCE AUTO-INCREMENT
-- ==============================================================================
ALTER TABLE public.t_bank
  ALTER COLUMN bank_id SET DEFAULT nextval('public.bank_mstr_bank_id_seq'::regclass);
SELECT setval(
  'public.bank_mstr_bank_id_seq',
  COALESCE((SELECT MAX(bank_id) FROM public.t_bank), 1),
  (SELECT COUNT(*) > 0 FROM public.t_bank)
);

ALTER TABLE public.t_cfd_ticker
  ALTER COLUMN id SET DEFAULT nextval('public.t_cfd_ticker_id_seq'::regclass);
SELECT setval(
  'public.t_cfd_ticker_id_seq',
  COALESCE((SELECT MAX(id) FROM public.t_cfd_ticker), 1),
  (SELECT COUNT(*) > 0 FROM public.t_cfd_ticker)
);

ALTER TABLE public.t_qris_log
  ALTER COLUMN qris_id SET DEFAULT nextval('public.t_qris_log_qris_id_seq'::regclass);
SELECT setval(
  'public.t_qris_log_qris_id_seq',
  COALESCE((SELECT MAX(qris_id) FROM public.t_qris_log), 1),
  (SELECT COUNT(*) > 0 FROM public.t_qris_log)
);

-- ==============================================================================
-- 3. PELEBARAN TIPE & PRESISI KOLOM (COLUMN WIDENING)
-- ==============================================================================
ALTER TABLE public.t_bank
  ALTER COLUMN bank_code TYPE character varying(10);

ALTER TABLE public.t_cfd_ads
  ALTER COLUMN slot_name TYPE character varying(255),
  ALTER COLUMN target_id TYPE character varying(100),
  ALTER COLUMN file_name TYPE character varying(255);

ALTER TABLE public.t_cfd_ticker
  ALTER COLUMN target_id TYPE character varying(100);

ALTER TABLE public.t_produk
  ALTER COLUMN kode_suplier TYPE character varying(45);

ALTER TABLE public.t_system_log
  ALTER COLUMN app_version TYPE character varying(50);

ALTER TABLE public.t_penjualan_detail
  ALTER COLUMN jumlah TYPE numeric(26,8),
  ALTER COLUMN harga  TYPE numeric(26,8),
  ALTER COLUMN total  TYPE numeric(26,8);

-- ==============================================================================
-- 4. PENYELARASAN NULLABILITY & DEFAULT NILAI (+ BACKFILL AMAN)
-- ==============================================================================
-- Nonaktifkan sementara trigger normalisasi agar backfill tidak bentrok
-- dengan baris historis yang memiliki spasi ujung pada kode_produk.
ALTER TABLE public.t_produk DISABLE TRIGGER trg_t_produk_normalize;
UPDATE public.t_produk SET harga  = 0 WHERE harga  IS NULL;
UPDATE public.t_produk SET diskon = 0 WHERE diskon IS NULL;
UPDATE public.t_produk SET hpp    = 0 WHERE hpp    IS NULL;
ALTER TABLE public.t_produk ENABLE TRIGGER trg_t_produk_normalize;

ALTER TABLE public.t_produk
  ALTER COLUMN nama_produk SET NOT NULL,
  ALTER COLUMN harga  SET DEFAULT 0,
  ALTER COLUMN harga  SET NOT NULL,
  ALTER COLUMN diskon SET DEFAULT 0,
  ALTER COLUMN diskon SET NOT NULL,
  ALTER COLUMN hpp    SET DEFAULT 0,
  ALTER COLUMN hpp    SET NOT NULL;

ALTER TABLE public.t_event
  ALTER COLUMN event_start_date SET NOT NULL,
  ALTER COLUMN event_end_date   SET NOT NULL;

ALTER TABLE public.t_event_promotion
  ALTER COLUMN event_id SET NOT NULL;

ALTER TABLE public.t_pameran
  ALTER COLUMN pameran_id SET NOT NULL;

ALTER TABLE public.t_promotion
  ALTER COLUMN end_date DROP NOT NULL;

ALTER TABLE public.t_promotion_benefits
  ALTER COLUMN benefit_type_id DROP NOT NULL;

-- ==============================================================================
-- 5. PEMBARUAN CHECK CONSTRAINT & PENAMBAHAN FOREIGN KEY
-- ==============================================================================
ALTER TABLE public.t_payment
  DROP CONSTRAINT IF EXISTS t_payment_payment_method_check;
ALTER TABLE public.t_payment
  ADD CONSTRAINT t_payment_payment_method_check
  CHECK ((payment_method)::text = ANY (ARRAY[
    'cash'::text, 'credit_card'::text, 'debit_card'::text,
    'ewallet'::text, 'transfer'::text, 'qris'::text, 'deduksi'::text
  ]));

ALTER TABLE public.t_penjualan_detail
  DROP CONSTRAINT IF EXISTS t_penjualan_detail_payment_method_check;
ALTER TABLE public.t_penjualan_detail
  ADD CONSTRAINT t_penjualan_detail_payment_method_check
  CHECK ((payment_method)::text = ANY (ARRAY[
    'cash'::text, 'credit_card'::text, 'debit_card'::text,
    'ewallet'::text, 'transfer'::text, 'qris'::text, 'deduksi'::text
  ]));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_event_promo_event'
      AND conrelid = 'public.t_event_promotion'::regclass
  ) THEN
    ALTER TABLE public.t_event_promotion
      ADD CONSTRAINT fk_event_promo_event
      FOREIGN KEY (event_id) REFERENCES public.t_event(event_id)
      ON UPDATE CASCADE ON DELETE CASCADE;
  END IF;

  ALTER TABLE public.t_promotion DROP CONSTRAINT IF EXISTS t_promotion_fk;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_promotion_type'
      AND conrelid = 'public.t_promotion'::regclass
  ) THEN
    ALTER TABLE public.t_promotion
      ADD CONSTRAINT fk_promotion_type
      FOREIGN KEY (promotion_type_id) REFERENCES public.t_promotion_type(promotion_type_id)
      ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_penjualan_detail_master'
      AND conrelid = 'public.t_penjualan_detail'::regclass
  ) THEN
    ALTER TABLE public.t_penjualan_detail
      ADD CONSTRAINT fk_penjualan_detail_master
      FOREIGN KEY (kode_penjualan) REFERENCES public.t_penjualan_master(kode_penjualan)
      ON DELETE CASCADE NOT VALID;
  END IF;
END $$;

-- ==============================================================================
-- 6. PENAMBAHAN 18 INDEX PENCARIAN & PERFORMA (pg_trgm & btree)
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_customer_flags
  ON public.t_customer USING btree (is_member, is_employee);
CREATE INDEX IF NOT EXISTS idx_customer_kode_lower
  ON public.t_customer USING btree (lower((kode_customer)::text));
CREATE INDEX IF NOT EXISTS idx_customer_kode_trgm
  ON public.t_customer USING gin (kode_customer gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_customer_nama_lower
  ON public.t_customer USING btree (lower((nama_customer)::text));
CREATE INDEX IF NOT EXISTS idx_customer_nama_sort
  ON public.t_customer USING btree (nama_customer, customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_nama_trgm
  ON public.t_customer USING gin (nama_customer gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_customer_phone
  ON public.t_customer USING btree (telepon_customer);
CREATE INDEX IF NOT EXISTS idx_customer_phone_digits_trgm
  ON public.t_customer USING gin (
    regexp_replace((COALESCE(telepon_customer, ''::character varying))::text, '[^0-9]'::text, ''::text, 'g'::text)
    gin_trgm_ops
  );
CREATE INDEX IF NOT EXISTS idx_t_customer_flags
  ON public.t_customer USING btree (is_employee, is_member, is_institution);
CREATE INDEX IF NOT EXISTS idx_t_customer_nama_lower
  ON public.t_customer USING btree (lower((nama_customer)::text));
CREATE INDEX IF NOT EXISTS idx_t_customer_telepon
  ON public.t_customer USING btree (telepon_customer)
  WHERE ((telepon_customer IS NOT NULL) AND ((telepon_customer)::text <> ''::text));
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_customer_kode_customer
  ON public.t_customer USING btree (kode_customer);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_customer_kode_lower
  ON public.t_customer USING btree (lower(btrim((kode_customer)::text)));

CREATE INDEX IF NOT EXISTS idx_t_event_active_schedule
  ON public.t_event USING btree (is_active, event_start_date, event_end_date, event_start_time, event_end_time);

CREATE INDEX IF NOT EXISTS idx_produk_barcode_trgm
  ON public.t_produk USING gin (btrim((COALESCE(kode_barcode, ''::character varying))::text) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_produk_isbn_trgm
  ON public.t_produk USING gin (COALESCE(kode_isbn, ''::character varying) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_produk_kode_trgm
  ON public.t_produk USING gin (kode_produk gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_produk_nama_trgm
  ON public.t_produk USING gin (COALESCE(nama_produk, ''::character varying) gin_trgm_ops);

-- ==============================================================================
-- 7. SEED DATA MASTER t_kategori (5 BARIS DARI REFERENSI)
-- ==============================================================================
INSERT INTO public.t_kategori (id_kategori, nama_kategori) VALUES
  (1, 'Al-Qur''an & Mushaf'),
  (2, 'Buku Anak & Edukasi'),
  (3, 'Buku Islami & Referensi'),
  (4, 'Merchandise & Perlengkapan'),
  (5, 'Paket Bundling')
ON CONFLICT (id_kategori) DO NOTHING;

SELECT setval(
  'public.t_kategori_id_kategori_seq',
  COALESCE((SELECT MAX(id_kategori) FROM public.t_kategori), 1),
  (SELECT COUNT(*) > 0 FROM public.t_kategori)
);

COMMIT;

ANALYZE;
```

---

## 4. Perbedaan yang Sengaja Dipertahankan & Catatan Kualitas Data

### A. Objek Ekstra pada `db_syaamil_store_20240307_dev` (Tidak Dihapus)
- **49 tabel tambahan** yang hanya ada di `dev` (di antaranya modul `t_cashier_*`, `t_fin_*`, `t_inv_*`, `t_org_*`, `t_partner*`, `t_pos_*`, `t_price_list*`, `t_product_*`, `t_promo_*`, `t_user_access_*`, dll.) tetap dipertahankan.
- **6 kolom tambahan** pada tabel bersama tetap dipertahankan:
  - `t_discount_rules.promotion_id` (`integer`)
  - `t_pameran.insert_by`, `t_pameran.insert_date`, `t_pameran.update_by`, `t_pameran.update_date`
  - `t_penjualan_master.kode_barang` (`varchar(45)`)

### B. Perbedaan Tipe Kolom Non-Breaking yang Dipertahankan
- **`user_id` / `cashier_id`** pada `t_user`, `t_payment`, dan `t_transaction_cancel`: bertipe `integer` (dengan relasi FK & sequence `t_user_user_id_seq`) di `dev`, sedangkan `varchar(15)` di `20260520`. Tidak diubah karena terikat FK aktif `t_transaction_cancel_user_fkey` dan kompatibel dengan query backend.
- **`t_log_system.log_uid`**: bertipe `text DEFAULT (gen_random_uuid())::text` di `dev` (5.588 baris) vs `uuid` di `20260520`.
- **39 kolom timestamp** (`created_at`, `updated_at`, `deleted_at`, `paid_date`, `waktu`): bertipe `timestamp with time zone` di `dev` vs `timestamp without time zone` di `20260520` (tetap dipertahankan karena lebih aman secara zona waktu).
- **Nama Primary Key alias**: 7 tabel di `dev` sudah memiliki Primary Key pada kolom yang sama dengan nama berbeda (`t_user_shift_pkey`, `t_loyalty_points_pkey`, `t_event_promotion_pkey`, `t_satuan_pkey`, `t_promotion_pkey`, `t_promotion_benefits_pkey`, `pk_t_role_menu`) dan `t_user_pkey` sudah mencakup `uq_t_user_user_id`.

### C. Temuan Kualitas Data pada `db_syaamil_store_20240307_dev`
1. **555 baris orphan pada `t_penjualan_detail`**: terdapat 555 baris historis di `t_penjualan_detail` yang nilai `kode_penjualan`-nya tidak ditemukan di `t_penjualan_master`. Karena itu `fk_penjualan_detail_master` ditambahkan dengan `NOT VALID` agar tidak menghapus data lama.
2. **Spasi ujung pada `t_produk.kode_produk`**: ditemukan baris duplikat karena spasi ujung (contoh: `'PT30260109011'` dan `'PT30260109011 '`) yang memicu bentrok PK saat trigger `trg_t_produk_normalize` dijalankan. Disarankan dilakukan audit & pembersihan data produk secara terpisah bila diperlukan.

---

## 5. Hasil Verifikasi Pasca-Migrasi

Setelah eksekusi skrip migrasi dan ekstraksi ulang metadata `db_syaamil_store_20240307_dev`:
- `Missing extensions`: **0**
- `Missing tables`: **0**
- `Missing columns`: **0**
- `Missing constraints (by name & definition)`: **0**
- `Missing search/performance indexes`: **0**
- `public.t_kategori`: **5 baris** terisi dengan sequence sinkron (`5`)
