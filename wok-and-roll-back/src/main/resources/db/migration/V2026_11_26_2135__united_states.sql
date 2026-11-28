-- A seventh country: the United States (USA), US dollar, American English in the interface, with
-- two cafés in Boston. The same rules as the other countries: tax 7.00 % (Massachusetts meals tax
-- 6.25 % and the Boston local meals excise 0.75 %; prices before tax), America/New_York time zone,
-- the discount thresholds 100/500/700/1000/5000, dishes and modifiers on the demo scale (the price in
-- UZS x1.10), 2 cafés with 6 tables each, 3 delivery zones (15.00 / 20.00 / 30.00). The sales history is
-- V2026_11_26_2145.
-- Rows are linked by natural keys (country code, product, café and modifier names), not by ids.

-- 1. Currency, country, tax
INSERT INTO currency (code, name) VALUES ('USD', 'US dollar');

INSERT INTO country (code, name, currency_code, time_zone)
VALUES ('USA', 'United States', 'USD', 'America/New_York');

INSERT INTO vat_rate (country_id, rate)
SELECT c.id, 7.00 FROM country c WHERE c.code = 'USA';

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
WHERE c.code = 'USA'
ORDER BY t.min_amount;

-- 3. Dishes and sets before VAT, on the demo scale: the price in UZS x1.10, rounded to 0.50.
--    In stock like in Uzbekistan, so Tuna nigiri is out of stock here too.
INSERT INTO regional_price (product_id, country_id, price, in_stock)
SELECT rp.product_id, c.id, round(rp.price * 1.10 * 2) / 2, rp.in_stock
FROM regional_price rp
JOIN country uzb ON uzb.id = rp.country_id AND uzb.code = 'UZB'
JOIN country c ON c.code = 'USA'
ORDER BY rp.product_id;

-- 4. Modifier prices: every modifier sold in Uzbekistan, the price in UZS x1.10, rounded to 0.50.
INSERT INTO modifier_price (modifier_id, country_id, price_delta)
SELECT mp.modifier_id, c.id, round(mp.price_delta * 1.10 * 2) / 2
FROM modifier_price mp
JOIN country uzb ON uzb.id = mp.country_id AND uzb.code = 'UZB'
JOIN country c ON c.code = 'USA'
ORDER BY mp.modifier_id;

-- 5. Cafés in Boston (invented; phones from the 555-0100 to 0199 range kept for fiction), open
--    10:00-22:00, 5 orders per slot, 6 tables each like the other cafés. The places on the map
--    are the street addresses, found with OpenStreetMap Nominatim like the others.
INSERT INTO cafe (country_id, name, city, address, phone, opens_at, closes_at, slot_capacity,
                  latitude, longitude)
SELECT c.id, v.name, 'Boston', v.address, v.phone, TIME '10:00', TIME '22:00', 5,
       v.latitude, v.longitude
FROM (VALUES
    (1, 'Wok & Roll Back Bay', '230 Newbury St, Boston',  '+16175550142', 42.349702, -71.081401),
    (2, 'Wok & Roll Seaport',  '60 Seaport Blvd, Boston', '+16175550173', 42.352933, -71.046981)
) AS v (n, name, address, phone, latitude, longitude)
JOIN country c ON c.code = 'USA'
ORDER BY v.n;

INSERT INTO cafe_table (cafe_id, label, seats)
SELECT cf.id, t.label, t.seats
FROM cafe cf
JOIN country c ON c.id = cf.country_id AND c.code = 'USA'
CROSS JOIN (VALUES
    ('T1', 2),
    ('T2', 2),
    ('T3', 4),
    ('T4', 4),
    ('T5', 6),
    ('T6', 8)
) AS t (label, seats)
ORDER BY cf.id, t.label;

-- 6. Delivery zones: near (the district of a café), centre and far, like the other countries.
--    Fees 15.00 / 20.00 / 30.00 (near / centre / far), like the other countries.
INSERT INTO delivery_zone (country_id, cafe_id, name, fee, delivery_minutes)
SELECT c.id, cf.id, v.name, v.fee, v.delivery_minutes
FROM (VALUES
    (1, 'Wok & Roll Back Bay', 'Boston: Back Bay',   15.00, 40),
    (2, 'Wok & Roll Seaport',  'Boston: Downtown',   20.00, 45),
    (3, 'Wok & Roll Seaport',  'Boston: Dorchester', 30.00, 60)
) AS v (n, cafe_name, name, fee, delivery_minutes)
JOIN country c ON c.code = 'USA'
JOIN cafe cf ON cf.country_id = c.id AND cf.name = v.cafe_name
ORDER BY v.n;

