-- 000049_seed_payment_method_lookup.up.sql
-- Melengkapi kode metode pembayaran pada public.t_lookup(lookup_code) agar lolos constraint fk_payment_method

BEGIN;

INSERT INTO "public"."t_lookup" ("category", "lookup_code", "lookup_value", "is_active", "created_at", "created_by", "updated_at", "updated_by")
SELECT t."category", 'cash', 'Cash', t."is_active", NOW(), t."created_by", NOW(), t."updated_by"
FROM "public"."t_lookup" t
WHERE t."lookup_code" = 'cash'
  AND NOT EXISTS (SELECT 1 FROM "public"."t_lookup" x WHERE x."lookup_code" = 'cash')
LIMIT 1;

INSERT INTO "public"."t_lookup" ("category", "lookup_code", "lookup_value", "is_active", "created_at", "created_by", "updated_at", "updated_by")
SELECT t."category", 'credit_card', 'Credit Card', t."is_active", NOW(), t."created_by", NOW(), t."updated_by"
FROM "public"."t_lookup" t
WHERE t."lookup_code" = 'cash'
  AND NOT EXISTS (SELECT 1 FROM "public"."t_lookup" x WHERE x."lookup_code" = 'credit_card')
LIMIT 1;

INSERT INTO "public"."t_lookup" ("category", "lookup_code", "lookup_value", "is_active", "created_at", "created_by", "updated_at", "updated_by")
SELECT t."category", 'debit_card', 'Debit Card', t."is_active", NOW(), t."created_by", NOW(), t."updated_by"
FROM "public"."t_lookup" t
WHERE t."lookup_code" = 'cash'
  AND NOT EXISTS (SELECT 1 FROM "public"."t_lookup" x WHERE x."lookup_code" = 'debit_card')
LIMIT 1;

INSERT INTO "public"."t_lookup" ("category", "lookup_code", "lookup_value", "is_active", "created_at", "created_by", "updated_at", "updated_by")
SELECT t."category", 'transfer', 'Bank Transfer', t."is_active", NOW(), t."created_by", NOW(), t."updated_by"
FROM "public"."t_lookup" t
WHERE t."lookup_code" = 'cash'
  AND NOT EXISTS (SELECT 1 FROM "public"."t_lookup" x WHERE x."lookup_code" = 'transfer')
LIMIT 1;

INSERT INTO "public"."t_lookup" ("category", "lookup_code", "lookup_value", "is_active", "created_at", "created_by", "updated_at", "updated_by")
SELECT t."category", 'ewallet', 'E-Wallet', t."is_active", NOW(), t."created_by", NOW(), t."updated_by"
FROM "public"."t_lookup" t
WHERE t."lookup_code" = 'cash'
  AND NOT EXISTS (SELECT 1 FROM "public"."t_lookup" x WHERE x."lookup_code" = 'ewallet')
LIMIT 1;

INSERT INTO "public"."t_lookup" ("category", "lookup_code", "lookup_value", "is_active", "created_at", "created_by", "updated_at", "updated_by")
SELECT t."category", 'qris', 'QRIS', t."is_active", NOW(), t."created_by", NOW(), t."updated_by"
FROM "public"."t_lookup" t
WHERE t."lookup_code" = 'cash'
  AND NOT EXISTS (SELECT 1 FROM "public"."t_lookup" x WHERE x."lookup_code" = 'qris')
LIMIT 1;

INSERT INTO "public"."t_lookup" ("category", "lookup_code", "lookup_value", "is_active", "created_at", "created_by", "updated_at", "updated_by")
SELECT t."category", 'deduksi', 'Deduksi Gaji', t."is_active", NOW(), t."created_by", NOW(), t."updated_by"
FROM "public"."t_lookup" t
WHERE t."lookup_code" = 'cash'
  AND NOT EXISTS (SELECT 1 FROM "public"."t_lookup" x WHERE x."lookup_code" = 'deduksi')
LIMIT 1;

COMMIT;
