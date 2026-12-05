-- 000050_fix_payment_method_check_and_lookup_sync.down.sql
-- Non-destructive down migration (keeps existing t_payment rows & lookup codes intact).

BEGIN;

SELECT 1;

COMMIT;
