# Test cases: reports page, PDF and CSV

Task #187 · Related tasks reports API (sections 3.16 to 3.19), reports page and downloads · Asif Najafov (QA Manual) · v0.2 · 29 November 2026 (Maqsudbek Maxmudov: 7 countries, the admin panel address, the reference SQL, VIEWER cannot edit, automated checks)

Staff with the VIEWER or ADMIN role see sales reports on the web page and download them as PDF and CSV. The API rules are in `docs/api-contract.md` sections 3.16, 3.17, 3.18, 3.19 and 8. Whether the numbers are equal in the web page, the PDF, the CSV and the database is tested in task #188 (file 64).

## Before the test

- Build from `dev`. Backend, database and frontend are running. The report seed from Timur (#171) is loaded, so there are orders in several countries and months. Also place 2 or 3 new orders yourself.
- Browsers: Chrome and Firefox. Widths: 320, 768 and 1200 px.
- The reports page is `/admin/reports` in the admin panel (contract v1.3). The old address `/reports` leads there. A viewer logs in on `/admin/login`.
- Users (`wok-and-roll-back/README.md`, local use only): `viewer@wokandroll.test` / `ViewerDemo2026`, `admin@wokandroll.test` / `AdminDemo2026`, `staff@wokandroll.test` / `StaffDemo2026`, `customer@wokandroll.test` / `CustomerDemo2026`.
- Rules from the contract:
  - Access: guest 401. CUSTOMER and STAFF 403. VIEWER and ADMIN 200. This is for JSON, PDF and CSV.
  - `sales-by-region`: `from` and `to` required, format `YYYY-MM-DD`, `from` not after `to`, at most 366 days (both days count). Orders: `order_date` in the period and status not CANCELLED.
  - `regions` has always all 7 countries in the order of `GET /countries`, with zeros when there are no orders. Each country is in its own currency. There is no sum across countries, except `totalOrders`. `averageCheck` = total / orders, 2 decimals, `0.00` with no orders.
  - `sales-by-month`: `country` (one of the 7 codes) and `year` (2024 to next year). `months` has 12 entries. The `totals` block is the year.
  - PDF: `Content-Type: application/pdf`, A4 portrait, header "Wok & Roll · Sales report" with filters and generated time, section 1 by region with chart and table, section 2 by month with KPIs, chart and table of 12 months, footer "page x of y". All four parameters are required. File name `wok-and-roll-sales_2026-11-01_2026-11-30_UZB-2026.pdf`.
  - CSV: UTF-8, header row, comma, CRLF, `.` as decimal point, money with 2 decimals, no thousands separator, no currency sign, quotes doubled in text cells. A text cell that starts with `=`, `+`, `-`, `@`, tab or CR gets a leading `'`. File names `wok-and-roll-sales-by-region_FROM_TO.csv` and `wok-and-roll-sales-by-month_UZB_2026.csv`.
  - Downloads in the frontend use `fetch` with the `Authorization` header and a Blob. The token is never in a URL.
- Tools: DevTools Network tab, the console with `fetch`, a PDF viewer, a text editor for CSV (also open the CSV in Excel or Google Sheets once).
- Use local test data only.

## Reference SQL

The expected numbers come from the database, not from the page. Q1 is the query of the contract (section 3.16). Q2 is the same query by month for one country and year (section 3.17). Both run as they are in the backend test `ReportConsistencyIntegrationTest`. Run them with `docker compose exec db psql -U wokroll wokroll` (the default user and database of `docker-compose.yml`) and put the filter values in place of `:from`, `:to`, `:country` and `:year`. `averageCheck` is `total / orders`, half up to 2 decimals, `0.00` when `orders` is 0.

Q1, sales by region (TC-187-07, 08, 09, 13, 14, 15, 17):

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

Q2, sales by month (TC-187-18, 19, 22, 23):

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

## Access: API

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-187-01 | Access | Guest | Call `sales-by-region`, `sales-by-month`, `sales.pdf` and both `.csv` without a token. | 401 `UNAUTHORIZED` each time. |
| TC-187-02 | Access | Customer | Same calls with a customer token. | 403 each time. |
| TC-187-03 | Access | Staff | Same calls with a staff token. | 403 each time. |
| TC-187-04 | Access | Viewer | Same calls with a viewer token and good parameters. | 200 each time. |
| TC-187-05 | Access | Admin | Same calls with an admin token. | 200 each time. |
| TC-187-06 | Access | Bad token | Same calls with `Bearer abc`. | 401. |

## Sales by region: API

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-187-07 | Region | Good request | `from=2026-11-01&to=2026-11-30`. | 200. `regions` has 7 items in the order UZB, KAZ, GEO, UKR, CHN, GBR, USA. Each has orders, subtotal, vat, discount, deliveryFee, total, averageCheck. `totalOrders` is the sum of `orders`. Every number equals query Q1 (Reference SQL) to the cent. |
| TC-187-08 | Region | Empty period | Choose a period with no orders (for example 2024-01-01 to 2024-01-31). | 200. All 7 countries are present, every number is 0.00 and `averageCheck` is 0.00. `totalOrders` is 0. |
| TC-187-09 | Region | One day | `from` equals `to`. | 200. Orders of that day only (both days are included). |
| TC-187-10 | Region | 366 days | A period of 366 days, then 367 days. | 366: 200. 367: 400 `VALIDATION_ERROR`. |
| TC-187-11 | Region | From after to | `from=2026-11-30&to=2026-11-01`. | 400 `VALIDATION_ERROR`. |
| TC-187-12 | Region | Missing or bad dates | No `from`, no `to`, `2026-13-01`, `01.11.2026`, `abc`. | 400 `VALIDATION_ERROR` with the field name. |
| TC-187-13 | Region | Cancelled orders | Ask the developer to cancel one order (or use a cancelled seed order). Run the report before and after. | The cancelled order is not counted. New, confirmed and done orders are counted. Q1 gives the same numbers. |
| TC-187-14 | Region | New order at once | Note `orders` for a country. Place a new order for today. Run the report again. | `orders` is higher by 1 and the money grows by the order values. |
| TC-187-15 | Region | Average check | Pick a country with orders. Calculate total / orders by hand. | The result equals `averageCheck`, rounded half up to 2 decimals. |
| TC-187-16 | Region | Own currency | Look at `currency` for each country. | UZS, KZT, GEL, UAH, CNY, GBP and USD (as in `GET /countries`). No converted sum between countries. |
| TC-187-17 | Region | Date edge | Place an order on the last day of a month and one on the first day of the next month. Use periods around them. | Each order is in the right period by `order_date`. |

## Sales by month: API

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-187-18 | Month | Good request | `country=UZB&year=2026`. | 200. `months` has 12 entries (1 to 12). `totals` is the sum of the months. Every month equals query Q2 (Reference SQL) to the cent. |
| TC-187-19 | Month | Months without orders | Look at months with no orders. | The entry is there with zeros. |
| TC-187-20 | Month | Years | Send 2023, 2024, this year, next year and next year + 1. | 2023 and next year + 1: 400. 2024, this year, next year: 200. |
| TC-187-21 | Month | Country | Send each of the 7 codes, then `XXX`, `uzb` and empty. | The 7 codes: 200 with the right currency. Others: 400 `VALIDATION_ERROR`. Write the result for `uzb` (lower case). |
| TC-187-22 | Month | Totals check | Add the 12 months by hand for orders and total. | The sums equal `totals`. |
| TC-187-23 | Month | Month by order date | Place an order dated near a month end. | The order is in the month of its `order_date`, not of the creation time. |

## PDF and CSV: API

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-187-24 | PDF | Good PDF | Download `sales.pdf` with all 4 parameters. | 200. `Content-Type: application/pdf`. `Content-Disposition` with `attachment` and the file name `wok-and-roll-sales_FROM_TO_COUNTRY-YEAR.pdf`. The file opens. |
| TC-187-25 | PDF | Page layout | Open the PDF. | A4 portrait. The header is "Wok & Roll · Sales report" with the filters and the generated time (UTC). Section 1 has a chart and a table. Section 2 has KPIs, a chart and a table of 12 months. The footer shows "page x of y" on every page. |
| TC-187-26 | PDF | Missing parameter | Remove one of the four parameters, each time. | 400 `VALIDATION_ERROR` each time. |
| TC-187-27 | PDF | Same rules | Send `from` after `to`, a period of 367 days, and `year` 2023. | 400 as in the JSON endpoints. |
| TC-187-28 | PDF | Zero data | Download for a period and country with no orders. | A valid PDF with zeros, not an error and not an empty file. |
| TC-187-29 | PDF | Text and money | Look at the numbers. | Money has exactly 2 decimals. Text is not cut. Country names are correct. |
| TC-187-30 | CSV | Region CSV | Download `sales-by-region.csv`. | 200. `Content-Type: text/csv; charset=UTF-8`. File name `wok-and-roll-sales-by-region_FROM_TO.csv`. The header is `country,countryName,currency,orders,subtotal,vat,discount,deliveryFee,total,averageCheck`. 7 data rows. |
| TC-187-31 | CSV | Month CSV | Download `sales-by-month.csv`. | The header is `month,orders,subtotal,vat,discount,deliveryFee,total,averageCheck`. 12 data rows, months like `2026-01`. |
| TC-187-32 | CSV | Format | Open the raw file in a text editor. | Line ends are CRLF. The decimal point is `.`. Money has 2 decimals. No thousands separator and no currency sign. |
| TC-187-33 | CSV | Open in a spreadsheet | Open both files in Excel or Google Sheets. | Columns are split correctly. Numbers are numbers. No broken characters. |
| TC-187-34 | CSV | Injection | Ask the developer to set a café or country name to `=1+1` in the test database (or check the code and the unit tests). Download. | A text cell that starts with `=`, `+`, `-`, `@`, tab or CR has a leading `'`. If no text can be changed, write "checked in unit tests" with the test name. |
| TC-187-35 | CSV | Quotes and commas | Same as above with a name that has a comma and a quote. | The cell is in quotes and inner quotes are doubled. |
| TC-187-36 | CSV | Errors | Send bad parameters to both CSV endpoints. | 400 with the same rules as the JSON endpoints. |

## VIEWER can read, cannot edit

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-187-52 | Access | Viewer cannot change data | With a viewer token send `PATCH /api/v1/admin/products/{id}`, `POST /api/v1/admin/products`, `PUT /api/v1/admin/products/{id}/prices/UZB` and `PATCH /api/v1/staff/orders/{orderNumber}` with a good body. | 403 `FORBIDDEN` each time. Nothing is changed: the product and the order are the same as before. |
| TC-187-53 | Page access | Viewer sees reports only | Log in as viewer on `/admin/login`. Open `/admin/menu`, `/admin/cafe-orders` and `/admin/users` by address. Look at the reports page. | Each address leads back to `/admin/reports`. The panel menu has only Reports. The reports page has filters and downloads only, no button that changes data. |

## Reports page

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-187-37 | Page access | Guest | Open `/admin/reports` without login (the old address `/reports` leads there). | The panel login opens with `next=%2Fadmin%2Freports`. After login the user comes back to the reports. No report data is loaded before login. |
| TC-187-38 | Page access | Customer and staff | On `/admin/login` log in as customer, then as staff. Then open `/admin/reports` by address. | Customer: the login page says "This account has no access to the admin panel" and no panel opens. Staff: the panel sends the user back to Café orders, and the panel menu has only Café orders. No request to `/reports` in the Network tab. |
| TC-187-39 | Page access | Viewer and admin | Log in as viewer, then as admin. | The page opens and shows data. The panel menu of the viewer has only Reports. |
| TC-187-40 | Page | Default view | Open the page. | Default filters are set and visible. The region table shows 7 countries. The region chart shows `orders` per country. The month chart shows `total` per month in the country currency. |
| TC-187-41 | Page | Filters | Change the dates, the country and the year. | The data reloads. The numbers match the API answer for the same filters (look at the Network tab). |
| TC-187-42 | Page | Filter errors | Choose `from` after `to`, an empty date, a period longer than 366 days. | A short text is shown next to the filter. No raw error. The old data is not shown as if it were the new result. |
| TC-187-43 | Page | Empty data | Choose a period with no orders. | Zeros are shown, charts do not crash, the text is clear. |
| TC-187-44 | Page | Currency | Look at the money columns and the chart labels. | Each row shows its own currency. The page never adds numbers of different currencies. |
| TC-187-45 | Page | Loading and error | Slow down the network (DevTools throttle), then block the report request. | A loading state is shown, then the data. For the blocked request a short error text and a retry. |
| TC-187-46 | Page | Generate PDF | Press Generate PDF. | The PDF opens or downloads with the current filters. The token is not in the URL. |
| TC-187-47 | Page | Download CSV | Press the CSV buttons for both reports. | Two files download with the right names. |
| TC-187-48 | Page | Double click | Press Generate PDF two times quickly. | No crash. The button shows a loading state. |
| TC-187-49 | Page | Session ends | Make the token invalid (as in TC-192-40) and press Generate PDF. | The text "Please log in again" and Log in. No broken download. |
| TC-187-50 | Page | Keyboard | Use Tab, Enter and Space only. | Filters and buttons can be reached and used. Focus is visible. The charts have a text alternative or the table gives the same data. |
| TC-187-51 | Page | Widths | Open the page at 320, 768 and 1200 px. | Tables scroll inside their own box if needed. No text is cut. Charts are readable. |

## Automated checks

These checks run on every pull request. They do not replace the manual run below, but a manual run can skip a case that is green here and write "automated" in Notes.

| Cases | Test | CI job |
|---|---|---|
| TC-187-01 to 05 | `automation/tests/api/reports.spec.js`: "guests get 401, CUSTOMER and STAFF get 403, VIEWER and ADMIN get every report" | QA automation |
| TC-187-07, 15, 16 | `reports.spec.js`: "sales by region: all countries, the seed in every one, sums and average check by the rules" | QA automation |
| TC-187-08, 19, 28 | `reports.spec.js`: "a period without orders gives zeros in the JSON and the CSV, not an error"; `ReportConsistencyIntegrationTest` (empty February 2025) | QA automation, Backend CI |
| TC-187-07, 18 with Q1 and Q2 | `ReportConsistencyIntegrationTest`: JSON, CSV and PDF text equal Q1 and Q2 for July 2026, June to August 2026, February 2025, UZB 2026 and KAZ 2026 | Backend CI |
| TC-187-11, 20, 21, 27, 36 (part) | `reports.spec.js`: "wrong filters give 400 with the standard error, for JSON, CSV and PDF" | QA automation |
| TC-187-18, 22 | `reports.spec.js`: "sales by month: 12 months, zeros before the seed, totals are the sum of the months" | QA automation |
| TC-187-24, 30, 31 | `reports.spec.js`: "the PDF and the CSV come as files with the names of the contract" | QA automation |
| TC-187-25, 29 | `SalesPdfRendererTest`, `SalesChartsTest` | Backend CI |
| TC-187-32, 34, 35 | `CsvFormatTest`, `ReportCsvRendererTest` | Backend CI |
| TC-187-38, 53 | `automation/tests/e2e/admin-panel.spec.js`: "staff see only the café orders, a viewer only the reports", "a customer account has no access to the panel" | QA automation |
| TC-187-41, 46 | `automation/tests/e2e/report-consistency.spec.js` | QA automation |
| TC-187-52 | `admin-catalog.spec.js`: "only ADMIN may read or change the catalog"; `staff-status.spec.js` (VIEWER 403) | QA automation |

## Run log

| Run | Date | Commit | Browser | Cases run | Passed | Failed | Notes |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
