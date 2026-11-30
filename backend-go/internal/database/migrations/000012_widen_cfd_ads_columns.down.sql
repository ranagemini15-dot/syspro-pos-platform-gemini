-- Revert CFD column widths (truncating safely only if needed)
ALTER TABLE public.t_cfd_ads
    ALTER COLUMN slot_name TYPE VARCHAR(50) USING LEFT(slot_name, 50),
    ALTER COLUMN file_name TYPE VARCHAR(50) USING LEFT(file_name, 50),
    ALTER COLUMN target_id TYPE VARCHAR(50) USING LEFT(target_id, 50);

ALTER TABLE public.t_cfd_ticker
    ALTER COLUMN target_id TYPE VARCHAR(50) USING LEFT(target_id, 50);

ALTER TABLE public.t_broadcast_msg
    ALTER COLUMN target_id TYPE VARCHAR(50) USING LEFT(target_id, 50);
