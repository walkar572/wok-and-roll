-- My orders of the demo customer (customer@wokandroll.test): about 1 in 60 past seed orders of every
-- country become theirs, so My orders shows a history in the demo, also in Tashkent (the first
-- visit). Chosen deterministically; the totals and the number of orders do not change, so the
-- seed tests (counts and totals per country) stay the same.
UPDATE customer_order o
SET user_id = u.id,
    contact_name = 'Demo Customer',
    contact_email = 'customer@wokandroll.test'
FROM app_user u
WHERE u.email = 'customer@wokandroll.test'
  AND o.id % 60 = 0
  AND o.user_id IS NULL
  AND o.order_date <= DATE '2026-11-23';
