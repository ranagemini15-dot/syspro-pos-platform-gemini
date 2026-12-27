-- 000106_erp_phase7a_core_dna_upgrade.down.sql
-- Rollback simetris untuk ERP Fase 7A: Core DNA Enterprise Upgrade

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcoredna'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-core-dna'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcoredna'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-core-dna';

DROP TABLE IF EXISTS public.t_fin_std_cost_item;
DROP TABLE IF EXISTS public.t_fin_std_cost_run;

DROP TABLE IF EXISTS public.t_wms_assembly_item;
DROP TABLE IF EXISTS public.t_wms_assembly;

ALTER TABLE public.t_inv_location
    DROP COLUMN IF EXISTS is_mrp_nettable,
    DROP COLUMN IF EXISTS is_qc_hold,
    DROP COLUMN IF EXISTS is_pickable;

ALTER TABLE public.t_inv_warehouse
    DROP COLUMN IF EXISTS is_mrp_nettable,
    DROP COLUMN IF EXISTS is_production_floor,
    DROP COLUMN IF EXISTS is_goods_in_transit,
    DROP COLUMN IF EXISTS is_consignment,
    DROP COLUMN IF EXISTS partner_code,
    DROP COLUMN IF EXISTS project_code;

DROP INDEX IF EXISTS public.idx_price_list_item_sku;
DROP INDEX IF EXISTS public.idx_price_list_tenant_active;

ALTER TABLE public.t_price_list_item
    DROP COLUMN IF EXISTS payment_type,
    DROP COLUMN IF EXISTS discount_pct,
    DROP COLUMN IF EXISTS next_discount_pct,
    DROP COLUMN IF EXISTS dp_pct,
    DROP COLUMN IF EXISTS installment_interval,
    DROP COLUMN IF EXISTS installment_amount,
    DROP COLUMN IF EXISTS commission_pct,
    DROP COLUMN IF EXISTS area_code,
    DROP COLUMN IF EXISTS customer_group,
    DROP COLUMN IF EXISTS uom_code,
    DROP COLUMN IF EXISTS is_active,
    DROP COLUMN IF EXISTS updated_at;

ALTER TABLE public.t_price_list
    DROP COLUMN IF EXISTS so_type,
    DROP COLUMN IF EXISTS sales_channel,
    DROP COLUMN IF EXISTS sales_program,
    DROP COLUMN IF EXISTS customer_group,
    DROP COLUMN IF EXISTS area_code,
    DROP COLUMN IF EXISTS is_project,
    DROP COLUMN IF EXISTS is_internal,
    DROP COLUMN IF EXISTS description,
    DROP COLUMN IF EXISTS created_by,
    DROP COLUMN IF EXISTS updated_by,
    DROP COLUMN IF EXISTS created_at,
    DROP COLUMN IF EXISTS updated_at;

DROP TABLE IF EXISTS public.t_acc_product_line_posting;
DROP TABLE IF EXISTS public.t_acc_posting_key_catalog;

ALTER TABLE public.t_acc_journal_line
    DROP COLUMN IF EXISTS sub_account_id,
    DROP COLUMN IF EXISTS sub_account_code;

DROP TABLE IF EXISTS public.t_acc_sub_account;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type IN ('ASM','SCT');

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_erp_doc_sequence_doc_type'
          AND conrelid = 'public.t_erp_doc_sequence'::regclass
    ) THEN
        ALTER TABLE public.t_erp_doc_sequence
            DROP CONSTRAINT chk_erp_doc_sequence_doc_type;
    END IF;

    ALTER TABLE public.t_erp_doc_sequence
        ADD CONSTRAINT chk_erp_doc_sequence_doc_type
        CHECK (doc_type IN (
            'POS_INV','POS_RET','PO','IR','GRN','TRF','OPN','IC_INV','CASHFLOW',
            'ASN','STL','RTV','SINV',
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR','LC','MOVE','BST'
        ));
END $$;

COMMIT;
