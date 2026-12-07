-- ============================================================================
-- Migration 000076: Alur Konfirmasi Pembayaran Reservasi Wisata Qur'an / Event
--                   (Sub-Ledger Keuangan + Pause Timer 24 Jam + Soft/Hard Stock Booking)
-- 1. Tambah kolom timer 24 jam (pause saat menunggu Finance) & status reservasi stok di t_event
-- 2. Tambah relasi SKU / Paket Bundling pada t_event_package + t_event_package_item
-- 3. Buat sub-ledger pembayaran reservasi: public.t_event_payment_confirmation
-- 4. Buat ledger alokasi stok reservasi: public.t_event_stock_reservation
-- 5. Daftarkan menu Back Office "Verifikasi Pembayaran Reservasi" untuk Finance (6), Admin (1), SPV Acara (7)
-- 100% additive, idempotent, multi-tenant.
-- ============================================================================
BEGIN;

-- 1. Extend public.t_event untuk timer 24 jam + pause saat verifikasi Finance + status alokasi stok
ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS payment_deadline_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS payment_timer_paused BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS payment_timer_remaining_sec INTEGER,
    ADD COLUMN IF NOT EXISTS last_confirmed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS stock_reservation_status VARCHAR(24) NOT NULL DEFAULT 'NONE';

CREATE INDEX IF NOT EXISTS idx_t_event_payment_deadline
    ON public.t_event (approval_status, payment_timer_paused, payment_deadline_at)
    WHERE approval_status = 'WAITING_PAYMENT' AND payment_deadline_at IS NOT NULL;

-- 2. Extend public.t_event_package untuk jembatan ke Master Paket Bundling (t_paket) & cabang/gudang sumber stok
ALTER TABLE public.t_event_package
    ADD COLUMN IF NOT EXISTS kode_paket VARCHAR(50),
    ADD COLUMN IF NOT EXISTS default_kode_cabang VARCHAR(50),
    ADD COLUMN IF NOT EXISTS default_warehouse_id BIGINT;

-- Tabel komposisi SKU langsung per pax untuk paket Wisata Qur'an / Event (alternatif / pelengkap t_paket)
CREATE TABLE IF NOT EXISTS public.t_event_package_item (
    item_id        BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT NOT NULL DEFAULT 1,
    package_id     BIGINT NOT NULL REFERENCES public.t_event_package(package_id) ON DELETE CASCADE,
    kode_produk    VARCHAR(60) NOT NULL REFERENCES public.t_produk(kode_produk) ON UPDATE CASCADE ON DELETE RESTRICT,
    qty_per_pax    NUMERIC(12, 4) NOT NULL DEFAULT 1 CHECK (qty_per_pax > 0),
    created_by     VARCHAR(60),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (package_id, kode_produk)
);

CREATE INDEX IF NOT EXISTS idx_t_event_package_item_pkg
    ON public.t_event_package_item (package_id);

-- 3. Sub-Ledger Konfirmasi Pembayaran Reservasi (DP / Bayar Penuh / Pelunasan)
CREATE TABLE IF NOT EXISTS public.t_event_payment_confirmation (
    confirmation_id     BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT DEFAULT 1,
    event_id            BIGINT NOT NULL REFERENCES public.t_event(event_id) ON DELETE CASCADE,
    booking_code        VARCHAR(60) NOT NULL,
    payment_type        VARCHAR(20) NOT NULL DEFAULT 'FULL', -- FULL | DP | SETTLEMENT
    payment_channel     VARCHAR(30) NOT NULL DEFAULT 'BANK_TRANSFER', -- BANK_TRANSFER | QRIS | VA | CASH_OFFICE
    amount              NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
    destination_bank_id BIGINT,
    destination_bank    VARCHAR(120),
    destination_account VARCHAR(80),
    sender_bank         VARCHAR(80),
    sender_name         VARCHAR(120) NOT NULL,
    transfer_date       DATE NOT NULL DEFAULT CURRENT_DATE,
    reference_no        VARCHAR(100),
    proof_file_url      TEXT,
    payer_notes         TEXT,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING_FINANCE', -- PENDING_FINANCE | VERIFIED | REJECTED
    verified_by         VARCHAR(80),
    verified_at         TIMESTAMPTZ,
    bank_mutation_ref   VARCHAR(100),
    finance_notes       TEXT,
    rejection_reason    TEXT,
    submitted_ip        VARCHAR(64),
    submitted_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_t_event_pay_conf_event
    ON public.t_event_payment_confirmation (event_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_t_event_pay_conf_tenant_status
    ON public.t_event_payment_confirmation (tenant_id, verification_status, submitted_at DESC);

-- 4. Ledger Alokasi Stok Paket Reservasi (Soft-Book 24 jam -> Hard-Book Finance -> Fulfilled Check-In / Released Batal)
CREATE TABLE IF NOT EXISTS public.t_event_stock_reservation (
    reservation_id  BIGSERIAL PRIMARY KEY,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    entity_id       BIGINT DEFAULT 1,
    branch_id       BIGINT DEFAULT 1,
    outlet_id       BIGINT DEFAULT 1,
    warehouse_id    BIGINT NOT NULL DEFAULT 1,
    kode_cabang     VARCHAR(50) NOT NULL DEFAULT 'PMR-007',
    event_id        BIGINT NOT NULL REFERENCES public.t_event(event_id) ON DELETE CASCADE,
    booking_code    VARCHAR(60),
    kode_produk     VARCHAR(60) NOT NULL REFERENCES public.t_produk(kode_produk) ON UPDATE CASCADE ON DELETE RESTRICT,
    qty_reserved    INTEGER NOT NULL CHECK (qty_reserved > 0),
    status          VARCHAR(20) NOT NULL DEFAULT 'SOFT_HOLD', -- SOFT_HOLD | HARD_BOOKED | FULFILLED | RELEASED
    reserved_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    confirmed_at    TIMESTAMPTZ,
    fulfilled_at    TIMESTAMPTZ,
    released_at     TIMESTAMPTZ,
    notes           TEXT,
    updated_by      VARCHAR(60),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_t_event_stock_res_event_status
    ON public.t_event_stock_reservation (event_id, status);

CREATE INDEX IF NOT EXISTS idx_t_event_stock_res_produk_status
    ON public.t_event_stock_reservation (kode_produk, status);

-- 5. Registrasi Menu Back Office: "Verifikasi Pembayaran Reservasi" (Grup 35: Promosi & Event)
INSERT INTO public.t_menu (
    parent_id, menu_name, menu_caption, form_name, menu_url, web_route,
    is_web_enabled, menu_order, is_active, menu_icon, created_by, created_at
)
SELECT 35, 'Verifikasi Pembayaran Reservasi', 'Verifikasi Pembayaran Reservasi',
       'frmEventPaymentVerification', 'Retail.frmEventPaymentVerification',
       '/backoffice/event-calendar?tab=payments',
       TRUE, 12, TRUE, 'wallet_icon', 'migration-000076', NOW()
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_menu m
    WHERE LOWER(BTRIM(COALESCE(m.form_name, ''))) = 'frmeventpaymentverification'
       OR BTRIM(COALESCE(m.web_route, '')) = '/backoffice/event-calendar?tab=payments'
);

-- Pastikan Role 6 (Finance) memiliki akses grup parent 35 (Promosi & Event) agar menu verifikasi tampil di sidebar
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at)
SELECT r.role_id, 35, TRUE, FALSE, FALSE, FALSE, 'migration-000076', NOW()
FROM public.t_user_role r
WHERE r.role_id IN (1, 5, 6, 7, 99)
  AND r.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM public.t_menu WHERE menu_id = 35 AND is_active = TRUE)
ON CONFLICT (role_id, menu_id) DO NOTHING;

-- Berikan hak akses Verifikasi Pembayaran Reservasi:
-- Admin (1), Finance (6), Developer (99): penuh (view + edit/verifikasi)
-- Manajer Toko (5), SPV Acara (7): monitor (view)
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at)
SELECT
    r.role_id,
    m.menu_id,
    TRUE,
    CASE WHEN r.role_id IN (1, 6, 99) THEN TRUE ELSE FALSE END,
    CASE WHEN r.role_id IN (1, 6, 99) THEN TRUE ELSE FALSE END,
    FALSE,
    'migration-000076',
    NOW()
FROM public.t_user_role r
JOIN public.t_menu m ON LOWER(BTRIM(COALESCE(m.form_name, ''))) = 'frmeventpaymentverification'
WHERE r.role_id IN (1, 5, 6, 7, 99)
  AND r.deleted_at IS NULL
ON CONFLICT (role_id, menu_id) DO UPDATE SET
    can_view = TRUE,
    can_add  = EXCLUDED.can_add,
    can_edit = EXCLUDED.can_edit;

COMMIT;
