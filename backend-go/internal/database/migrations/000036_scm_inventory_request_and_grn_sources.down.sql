BEGIN;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type = 'IR';

ALTER TABLE public.t_scm_goods_receipt_item
    DROP CONSTRAINT IF EXISTS fk_scm_grn_item_req_item,
    DROP COLUMN IF EXISTS request_item_id;

DROP INDEX IF EXISTS public.idx_scm_grn_source;
ALTER TABLE public.t_scm_goods_receipt
    DROP CONSTRAINT IF EXISTS fk_scm_grn_event,
    DROP CONSTRAINT IF EXISTS fk_scm_grn_source_entity,
    DROP CONSTRAINT IF EXISTS fk_scm_grn_request,
    DROP CONSTRAINT IF EXISTS chk_scm_grn_receipt_source,
    DROP COLUMN IF EXISTS event_id,
    DROP COLUMN IF EXISTS source_entity_id,
    DROP COLUMN IF EXISTS request_id,
    DROP COLUMN IF EXISTS receipt_source;

DROP TABLE IF EXISTS public.t_scm_inventory_request_item;
DROP TABLE IF EXISTS public.t_scm_inventory_request;

COMMIT;
