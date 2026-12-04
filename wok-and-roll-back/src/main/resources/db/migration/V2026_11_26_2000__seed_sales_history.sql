-- Refs #171. Sales history for the reports: 250 orders per country, 1250 in total, from
-- 1 June to 23 November 2026 (past dates only; guests cannot order in the past, Decision Log 5 Nov).
-- Needs: catalog and prices (#33), modifiers (#113), cafés and zones (#143), order tables (#144).
--
-- Same data everywhere: setseed() comes first and every random() below runs in a fixed row order,
-- so a fresh database always gets the same 1250 orders (QA and the frontend compare numbers).
-- Money follows wok-and-roll-back/docs/pricing.md: every step is rounded to 2 places right after
-- it is calculated (ROUND on numeric = half away from zero = HALF_UP for positive numbers):
--   subtotal        = sum of the line totals (unit price x quantity)
--   vat_amount      = ROUND(subtotal * vat_rate / 100, 2)
--   amount_incl_vat = subtotal + vat_amount
--   discount_amount = ROUND(amount_incl_vat * discount_rate / 100, 2), the rate of the biggest
--                     threshold that is not more than amount_incl_vat (none below the first)
--   delivery_fee    = fee of the zone, 0 for pickup (added last, no VAT, no discount)
--   total           = amount_incl_vat - discount_amount + delivery_fee
-- All names, phones and addresses are invented; e-mails end with .test (api-contract.md section 8).
-- Orders are guests (user_id NULL), without Idempotency-Key. slot_reservation is not touched:
-- the slots of past days are never shown.

SELECT setseed(0.171);

-- 1. One row per order: country, day, scenario, café, zone and slot. gn = 1..1250 in a fixed order.
CREATE TEMPORARY TABLE seed_order ON COMMIT DROP AS
SELECT row_number() OVER (ORDER BY c.id, g.n) AS gn,
       c.id AS country_id,
       c.currency_code,
       c.time_zone,
       c.name AS country_name,
       g.n,
       DATE '2026-06-01' + floor(random() * 176)::int AS order_date,   -- 1 Jun .. 23 Nov
       random() AS r_scenario,
       random() AS r_zone,
       random() AS r_cafe,
       floor(random() * 24)::int AS slot_no,   -- 0..23 = 10:00 .. 21:30; all seed cafés open 10:00-22:00
       random() AS r_status,
       random() AS r_email,
       random() AS r_comment,
       random() AS r_hours,
       floor(random() * 20)::int AS first_no,
       floor(random() * 20)::int AS last_no,
       floor(random() * 9000000)::int AS phone_no,
       floor(random() * 120)::int AS house_no
FROM country c
CROSS JOIN generate_series(1, 250) AS g (n)
ORDER BY c.id, g.n;

-- 2. Scenario, café, zone, status. Each country has 3 zones and 2 cafés; the random number picks
--    the 1st, 2nd or 3rd zone (a delivery order is cooked by the café of its zone).
CREATE TEMPORARY TABLE seed_plan ON COMMIT DROP AS
SELECT o.*,
       CASE WHEN o.r_scenario < 0.40 THEN 'DELIVERY' ELSE 'PICKUP' END AS scenario,
       z.id AS delivery_zone_id,
       z.name AS zone_name,
       coalesce(z.fee, 0.00) AS delivery_fee,
       coalesce(z.cafe_id, cf.id) AS cafe_id,
       CASE WHEN o.r_status < 0.05 THEN 'CANCELLED' ELSE 'DONE' END AS status
FROM seed_order o
LEFT JOIN (
    SELECT dz.*, row_number() OVER (PARTITION BY dz.country_id ORDER BY dz.id) AS k
    FROM delivery_zone dz
) z ON z.country_id = o.country_id AND o.r_scenario < 0.40 AND z.k = 1 + floor(o.r_zone * 3)::int
JOIN (
    SELECT c2.id, c2.country_id, row_number() OVER (PARTITION BY c2.country_id ORDER BY c2.id) AS k
    FROM cafe c2
) cf ON cf.country_id = o.country_id AND cf.k = 1 + floor(o.r_cafe * 2)::int
ORDER BY o.gn;

-- 3. Lines: 1 to 4 different dishes per order (Tuna nigiri is out of stock everywhere, so it is
--    never ordered), quantity 1 to 4. Every dish gets a random rank inside its order, the first
--    n_lines dishes are kept.
CREATE TEMPORARY TABLE seed_line ON COMMIT DROP AS
SELECT t.gn, t.line_no, t.product_id, t.product_name, t.price, t.quantity
FROM (
    SELECT o.gn,
           row_number() OVER (PARTITION BY o.gn ORDER BY random()) AS line_no,
           p.id AS product_id, p.name AS product_name, rp.price,
           1 + floor(random() * 4)::int AS quantity,
           o.n_lines
    FROM (SELECT sp.*, 1 + floor(random() * 4)::int AS n_lines FROM seed_plan sp) o
    JOIN regional_price rp ON rp.country_id = o.country_id AND rp.in_stock
    JOIN product p ON p.id = rp.product_id AND p.visible
) t
WHERE t.line_no <= t.n_lines
ORDER BY t.gn, t.line_no;

-- 4. Modifiers of the lines: exactly one SIZE for a dish that has sizes, each EXTRA with a chance
--    of 1 in 3. Only modifiers that have a price in the country are used.
CREATE TEMPORARY TABLE seed_line_mod ON COMMIT DROP AS
SELECT s.gn, s.line_no, s.modifier_id, s.modifier_name, s.price_delta
FROM (
    SELECT l.gn, l.line_no, m.id AS modifier_id, m.name AS modifier_name, mp.price_delta,
           row_number() OVER (PARTITION BY l.gn, l.line_no ORDER BY random()) AS k
    FROM seed_line l
    JOIN seed_plan o ON o.gn = l.gn
    JOIN modifier m ON m.product_id = l.product_id AND m.type = 'SIZE' AND m.visible
    JOIN modifier_price mp ON mp.modifier_id = m.id AND mp.country_id = o.country_id
) s
WHERE s.k = 1
UNION ALL
SELECT l.gn, l.line_no, m.id, m.name, mp.price_delta
FROM seed_line l
JOIN seed_plan o ON o.gn = l.gn
JOIN modifier m ON m.product_id = l.product_id AND m.type = 'EXTRA' AND m.visible
JOIN modifier_price mp ON mp.modifier_id = m.id AND mp.country_id = o.country_id
WHERE random() < 1.0 / 3;

-- 5. Line prices: unit price = regional price + chosen modifiers, line total = unit price x quantity.
CREATE TEMPORARY TABLE seed_line_price ON COMMIT DROP AS
SELECT l.gn, l.line_no, l.product_id, l.product_name, l.quantity,
       l.price + coalesce(sum(lm.price_delta), 0) AS unit_price,
       ROUND((l.price + coalesce(sum(lm.price_delta), 0)) * l.quantity, 2) AS line_total
FROM seed_line l
LEFT JOIN seed_line_mod lm ON lm.gn = l.gn AND lm.line_no = l.line_no
GROUP BY l.gn, l.line_no, l.product_id, l.product_name, l.quantity, l.price;

-- 6. The price formula, step by step, with ROUND(..., 2) after every step.
CREATE TEMPORARY TABLE seed_money ON COMMIT DROP AS
SELECT s.gn, s.subtotal, s.vat_rate, s.vat_amount,
       s.subtotal + s.vat_amount AS amount_incl_vat,
       s.discount_rate,
       ROUND((s.subtotal + s.vat_amount) * s.discount_rate / 100, 2) AS discount_amount
FROM (
    SELECT t.gn, t.subtotal, t.vat_rate,
           ROUND(t.subtotal * t.vat_rate / 100, 2) AS vat_amount,
           coalesce((
               SELECT dt.discount_rate
               FROM discount_threshold dt
               WHERE dt.country_id = t.country_id
                 AND dt.min_amount <= t.subtotal + ROUND(t.subtotal * t.vat_rate / 100, 2)
               ORDER BY dt.min_amount DESC
               LIMIT 1), 0) AS discount_rate
    FROM (
        SELECT o.gn, o.country_id, sum(lp.line_total) AS subtotal, v.rate AS vat_rate
        FROM seed_plan o
        JOIN seed_line_price lp ON lp.gn = o.gn
        JOIN vat_rate v ON v.country_id = o.country_id
        GROUP BY o.gn, o.country_id, v.rate
    ) t
) s;

-- 7. Orders. The id order follows gn. The order number is WR- + 8 characters of the Crockford
--    Base32 alphabet (no I, L, O, U), taken from an MD5 of the order index, so it is stable.
CREATE TEMPORARY TABLE seed_number ON COMMIT DROP AS
SELECT o.gn,
       'WR-' || (
           SELECT string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ',
                                    1 + (get_byte(decode(md5('wr-seed-171-' || o.gn), 'hex'), i) % 32), 1),
                             '' ORDER BY i)
           FROM generate_series(0, 7) AS i) AS order_number
FROM seed_plan o;

INSERT INTO customer_order (
    order_number, user_id, country_id, order_date, scenario, cafe_id, delivery_zone_id,
    slot_start, slot_end, delivery_address, contact_name, contact_phone, contact_email, comment,
    currency_code, subtotal, vat_rate, vat_amount, amount_incl_vat, discount_rate, discount_amount,
    delivery_fee, total, status, idempotency_key, request_hash, created_at, updated_at)
SELECT n.order_number, NULL, o.country_id, o.order_date, o.scenario, o.cafe_id, o.delivery_zone_id,
       TIME '10:00' + o.slot_no * INTERVAL '30 minutes',
       TIME '10:30' + o.slot_no * INTERVAL '30 minutes',
       CASE WHEN o.scenario = 'DELIVERY'
            THEN (o.house_no + 1) || ' Sample Street, ' || o.zone_name END,
       (ARRAY['Aida','Bekzod','Carlos','Dilnoza','Elena','Farid','Gulnara','Hana','Ivan','Jamila',
              'Kamran','Lola','Marat','Nino','Oksana','Pavel','Rustam','Sofia','Temur','Zarina']
       )[o.first_no + 1]
       || ' ' ||
       (ARRAY['Arslanov','Beridze','Chen','Dubrovin','Ergashev','Fedorenko','Gogoladze','Hasanov',
              'Ismailov','Jin','Karimov','Lee','Melnyk','Nurmatov','Orlov','Petrov','Qodirov','Sidorov',
              'Tashkentov','Usmanov']
       )[o.last_no + 1],
       -- E.164 length per country: UZB 12 digits, KAZ 11, GEO 12, UKR 12, CHN 13
       '+' || CASE o.country_name
                  WHEN 'Uzbekistan' THEN '99890' || lpad(o.phone_no::text, 7, '0')
                  WHEN 'Kazakhstan' THEN '77000' || lpad((o.phone_no % 1000000)::text, 6, '0')
                  WHEN 'Georgia'    THEN '99555' || lpad(o.phone_no::text, 7, '0')
                  WHEN 'Ukraine'    THEN '38050' || lpad(o.phone_no::text, 7, '0')
                  ELSE '86138' || lpad((o.phone_no * 10 + o.gn % 10)::text, 8, '0')
              END,
       CASE WHEN o.r_email < 0.30 THEN NULL
            ELSE 'guest' || o.gn || '@example.test' END,
       CASE WHEN o.r_comment < 0.85 THEN NULL
            WHEN o.r_comment < 0.93 THEN 'No chopsticks, please'
            ELSE 'Less spicy, please' END,
       o.currency_code, m.subtotal, m.vat_rate, m.vat_amount, m.amount_incl_vat, m.discount_rate,
       m.discount_amount, o.delivery_fee,
       m.amount_incl_vat - m.discount_amount + o.delivery_fee,
       o.status, NULL,
       encode(sha256(convert_to('seed-171-' || o.gn, 'UTF8')), 'hex'),
       -- placed 1 to 36 hours before the slot, in the local time of the country
       date_trunc('minute', (o.order_date + TIME '10:00' + o.slot_no * INTERVAL '30 minutes')
            - (1 + o.r_hours * 35) * INTERVAL '1 hour') AT TIME ZONE o.time_zone,
       date_trunc('minute', (o.order_date + TIME '10:00' + o.slot_no * INTERVAL '30 minutes')
            - (1 + o.r_hours * 35) * INTERVAL '1 hour') AT TIME ZONE o.time_zone
FROM seed_plan o
JOIN seed_number n ON n.gn = o.gn
JOIN seed_money m ON m.gn = o.gn
ORDER BY o.gn;

-- 8. Lines and their modifiers, linked to the orders by order number.
INSERT INTO order_item (order_id, product_id, product_name, quantity, unit_price, line_total)
SELECT co.id, lp.product_id, lp.product_name, lp.quantity, lp.unit_price, lp.line_total
FROM seed_line_price lp
JOIN seed_number n ON n.gn = lp.gn
JOIN customer_order co ON co.order_number = n.order_number
ORDER BY lp.gn, lp.line_no;

INSERT INTO order_item_modifier (order_item_id, modifier_id, modifier_name, price_delta)
SELECT oi.id, lm.modifier_id, lm.modifier_name, lm.price_delta
FROM seed_line_mod lm
JOIN seed_line_price lp ON lp.gn = lm.gn AND lp.line_no = lm.line_no
JOIN seed_number n ON n.gn = lm.gn
JOIN customer_order co ON co.order_number = n.order_number
JOIN order_item oi ON oi.order_id = co.id AND oi.product_id = lp.product_id
ORDER BY lm.gn, lm.line_no, lm.modifier_id;
