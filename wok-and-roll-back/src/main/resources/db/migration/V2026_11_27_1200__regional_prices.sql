-- Regional prices: every country prints its prices the way its cafés do. The price levels of
-- V2026_11_27_1000 stay (one factor per country); this migration only rounds every dish, set and
-- modifier price and every delivery fee to the steps a menu of that country uses:
--
--   UZB  to 1,000 sum                         48,000.00 stays 48,000.00
--   KAZ  to 100 tenge, ending in 90            2,600.00 -> 2,590.00
--   UKR  to 10 hryvnias, ending in 9             210.00 -> 209.00
--   CHN  to 1 yuan                                54.00 stays 54.00
--   GEO  to 0.50 lari                             18.00 stays 18.00
--   GBR  to 0.50 pounds, a whole pound as .95     10.10 -> 9.95
--   USA  to 1 dollar, ending in .99               13.30 -> 12.99
--
-- (Firecracker udon.) The discount thresholds and the VAT rates do not change. An amount above 0
-- never becomes 0 (the smallest step of the country stays). A set is rounded like a dish and
-- stays cheaper than its dishes; the checks at the end make sure of it.
--
-- Orders are recalculated from their new line prices with the formula of
-- wok-and-roll-back/docs/pricing.md, as in V2026_11_27_1000, so every order adds up again.
--
-- Only when the Flyway placeholder realprices is true (env REAL_PRICES, default true). With false
-- (the backend tests, the QA CI) this migration changes nothing; the checks still run.

CREATE TEMP TABLE wr_price_country (
    country_id BIGINT  PRIMARY KEY,
    code       TEXT    NOT NULL
) ON COMMIT DROP;

INSERT INTO wr_price_country (country_id, code)
SELECT c.id, c.code
FROM country c
WHERE c.code IN ('UZB', 'KAZ', 'UKR', 'CHN', 'GEO', 'GBR', 'USA')
  AND '${realprices}' = 'true';

-- An amount as a menu of its country prints it.
CREATE FUNCTION pg_temp.wr_cafe(amount NUMERIC, code TEXT) RETURNS NUMERIC AS $f$
    SELECT (CASE
        WHEN amount = 0 THEN 0
        WHEN code = 'UZB' THEN GREATEST(round(amount, -3), 1000)
        WHEN code = 'KAZ' THEN GREATEST(round(amount, -2), 100) - 10
        WHEN code = 'UKR' THEN GREATEST(round(amount, -1), 10) - 1
        WHEN code = 'CHN' THEN GREATEST(round(amount), 1)
        WHEN code = 'GEO' THEN GREATEST(round(amount * 2) / 2, 0.50)
        WHEN code = 'GBR' THEN
            CASE WHEN GREATEST(round(amount * 2) / 2, 0.50) = trunc(GREATEST(round(amount * 2) / 2, 0.50))
                      AND GREATEST(round(amount * 2) / 2, 0.50) >= 1
                 THEN GREATEST(round(amount * 2) / 2, 0.50) - 0.05
                 ELSE GREATEST(round(amount * 2) / 2, 0.50) END
        WHEN code = 'USA' THEN GREATEST(round(amount), 1) - 0.01
        ELSE amount
    END)::NUMERIC(12, 2)
$f$ LANGUAGE sql IMMUTABLE;

-- 1. Dish and set prices (before VAT). The version moves on, as after an admin change.
UPDATE regional_price rp
SET price = pg_temp.wr_cafe(rp.price, f.code),
    version = rp.version + 1
FROM wr_price_country f
WHERE f.country_id = rp.country_id;

-- 2. Modifier prices.
UPDATE modifier_price mp
SET price_delta = pg_temp.wr_cafe(mp.price_delta, f.code)
FROM wr_price_country f
WHERE f.country_id = mp.country_id;

-- 3. Delivery zone fees.
UPDATE delivery_zone z
SET fee = pg_temp.wr_cafe(z.fee, f.code)
FROM wr_price_country f
WHERE f.country_id = z.country_id;

-- 4. The discount thresholds stay: they are round amounts already.

-- 5. Order lines: unit price = base price + modifier prices, each in the new level, as a new
-- order would get it. Uses the old modifier prices of the line, so it runs before step 6.
UPDATE order_item i
SET unit_price = n.unit_price,
    line_total = n.unit_price * i.quantity
FROM (
    SELECT i.id,
           pg_temp.wr_cafe(i.unit_price - COALESCE(d.old_deltas, 0), f.code)
               + COALESCE(d.new_deltas, 0) AS unit_price
    FROM order_item i
    JOIN customer_order o ON o.id = i.order_id
    JOIN wr_price_country f ON f.country_id = o.country_id
    LEFT JOIN (
        SELECT m.order_item_id,
               SUM(m.price_delta) AS old_deltas,
               SUM(pg_temp.wr_cafe(m.price_delta, f2.code)) AS new_deltas
        FROM order_item_modifier m
        JOIN order_item i2 ON i2.id = m.order_item_id
        JOIN customer_order o2 ON o2.id = i2.order_id
        JOIN wr_price_country f2 ON f2.country_id = o2.country_id
        GROUP BY m.order_item_id
    ) d ON d.order_item_id = i.id
) n
WHERE n.id = i.id;

-- 6. The modifier prices copied into the order lines.
UPDATE order_item_modifier m
SET price_delta = pg_temp.wr_cafe(m.price_delta, f.code)
FROM order_item i
JOIN customer_order o ON o.id = i.order_id
JOIN wr_price_country f ON f.country_id = o.country_id
WHERE i.id = m.order_item_id;

-- 7. Order totals, step by step as in pricing.md:
--    subtotal = sum of the line totals
--    vat_amount = ROUND(subtotal x vat_rate / 100, 2), amount_incl_vat = subtotal + vat_amount
--    discount_rate = rate of the biggest new threshold not more than amount_incl_vat (0 below)
--    discount_amount = ROUND(amount_incl_vat x discount_rate / 100, 2)
--    delivery_fee = the fee of the order in the new level (0 for pickup)
--    total = amount_incl_vat - discount_amount + delivery_fee
-- ROUND on NUMERIC rounds half away from zero, which is HALF_UP for these positive amounts.
UPDATE customer_order o
SET subtotal = x.subtotal,
    vat_amount = x.vat_amount,
    amount_incl_vat = x.amount_incl_vat,
    discount_rate = x.discount_rate,
    discount_amount = x.discount_amount,
    delivery_fee = x.delivery_fee,
    total = x.amount_incl_vat - x.discount_amount + x.delivery_fee
FROM (
    SELECT o.id,
           s.subtotal,
           v.vat_amount,
           s.subtotal + v.vat_amount AS amount_incl_vat,
           r.discount_rate,
           round((s.subtotal + v.vat_amount) * r.discount_rate / 100, 2) AS discount_amount,
           pg_temp.wr_cafe(o.delivery_fee, f.code) AS delivery_fee
    FROM customer_order o
    JOIN wr_price_country f ON f.country_id = o.country_id
    CROSS JOIN LATERAL (
        SELECT SUM(i.line_total) AS subtotal FROM order_item i WHERE i.order_id = o.id
    ) s
    CROSS JOIN LATERAL (
        SELECT round(s.subtotal * o.vat_rate / 100, 2) AS vat_amount
    ) v
    CROSS JOIN LATERAL (
        SELECT COALESCE((
            SELECT t.discount_rate
            FROM discount_threshold t
            WHERE t.country_id = o.country_id AND t.min_amount <= s.subtotal + v.vat_amount
            ORDER BY t.min_amount DESC
            LIMIT 1), 0.00) AS discount_rate
    ) r
) x
WHERE x.id = o.id;

-- 8. Checks. The migration stops (and changes nothing) if one of them fails.
DO $$
DECLARE
    bad BIGINT;
BEGIN
    -- every country has its rule, or none (realprices false)
    IF EXISTS (SELECT 1 FROM wr_price_country)
       AND EXISTS (SELECT 1 FROM country c
                   WHERE NOT EXISTS (SELECT 1 FROM wr_price_country f WHERE f.country_id = c.id)) THEN
        RAISE EXCEPTION 'regional prices: a country has no rule';
    END IF;

    -- every recalculated order adds up with the formula
    SELECT count(*) INTO bad
    FROM customer_order o
    JOIN wr_price_country f ON f.country_id = o.country_id
    WHERE o.subtotal IS DISTINCT FROM (SELECT SUM(i.line_total) FROM order_item i WHERE i.order_id = o.id)
       OR o.vat_amount <> round(o.subtotal * o.vat_rate / 100, 2)
       OR o.amount_incl_vat <> o.subtotal + o.vat_amount
       OR o.discount_amount <> round(o.amount_incl_vat * o.discount_rate / 100, 2)
       OR o.total <> o.amount_incl_vat - o.discount_amount + o.delivery_fee
       OR (o.scenario = 'PICKUP' AND o.delivery_fee <> 0);
    IF bad > 0 THEN
        RAISE EXCEPTION 'regional prices: % orders do not add up', bad;
    END IF;

    SELECT count(*) INTO bad
    FROM order_item i
    JOIN customer_order o ON o.id = i.order_id
    JOIN wr_price_country f ON f.country_id = o.country_id
    WHERE i.line_total <> i.unit_price * i.quantity
       OR i.unit_price < COALESCE((SELECT SUM(m.price_delta) FROM order_item_modifier m
                                   WHERE m.order_item_id = i.id), 0);
    IF bad > 0 THEN
        RAISE EXCEPTION 'regional prices: % order lines do not add up', bad;
    END IF;

    -- a set still costs less than its dishes one by one, in every country (contract v1.3)
    SELECT count(*) INTO bad
    FROM (
        SELECT s.set_id, sp.country_id, sp.price AS set_price,
               SUM(dp.price * s.quantity) AS dishes, count(dp.id) AS priced, count(*) AS items
        FROM product_set_item s
        JOIN regional_price sp ON sp.product_id = s.set_id
        JOIN wr_price_country f ON f.country_id = sp.country_id
        LEFT JOIN regional_price dp ON dp.product_id = s.product_id AND dp.country_id = sp.country_id
        GROUP BY s.set_id, sp.country_id, sp.price
    ) x
    WHERE x.priced = x.items AND x.set_price >= x.dishes;
    IF bad > 0 THEN
        RAISE EXCEPTION 'regional prices: % sets are not cheaper than their dishes', bad;
    END IF;
END
$$;
