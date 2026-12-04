-- Realistic price levels. Until now every country used the demo scale of the project plan: the
-- same small numbers (20.00-462.00) in every currency, so a dish cost 48 som in Tashkent and 50.50
-- pounds in London. This migration moves each country to a price level a café would print, with
-- one fixed factor per country, and moves everything that is money with the same factor:
--
--   UZB x1000 (UZS)   KAZ x50 (KZT)   UKR x5 (UAH)   CHN x1 (CNY)
--   GEO x0.4 (GEL)    GBR x0.2 (GBP)  USA x0.25 (USD)
--
-- Example, Firecracker udon: UZS 48,000.00, KZT 2,600.00, GBP 10.10.
--
-- What moves, per country: dish and set prices, modifier prices, delivery zone fees and the
-- discount thresholds. The VAT rates and the discount percentages do not change. Because the
-- thresholds move with the prices, the discount rules keep their meaning in every country. In
-- Uzbekistan the factor is exactly 1000, so the golden example of the project plan stays true:
-- 2 x 200,000 + 20,000 delivery = total 466,200 (466.20 x 1000).
--
-- Whole factors (x1000, x50, x5, x1) are exact. The others are rounded to 0.10, never below 0.10
-- for an amount that was more than 0.
--
-- Fixed factors, not a live exchange rate: a price must not change between the quote and the
-- order, and the reports and the tests need the same numbers every time.
--
-- Orders: the sales history, the demo customers' orders and any local order are recalculated
-- from their new line prices with the formula of wok-and-roll-back/docs/pricing.md (every step
-- rounded to 2 places, HALF_UP), not by multiplying the old totals, so every order adds up again.
--
-- Only when the Flyway placeholder realprices is true (application.yml, env REAL_PRICES, default
-- true). The backend tests and the QA CI set it to false: their expected numbers are on the demo
-- scale. With false this migration changes nothing; the checks at the end still run.
-- To switch an existing database, start with a new one (docker compose down -v).

CREATE TEMP TABLE wr_price_factor (
    country_id BIGINT  PRIMARY KEY,
    factor     NUMERIC NOT NULL
) ON COMMIT DROP;

INSERT INTO wr_price_factor (country_id, factor)
SELECT c.id, f.factor
FROM (VALUES
    ('UZB', 1000), ('KAZ', 50), ('UKR', 5), ('CHN', 1),
    ('GEO', 0.4),  ('GBR', 0.2), ('USA', 0.25)
) AS f (code, factor)
JOIN country c ON c.code = f.code
WHERE '${realprices}' = 'true';

-- An amount in the new price level of its country.
CREATE FUNCTION pg_temp.wr_money(amount NUMERIC, factor NUMERIC) RETURNS NUMERIC AS $f$
    SELECT CASE
        WHEN amount = 0 THEN 0.00
        WHEN factor = trunc(factor) THEN amount * factor
        ELSE GREATEST(round(amount * factor, 1), 0.10)
    END::NUMERIC(12, 2)
$f$ LANGUAGE sql IMMUTABLE;

-- 1. Dish and set prices (before VAT). The version moves on, as after an admin change.
UPDATE regional_price rp
SET price = pg_temp.wr_money(rp.price, f.factor),
    version = rp.version + 1
FROM wr_price_factor f
WHERE f.country_id = rp.country_id;

-- 2. Modifier prices.
UPDATE modifier_price mp
SET price_delta = pg_temp.wr_money(mp.price_delta, f.factor)
FROM wr_price_factor f
WHERE f.country_id = mp.country_id;

-- 3. Delivery zone fees.
UPDATE delivery_zone z
SET fee = pg_temp.wr_money(z.fee, f.factor)
FROM wr_price_factor f
WHERE f.country_id = z.country_id;

-- 4. Discount thresholds (amount incl. VAT). Deleted and inserted again, because an UPDATE in
-- place can hit the unique (country_id, min_amount) on its way (100 x 5 = 500 already exists).
CREATE TEMP TABLE wr_threshold ON COMMIT DROP AS
SELECT t.country_id, t.min_amount * f.factor AS min_amount, t.discount_rate
FROM discount_threshold t
JOIN wr_price_factor f ON f.country_id = t.country_id;

DELETE FROM discount_threshold t
USING wr_price_factor f
WHERE f.country_id = t.country_id;

INSERT INTO discount_threshold (country_id, min_amount, discount_rate)
SELECT country_id, min_amount, discount_rate
FROM wr_threshold
ORDER BY country_id, min_amount;

-- 5. Order lines: unit price = base price + modifier prices, each in the new level, as a new
-- order would get it. Uses the old modifier prices of the line, so it runs before step 6.
UPDATE order_item i
SET unit_price = n.unit_price,
    line_total = n.unit_price * i.quantity
FROM (
    SELECT i.id,
           pg_temp.wr_money(i.unit_price - COALESCE(d.old_deltas, 0), f.factor)
               + COALESCE(d.new_deltas, 0) AS unit_price
    FROM order_item i
    JOIN customer_order o ON o.id = i.order_id
    JOIN wr_price_factor f ON f.country_id = o.country_id
    LEFT JOIN (
        SELECT m.order_item_id,
               SUM(m.price_delta) AS old_deltas,
               SUM(pg_temp.wr_money(m.price_delta, f2.factor)) AS new_deltas
        FROM order_item_modifier m
        JOIN order_item i2 ON i2.id = m.order_item_id
        JOIN customer_order o2 ON o2.id = i2.order_id
        JOIN wr_price_factor f2 ON f2.country_id = o2.country_id
        GROUP BY m.order_item_id
    ) d ON d.order_item_id = i.id
) n
WHERE n.id = i.id;

-- 6. The modifier prices copied into the order lines.
UPDATE order_item_modifier m
SET price_delta = pg_temp.wr_money(m.price_delta, f.factor)
FROM order_item i
JOIN customer_order o ON o.id = i.order_id
JOIN wr_price_factor f ON f.country_id = o.country_id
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
           pg_temp.wr_money(o.delivery_fee, f.factor) AS delivery_fee
    FROM customer_order o
    JOIN wr_price_factor f ON f.country_id = o.country_id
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
    -- every country has a factor, or none (realprices false)
    IF EXISTS (SELECT 1 FROM wr_price_factor)
       AND EXISTS (SELECT 1 FROM country c
                   WHERE NOT EXISTS (SELECT 1 FROM wr_price_factor f WHERE f.country_id = c.id)) THEN
        RAISE EXCEPTION 'realistic prices: a country has no factor';
    END IF;

    -- every recalculated order adds up with the formula
    SELECT count(*) INTO bad
    FROM customer_order o
    JOIN wr_price_factor f ON f.country_id = o.country_id
    WHERE o.subtotal IS DISTINCT FROM (SELECT SUM(i.line_total) FROM order_item i WHERE i.order_id = o.id)
       OR o.vat_amount <> round(o.subtotal * o.vat_rate / 100, 2)
       OR o.amount_incl_vat <> o.subtotal + o.vat_amount
       OR o.discount_amount <> round(o.amount_incl_vat * o.discount_rate / 100, 2)
       OR o.total <> o.amount_incl_vat - o.discount_amount + o.delivery_fee
       OR (o.scenario = 'PICKUP' AND o.delivery_fee <> 0);
    IF bad > 0 THEN
        RAISE EXCEPTION 'realistic prices: % orders do not add up', bad;
    END IF;

    SELECT count(*) INTO bad
    FROM order_item i
    JOIN customer_order o ON o.id = i.order_id
    JOIN wr_price_factor f ON f.country_id = o.country_id
    WHERE i.line_total <> i.unit_price * i.quantity
       OR i.unit_price < COALESCE((SELECT SUM(m.price_delta) FROM order_item_modifier m
                                   WHERE m.order_item_id = i.id), 0);
    IF bad > 0 THEN
        RAISE EXCEPTION 'realistic prices: % order lines do not add up', bad;
    END IF;

    -- a set still costs less than its dishes one by one, in every country (contract v1.3)
    SELECT count(*) INTO bad
    FROM (
        SELECT s.set_id, sp.country_id, sp.price AS set_price,
               SUM(dp.price * s.quantity) AS dishes, count(dp.id) AS priced, count(*) AS items
        FROM product_set_item s
        JOIN regional_price sp ON sp.product_id = s.set_id
        JOIN wr_price_factor f ON f.country_id = sp.country_id
        LEFT JOIN regional_price dp ON dp.product_id = s.product_id AND dp.country_id = sp.country_id
        GROUP BY s.set_id, sp.country_id, sp.price
    ) x
    WHERE x.priced = x.items AND x.set_price >= x.dishes;
    IF bad > 0 THEN
        RAISE EXCEPTION 'realistic prices: % sets are not cheaper than their dishes', bad;
    END IF;
END
$$;
