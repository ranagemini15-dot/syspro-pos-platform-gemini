BEGIN;

-- ============================================================================
-- Migration 000026: Complete t_membership Rules, Multi-Tenant Support,
--                   Backfill Default Loyalty Rules & Register Menu
-- ============================================================================

-- 1. Extend public.t_membership additively with modern membership rule fields
ALTER TABLE public.t_membership
    ADD COLUMN IF NOT EXISTS tenant_id     BIGINT REFERENCES public.t_org_tenant(tenant_id),
    ADD COLUMN IF NOT EXISTS tier_code     VARCHAR(30),
    ADD COLUMN IF NOT EXISTS is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS auto_upgrade  BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS validity_days INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tier_order    INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS badge_color   VARCHAR(20) NOT NULL DEFAULT 'slate';

-- Backfill tenant_id from default tenant
UPDATE public.t_membership
SET tenant_id = (SELECT tenant_id FROM public.t_org_tenant ORDER BY tenant_id ASC LIMIT 1)
WHERE tenant_id IS NULL;

-- 2. Complete default rules on existing tiers (Basic, Silver, Gold, Platinum, Employee)
--    using safe COALESCE/NULLIF updates so any custom values already set are respected.
UPDATE public.t_membership
SET
    tier_code           = COALESCE(NULLIF(BTRIM(tier_code), ''), 'BASIC'),
    description         = COALESCE(NULLIF(BTRIM(description), ''), 'Level dasar untuk pelanggan terdaftar (1 poin tiap belanja Rp 10.000)'),
    min_points          = COALESCE(min_points, 0),
    min_spending        = 0,
    discount_percentage = COALESCE(discount_percentage, 0),
    cashback_percentage = CASE WHEN COALESCE(cashback_percentage, 0) = 0 THEN 1.00 ELSE cashback_percentage END,
    spend_per_point     = CASE WHEN COALESCE(spend_per_point, 0) = 0 THEN 10000.00 ELSE spend_per_point END,
    point_earned        = CASE WHEN COALESCE(point_earned, 0) = 0 THEN 1 ELSE point_earned END,
    point_value_rupiah  = CASE WHEN COALESCE(point_value_rupiah, 0) = 0 THEN 100.00 ELSE point_value_rupiah END,
    auto_upgrade        = TRUE,
    validity_days       = 0,
    tier_order          = 1,
    badge_color         = 'slate',
    is_active           = TRUE,
    updated_at          = NOW(),
    updated_by          = 'SYSTEM'
WHERE membership_id = 0;

UPDATE public.t_membership
SET
    tier_code           = COALESCE(NULLIF(BTRIM(tier_code), ''), 'SILVER'),
    description         = 'Level Silver — Diskon 2%, Cashback 2%, 1 poin/Rp 10.000 (min. belanja Rp 1.000.000 atau 200 poin)',
    min_points          = CASE WHEN COALESCE(min_points, 0) = 0 THEN 200 ELSE min_points END,
    min_spending        = CASE WHEN COALESCE(min_spending, 0) = 0 THEN 1000000.00 ELSE min_spending END,
    discount_percentage = CASE WHEN COALESCE(discount_percentage, 0) = 0 THEN 2.00 ELSE discount_percentage END,
    cashback_percentage = CASE WHEN COALESCE(cashback_percentage, 0) = 0 THEN 2.00 ELSE cashback_percentage END,
    spend_per_point     = CASE WHEN COALESCE(spend_per_point, 0) = 0 THEN 10000.00 ELSE spend_per_point END,
    point_earned        = CASE WHEN COALESCE(point_earned, 0) = 0 THEN 1 ELSE point_earned END,
    point_value_rupiah  = CASE WHEN COALESCE(point_value_rupiah, 0) = 0 THEN 100.00 ELSE point_value_rupiah END,
    auto_upgrade        = TRUE,
    validity_days       = 365,
    tier_order          = 2,
    badge_color         = 'sky',
    is_active           = TRUE,
    updated_at          = NOW(),
    updated_by          = 'SYSTEM'
WHERE membership_id = 1;

UPDATE public.t_membership
SET
    tier_code           = COALESCE(NULLIF(BTRIM(tier_code), ''), 'GOLD'),
    description         = 'Level Gold — Diskon 5%, Cashback 3%, 2 poin/Rp 10.000 (min. belanja Rp 2.500.000 atau 500 poin)',
    min_points          = CASE WHEN COALESCE(min_points, 0) = 0 THEN 500 ELSE min_points END,
    min_spending        = CASE WHEN COALESCE(min_spending, 0) <= 1500000 THEN 2500000.00 ELSE min_spending END,
    discount_percentage = CASE WHEN COALESCE(discount_percentage, 0) = 0 THEN 5.00 ELSE discount_percentage END,
    cashback_percentage = CASE WHEN COALESCE(cashback_percentage, 0) = 0 THEN 3.00 ELSE cashback_percentage END,
    spend_per_point     = CASE WHEN COALESCE(spend_per_point, 0) = 0 THEN 10000.00 ELSE spend_per_point END,
    point_earned        = CASE WHEN COALESCE(point_earned, 0) = 0 THEN 2 ELSE point_earned END,
    point_value_rupiah  = CASE WHEN COALESCE(point_value_rupiah, 0) = 0 THEN 100.00 ELSE point_value_rupiah END,
    auto_upgrade        = TRUE,
    validity_days       = 365,
    tier_order          = 3,
    badge_color         = 'amber',
    is_active           = TRUE,
    updated_at          = NOW(),
    updated_by          = 'SYSTEM'
WHERE membership_id = 2;

UPDATE public.t_membership
SET
    tier_code           = COALESCE(NULLIF(BTRIM(tier_code), ''), 'PLATINUM'),
    description         = 'Level Platinum — Diskon 7%, Cashback 5%, 3 poin/Rp 10.000 (min. belanja Rp 5.000.000 atau 1.000 poin)',
    min_points          = CASE WHEN COALESCE(min_points, 0) = 0 THEN 1000 ELSE min_points END,
    min_spending        = CASE WHEN COALESCE(min_spending, 0) <= 2000000 THEN 5000000.00 ELSE min_spending END,
    discount_percentage = CASE WHEN COALESCE(discount_percentage, 0) = 0 THEN 7.00 ELSE discount_percentage END,
    cashback_percentage = CASE WHEN COALESCE(cashback_percentage, 0) = 0 THEN 5.00 ELSE cashback_percentage END,
    spend_per_point     = CASE WHEN COALESCE(spend_per_point, 0) = 0 THEN 10000.00 ELSE spend_per_point END,
    point_earned        = CASE WHEN COALESCE(point_earned, 0) = 0 THEN 3 ELSE point_earned END,
    point_value_rupiah  = CASE WHEN COALESCE(point_value_rupiah, 0) = 0 THEN 100.00 ELSE point_value_rupiah END,
    auto_upgrade        = TRUE,
    validity_days       = 365,
    tier_order          = 4,
    badge_color         = 'violet',
    is_active           = TRUE,
    updated_at          = NOW(),
    updated_by          = 'SYSTEM'
WHERE membership_id = 3;

UPDATE public.t_membership
SET
    tier_code           = COALESCE(NULLIF(BTRIM(tier_code), ''), 'EMPLOYEE'),
    description         = 'Tier khusus Karyawan HRIS (diskon mengikuti aturan kuota 40%/30% & Deduksi)',
    min_points          = 0,
    min_spending        = 0,
    discount_percentage = 0,
    cashback_percentage = 0,
    spend_per_point     = 0,
    point_earned        = 0,
    point_value_rupiah  = 0,
    auto_upgrade        = FALSE,
    validity_days       = 0,
    tier_order          = 99,
    badge_color         = 'emerald',
    is_active           = TRUE,
    updated_at          = NOW(),
    updated_by          = 'SYSTEM'
WHERE membership_id = 5;

-- Ensure any other existing row gets a fallback tier_code
UPDATE public.t_membership
SET tier_code = UPPER(REGEXP_REPLACE(BTRIM(membership_name), '[^A-Za-z0-9]+', '_', 'g'))
WHERE tier_code IS NULL OR BTRIM(tier_code) = '';

CREATE INDEX IF NOT EXISTS idx_t_membership_tenant_active
    ON public.t_membership (tenant_id, is_active, tier_order);

-- 3. Register "Master Membership & Loyalty" under parent group "Master Data" (menu_id = 5)
DO $$
DECLARE
  v_parent_id INTEGER;
  v_menu_id   INTEGER;
BEGIN
  SELECT menu_id INTO v_parent_id
  FROM public.t_menu
  WHERE menu_id = 5
     OR (parent_id IS NULL AND LOWER(menu_name) LIKE '%master data%')
  ORDER BY CASE WHEN menu_id = 5 THEN 0 ELSE 1 END, menu_id
  LIMIT 1;

  SELECT menu_id INTO v_menu_id
  FROM public.t_menu
  WHERE web_route = '/backoffice/master/membership'
     OR LOWER(COALESCE(form_name, '')) = 'frmmastermembership'
  LIMIT 1;

  IF v_menu_id IS NULL THEN
    SELECT COALESCE(MAX(menu_id), 0) + 1 INTO v_menu_id FROM public.t_menu;
    INSERT INTO public.t_menu (
      menu_id, parent_id, menu_name, menu_caption, menu_icon,
      menu_url, form_name, web_route, is_web_enabled,
      menu_order, is_active, created_at, created_by
    )
    VALUES (
      v_menu_id, v_parent_id, 'Master Membership & Loyalty', 'Master Membership & Loyalty', 'award',
      'Retail.frmMasterMembership', 'frmMasterMembership', '/backoffice/master/membership', TRUE,
      6, TRUE, NOW(), 'SYSTEM'
    );
  ELSE
    UPDATE public.t_menu
    SET
      parent_id      = COALESCE(v_parent_id, parent_id),
      menu_name      = 'Master Membership & Loyalty',
      menu_caption   = 'Master Membership & Loyalty',
      menu_url       = 'Retail.frmMasterMembership',
      form_name      = 'frmMasterMembership',
      web_route      = '/backoffice/master/membership',
      is_web_enabled = TRUE,
      is_active      = TRUE,
      updated_at     = NOW(),
      updated_by     = 'SYSTEM'
    WHERE menu_id = v_menu_id;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 't_menu_menu_id_seq') THEN
    PERFORM setval('public.t_menu_menu_id_seq', COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1), TRUE);
  END IF;

  DELETE FROM public.t_role_menu_access
  WHERE menu_id = v_menu_id AND role_id IN (1, 99);

  INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
  SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE, NOW(), 'SYSTEM'
  FROM public.t_user_role r
  WHERE r.role_id IN (1, 99);
END $$;

COMMIT;
