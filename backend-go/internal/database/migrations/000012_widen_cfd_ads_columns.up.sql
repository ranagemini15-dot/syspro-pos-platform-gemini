-- Widen CFD signage text columns so long promo titles and uploaded media filenames never hit SQLSTATE 22001 (varchar(50))
ALTER TABLE public.t_cfd_ads
    ALTER COLUMN slot_name TYPE VARCHAR(255),
    ALTER COLUMN file_name TYPE VARCHAR(255),
    ALTER COLUMN target_id TYPE VARCHAR(100);

ALTER TABLE public.t_cfd_ticker
    ALTER COLUMN target_id TYPE VARCHAR(100);

ALTER TABLE public.t_broadcast_msg
    ALTER COLUMN target_id TYPE VARCHAR(100);
