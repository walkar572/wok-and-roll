# Test cases: web, PDF, CSV and database give the same numbers

Task #188 · Related tasks #187 (reports), #171 (report seed, Timur) · Asif Najafov (QA Manual) · v0.2 · 29 November 2026 (Maqsudbek Maxmudov: 7 countries, the month query, the panel address, automated checks)

The contract says: PDF = web = CSV (section 3.18), and the numbers are sums of the saved order values (section 3.16). This test compares four sources for the same filters: the web page, the PDF, the CSV and a database query. Do it after Timur's seed (#171) is merged.

## Before the test

- Build from `dev`. The seed from #171 is loaded. Backend, database and frontend are running.
- Log in on `/admin/login` as `viewer@wokandroll.test` / `ViewerDemo2026` (local test user). The reports page is `/admin/reports`.
- Use the same filters for all four sources. Test sets:
  - Set A: `from=2026-11-01`, `to=2026-11-30`, `country=UZB`, `year=2026`.
  - Set B: the whole year, `from=2026-01-01`, `to=2026-12-31`, `country=KAZ`, `year=2026`.
  - Set C: a period with no orders (2024-01-01 to 2024-01-31), `country=CHN`, `year=2024`.
  - Set D: one day with orders, `country=GEO`.
  - Set E: a period with orders in all 7 countries and `country=UKR`.
- Database query for the regions (contract section 3.16). Run it with `docker compose exec db psql -U wokroll wokroll` (the default user and database of `docker-compose.yml`). Replace `:from` and `:to` with the dates:

```sql
SELECT c.code, count(o.id) AS orders,
       coalesce(sum(o.subtotal), 0) AS subtotal, coalesce(sum(o.vat_amount), 0) AS vat,
       coalesce(sum(o.discount_amount), 0) AS discount, coalesce(sum(o.delivery_fee), 0) AS delivery_fee,
       coalesce(sum(o.total), 0) AS total
FROM country c
LEFT JOIN customer_order o
       ON o.country_id = c.id AND o.order_date BETWEEN :from AND :to AND o.status <> 'CANCELLED'
GROUP BY c.id, c.code
ORDER BY c.id;
```

- Database query for the months (contract section 3.17). It gives all 12 months, with zeros for months without orders. Replace `:country` and `:year`:

```sql
SELECT m.month, count(o.id) AS orders,
       coalesce(sum(o.subtotal), 0) AS subtotal, coalesce(sum(o.vat_amount), 0) AS vat,
       coalesce(sum(o.discount_amount), 0) AS discount, coalesce(sum(o.delivery_fee), 0) AS delivery_fee,
       coalesce(sum(o.total), 0) AS total
FROM generate_series(1, 12) AS m(month)
LEFT JOIN customer_order o
       ON o.country_id = (SELECT id FROM country WHERE code = :country)
      AND extract(YEAR FROM o.order_date) = :year
      AND extract(MONTH FROM o.order_date) = m.month
      AND o.status <> 'CANCELLED'
GROUP BY m.month
ORDER BY m.month;
```

- Tools: a spreadsheet (copy the four sources into one sheet and compare with a formula), a PDF viewer with text copy. For the PDF numbers read them one by one from the table (or use `pdftotext -layout`).
- The numbers must be equal to the cent. Do not round by hand. If a number is different, write the four values and the filters in the bug.
- Use only local test data.

## Same numbers in four sources

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-188-01 | Region | Web = API | Open the reports page with Set A. Compare the region table with `GET /reports/sales-by-region` for the same filters (Network tab). | Every number in the table equals the JSON. Same order of countries. |
| TC-188-02 | Region | Web = database | Run the SQL query for Set A. Compare orders, subtotal, VAT, discount, delivery fee and total with the web table. | All values are equal for all 7 countries. |
| TC-188-03 | Region | CSV = web | Download the region CSV for Set A. Compare every row with the web table. | The same rows and numbers. The CSV has no thousands separator, so compare the values, not the look. |
| TC-188-04 | Region | PDF = web | Download the PDF for Set A. Compare Section 1 (table) with the web table. | The same numbers for every country. The chart bars match the `orders` values. |
| TC-188-05 | Region | Average check | In each source calculate total / orders for each country. | The result equals `averageCheck` in the web, the CSV and the PDF (2 decimals, half up). |
| TC-188-06 | Region | Total orders | Compare `totalOrders` (web header or JSON) with the sum of `orders` in the database and in the PDF. | Equal. |
| TC-188-07 | Month | Web = API | Open the month report for UZB 2026 (Set A). Compare the 12 months with `GET /reports/sales-by-month`. | Every month and the `totals` equal the JSON. |
| TC-188-08 | Month | Web = database | Run the monthly SQL for UZB 2026. Compare every month. | All 12 months are equal. Months with no orders show zeros in the web and no row (or zeros) in the database. |
| TC-188-09 | Month | CSV = web | Download the month CSV for Set A. Compare the 12 rows and the totals. | The same numbers. The month is written like `2026-01`. |
| TC-188-10 | Month | PDF = web | Compare Section 2 of the PDF (KPIs and 12-month table) with the web page. | The same numbers. The KPIs equal the `totals`. The chart bars match the `total` per month. |
| TC-188-11 | Month | Totals line | Add the 12 months by hand in a spreadsheet. | The sums equal `totals` in all four sources. |
| TC-188-12 | Set B | Whole year, KAZ | Repeat TC-188-01 to TC-188-11 for Set B. | All sources are equal. |
| TC-188-13 | Set C | No orders | Repeat the checks for Set C. | All sources show zeros, 7 countries, 12 months, `averageCheck` 0.00. The PDF and the CSV are valid. |
| TC-188-14 | Set D | One day | Repeat the region checks for Set D. | All sources are equal. The orders of other days are not counted. |
| TC-188-15 | Set E | All countries | Repeat the region checks for Set E and the month checks for UKR. | All sources are equal for all 7 countries. |

## Special data

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-188-16 | Cancelled | Cancelled orders | Count the cancelled orders in the seed (database). Compare the report orders with the count of all orders minus cancelled. | Cancelled orders are not in any source. |
| TC-188-17 | Status | New, confirmed, done | Count the orders by status in the database for Set A. | NEW, CONFIRMED and DONE are all in the numbers. |
| TC-188-18 | Order date | Edge days | Find orders on the first and the last day of the period and a day outside it. | The edge days are in. The outside days are out. This is the same in all sources. |
| TC-188-19 | Saved values | Old orders are not priced again | Change a dish price in the admin catalog or the database (ask the developer; on a test copy only). Run the report again. | The numbers of old orders do not change. They are sums of the saved values. |
| TC-188-20 | New order | A fresh order | Place a new order for today in UZB. Run the four sources again. | All four sources grow by the same order values (subtotal, VAT, discount, fee, total). |
| TC-188-21 | Money format | Decimals | Look for a value with a long decimal part in the database. Compare with the other sources. | Every source shows exactly 2 decimals and the same rounded value. No `e` notation, no `0.1+0.2` effects. |
| TC-188-22 | Currency | Own currency | Look at the currency in the web, the CSV and the PDF for each country. | The same currency code in all sources. No sum across currencies in any source. |
| TC-188-23 | Time zone | Generated time | Compare the generated time in the PDF with the clock (UTC) and with `generatedAt` in the JSON. | The same time within a minute, and it is written as UTC. |
| TC-188-24 | Filters | PDF filters | Compare the filters shown in the PDF header with the filters used. | They are the same (from, to, country, year). |
| TC-188-25 | Many pages | Long PDF | Use Set B with the most data. Check all pages. | Page numbers "page x of y" are right on each page. No table row is cut between pages. |

## Automated checks

The same comparison runs on every pull request. It does not replace the manual run below; it shows early when a source drifts.

| Sources | Test | CI job |
|---|---|---|
| JSON, CSV and PDF text = database (Q1 and Q2), July 2026, June to August 2026, February 2025 (empty), UZB 2026 and KAZ 2026 | `wok-and-roll-back/.../report/pdf/ReportConsistencyIntegrationTest.java` | Backend CI |
| Seed orders follow the price formula; no cancelled order in the numbers | `wok-and-roll-back/.../seed/SeedOrdersFollowThePriceFormulaIntegrationTest.java` | Backend CI |
| Web page = API, CSV saved from the page = web table, year line and KPIs = API, PDF request with the page filters (TC-188-01, 03, 05 to 07, 09 to 11) | `wok-and-roll-qa/automation/tests/e2e/report-consistency.spec.js` | QA automation |
| CSV = JSON, sums and average check by the rules | `wok-and-roll-qa/automation/tests/api/reports.spec.js` | QA automation |

## Recorded numbers

Task #188 asks for the numbers of three region filter sets and two month filter sets in a table. They come from QA automation run #204 (29 November 2026, commit `6e1f0cf`, PR #281), printed by `automation/tests/api/report-numbers.spec.js`. In the same run the JSON and the CSV of every set were equal row by row, and the reports page showed exactly the API numbers (`e2e/report-consistency.spec.js`). In Backend CI, `ReportConsistencyIntegrationTest` checks the same sets (July 2026, June to August 2026, February 2025, UZB 2026 and KAZ 2026) against the reference SQL and the PDF text. So for these sets web = API = CSV = PDF = database, to the cent. No difference was found, so no bug was logged.

The numbers are on the demo price scale, as in CI (`REAL_PRICES=false`). On a database with `V2026_11_27_1000__realistic_prices.sql` every money value moves with the factor of its country, so the money columns there are different. The periods are closed and the seed is fixed, so every database on the demo scale gives these numbers.

### Set 1, one month: by region, 2026-07-01 to 2026-07-31

| Country | Currency | Orders | Subtotal | VAT | Discount | Delivery fee | Total | Average bill |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| UZB | UZS | 50 | 10210.00 | 1531.50 | 358.91 | 525.00 | 11907.59 | 238.15 |
| KAZ | KZT | 46 | 8283.50 | 1656.70 | 348.21 | 295.00 | 9886.99 | 214.93 |
| GEO | GEL | 47 | 7574.00 | 908.88 | 226.38 | 410.00 | 8666.50 | 184.39 |
| UKR | UAH | 35 | 5643.50 | 451.48 | 198.71 | 160.00 | 6056.27 | 173.04 |
| CHN | CNY | 46 | 9619.50 | 1731.51 | 387.19 | 330.00 | 11293.82 | 245.52 |
| GBR | GBP | 103 | 21715.50 | 4343.10 | 1132.90 | 765.00 | 25690.70 | 249.42 |
| USA | USD | 99 | 35610.50 | 2492.93 | 2183.95 | 795.00 | 36714.48 | 370.85 |

Orders in all countries: 426.

### Set 2, three months: by region, 2026-06-01 to 2026-08-31

| Country | Currency | Orders | Subtotal | VAT | Discount | Delivery fee | Total | Average bill |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| UZB | UZS | 128 | 25190.00 | 3778.50 | 917.73 | 1135.00 | 29185.77 | 228.01 |
| KAZ | KZT | 138 | 27252.00 | 5450.40 | 1072.40 | 975.00 | 32605.00 | 236.27 |
| GEO | GEL | 118 | 18913.50 | 2269.62 | 575.12 | 910.00 | 21518.00 | 182.36 |
| UKR | UAH | 122 | 18871.50 | 1509.72 | 574.93 | 990.00 | 20796.29 | 170.46 |
| CHN | CNY | 134 | 30104.50 | 5418.81 | 1188.81 | 1285.00 | 35619.50 | 265.82 |
| GBR | GBP | 325 | 90238.00 | 18047.60 | 5648.25 | 2425.00 | 105062.35 | 323.27 |
| USA | USD | 328 | 114755.00 | 8033.53 | 6971.04 | 2710.00 | 118527.49 | 361.36 |

Orders in all countries: 1293.

### Set 3, a period without orders: by region, 2025-02-01 to 2025-02-28

| Country | Currency | Orders | Subtotal | VAT | Discount | Delivery fee | Total | Average bill |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| UZB | UZS | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| KAZ | KZT | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| GEO | GEL | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| UKR | UAH | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| CHN | CNY | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| GBR | GBP | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| USA | USD | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |

Orders in all countries: 0.

### Set 4, months of UZB 2026 (UZS)

| Month | Orders | Subtotal | VAT | Discount | Delivery fee | Total | Average bill |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2026-01 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-02 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-03 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-04 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-05 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-06 | 33 | 6232.00 | 934.80 | 214.58 | 190.00 | 7142.22 | 216.43 |
| 2026-07 | 50 | 10210.00 | 1531.50 | 358.91 | 525.00 | 11907.59 | 238.15 |
| 2026-08 | 45 | 8748.00 | 1312.20 | 344.24 | 420.00 | 10135.96 | 225.24 |
| 2026-09 | 42 | 9034.00 | 1355.10 | 337.72 | 550.00 | 10601.38 | 252.41 |
| 2026-10 | 42 | 8659.00 | 1298.85 | 317.96 | 400.00 | 10039.89 | 239.05 |

Currency UZS. Only closed months are listed.

### Set 5, months of KAZ 2026 (KZT)

| Month | Orders | Subtotal | VAT | Discount | Delivery fee | Total | Average bill |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2026-01 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-02 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-03 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-04 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-05 | 0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| 2026-06 | 44 | 9503.50 | 1900.70 | 383.64 | 375.00 | 11395.56 | 258.99 |
| 2026-07 | 46 | 8283.50 | 1656.70 | 348.21 | 295.00 | 9886.99 | 214.93 |
| 2026-08 | 48 | 9465.00 | 1893.00 | 340.55 | 305.00 | 11322.45 | 235.88 |
| 2026-09 | 39 | 8213.50 | 1642.70 | 350.35 | 425.00 | 9930.85 | 254.64 |
| 2026-10 | 42 | 6426.50 | 1285.30 | 223.28 | 410.00 | 7898.52 | 188.06 |

Currency KZT. Only closed months are listed.

## Result table

Copy one row per case and per set. Add the four values when a number is different.

| Case | Set | Web | PDF | CSV | Database | Result | Bug |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

## Run log

| Run | Date | Commit | Seed version | Cases run | Passed | Failed | Notes |
|---|---|---|---|---|---|---|---|
| 1 | 2026-11-29 | `6e1f0cf` | V2026_11_26_2000 and V2026_11_26_2145, demo scale | Sets 1 to 5 (automated) | 5 | 0 | QA automation run #204, see "Recorded numbers". Automated run; the manual run of TC-188-01 to 25 is still open. |
| 2 | | | | | | | |
