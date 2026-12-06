BEGIN;

-- 1. Enrich public.t_org_tenant (Holding / Group Head Office Profile)
ALTER TABLE public.t_org_tenant
    ADD COLUMN IF NOT EXISTS alamat           TEXT,
    ADD COLUMN IF NOT EXISTS kota             VARCHAR(100),
    ADD COLUMN IF NOT EXISTS provinsi         VARCHAR(100),
    ADD COLUMN IF NOT EXISTS kode_pos         VARCHAR(20),
    ADD COLUMN IF NOT EXISTS phone            VARCHAR(50),
    ADD COLUMN IF NOT EXISTS email            VARCHAR(120),
    ADD COLUMN IF NOT EXISTS website          VARCHAR(180),
    ADD COLUMN IF NOT EXISTS npwp             VARCHAR(50),
    ADD COLUMN IF NOT EXISTS default_timezone VARCHAR(50) NOT NULL DEFAULT 'Asia/Jakarta';

-- 2. Enrich public.t_org_entity (PT / Legal Entity Profile, Tax & Bank Info)
ALTER TABLE public.t_org_entity
    ADD COLUMN IF NOT EXISTS kota                VARCHAR(100),
    ADD COLUMN IF NOT EXISTS provinsi            VARCHAR(100),
    ADD COLUMN IF NOT EXISTS kode_pos            VARCHAR(20),
    ADD COLUMN IF NOT EXISTS email               VARCHAR(120),
    ADD COLUMN IF NOT EXISTS website             VARCHAR(180),
    ADD COLUMN IF NOT EXISTS nib                 VARCHAR(60),
    ADD COLUMN IF NOT EXISTS is_pkp              BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS pic_name            VARCHAR(100),
    ADD COLUMN IF NOT EXISTS bank_name           VARCHAR(80),
    ADD COLUMN IF NOT EXISTS bank_account_no     VARCHAR(60),
    ADD COLUMN IF NOT EXISTS bank_account_holder VARCHAR(120);

-- 3. Enrich public.t_org_branch (Branch / Regional Office — Primary Letterhead Address & Logo)
ALTER TABLE public.t_org_branch
    ADD COLUMN IF NOT EXISTS alamat        TEXT,
    ADD COLUMN IF NOT EXISTS kota          VARCHAR(100),
    ADD COLUMN IF NOT EXISTS provinsi      VARCHAR(100),
    ADD COLUMN IF NOT EXISTS kode_pos      VARCHAR(20),
    ADD COLUMN IF NOT EXISTS phone         VARCHAR(50),
    ADD COLUMN IF NOT EXISTS email         VARCHAR(120),
    ADD COLUMN IF NOT EXISTS logo_url      TEXT,
    ADD COLUMN IF NOT EXISTS manager_name  VARCHAR(100),
    ADD COLUMN IF NOT EXISTS manager_phone VARCHAR(50),
    ADD COLUMN IF NOT EXISTS timezone      VARCHAR(50) NOT NULL DEFAULT 'Asia/Jakarta';

-- 4. Enrich public.t_org_outlet (Store / Pameran / Exhibition Operational Profile)
ALTER TABLE public.t_org_outlet
    ADD COLUMN IF NOT EXISTS provinsi        VARCHAR(100),
    ADD COLUMN IF NOT EXISTS kode_pos        VARCHAR(20),
    ADD COLUMN IF NOT EXISTS email           VARCHAR(120),
    ADD COLUMN IF NOT EXISTS manager_name    VARCHAR(100),
    ADD COLUMN IF NOT EXISTS manager_phone   VARCHAR(50),
    ADD COLUMN IF NOT EXISTS operating_hours VARCHAR(120),
    ADD COLUMN IF NOT EXISTS maps_url        TEXT;

-- 5. Additive Evolution of public.t_org_address (works on both legacy DBs with existing t_org_address and fresh DBs)
CREATE TABLE IF NOT EXISTS public.t_org_address (
    address_id    BIGSERIAL PRIMARY KEY,
    address_name  VARCHAR(120),
    address_line1 TEXT NOT NULL,
    address_line2 TEXT,
    city          VARCHAR(100),
    province      VARCHAR(100),
    postal_code   VARCHAR(20),
    country_code  VARCHAR(10) DEFAULT 'ID',
    latitude      DOUBLE PRECISION,
    longitude     DOUBLE PRECISION,
    created_by    VARCHAR(50),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure address_id has a sequence default when upgrading legacy table
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 't_org_address'
          AND column_name = 'address_id' AND column_default IS NOT NULL
    ) THEN
        CREATE SEQUENCE IF NOT EXISTS public.t_org_address_address_id_seq;
        PERFORM setval('public.t_org_address_address_id_seq', COALESCE((SELECT MAX(address_id) FROM public.t_org_address), 0) + 1, false);
        ALTER TABLE public.t_org_address ALTER COLUMN address_id SET DEFAULT nextval('public.t_org_address_address_id_seq');
    END IF;
END $$;

ALTER TABLE public.t_org_address
    ADD COLUMN IF NOT EXISTS tenant_id     BIGINT REFERENCES public.t_org_tenant (tenant_id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS owner_level   VARCHAR(20),
    ADD COLUMN IF NOT EXISTS owner_id      BIGINT,
    ADD COLUMN IF NOT EXISTS address_type  VARCHAR(30) NOT NULL DEFAULT 'OPERATIONAL',
    ADD COLUMN IF NOT EXISTS label         VARCHAR(100) NOT NULL DEFAULT 'Alamat Utama',
    ADD COLUMN IF NOT EXISTS kelurahan     VARCHAR(100),
    ADD COLUMN IF NOT EXISTS kecamatan     VARCHAR(100),
    ADD COLUMN IF NOT EXISTS country       VARCHAR(60)  NOT NULL DEFAULT 'Indonesia',
    ADD COLUMN IF NOT EXISTS phone         VARCHAR(50),
    ADD COLUMN IF NOT EXISTS email         VARCHAR(120),
    ADD COLUMN IF NOT EXISTS pic_name      VARCHAR(100),
    ADD COLUMN IF NOT EXISTS maps_url      TEXT,
    ADD COLUMN IF NOT EXISTS is_primary    BOOLEAN      NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS updated_by    VARCHAR(50),
    ADD COLUMN IF NOT EXISTS updated_at    TIMESTAMPTZ;

-- Hydrate legacy rows from t_org_address_map if that bridge table exists
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 't_org_address_map'
    ) THEN
        UPDATE public.t_org_address a
        SET owner_level  = UPPER(BTRIM(m.object_type)),
            owner_id     = m.object_id,
            address_type = COALESCE(NULLIF(UPPER(BTRIM(m.address_type)), ''), a.address_type, 'OPERATIONAL'),
            is_primary   = COALESCE(m.is_primary, TRUE),
            label        = COALESCE(NULLIF(BTRIM(a.address_name), ''), a.label, 'Alamat Utama'),
            tenant_id    = COALESCE(a.tenant_id, (SELECT MIN(tenant_id) FROM public.t_org_tenant), 1)
        FROM public.t_org_address_map m
        WHERE m.address_id = a.address_id
          AND (a.owner_level IS NULL OR a.owner_id IS NULL);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_t_org_address_owner
    ON public.t_org_address (tenant_id, owner_level, owner_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_t_org_address_primary
    ON public.t_org_address (owner_level, owner_id)
    WHERE owner_level IS NOT NULL AND owner_id IS NOT NULL AND is_primary = TRUE AND is_active = TRUE;

-- 6. Idempotent Backfill: copy existing non-empty Entity & Outlet addresses into t_org_address
INSERT INTO public.t_org_address (
    tenant_id, owner_level, owner_id, address_type, label, address_name,
    address_line1, city, province, postal_code, phone, email, is_primary, is_active, created_by
)
SELECT
    e.tenant_id, 'ENTITY', e.entity_id, 'HEAD_OFFICE', 'Alamat Kantor Entitas', 'Alamat Kantor Entitas',
    BTRIM(e.alamat), NULLIF(BTRIM(COALESCE(e.kota, '')), ''), NULLIF(BTRIM(COALESCE(e.provinsi, '')), ''),
    NULLIF(BTRIM(COALESCE(e.kode_pos, '')), ''), NULLIF(BTRIM(COALESCE(e.phone, '')), ''),
    NULLIF(BTRIM(COALESCE(e.email, '')), ''), TRUE, TRUE, 'migration-000063'
FROM public.t_org_entity e
WHERE COALESCE(BTRIM(e.alamat), '') <> ''
  AND NOT EXISTS (
      SELECT 1 FROM public.t_org_address a
      WHERE a.owner_level = 'ENTITY' AND a.owner_id = e.entity_id AND a.is_primary = TRUE AND a.is_active = TRUE
  );

INSERT INTO public.t_org_address (
    tenant_id, owner_level, owner_id, address_type, label, address_name,
    address_line1, city, province, postal_code, phone, email, is_primary, is_active, created_by
)
SELECT
    COALESCE(o.tenant_id, b.tenant_id, 1), 'OUTLET', o.outlet_id, 'OPERATIONAL', 'Alamat Lokasi Outlet', 'Alamat Lokasi Outlet',
    BTRIM(o.alamat), NULLIF(BTRIM(COALESCE(o.kota, '')), ''), NULLIF(BTRIM(COALESCE(o.provinsi, '')), ''),
    NULLIF(BTRIM(COALESCE(o.kode_pos, '')), ''), NULLIF(BTRIM(COALESCE(o.phone, '')), ''),
    NULLIF(BTRIM(COALESCE(o.email, '')), ''), TRUE, TRUE, 'migration-000063'
FROM public.t_org_outlet o
LEFT JOIN public.t_org_branch b ON b.branch_id = o.branch_id
WHERE COALESCE(BTRIM(o.alamat), '') <> ''
  AND NOT EXISTS (
      SELECT 1 FROM public.t_org_address a
      WHERE a.owner_level = 'OUTLET' AND a.owner_id = o.outlet_id AND a.is_primary = TRUE AND a.is_active = TRUE
  );

COMMIT;
