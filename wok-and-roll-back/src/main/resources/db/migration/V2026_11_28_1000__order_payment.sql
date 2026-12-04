-- Online payment of an order (api-contract.md section 3.22), with a demo provider: no money moves,
-- and only the test cards of the contract are accepted. Of the card only its brand and its last 4
-- digits are kept, never the number, the expiry or the CVC. The orders of the seed and every order
-- that is not paid online stay UNPAID: they are paid at the café or to the courier.
ALTER TABLE customer_order
    ADD COLUMN payment_status VARCHAR(10) NOT NULL DEFAULT 'UNPAID',
    ADD COLUMN paid_at        TIMESTAMPTZ,
    ADD COLUMN card_brand     VARCHAR(20),
    ADD COLUMN card_last4     CHAR(4),
    ADD CONSTRAINT ck_customer_order_payment CHECK (
        (payment_status = 'UNPAID' AND paid_at IS NULL AND card_brand IS NULL AND card_last4 IS NULL)
        OR (payment_status = 'PAID' AND paid_at IS NOT NULL AND card_brand IS NOT NULL
            AND card_last4 ~ '^[0-9]{4}$')
    );

COMMENT ON COLUMN customer_order.payment_status IS
    'UNPAID (pay at the café or to the courier) or PAID (paid online, section 3.22)';
COMMENT ON COLUMN customer_order.card_last4 IS
    'The last 4 digits of the card of an online payment; the full number is never stored';
