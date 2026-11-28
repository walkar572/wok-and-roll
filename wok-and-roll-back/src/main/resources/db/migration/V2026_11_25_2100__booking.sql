-- Refs #174. Table booking (docs/api-contract.md v1.2 §3.10, docs/erd.md "Cafés, delivery zones,
-- time slots, booking"). One row per booking of one café table for 90 minutes.
-- Needs: cafe and cafe_table (#143), app_user (#62/#134).
-- Times are local times of the café's country; "during" is the same 90 minutes as an absolute
-- range (timestamptz), built in the café's time zone by the booking service.

-- btree_gist lets one exclusion constraint compare a bigint (=) and a range (&&).
-- It is a trusted extension (PostgreSQL 13+), so the owner of the database can create it.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- The table of a booking must belong to the café of the booking: target of the foreign key below.
ALTER TABLE cafe_table ADD CONSTRAINT uq_cafe_table_cafe UNIQUE (id, cafe_id);

CREATE TABLE booking (
    id              BIGSERIAL PRIMARY KEY,
    booking_number  VARCHAR(20) NOT NULL UNIQUE,         -- BK- + 8 Crockford Base32
    cafe_id         BIGINT NOT NULL REFERENCES cafe (id),
    table_id        BIGINT NOT NULL,
    user_id         BIGINT REFERENCES app_user (id),     -- null for a guest
    booking_date    DATE NOT NULL,                       -- local date of the café
    start_time      TIME NOT NULL,                       -- local time of the café
    during          TSTZRANGE NOT NULL,                  -- [start, start + 90 minutes)
    guests          INT NOT NULL,
    contact_name    VARCHAR(150) NOT NULL,
    contact_phone   VARCHAR(30) NOT NULL,
    contact_email   VARCHAR(255),
    comment         VARCHAR(500),
    status          VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED',
    idempotency_key UUID UNIQUE,                         -- null without the header
    request_hash    CHAR(64) NOT NULL,                   -- SHA-256 of the request body, hex
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_booking_table FOREIGN KEY (table_id, cafe_id) REFERENCES cafe_table (id, cafe_id),
    CONSTRAINT ck_booking_guests CHECK (guests BETWEEN 1 AND 8),
    CONSTRAINT ck_booking_status CHECK (status IN ('CONFIRMED', 'CANCELLED')),
    CONSTRAINT ck_booking_during CHECK (NOT isempty(during) AND lower_inc(during) AND NOT upper_inc(during)),
    -- No double booking, even with parallel requests: the database refuses a second confirmed
    -- booking of the same table for an overlapping time (SQLSTATE 23P01). A cancelled booking
    -- does not block the table.
    CONSTRAINT ex_booking_table_time
        EXCLUDE USING gist (table_id WITH =, during WITH &&) WHERE (status = 'CONFIRMED')
);

-- Staff API (#176): the bookings of a café for a day.
CREATE INDEX ix_booking_cafe_date ON booking (cafe_id, booking_date);
