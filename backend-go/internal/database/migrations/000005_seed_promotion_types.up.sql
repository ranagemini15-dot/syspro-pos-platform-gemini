-- 000005_seed_promotion_types.up.sql
-- Idempotent seed of canonical promotion types in public.t_promotion_type (varchar(20))
-- supporting standalone Product promos, Member Benefits, Event promos, and Cross-Sell (Buy A -> Discount B).

INSERT INTO public.t_promotion_type (promotion_type_id, promotion_type_name)
SELECT v.id, v.name
FROM (VALUES
    (1, 'Promo Produk'),
    (2, 'Benefit Member'),
    (3, 'Promo Event'),
    (4, 'Cross-Sell / Bundle')
) AS v(id, name)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_promotion_type pt WHERE pt.promotion_type_id = v.id
);
