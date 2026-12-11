BEGIN;

DROP INDEX IF EXISTS public.idx_t_lookup_cat_active_sort;

DELETE FROM public.t_lookup
WHERE created_by = 'migration-lookup-ext';

DELETE FROM public.t_app_config
WHERE config_key IN ('event.dp_cutoff_days', 'scm.packing_list_lead_days', 'acc.allow_backdate_days');

ALTER TABLE public.t_lookup
    DROP COLUMN IF EXISTS tenant_id,
    DROP COLUMN IF EXISTS entity_id,
    DROP COLUMN IF EXISTS extra_value,
    DROP COLUMN IF EXISTS meta_json,
    DROP COLUMN IF EXISTS sort_order,
    DROP COLUMN IF EXISTS is_system;

COMMIT;