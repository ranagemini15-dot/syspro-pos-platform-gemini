-- 000096_finance_fixed_assets_fx_revaluation.down.sql
BEGIN;

DROP TABLE IF EXISTS public.t_fin_fx_revaluation_line;
DROP TABLE IF EXISTS public.t_fin_fx_revaluation;
DROP TABLE IF EXISTS public.t_acc_depreciation_schedule;
DROP TABLE IF EXISTS public.t_acc_fixed_asset;

COMMIT;