BEGIN;

-- Expand chk_erp_doc_sequence_doc_type to support B2B Paperless SCM documents:
-- ASN (e-Surat Jalan), STL (Supplier Sales Closing / Settlement), RTV (Return to Vendor), SINV (Supplier e-Invoice)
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
            'ASN','STL','RTV','SINV'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES ('ASN','ASN'), ('STL','STL')) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

COMMIT;
