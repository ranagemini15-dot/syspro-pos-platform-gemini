BEGIN;

-- =============================================================================
-- 000034_central_release_and_payment_channel_scoping.down.sql
-- Symmetric rollback for 000034_central_release_and_payment_channel_scoping.up.sql
-- =============================================================================

-- 1. Remove Warehouse menu registration
DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE web_route = '/backoffice/warehouses' OR LOWER(COALESCE(form_name, '')) = 'frmmasterwarehouse'
);

DELETE FROM public.t_menu
WHERE web_route = '/backoffice/warehouses' OR LOWER(COALESCE(form_name, '')) = 'frmmasterwarehouse';

-- 2. Drop new WMS metadata columns on t_inv_location
DROP INDEX IF EXISTS public.uq_inv_location_wh_code;
ALTER TABLE public.t_inv_location
    DROP COLUMN IF EXISTS updated_at,
    DROP COLUMN IF EXISTS created_at,
    DROP COLUMN IF EXISTS updated_by,
    DROP COLUMN IF EXISTS created_by,
    DROP COLUMN IF EXISTS is_default,
    DROP COLUMN IF EXISTS description,
    DROP COLUMN IF EXISTS bin,
    DROP COLUMN IF EXISTS rack,
    DROP COLUMN IF EXISTS aisle;

-- 3. Drop payment channel config & multi-target scope assignment tables
DROP TABLE IF EXISTS public.t_payment_channel_config;
DROP TABLE IF EXISTS public.t_org_scope_target;

-- 4. Drop added columns & constraints on transactional masters
DROP INDEX IF EXISTS public.idx_t_pay_methode_scope;
DROP INDEX IF EXISTS public.idx_t_bank_scope;

ALTER TABLE public.t_pay_methode
    DROP CONSTRAINT IF EXISTS fk_t_pay_methode_outlet,
    DROP CONSTRAINT IF EXISTS fk_t_pay_methode_branch,
    DROP CONSTRAINT IF EXISTS fk_t_pay_methode_entity,
    DROP CONSTRAINT IF EXISTS chk_t_pay_methode_release_scope,
    DROP COLUMN IF EXISTS target_outlet_types,
    DROP COLUMN IF EXISTS release_scope,
    DROP COLUMN IF EXISTS outlet_id,
    DROP COLUMN IF EXISTS branch_id,
    DROP COLUMN IF EXISTS entity_id;

ALTER TABLE public.t_bank
    DROP CONSTRAINT IF EXISTS fk_t_bank_outlet,
    DROP CONSTRAINT IF EXISTS fk_t_bank_branch,
    DROP CONSTRAINT IF EXISTS chk_t_bank_release_scope,
    DROP COLUMN IF EXISTS target_outlet_types,
    DROP COLUMN IF EXISTS release_scope,
    DROP COLUMN IF EXISTS outlet_id,
    DROP COLUMN IF EXISTS branch_id;

ALTER TABLE public.t_paket
    DROP CONSTRAINT IF EXISTS fk_t_paket_outlet,
    DROP CONSTRAINT IF EXISTS fk_t_paket_branch,
    DROP CONSTRAINT IF EXISTS chk_t_paket_release_scope,
    DROP COLUMN IF EXISTS target_outlet_types,
    DROP COLUMN IF EXISTS release_scope,
    DROP COLUMN IF EXISTS outlet_id,
    DROP COLUMN IF EXISTS branch_id;

ALTER TABLE public.t_price_list
    DROP CONSTRAINT IF EXISTS chk_t_price_list_release_scope,
    DROP COLUMN IF EXISTS target_outlet_types,
    DROP COLUMN IF EXISTS release_scope;

ALTER TABLE public.t_event
    DROP CONSTRAINT IF EXISTS chk_t_event_release_scope,
    DROP COLUMN IF EXISTS target_outlet_types,
    DROP COLUMN IF EXISTS release_scope;

ALTER TABLE public.t_promotion
    DROP CONSTRAINT IF EXISTS chk_t_promotion_release_scope,
    DROP COLUMN IF EXISTS target_outlet_types,
    DROP COLUMN IF EXISTS release_scope;

ALTER TABLE public.t_discount_rules
    DROP CONSTRAINT IF EXISTS chk_t_discount_rules_release_scope,
    DROP COLUMN IF EXISTS target_outlet_types,
    DROP COLUMN IF EXISTS release_scope;

COMMIT;
