-- A sixth country: the United Kingdom (GBR), pound sterling, British English in the interface.
-- The same rules as the other countries: VAT 20 % (the UK standard rate), Europe/London time zone,
-- the discount thresholds 100/500/700/1000/5000, dishes and modifiers on the demo scale (the price
-- in UZS x1.05), 2 cafés in London with 6 tables each and their place on the map, 3 delivery zones
-- (15.00 / 20.00 / 30.00). The sales history is V2026_11_26_2145.
-- Rows are linked by natural keys (country code, product, café and modifier names), not by ids.

-- 1. Currency, country, VAT
INSERT INTO currency (code, name) VALUES ('GBP', 'Pound sterling');

INSERT INTO country (code, name, currency_code, time_zone)
VALUES ('GBR', 'United Kingdom', 'GBP', 'Europe/London');

INSERT INTO vat_rate (country_id, rate)
SELECT c.id, 20.00 FROM country c WHERE c.code = 'GBR';

-- 2. Discount thresholds (amount incl. VAT), the same as in every country (§5).
INSERT INTO discount_threshold (country_id, min_amount, discount_rate)
SELECT c.id, t.min_amount, t.discount_rate
FROM country c
CROSS JOIN (VALUES
    (100.00,   3.00),
    (500.00,   5.00),
    (700.00,   7.00),
    (1000.00, 10.00),
    (5000.00, 15.00)
) AS t (min_amount, discount_rate)
WHERE c.code = 'GBR'
ORDER BY t.min_amount;

-- 3. Dishes and sets before VAT, on the demo scale: the price in UZS x1.05, rounded to 0.50.
--    In stock like in Uzbekistan, so Tuna nigiri is out of stock here too.
INSERT INTO regional_price (product_id, country_id, price, in_stock)
SELECT rp.product_id, c.id, round(rp.price * 1.05 * 2) / 2, rp.in_stock
FROM regional_price rp
JOIN country uzb ON uzb.id = rp.country_id AND uzb.code = 'UZB'
JOIN country c ON c.code = 'GBR'
ORDER BY rp.product_id;

-- 4. Modifier prices: every modifier sold in Uzbekistan, the price in UZS x1.05, rounded to 0.50.
INSERT INTO modifier_price (modifier_id, country_id, price_delta)
SELECT mp.modifier_id, c.id, round(mp.price_delta * 1.05 * 2) / 2
FROM modifier_price mp
JOIN country uzb ON uzb.id = mp.country_id AND uzb.code = 'UZB'
JOIN country c ON c.code = 'GBR'
ORDER BY mp.modifier_id;

-- 5. Cafés (invented addresses and phones from the Ofcom drama range), open 10:00-22:00,
--    5 orders per slot, 6 tables each like the other cafés.
INSERT INTO cafe (country_id, name, city, address, phone, opens_at, closes_at, slot_capacity,
                  latitude, longitude)
SELECT c.id, v.name, 'London', v.address, v.phone, TIME '10:00', TIME '22:00', 5,
       v.latitude, v.longitude
FROM (VALUES
    (1, 'Wok & Roll Soho',       '12 Greek St, London',   '+442079460001', 51.514988, -0.131504),
    (2, 'Wok & Roll Shoreditch', '45 Curtain Rd, London', '+442079460002', 51.523847, -0.080528)
) AS v (n, name, address, phone, latitude, longitude)
JOIN country c ON c.code = 'GBR'
ORDER BY v.n;

INSERT INTO cafe_table (cafe_id, label, seats)
SELECT cf.id, t.label, t.seats
FROM cafe cf
JOIN country c ON c.id = cf.country_id AND c.code = 'GBR'
CROSS JOIN (VALUES
    ('T1', 2),
    ('T2', 2),
    ('T3', 4),
    ('T4', 4),
    ('T5', 6),
    ('T6', 8)
) AS t (label, seats)
ORDER BY cf.id, t.label;

-- 6. Delivery zones: near (the café's own district), centre and far, like the other countries.
--    Fees 15.00 / 20.00 / 30.00 (near / centre / far), like the other countries.
INSERT INTO delivery_zone (country_id, cafe_id, name, fee, delivery_minutes)
SELECT c.id, cf.id, v.name, v.fee, v.delivery_minutes
FROM (VALUES
    (1, 'Wok & Roll Soho',       'London: Westminster', 20.00, 45),
    (2, 'Wok & Roll Shoreditch', 'London: Shoreditch',  15.00, 40),
    (3, 'Wok & Roll Soho',       'London: Greenwich',   30.00, 60)
) AS v (n, cafe_name, name, fee, delivery_minutes)
JOIN country c ON c.code = 'GBR'
JOIN cafe cf ON cf.country_id = c.id AND cf.name = v.cafe_name
ORDER BY v.n;

