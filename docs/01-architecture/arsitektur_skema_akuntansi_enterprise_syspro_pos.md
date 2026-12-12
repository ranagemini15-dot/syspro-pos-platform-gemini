# Arsitektur & Skema Akuntansi Enterprise — SYSPro Point of Sales

Dokumen ini menjadi acuan resmi pengembangan modul **Akuntansi & Keuangan (General Ledger, Sub-Ledger, Rekonsiliasi, & Pelaporan Enterprise)** pada platform **SYSPro Point of Sales** (`backend-go` + `PostgreSQL` + `web-pos`), dirancang secara **aditif** agar menyambung mulus dengan tabel operasional POS, Event/Pameran, SCM, Konsinyasi, dan HRIS yang sudah berjalan.

## 1. Prinsip Arsitektur Akuntansi

1. **Isolasi Pembukuan per Badan Usaha (`entity_id`):**

   * Satu set *Chart of Accounts* (COA), periode fiskal, Neraca Saldo, Laba Rugi, dan Neraca dikunci pada level `entity_id` (PT/CV) di dalam `tenant_id`.

   * Dimensi `branch_id`, `outlet_id`, `warehouse_id`, dan `event_code` berperan sebagai **Cost Center / Profit Center** sehingga Laba Rugi dapat dipecah per cabang, outlet, maupun pameran/event.

2. **Aditif & Nol *Breaking Change*:**

   * Seluruh tabel akuntansi menggunakan prefiks baru `t_acc_*`.

   * Tabel operasional eksisting (`t_penjualan_master`, `t_goods_issue_master`, `t_store_eod_closings`, dll.) hanya menerima penambahan kolom pelacakan (`gl_journal_id`, `gl_posting_status`, `gl_posted_at`) tanpa mengubah atau menghapus kolom lama.

3. ***Double-Entry*** **& *Immutability*:**

   * Setiap jurnal berstatus `POSTED` wajib seimbang ($\text{Total Debit} = \text{Total Kredit}$).

   * Jurnal yang sudah `POSTED` tidak boleh dihapus atau diubah nominalnya; koreksi dilakukan melalui **Jurnal Pembalik (*Reversal*)** atau **Jurnal Penyesuaian (*Adjustment*)** dengan jejak audit lengkap.

4. **Pemisahan Omzet vs Hadiah/Non-Penjualan & Konsinyasi:**

   * Transaksi *complimentary* kasir dan *Goods Issue* (`ISS-`) dipisahkan dari omzet reguler, dibedakan menurut `cost_bearer` (`INTERNAL` vs `SUPPLIER`) dan `reason_code`.

   * Stok titipan konsinyasi tidak diakui sebagai Aset Persediaan Milik Sendiri (`INVENTORY_OWNED`) saat barang diterima; kewajiban baru diakui ke `AP_SUPPLIER_CONSIGNMENT` dan *sub-ledger* `t_acc_open_item` saat barang terjual atau dipakai sebagai hadiah beban internal.

5. **Auto-Posting Tanpa Memperlambat Kasir:**

   * Setiap jurnal otomatis dilindungi `idempotency_key` (misal `POS_SALE:<kode_penjualan>`) untuk mencegah *double-posting* baik saat *real-time posting* maupun *batch EOD posting*.

## 2. Daftar Laporan Akuntansi POS Enterprise (Target Output)

Skema database dirancang dari kebutuhan laporan berikut agar setiap tabel dan kolom memiliki fungsi pelaporan yang jelas:

### A. Siklus Buku Besar Inti (*General Ledger*)

1. **Neraca Saldo (*Trial Balance*):** Saldo awal, mutasi debit/kredit periode berjalan, dan saldo akhir per akun COA (filter `entity_id`, rentang periode, dan opsional `outlet_id`).

2. **Buku Besar (*General Ledger Detail*):** Rincian mutasi per akun COA dengan *drilldown* langsung ke dokumen sumber (`PJL-`, `ISS-`, `EOD-`, *GRN*, *Opname*, *Settlement*) dan saldo berjalan.

3. **Log Jurnal Umum & Penyesuaian (*Journal Entry Log*):** Daftar seluruh header & baris jurnal, status (`DRAFT`/`POSTED`/`REVERSED`), dan referensi jurnal pembalik.

### B. Kinerja Usaha & Posisi Keuangan

4. **Laporan Laba Rugi (*Profit & Loss / Income Statement*):** Memisahkan pendapatan penjualan reguler, retur/diskon, HPP reguler & komponen paket bundling, beban promosi/hadiah (`INTERNAL` vs dukungan `SUPPLIER`), biaya MDR, komisi PIC, hingga laba kotor dan laba bersih (mendukung pemecahan per Outlet/Cabang/Event).

5. **Neraca (*Balance Sheet*):** Posisi Aset (kas/bank, *cash in transit*, piutang, persediaan milik sendiri), Kewajiban (utang supplier/konsinyasi, uang muka/DP event, utang komisi, utang pajak), dan Ekuitas pada tanggal *cut-off*.

### C. Arus Kas & Likuiditas (*Cash Flow & Treasury*)

6. **Laporan Arus Kas (*Cash Flow Statement* — Metode Langsung):** Memisahkan arus kas masuk/keluar operasional POS (tunai, *settlement* non-tunai, penerimaan DP event, *settlement* supplier & komisi, kas masuk/keluar shift).

7. **Posisi Kas & Bank per Kanal / Rekening (*Cash & Bank Position*):** Memantau saldo kas laci (*retained float*), kas di perjalanan (*safe drop / cash in transit*), dan saldo rekening bank per entitas.

### D. Pajak, Diskon, Hadiah & Pembulatan

8. **Rekap Pajak Keluaran / PPN (*Tax / VAT Summary*):** Rekap Dasar Pengenaan Pajak (DPP) dan PPN terutang, memisahkan transaksi kena pajak vs non-pajak/bebas pajak.

9. **Analisis Diskon, *Promo Leakage*, Hadiah & Pembulatan:** Memisahkan diskon promo reguler, diskon karyawan bertingkat, *complimentary* & *Goods Issue* (`INTERNAL` vs `SUPPLIER`), serta selisih pembulatan tunai (*Cash Rounding*).

### E. Buku Besar Pembantu (*Sub-Ledger*), *Aging* & *Cut-Off*

10. **Laporan Umur Utang & Piutang (*AP / AR Aging Report*):** Pengelompokan saldo terbuka berdasarkan jatuh tempo (*Current*, 1–30 hari, 31–60 hari, >60 hari) untuk:

    * Utang Supplier Reguler & Konsinyasi

    * Utang Komisi PIC Event

    * Piutang Deduksi Gaji Karyawan (HRIS)

    * Utang Uang Muka / DP & Indent Event

11. **Rekonsiliasi Non-Tunai (EDC, QRIS, Transfer) & Biaya MDR:** Menyandingkan nilai transaksi sistem dengan dana bersih masuk rekening bank beserta potongan MDR dan selisihnya.

12. **Laporan *Unbilled / Unsettled / Pending Cut-Off*:** Daftar dokumen operasional yang belum ter-posting ke GL (`gl_posting_status = 'PENDING'`), transaksi non-tunai/safe drop belum ter-rekonsiliasi (`is_reconciled = FALSE`), serta *open item* yang belum lunas saat tutup periode.

13. **Rekonsiliasi *Sub-Ledger vs General Ledger*:** Menyandingkan total saldo modul pembantu (Stok/HPP, DP Event, Deduksi Karyawan, Utang Supplier/Komisi) dengan saldo akun kontrol di GL.

### F. Kontrol Internal, *Period Lock* & Audit

14. **Log Tutup Periode & Kunci Akuntansi (*Period Close & Lock Log*):** Riwayat penutupan/pembukaan kembali periode fiskal (`OPEN` $\rightarrow$ `SOFT_LOCKED` $\rightarrow$ `CLOSED`) beserta aktor dan alasannya.

15. **Laporan Anomali & Kontrol Finansial (*Financial Exception & Audit Log*):** Rekap selisih kas shift melebihi toleransi, *force close* shift, *void*/pembatalan faktur, cetak ulang struk berulang, dan otorisasi PIN Supervisor.

## 3. Peta 8 Tabel Inti Akuntansi

| Lapisan | Tabel | Peran Utama | Laporan yang Dilayani | 
| ----- | ----- | ----- | ----- | 
| **1. Master & Aturan** | `t_acc_coa` | Master *Chart of Accounts* bertingkat per `entity_id` (selaras dengan `t_org_outlet.cash_account_id`) | Trial Balance, Buku Besar, Laba Rugi, Neraca, Arus Kas | 
| **1. Master & Aturan** | `t_acc_mapping` | Matriks pemetaan kejadian bisnis, metode bayar, MDR, pajak, diskon, hadiah, & pembulatan ke COA | Auto-Posting Engine, Rekap Pajak, Diskon/Hadiah/Rounding | 
| **2. Kontrol Periode** | `t_acc_period` | Periode fiskal bulanan per `entity_id` & kontrol *period lock* | Period Close & Lock Log, Proteksi *Backdating* | 
| **3. Buku Besar (GL)** | `t_acc_journal_entry` | Header jurnal berpasangan (*immutable*, dukungan *reversal*, jejak dokumen sumber) | Jurnal Umum, Audit Trail, Pending Cut-Off | 
| **3. Buku Besar (GL)** | `t_acc_journal_line` | Baris debit/kredit berdimensi (`outlet_id`, `event_code`, `partner`, `tax_base`, `cashflow`) | Buku Besar Detail, P&L per Outlet/Event, Arus Kas, PPN/DPP | 
| **3. Performa Saldo** | `t_acc_period_balance` | Snapshot saldo awal, mutasi, & saldo akhir per akun per periode | Neraca Saldo & Neraca berkecepatan tinggi | 
| **4. Sub-Ledger** | `t_acc_open_item` | Saldo terbuka & jatuh tempo (Supplier, Konsinyasi, Komisi PIC, Deduksi HRD, DP Event) | AP/AR Aging Report, Rekonsiliasi Sub-Ledger vs GL | 
| **4. Rekonsiliasi** | `t_acc_reconciliation` | Rekonsiliasi *Safe Drop*, Bank, & *Settlement* EDC/QRIS beserta potongan biaya MDR | Posisi Kas & Bank, Rekonsiliasi Non-Tunai/MDR, Unsettled Cut-Off | 

## 4. Skema DDL PostgreSQL Inti (Idempoten & Aditif)

Rancangan file migrasi: `backend-go/internal/database/migrations/000054_accounting_core_schema.up.sql` *(sesuaikan nomor urut migrasi terbaru saat eksekusi di DEV)*.

```sql
BEGIN;

-- ============================================================================
-- 1. MASTER CHART OF ACCOUNTS (COA)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_coa (
    account_id          BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    parent_account_id   BIGINT REFERENCES public.t_acc_coa(account_id),
    account_code        VARCHAR(30) NOT NULL,
    account_name        VARCHAR(150) NOT NULL,
    account_type        VARCHAR(20) NOT NULL
                        CHECK (account_type IN ('ASSET','LIABILITY','EQUITY','REVENUE','COGS','EXPENSE','OTHER_INCOME','OTHER_EXPENSE')),
    normal_balance      VARCHAR(10) NOT NULL
                        CHECK (normal_balance IN ('DEBIT','CREDIT')),
    report_group        VARCHAR(50) NOT NULL DEFAULT 'GENERAL',
    cashflow_category   VARCHAR(20),
    level_depth         SMALLINT NOT NULL DEFAULT 1,
    is_header           BOOLEAN NOT NULL DEFAULT FALSE,
    is_cash_bank        BOOLEAN NOT NULL DEFAULT FALSE,
    is_reconcilable     BOOLEAN NOT NULL DEFAULT FALSE,
    is_system_locked    BOOLEAN NOT NULL DEFAULT FALSE,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by          VARCHAR(50),
    updated_by          VARCHAR(50),
    CONSTRAINT uq_acc_coa_entity_code UNIQUE (entity_id, account_code)
);

CREATE INDEX IF NOT EXISTS idx_acc_coa_entity_type ON public.t_acc_coa (entity_id, account_type, is_active);
CREATE INDEX IF NOT EXISTS idx_acc_coa_parent ON public.t_acc_coa (parent_account_id);

-- ============================================================================
-- 2. ACCOUNT MAPPING MATRIX (Aturan Auto-Posting Transaksi POS/Event/SCM)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_mapping (
    mapping_id          BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    outlet_id           BIGINT, -- NULL = default seluruh outlet pada entity_id (NullMeansAll)
    mapping_key         VARCHAR(60) NOT NULL,
    ref_code            VARCHAR(60) NOT NULL DEFAULT '',
    account_id          BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    description         VARCHAR(200),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by          VARCHAR(50)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_acc_mapping_scope
    ON public.t_acc_mapping (entity_id, COALESCE(outlet_id, 0), mapping_key, ref_code);

-- ============================================================================
-- 3. KONTROL PERIODE AKUNTANSI & PERIOD LOCK
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_period (
    period_id           BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    fiscal_year         SMALLINT NOT NULL,
    period_month        SMALLINT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
    period_code         VARCHAR(10) NOT NULL, -- Contoh: '2026-12'
    start_date          DATE NOT NULL,
    end_date            DATE NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                        CHECK (status IN ('OPEN', 'SOFT_LOCKED', 'CLOSED')),
    closed_at           TIMESTAMPTZ,
    closed_by           VARCHAR(50),
    reopened_at         TIMESTAMPTZ,
    reopened_by         VARCHAR(50),
    reopen_reason       VARCHAR(255),
    closing_journal_id  BIGINT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_period_entity_ym UNIQUE (entity_id, fiscal_year, period_month)
);

-- ============================================================================
-- 4. HEADER JURNAL UMUM (GENERAL LEDGER HEADER — IMMUTABLE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_journal_entry (
    journal_id              BIGSERIAL PRIMARY KEY,
    journal_no              VARCHAR(40) NOT NULL,
    tenant_id               BIGINT NOT NULL,
    entity_id               BIGINT NOT NULL,
    branch_id               BIGINT,
    outlet_id               BIGINT,
    period_id               BIGINT NOT NULL REFERENCES public.t_acc_period(period_id),
    journal_date            DATE NOT NULL,
    posting_date            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    journal_type            VARCHAR(30) NOT NULL
                            CHECK (journal_type IN (
                                'AUTO_POS','AUTO_POS_VOID','AUTO_EOD','AUTO_GOODS_ISSUE',
                                'AUTO_EVENT_DP','AUTO_PURCHASE','AUTO_OPNAME','AUTO_SETTLEMENT',
                                'AUTO_COMMISSION','AUTO_RECONCILE','MANUAL','ADJUSTMENT','CLOSING','REVERSAL'
                            )),
    source_module           VARCHAR(40) NOT NULL,
    source_doc_id           VARCHAR(64),
    source_doc_no           VARCHAR(64),
    status                  VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                            CHECK (status IN ('DRAFT', 'POSTED', 'REVERSED')),
    reversal_of_journal_id  BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    reversed_by_journal_id  BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    reversal_reason         VARCHAR(255),
    total_debit             NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_credit            NUMERIC(18,2) NOT NULL DEFAULT 0,
    description             TEXT NOT NULL,
    idempotency_key         VARCHAR(100),
    created_by              VARCHAR(50) NOT NULL,
    approved_by             VARCHAR(50),
    posted_by               VARCHAR(50),
    posted_at               TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_journal_no UNIQUE (entity_id, journal_no),
    CONSTRAINT chk_acc_journal_balanced CHECK (status <> 'POSTED' OR (total_debit = total_credit AND total_debit >= 0))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_acc_journal_idempotency
    ON public.t_acc_journal_entry (entity_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_acc_journal_date ON public.t_acc_journal_entry (entity_id, journal_date, status);
CREATE INDEX IF NOT EXISTS idx_acc_journal_source ON public.t_acc_journal_entry (source_module, source_doc_no);

-- ============================================================================
-- 5. DETAIL BARIS JURNAL (GENERAL LEDGER LINES — MULTI-DIMENSI)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_journal_line (
    line_id             BIGSERIAL PRIMARY KEY,
    journal_id          BIGINT NOT NULL REFERENCES public.t_acc_journal_entry(journal_id) ON DELETE CASCADE,
    line_no             INT NOT NULL,
    account_id          BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    debit               NUMERIC(18,2) NOT NULL DEFAULT 0,
    credit              NUMERIC(18,2) NOT NULL DEFAULT 0,
    branch_id           BIGINT,
    outlet_id           BIGINT,
    warehouse_id        BIGINT,
    event_code          VARCHAR(50),
    cost_center         VARCHAR(60),
    partner_type        VARCHAR(20), -- SUPPLIER, EMPLOYEE, CUSTOMER, PIC, BANK, GATEWAY
    partner_id          VARCHAR(64),
    tax_code            VARCHAR(20), -- PPN_11, PPN_12, NON_TAX, EXEMPT
    tax_rate            NUMERIC(5,2) NOT NULL DEFAULT 0,
    tax_base_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,
    cashflow_category   VARCHAR(20), -- OPERATING, INVESTING, FINANCING
    is_reconciled       BOOLEAN NOT NULL DEFAULT FALSE,
    reconciliation_id   BIGINT,
    memo                VARCHAR(255),
    CONSTRAINT chk_acc_line_amounts CHECK (debit >= 0 AND credit >= 0 AND NOT (debit > 0 AND credit > 0))
);

CREATE INDEX IF NOT EXISTS idx_acc_line_journal ON public.t_acc_journal_line (journal_id, line_no);
CREATE INDEX IF NOT EXISTS idx_acc_line_account ON public.t_acc_journal_line (account_id, is_reconciled);
CREATE INDEX IF NOT EXISTS idx_acc_line_partner ON public.t_acc_journal_line (partner_type, partner_id) WHERE partner_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_acc_line_event ON public.t_acc_journal_line (event_code) WHERE event_code IS NOT NULL;

-- ============================================================================
-- 6. SALDO PERIODE PER AKUN (TRIAL BALANCE & NERACA BERKECEPATAN TINGGI)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_period_balance (
    balance_id          BIGSERIAL PRIMARY KEY,
    entity_id           BIGINT NOT NULL,
    period_id           BIGINT NOT NULL REFERENCES public.t_acc_period(period_id),
    account_id          BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    outlet_id           BIGINT NOT NULL DEFAULT 0, -- 0 = konsolidasi entity
    opening_debit       NUMERIC(18,2) NOT NULL DEFAULT 0,
    opening_credit      NUMERIC(18,2) NOT NULL DEFAULT 0,
    period_debit        NUMERIC(18,2) NOT NULL DEFAULT 0,
    period_credit       NUMERIC(18,2) NOT NULL DEFAULT 0,
    closing_debit       NUMERIC(18,2) NOT NULL DEFAULT 0,
    closing_credit      NUMERIC(18,2) NOT NULL DEFAULT 0,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_period_balance UNIQUE (entity_id, period_id, account_id, outlet_id)
);

-- ============================================================================
-- 7. SUB-LEDGER OPEN ITEMS (SUMBER AP/AR AGING & REKONSILIASI GL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_open_item (
    open_item_id        BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    outlet_id           BIGINT,
    item_category       VARCHAR(30) NOT NULL
                        CHECK (item_category IN ('AP_SUPPLIER','AP_CONSIGNMENT','AP_PIC_COMMISSION','AR_EMPLOYEE_DEDUCTION','EVENT_DP')),
    account_id          BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    partner_type        VARCHAR(20) NOT NULL,
    partner_id          VARCHAR(64) NOT NULL,
    partner_name        VARCHAR(150),
    source_module       VARCHAR(40) NOT NULL,
    source_doc_no       VARCHAR(64) NOT NULL,
    journal_id          BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    doc_date            DATE NOT NULL,
    due_date            DATE NOT NULL,
    original_amount     NUMERIC(18,2) NOT NULL,
    settled_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    remaining_amount    NUMERIC(18,2) GENERATED ALWAYS AS (original_amount - settled_amount) STORED,
    status              VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                        CHECK (status IN ('OPEN', 'PARTIAL', 'SETTLED', 'VOID')),
    last_settled_at     TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_acc_open_item_aging
    ON public.t_acc_open_item (entity_id, item_category, status, due_date);
CREATE INDEX IF NOT EXISTS idx_acc_open_item_partner
    ON public.t_acc_open_item (partner_type, partner_id, status);

-- ============================================================================
-- 8. REKONSILIASI BANK, SAFE DROP & NON-TUNAI (EDC / QRIS / MDR)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_reconciliation (
    reconciliation_id   BIGSERIAL PRIMARY KEY,
    reconcile_no        VARCHAR(40) NOT NULL,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    outlet_id           BIGINT,
    reconcile_type      VARCHAR(30) NOT NULL
                        CHECK (reconcile_type IN ('SAFE_DROP_DEPOSIT','EDC_QRIS_SETTLEMENT','BANK_STATEMENT')),
    clearing_account_id BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    bank_account_id     BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    reconcile_date      DATE NOT NULL,
    bank_ref_no         VARCHAR(100),
    expected_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,
    actual_bank_amount  NUMERIC(18,2) NOT NULL DEFAULT 0,
    mdr_fee_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    variance_amount     NUMERIC(18,2) GENERATED ALWAYS AS (actual_bank_amount + mdr_fee_amount - expected_amount) STORED,
    variance_reason     VARCHAR(255),
    journal_id          BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    status              VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                        CHECK (status IN ('DRAFT', 'POSTED', 'VOID')),
    created_by          VARCHAR(50) NOT NULL,
    verified_by         VARCHAR(50),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_reconcile_no UNIQUE (entity_id, reconcile_no)
);

-- ============================================================================
-- 9. PENYESUAIAN ADITIF PADA TABEL OPERASIONAL EKSISTING
-- ============================================================================
ALTER TABLE public.t_penjualan_master
    ADD COLUMN IF NOT EXISTS gl_journal_id      BIGINT,
    ADD COLUMN IF NOT EXISTS gl_posting_status  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS gl_posted_at       TIMESTAMPTZ;

ALTER TABLE public.t_goods_issue_master
    ADD COLUMN IF NOT EXISTS gl_journal_id      BIGINT,
    ADD COLUMN IF NOT EXISTS gl_posting_status  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS gl_posted_at       TIMESTAMPTZ;

ALTER TABLE public.t_store_eod_closings
    ADD COLUMN IF NOT EXISTS gl_journal_id      BIGINT,
    ADD COLUMN IF NOT EXISTS gl_posting_status  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS gl_posted_at       TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_pjl_master_gl_pending
    ON public.t_penjualan_master (tanggal, status)
    WHERE gl_posting_status = 'PENDING' AND status IN ('N', 'C');

COMMIT;
```

## 5. Verifikasi Pemetaan Laporan ↔ Sumber Query SQL

| Laporan Enterprise | Sumber Query Utama | 
| ----- | ----- | 
| **Neraca Saldo & Neraca** | `t_acc_period_balance` JOIN `t_acc_coa` | 
| **Buku Besar & Jurnal Umum** | `t_acc_journal_entry` JOIN `t_acc_journal_line` JOIN `t_acc_coa` | 
| **Laporan Laba Rugi (P&L)** | `t_acc_journal_line` JOIN `t_acc_coa` (`REVENUE`, `COGS`, `EXPENSE`) — dimensi `branch_id`, `outlet_id`, `event_code` | 
| **Laporan Arus Kas & Posisi Kas/Bank** | `t_acc_journal_line` (`is_cash_bank = TRUE`, `cashflow_category`) + `t_acc_reconciliation` | 
| **Rekap Pajak / PPN (DPP & PPN)** | `t_acc_journal_line` (`tax_code`, `tax_base_amount`, `tax_rate`) | 
| **Diskon, Hadiah & Pembulatan** | Akun `t_acc_mapping` (`SALES_DISCOUNT`, `PROMO_GIFT_EXPENSE`, `CASH_ROUNDING`) + `t_penjualan_detail` & `t_goods_issue_detail` | 
| **AP / AR Aging (Supplier, Deduksi, PIC, DP)** | `t_acc_open_item` (`remaining_amount > 0`, dikelompokkan berdasarkan `CURRENT_DATE - due_date`) | 
| **Rekonsiliasi Non-Tunai, MDR & Safe Drop** | `t_acc_reconciliation` melawan `t_acc_journal_line` (`is_reconciled = FALSE`), `t_sesi_kasir`, & `t_payment_gateway_tx` | 
| **Unbilled / Unsettled / Pending Cut-Off** | Dokumen `gl_posting_status = 'PENDING'`, baris GL `is_reconciled = FALSE`, & `t_acc_open_item` (`OPEN`/`PARTIAL`) | 
| **Period Close, Lock & Audit Trail** | `t_acc_period` (`status`, `closed_by`, `reopen_reason`) + `t_acc_journal_entry` (`reversal_of_journal_id`, `approved_by`) | 

## 6. Standar Konsistensi UI/UX Frontend (`web-pos/`)

Seluruh layar modul Akuntansi & Keuangan di `web-pos/` **wajib mematuhi standar UI/UX utama** yang ditetapkan pada:
* **`README.md` (Bagian 7: Standarisasi Frontend — Template, Komponen Reusable & Hooks)**
* **`GEMINI.md`** (Aturan kerja modular, isolasi `role_id` numerik, & anti-*god-file*)
* **`docs/01-architecture/system-blueprint-and-migration.md`** (Pemetaan `t_menu` $\rightarrow$ `web_route` & `MainLayout`)
* **`PRINT_OUT_STANDARD.md`** (Standar cetak dokumen React murni via `PrintDocumentViewer`)

### A. Pemetaan Modul Akuntansi ke 3 Template Utama (`web-pos/src/components/templates/`)

| Template Resmi | Modul Akuntansi yang Wajib Memakainya | Fitur Bawaan yang Dimanfaatkan |
| :--- | :--- | :--- |
| **`FormTemplateMaster`** | Master COA (`t_acc_coa`), Matriks Account Mapping (`t_acc_mapping`), Manajemen Periode & Period Lock (`t_acc_period`) | CRUD lifecycle, *inline filter* kolom, *virtual scroll*, export Excel, keyboard shortcut |
| **`FormTemplateMasterDetail`** | Jurnal Umum & Jurnal Penyesuaian (`t_acc_journal_entry` + `t_acc_journal_line`), Rekonsiliasi Bank/EDC/MDR (`t_acc_reconciliation`) | Header + *inline editing* detail baris, `FormSubTabs`, `FormBalanceBadge` (Debit = Kredit), `FormActionBar` & `FormActionSidebar` (approval/posting/reversal) |
| **`FormTemplateMasterDetailListNoDetail`** | Log Jurnal, Pending Cut-Off, AP/AR Aging, dan 15 Laporan Akuntansi Enterprise | Grid monitoring/rekap satu tampilan, filter cepat periode/entitas/outlet, *drilldown* dokumen sumber, dan switcher `GridTypeDropdown` |

### B. Penggunaan Komponen Reusable Wajib (`web-pos/src/components/common/` & `layout/`)

* **Pemilihan Akun & Hierarki:** Wajib memakai **`AccountLookupModal`** (pencarian COA dengan filter grup & hierarki) dan **`TreeParentPicker`** (selektor *parent-child* COA bertingkat).
* **Input & Validasi Nominal:** Seluruh kolom debit, kredit, DPP, PPN, dan MDR wajib memakai **`MoneyInput`** (*thousand separator*, desimal, rata kanan) serta **`FormBalanceBadge`** (hijau = *Balance*, merah = selisih) pada header/footer jurnal & rekonsiliasi.
* **Grid & Laporan:** Wajib memakai **`DataGridTable`**, **`DataGridHeader`** (alignment teks kiri, nominal uang kanan), **`GridToolbar`** (Tambah, Edit, Hapus, Refresh, Filter Toggle, Export Excel, Print), serta **`ReportGridTab`** untuk tab laporan terintegrasi.
* **Cetak & Export PDF Resmi:** Seluruh cetakan Bukti Jurnal, Neraca Saldo, Laba Rugi, Neraca, Arus Kas, dan Laporan Aging wajib menggunakan **`PrintDocumentViewer`** (*height-budget pagination*, pilihan kertas A4 Portrait / A5 Landscape, Cetak & Export PDF) sesuai `PRINT_OUT_STANDARD.md`.
* **Bantuan & Tema:** Wajib mendukung **Light & Dark Mode** (`ThemeSelector` / `ThemeMenuDropdown`), menyertakan **`ModuleHelpModal`** / **`ModuleGuideTabPane`** untuk panduan SOP akuntansi, serta berjalan di dalam **`MainLayout`** (sidebar `t_menu`, multi-tab, dan breadcrumb).

### C. Konsistensi Ikon (`lucide-react`) & Isolasi Akses RBAC

* **Aksi Baris Tabel Backoffice:** Wajib terpusat melalui **`RowActionButtons.tsx`** dengan ikon baku `Eye`, `ToggleRight`/`Power`, `Copy`, `Pencil`, dan `Trash2` berukuran seragam **`h-4 w-4`** (dilarang mencampur `Edit`/`Edit2`/`Edit3`/`Trash` lepas).
* **Ikon Tombol Aksi:** Gunakan **`Save`** (`h-3.5 w-3.5`) untuk simpan/posting (`CheckCircle2` khusus banner/notifikasi sukses), **`Printer`** untuk cetak, dan **`RefreshCw`** untuk muat ulang data.
* **Isolasi Hak Akses (`role_id` Numerik):** Modul Akuntansi & Keuangan hanya dapat diakses oleh **Administrator (`role_id = 1`)** dan **Developer (`role_id = 99`)** (atau role Finance khusus melalui matriks `t_role_menu_access`), sedangkan **Kasir (`role_id = 2`) ditolak mutlak (`403 Forbidden`)**.

## 7. Roadmap Implementasi Bertahap

1. **Tahap 1 — Migrasi Skema & Seed Default COA:**

   * Terapkan migrasi `t_acc_*` di database DEV (`localhost:5434` / `db_syaamil_store_20240308_20260520`).

   * Siapkan *seed* Default COA Ritel & Pameran Indonesia + `t_acc_mapping` standar.

2. **Tahap 2 — Matriks Jurnal & Auto-Posting Engine (`backend-go`):**

   * Bangun `internal/service/accounting_posting_service.go` untuk menerjemahkan dokumen POS, Void, Goods Issue, DP Event, Shift/EOD, Konsinyasi, Settlement Supplier/EDC, dan Komisi PIC menjadi jurnal berpasangan + `t_acc_open_item`.

3. **Tahap 3 — Modul Backoffice Akuntansi (`web-pos`):**

   * Bangun halaman Master COA, Account Mapping, Periode & Period Lock, Jurnal Manual/Penyesuaian, Rekonsiliasi Bank/EDC/MDR, serta 15 Laporan Akuntansi Enterprise mengikuti **Bagian 6 (Standar Konsistensi UI/UX Frontend)** di atas.