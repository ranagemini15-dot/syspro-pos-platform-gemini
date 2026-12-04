BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
  SELECT menu_id FROM public.t_menu
  WHERE web_route = '/backoffice/master/membership'
     OR LOWER(COALESCE(form_name, '')) = 'frmmastermembership'
);

DELETE FROM public.t_menu
WHERE web_route = '/backoffice/master/membership'
   OR LOWER(COALESCE(form_name, '')) = 'frmmastermembership';

DROP INDEX IF EXISTS public.idx_t_membership_tenant_active;

ALTER TABLE public.t_membership
    DROP COLUMN IF EXISTS badge_color,
    DROP COLUMN IF EXISTS tier_order,
    DROP COLUMN IF EXISTS validity_days,
    DROP COLUMN IF EXISTS auto_upgrade,
    DROP COLUMN IF EXISTS is_active,
    DROP COLUMN IF EXISTS tier_code,
    DROP COLUMN IF EXISTS tenant_id;

COMMIT;
