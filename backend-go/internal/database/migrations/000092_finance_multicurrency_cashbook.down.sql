-- 000092_finance_multicurrency_cashbook.down.sql
BEGIN;

DROP TABLE IF EXISTS public.t_fin_cash_voucher_line;
DROP TABLE IF EXISTS public.t_fin_cash_voucher;
DROP TABLE IF EXISTS public.t_acc_exchange_rate;

ALTER TABLE public.t_acc_open_item
    DROP COLUMN IF EXISTS foreign_settled_amount,
    DROP COLUMN IF EXISTS foreign_original_amount,
    DROP COLUMN IF EXISTS exchange_rate,
    DROP COLUMN IF EXISTS currency_code;

ALTER TABLE public.t_acc_journal_line
    DROP COLUMN IF EXISTS foreign_credit,
    DROP COLUMN IF EXISTS foreign_debit,
    DROP COLUMN IF EXISTS exchange_rate,
    DROP COLUMN IF EXISTS currency_code;

ALTER TABLE public.t_acc_journal_entry
    DROP COLUMN IF EXISTS exchange_rate,
    DROP COLUMN IF EXISTS currency_code;

DROP TABLE IF EXISTS public.t_acc_currency;

COMMIT;