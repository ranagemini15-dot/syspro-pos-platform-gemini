BEGIN;

-- ============================================================================
-- Migration 000024: Dual-Track Users (EMPLOYEE / OUTSOURCE / SYSTEM)
--                   & Standardized Commercial PIC Profiles (t_sales)
-- ============================================================================

-- 1. Extend public.t_user with Dual-Track classification & outsource guardrails
ALTER TABLE public.t_user
    ADD COLUMN IF NOT EXISTS user_type      VARCHAR(20) NOT NULL DEFAULT 'EMPLOYEE',
    ADD COLUMN IF NOT EXISTS employee_nik   VARCHAR(45),
    ADD COLUMN IF NOT EXISTS valid_until    TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS supervisor_nik VARCHAR(45),
    ADD COLUMN IF NOT EXISTS external_note  VARCHAR(255);

-- Backfill existing Developer accounts (role_id = 99) as SYSTEM
UPDATE public.t_user
SET user_type = 'SYSTEM'
WHERE COALESCE(role_id, 0) = 99
  AND user_type = 'EMPLOYEE';

-- Safe check constraint for user_type
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_t_user_user_type'
          AND conrelid = 'public.t_user'::regclass
    ) THEN
        ALTER TABLE public.t_user
            ADD CONSTRAINT chk_t_user_user_type
            CHECK (user_type IN ('EMPLOYEE', 'OUTSOURCE', 'SYSTEM'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_t_user_user_type ON public.t_user (user_type);
CREATE INDEX IF NOT EXISTS idx_t_user_employee_nik ON public.t_user (LOWER(BTRIM(employee_nik)))
    WHERE employee_nik IS NOT NULL AND BTRIM(employee_nik) <> '';
CREATE INDEX IF NOT EXISTS idx_t_user_valid_until ON public.t_user (valid_until)
    WHERE valid_until IS NOT NULL;

-- 2. Extend public.t_sales with multi-tenant isolation & external PIC / tour leader metadata
ALTER TABLE public.t_sales
    ADD COLUMN IF NOT EXISTS tenant_id         BIGINT REFERENCES public.t_org_tenant(tenant_id),
    ADD COLUMN IF NOT EXISTS organization_name VARCHAR(120),
    ADD COLUMN IF NOT EXISTS phone             VARCHAR(30),
    ADD COLUMN IF NOT EXISTS notes             VARCHAR(255);

-- Backfill tenant_id on t_sales from linked t_customer or default tenant
UPDATE public.t_sales s
SET tenant_id = COALESCE(
    (SELECT c.tenant_id FROM public.t_customer c WHERE c.customer_id = s.customer_id LIMIT 1),
    (SELECT tenant_id FROM public.t_org_tenant ORDER BY tenant_id ASC LIMIT 1)
)
WHERE s.tenant_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_t_sales_tenant_id ON public.t_sales (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_sales_pic_type ON public.t_sales (pic_type, is_active);

COMMIT;
