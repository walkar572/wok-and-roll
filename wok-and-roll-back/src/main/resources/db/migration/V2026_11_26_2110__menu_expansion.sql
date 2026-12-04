-- A bigger menu: 15 new dishes, two new categories (Desserts, Drinks). Edamame stays on the menu
-- (the golden examples of api-contract.md §5 use it); the peanuts are a new side. Prices are on the
-- demo scale of the menu (V2026_11_06_1200): the price in UZS, the other currencies by the same
-- steps as the first dishes. Every new dish is sold and in stock in the five countries; GBR and
-- USA get their prices with their own migrations.

-- 1. Categories. The lemonade moves to Drinks.
INSERT INTO category (name, sort_order) VALUES ('Desserts', 4), ('Drinks', 5);

UPDATE product
SET category_id = (SELECT id FROM category WHERE name = 'Drinks'), version = version + 1
WHERE name = 'Yuzu lemonade';

-- 2. The new dishes. The description holds only the ingredients; the portion is in its own columns.
INSERT INTO product (category_id, name, description, image_url, pieces, weight_grams, volume_ml)
SELECT c.id, v.name, v.description, v.image_url, v.pieces, v.weight_grams, v.volume_ml
FROM (VALUES
    (1,  'Sushi & rolls', 'Philadelphia roll',      'Salmon, cream cheese, cucumber.',
         '/images/philadelphia-roll.png',   8,    240,  NULL),
    (2,  'Sushi & rolls', 'Dragon roll',            'Eel, avocado, cucumber, unagi sauce, sesame.',
         '/images/dragon-roll.png',         8,    260,  NULL),
    (3,  'Sushi & rolls', 'Crunchy shrimp roll',    'Shrimp tempura, cucumber, spicy mayo, crispy kataifi.',
         '/images/crunchy-shrimp-roll.png', 8,    250,  NULL),
    (4,  'From the wok',  'Chicken ramen',          'Wheat noodles, chicken broth, chicken chashu, soft egg, bamboo shoots, nori.',
         '/images/chicken-ramen.png',       NULL, 500,  NULL),
    (5,  'From the wok',  'Beef yakisoba',          'Wheat noodles, beef, peppers, cabbage, yakisoba sauce.',
         '/images/beef-yakisoba.png',       NULL, 350,  NULL),
    (6,  'From the wok',  'Spicy egg fried rice',   'Wok-fried rice, chili, kimchi, spring onion, fried egg.',
         '/images/egg-fried-rice.png',      NULL, 330,  NULL),
    (7,  'Sides',         'Chicken karaage',        'Fried chicken thigh, ginger, garlic, lemon, Japanese mayo.',
         '/images/chicken-karaage.png',     6,    180,  NULL),
    (8,  'Sides',         'Vegetable spring rolls', 'Cabbage, carrot, glass noodles, sweet chili sauce.',
         '/images/spring-rolls.png',        4,    160,  NULL),
    (9,  'Sides',         'Chili garlic peanuts',   'Wok-roasted peanuts, garlic, chili, sea salt.',
         '/images/chilli-peanuts.png',      NULL, 120,  NULL),
    (10, 'Desserts',      'Mochi ice cream',        'Mango, strawberry and coconut.',
         '/images/mochi-ice-cream.png',     3,    105,  NULL),
    (11, 'Desserts',      'Matcha cheesecake',      'Baked cheesecake with matcha, mango sorbet.',
         '/images/matcha-cheesecake.png',   NULL, 140,  NULL),
    (12, 'Drinks',        'Matcha latte',           'Matcha, milk, ice.',
         '/images/matcha-latte.png',        NULL, NULL, 350),
    (13, 'Drinks',        'Jasmine green tea',      'Jasmine green tea, a pot for one.',
         '/images/jasmine-tea.png',         NULL, NULL, 500),
    (14, 'Sushi & rolls', 'Salmon sashimi',         'Sliced fresh salmon, soy sauce, wasabi.',
         '/images/salmon-sashimi.png',      6,    120,  NULL),
    (15, 'Desserts',      'Mango sticky rice',      'Sticky rice, mango, coconut cream.',
         '/images/mango-sticky-rice.png',   NULL, 220,  NULL)
) AS v (n, category, name, description, image_url, pieces, weight_grams, volume_ml)
JOIN category c ON c.name = v.category
ORDER BY v.n;

-- 3. Prices before VAT on the demo scale (V2026_11_06_1200): the price in UZS; KZT, GEL, UAH and CNY
--    by the same steps as the first dishes (x1.08, x0.94, x0.88, x1.12), rounded to 0.50.
INSERT INTO regional_price (product_id, country_id, price, in_stock)
SELECT p.id, co.id, round(v.uzs * f.factor * 2) / 2, TRUE
FROM (VALUES
    ('Philadelphia roll',         68.00),
    ('Dragon roll',               76.00),
    ('Crunchy shrimp roll',       65.50),
    ('Chicken ramen',             52.00),
    ('Beef yakisoba',             49.50),
    ('Spicy egg fried rice',      38.50),
    ('Chicken karaage',           33.50),
    ('Vegetable spring rolls',    25.50),
    ('Chili garlic peanuts',      20.00),
    ('Mochi ice cream',           29.00),
    ('Matcha cheesecake',         33.50),
    ('Matcha latte',              24.00),
    ('Jasmine green tea',         20.00),
    ('Salmon sashimi',            55.00),
    ('Mango sticky rice',         30.50)
) AS v (product, uzs)
CROSS JOIN (VALUES ('UZB', 1.00), ('KAZ', 1.08), ('GEO', 0.94), ('UKR', 0.88), ('CHN', 1.12)) AS f (country, factor)
JOIN product p ON p.name = v.product
JOIN country co ON co.code = f.country;

-- 4. Two extras: a soft egg for the ramen and oat milk for the latte.
INSERT INTO modifier (product_id, type, name)
SELECT p.id, 'EXTRA', v.name
FROM (VALUES ('Chicken ramen', 'Soft egg'), ('Matcha latte', 'Oat milk')) AS v (product, name)
JOIN product p ON p.name = v.product;

INSERT INTO modifier_price (modifier_id, country_id, price_delta)
SELECT m.id, co.id, round(v.uzs * f.factor * 2) / 2
FROM (VALUES ('Soft egg', 5.00), ('Oat milk', 4.00)) AS v (modifier, uzs)
CROSS JOIN (VALUES ('UZB', 1.00), ('KAZ', 1.08), ('GEO', 0.94), ('UKR', 0.88), ('CHN', 1.12)) AS f (country, factor)
JOIN modifier m ON m.name = v.modifier
JOIN country co ON co.code = f.country;

-- 5. Photos for the four first dishes that had none (files in wok-and-roll-front/public/images).
UPDATE product p
SET image_url = x.image_url
FROM (VALUES
    ('California roll',          '/images/california-roll.png'),
    ('Wok & Roll set for two',   '/images/set-for-two.png'),
    ('Teriyaki chicken noodles', '/images/teriyaki-noodles.png'),
    ('Edamame',                  '/images/edamame.png')
) AS x (product_name, image_url)
WHERE p.name = x.product_name AND p.image_url IS NULL;
