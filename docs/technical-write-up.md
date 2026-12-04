# Wok & Roll - Technical write-up (Team 12)
29 November 2026 · Refs #73 · first version by Guzal Khikmatova (26 Nov), updated to the code on `dev`

Wok & Roll is a café web app for 7 countries (Uzbekistan, Kazakhstan, Georgia, Ukraine, China, United Kingdom, United States) with 14 cafés in 7 cities. A guest browses the menu, orders for pickup or delivery in a 30-minute time slot, books a table and can pay a demo online payment; staff, viewers and admins have their own pages. Stack: Java 21, Spring Boot 3.5, PostgreSQL 16 with Flyway, React + TypeScript + Vite, Playwright.

## Data model
Source: [`erd.md`](../wok-and-roll-back/docs/erd.md)

### Main tables
- `country`, `currency`, `vat_rate`, `discount_threshold`: one row per country; each country has its currency, VAT rate, time zone and discount tiers.
- `category`, `product`, `modifier`, `regional_price`, `modifier_price`, `product_set_item`: the menu; a price is per product **and** country, with `in_stock`; sets list their dishes.
- `cafe`, `delivery_zone`, `cafe_table`, `slot_reservation`, `booking`: pickup, delivery, the 30-minute slots and table bookings.
- `customer_order`, `order_item`, `order_item_modifier`: orders and their lines; a demo online payment is saved with its order.
- `app_user`, `role`: accounts with one role (CUSTOMER, STAFF, VIEWER, ADMIN).

### Rules in the database
- The order copies names and prices of its lines and keeps the VAT rate and the discount rate it used, so old orders and reports never change when the menu or the rates change. Hiding a dish replaces deleting it.
- All money is `numeric(12,2)` and rates are `numeric(5,2)`; Java uses `BigDecimal` only.
- A slot place is taken by one atomic upsert on `slot_reservation`, so two guests never get the last place; a cancelled order gives the place back.
- A table can never be booked twice for overlapping times: an exclusion constraint on `(table_id, during)` (`btree_gist`).
- Admin changes use a `version` column; a stale version gives `409 VERSION_CONFLICT` and nothing is overwritten.
- Seeds are deterministic (`setseed`): about 1,250 orders from June to November 2026, every one following the price formula (checked by `SeedOrdersFollowThePriceFormulaIntegrationTest`).

## Price formula
Source: [`pricing.md`](../wok-and-roll-back/docs/pricing.md)
```
Subtotal         = sum of line totals (unit price × quantity)
VAT amount       = ROUND(Subtotal × VAT rate / 100, 2)
Amount incl. VAT = Subtotal + VAT amount
Discount amount  = ROUND(Amount incl. VAT × discount rate / 100, 2)
Delivery fee     = fee of the delivery zone (0 for pickup)
Total            = Amount incl. VAT − Discount amount + Delivery fee
```
- Unit price = regional price + the price deltas of the chosen modifiers, before VAT, in the currency of the country. The client sends no prices; the server reads them from the database and prices the order again (`409 PRICE_CHANGED` if the total changed since the quote).
- The discount rate is the rate of the biggest threshold that is not more than **Amount incl. VAT**; exactly on a threshold the tier applies; below the first threshold there is no discount.
- The delivery fee is added last: no VAT, no discount, and it never changes the tier.
- Rounding: `BigDecimal`, scale 2, `HALF_UP` after every step, so a receipt adds up exactly.

**Golden example** (project plan, Uzbekistan, delivery, real prices): 2 × 200,000.00 = 400,000.00 · VAT 15 % 60,000.00 · incl. VAT 460,000.00 · discount 3 % 13,800.00 · delivery 20,000.00 · **total UZS 466,200.00**. On the demo scale of the tests the same order is 400.00 → 466.20; all 36 cases of `pricing-examples.json` run in the unit tests and the API tests.

## VAT and discount tables
**Price levels (Decision Log, 27 Nov).** Each country has one fixed factor (UZB ×1000, KAZ ×50, UKR ×5, CHN ×1, GEO ×0.4, GBR ×0.2, USA ×0.25). It moves dish, set and modifier prices, delivery fees **and the discount thresholds** together, so the discount rules mean the same in every country; then prices are rounded the way a menu of the country prints them (for example KAZ to 100 tenge ending in 90). Fixed factors, not a live exchange rate, so a price never changes between the quote and the order. The tests run on the demo scale (`REAL_PRICES=false`).

| Country | Currency | VAT | Discount from (amount incl. VAT): 3 % · 5 % · 7 % · 10 % · 15 % |
|---|---|---|---|
| Uzbekistan | UZS | 15 % | 100,000 · 500,000 · 700,000 · 1,000,000 · 5,000,000 |
| Kazakhstan | KZT | 20 % | 5,000 · 25,000 · 35,000 · 50,000 · 250,000 |
| Georgia | GEL | 12 % | 40 · 200 · 280 · 400 · 2,000 |
| Ukraine | UAH | 8 % | 500 · 2,500 · 3,500 · 5,000 · 25,000 |
| China | CNY | 18 % | 100 · 500 · 700 · 1,000 · 5,000 |
| United Kingdom | GBP | 20 % | 20 · 100 · 140 · 200 · 1,000 |
| United States | USD | 7 % | 25 · 125 · 175 · 250 · 1,250 |

The shop shows prices with the currency sign of the country (#269); reports, the PDF and the CSV use the currency code.

## How it works in the API
Source: [`api-contract.md`](api-contract.md). Every error has one body `{code, message, fields, requestId}` and the header `X-Request-Id`.

- **Menu and cart:** countries, categories, products with modifiers and sets per country; `POST /cart/quote` prices a cart on the server and returns every line and the six totals.
- **Orders:** `POST /orders` in one transaction: price again, reserve the 30-minute slot of the café (`409 SLOT_FULL`), `Idempotency-Key` for double clicks, number `WR-XXXXXXXX`; with a token the order is linked to the account.
- **Time slots and bookings:** slots from opening to 30 minutes before closing with capacity 5, past and full slots unavailable; `POST /bookings` takes the smallest free table for 90 minutes (`409 NO_TABLE_AVAILABLE`).
- **Accounts and roles:** register and log in give a 24-hour JWT; 5 failed logins in 15 minutes give 429; deny by default: `/me` any user, `/staff` STAFF and ADMIN, `/reports` VIEWER and ADMIN, `/admin` ADMIN; another user's order gives 404. Demo users exist for every role.
- **Staff and admin:** staff move orders NEW → CONFIRMED → DONE or CANCELLED (which frees the slot) and see the bookings of a café; admins create and edit dishes and categories, set price and stock per country and hide dishes.
- **Reports:** sales by region (period) and by month (country, year), counted by order date without CANCELLED, each country in its own currency; one PDF with both charts (JFreeChart) and tables, and a CSV per report (RFC 4180, safe against CSV injection). JSON, CSV, PDF and the reference SQL are equal to the cent (`ReportConsistencyIntegrationTest`).
- **Payment (demo):** `POST /orders/{orderNumber}/payment` with test cards; no money moves.
- **Panko, the AI chat:** `POST /assistant/chat` streams the answer as server-sent events; the server sends the menu of the guest's city and language to the model (Claude or Gemini, chosen in the configuration), keeps no conversation and has a rate limit; dish names in the answer become dish cards.

## Quality
- Backend CI: unit and integration tests on PostgreSQL 16 and Spotless (Google Java Style) on every pull request.
- QA automation: about 150 Playwright API and E2E tests against the running app (checkout, slots, bookings, roles, reports, admin, payment, Panko) on every pull request.
- Frontend CI: TypeScript, ESLint with jsx-a11y and Prettier.
