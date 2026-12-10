BEGIN;

ALTER TABLE public.t_customer
    ADD COLUMN IF NOT EXISTS acquisition_source VARCHAR(30);

UPDATE public.t_customer
SET acquisition_source = CASE
    WHEN NULLIF(BTRIM(COALESCE(sync_source, '')), '') IS NOT NULL THEN 'HRIS_SYNC'
    WHEN UPPER(BTRIM(COALESCE(remark, ''))) = 'LP_WISATA_QURAN'
      OR UPPER(BTRIM(COALESCE(created_by, ''))) = 'WISATA_LP'
      OR UPPER(BTRIM(COALESCE(kode_customer, ''))) LIKE 'WQ-%' THEN 'LP_WISATA_QURAN'
    WHEN UPPER(BTRIM(COALESCE(remark, ''))) = 'LP_RATING_ERECEIPT'
      OR UPPER(BTRIM(COALESCE(created_by, ''))) = 'ERECEIPT_LP'
      OR UPPER(BTRIM(COALESCE(kode_customer, ''))) LIKE 'MBR-%' THEN 'LP_RATING_ERECEIPT'
    ELSE acquisition_source
END
WHERE COALESCE(BTRIM(acquisition_source), '') = '';

CREATE INDEX IF NOT EXISTS idx_t_customer_acquisition_source
    ON public.t_customer (acquisition_source)
    WHERE acquisition_source IS NOT NULL;

COMMIT;
