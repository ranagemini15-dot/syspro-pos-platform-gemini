BEGIN;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type IN ('ASN','STL','RTV','SINV');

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
        CHECK (doc_type IN ('POS_INV','POS_RET','PO','IR','GRN','TRF','OPN','IC_INV','CASHFLOW'));
END $$;

COMMIT;
