-- Roll sets (contract v1.3): a set is a dish made of other dishes and costs less than they do
-- one by one. The menu shows the sum of its dishes next to its price, so the saving is visible.
-- 6 new sets in a new category "Sets" (after "Sushi & rolls"), and the set for two moves there.
-- The new sets are 16-19 % under the sum of their dishes in every currency; the set for two keeps
-- its dishes and its price of the first menu, about 13 % under them.

-- 1. Which dishes make a set, and how many of each.
CREATE TABLE product_set_item (
    set_id      BIGINT   NOT NULL REFERENCES product (id),
    product_id  BIGINT   NOT NULL REFERENCES product (id),
    quantity    INT      NOT NULL,
    sort_order  INT      NOT NULL,
    CONSTRAINT pk_product_set_item PRIMARY KEY (set_id, product_id),
    CONSTRAINT uq_product_set_item_order UNIQUE (set_id, sort_order),
    CONSTRAINT ck_product_set_item_quantity CHECK (quantity BETWEEN 1 AND 20),
    CONSTRAINT ck_product_set_item_other_dish CHECK (set_id <> product_id)
);
CREATE INDEX ix_product_set_item_product ON product_set_item (product_id);

COMMENT ON TABLE product_set_item IS
    'Dishes of a set (a product made of other products). The regular price of a set in a country is the sum of quantity x regional price of its dishes.';

-- 2. The category, right after "Sushi & rolls".
UPDATE category SET sort_order = sort_order + 1 WHERE sort_order >= 2;
INSERT INTO category (name, sort_order) VALUES ('Sets', 2);

-- 3. The set for two moves to Sets with its dishes and its price (both from the first menu): it
--    is under the sum of its dishes, 129.00 against 149.00 UZS.
UPDATE product
SET category_id = (SELECT id FROM category WHERE name = 'Sets'),
    version = version + 1
WHERE name = 'Wok & Roll set for two';

-- 4. The new sets. The portion is the sum of the dishes (a drink has no weight here).
INSERT INTO product (category_id, name, description, image_url, pieces, weight_grams, volume_ml)
SELECT c.id, v.name, v.description, v.image_url, v.pieces, v.weight_grams, NULL
FROM (VALUES
    (1, 'Philadelphia set', 'Two Philadelphia rolls and a California roll.',
        '/images/set-philadelphia.png', 24, 710),
    (2, 'Salmon set',       'Salmon sashimi, Philadelphia roll and salmon avocado roll.',
        '/images/set-salmon.png',       22, 610),
    (3, 'Dragon set',       'Dragon roll, crunchy shrimp roll and California roll.',
        '/images/set-dragon.png',       24, 740),
    (4, 'Classic set',      'Salmon avocado roll, California roll and crunchy shrimp roll.',
        '/images/set-classic.png',      24, 730),
    (5, 'Party set',        'Two Philadelphia, two California and two salmon avocado rolls, a dragon roll and a crunchy shrimp roll. For 4 to 5 guests.',
        '/images/set-party.png',        64, 1950),
    (6, 'Lunch combo',      'California roll, gyoza and a pot of jasmine green tea.',
        '/images/lunch-combo.png',      13, 380)
) AS v (n, name, description, image_url, pieces, weight_grams)
JOIN category c ON c.name = 'Sets'
ORDER BY v.n;

-- 5. What is in each set.
INSERT INTO product_set_item (set_id, product_id, quantity, sort_order)
SELECT s.id, d.id, v.quantity, v.sort_order
FROM (VALUES
    ('Wok & Roll set for two', 'Salmon avocado roll', 1, 1),
    ('Wok & Roll set for two', 'California roll',     1, 2),
    ('Wok & Roll set for two', 'Gyoza',               1, 3),
    ('Philadelphia set',       'Philadelphia roll',   2, 1),
    ('Philadelphia set',       'California roll',     1, 2),
    ('Salmon set',             'Salmon sashimi',      1, 1),
    ('Salmon set',             'Philadelphia roll',   1, 2),
    ('Salmon set',             'Salmon avocado roll', 1, 3),
    ('Dragon set',             'Dragon roll',         1, 1),
    ('Dragon set',             'Crunchy shrimp roll', 1, 2),
    ('Dragon set',             'California roll',     1, 3),
    ('Classic set',            'Salmon avocado roll', 1, 1),
    ('Classic set',            'California roll',     1, 2),
    ('Classic set',            'Crunchy shrimp roll', 1, 3),
    ('Party set',              'Philadelphia roll',   2, 1),
    ('Party set',              'California roll',     2, 2),
    ('Party set',              'Salmon avocado roll', 2, 3),
    ('Party set',              'Dragon roll',         1, 4),
    ('Party set',              'Crunchy shrimp roll', 1, 5),
    ('Lunch combo',            'California roll',     1, 1),
    ('Lunch combo',            'Gyoza',               1, 2),
    ('Lunch combo',            'Jasmine green tea',   1, 3)
) AS v (set_name, dish_name, quantity, sort_order)
JOIN product s ON s.name = v.set_name
JOIN product d ON d.name = v.dish_name;

-- 6. Prices of the new sets before VAT, in every country that sells all their dishes: the sum of the
--    dishes there, less the saving of the set, rounded to 0.50. GBR and USA get theirs with their
--    own migrations, from the prices in UZS.
INSERT INTO regional_price (product_id, country_id, price, in_stock)
SELECT s.id, rp.country_id, round(sum(rp.price * si.quantity) * v.share * 2) / 2, TRUE
FROM (VALUES
    ('Philadelphia set', 0.833),
    ('Salmon set',       0.837),
    ('Dragon set',       0.833),
    ('Classic set',      0.835),
    ('Party set',        0.807),
    ('Lunch combo',      0.833)
) AS v (product, share)
JOIN product s ON s.name = v.product
JOIN product_set_item si ON si.set_id = s.id
JOIN regional_price rp ON rp.product_id = si.product_id
GROUP BY s.id, rp.country_id, v.share
HAVING count(*) = (SELECT count(*) FROM product_set_item x WHERE x.set_id = s.id);
