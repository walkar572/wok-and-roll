# Test cases: admin catalog

Task #194 · Story #64 · Related tasks #178 (admin catalog API), #185 (admin page) · Asif Najafov (QA Manual), cases written by Maqsudbek Maxmudov · v0.1 · 29 November 2026

An admin changes products, categories, prices per country and stock. A change reaches the public menu at once. Hiding replaces deleting, so old orders keep their data. Two admins who save the same row get a version conflict instead of a silent overwrite. Only ADMIN may use the admin API and the admin page. The API rules are in `docs/api-contract.md` section 3.15 and section 8 (roles).

## Before the test

- Build from `dev`. Backend, database and frontend are running.
- The admin page is `/admin/menu` in the admin panel. Log in on `/admin/login`.
- Users (`wok-and-roll-back/README.md`, local use only): `admin@wokandroll.test` / `AdminDemo2026`, `viewer@wokandroll.test` / `ViewerDemo2026`, `staff@wokandroll.test` / `StaffDemo2026`, `customer@wokandroll.test` / `CustomerDemo2026`.
- Work on your own product: create one with a name that starts with `QA ` (for example `QA Admin 01`) so the seeded menu stays as it is. The automated test `menu.spec.js` ignores products whose name starts with `QA `.
- Rules from the contract:
  - Prices are per country, in the local currency, before VAT, `>= 0` with at most 2 decimals.
  - Every row has a `version`. A save with an old `version` gives 409 `VERSION_CONFLICT` and changes nothing.
  - A photo path starts with `/images/`.
  - Guest 401, CUSTOMER, STAFF and VIEWER 403, ADMIN 200.
- Tools: two browser windows (or a normal and a private window) for the two-tab cases, the DevTools Network tab, Swagger UI or `fetch` in the console for the API cases.

## Admin page

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-194-01 | List | All products of a country | Log in as admin. Open `/admin/menu`. Choose UZB, then GBR. | Every product of the country is listed, hidden ones too, with the category, the price in the local currency, in stock and on the menu. A product without a price in this country says "not sold here yet". |
| TC-194-02 | Create | New category | Press "New category". Enter `QA Category 01`, place in the menu `990`, shown. Save. | The category is created and can be chosen for a new dish. |
| TC-194-03 | Create | New dish | Press "New dish". Choose a category, enter `QA Admin 01`, a description, photo path `/images/edamame.png`, not shown. Save. | The dish is in the list as hidden, without a price. It is not in the public menu. |
| TC-194-04 | Create | Form rules | In "New dish" leave the name empty, enter a photo path `https://example.test/x.png`, and in "New category" a place `-1` and `1000`. | A short message next to each wrong field. Focus goes to the first wrong field. Nothing is saved. |
| TC-194-05 | Price | First price | For `QA Admin 01` enter `12000` and in stock. Save the row. | A short success text. The price is shown in UZS. |
| TC-194-06 | Price | Price rules | Enter `-1`, `10.123` and `abc`. Save. | "Enter a price like 45000 or 45000.50 (at most 2 decimals)." Nothing is saved. |
| TC-194-07 | Menu | Show it | Switch `QA Admin 01` to "on the menu". Open the public menu of UZB in another tab. | The dish is in the menu with the price 12,000.00 soʻm at once, without a restart. |
| TC-194-08 | Menu | New price and out of stock | Change the price to `13500.50` and clear "in stock". Save. Reload the public menu. | The menu shows the new price and "Out of stock". |
| TC-194-09 | Edit | Dish details | Press Edit on the row. Change the name, the description and the category. Save. | The dialog closes, the row shows the new values, the public menu shows them too. |
| TC-194-10 | Hide | Hide keeps old orders | Put the dish back in stock. As customer, order it once. As admin, hide it. Open the customer's My orders. | The menu does not show the dish. The old order still shows the dish name, the quantity and the price it was bought for. |
| TC-194-11 | Conflict | Two tabs, one row | Open `/admin/menu` in two windows as admin. Change the price of the same row in both. Save in window 1, then in window 2. | Window 2 shows "Someone else changed this dish. We reloaded the list; check it and try again." and the list is loaded again. The price of window 1 stays. |
| TC-194-12 | Conflict | Two tabs, dish details | Do TC-194-11 with the Edit dialog (description). | The same: the second save gets the conflict text and the first text stays. |
| TC-194-13 | Access | Other roles on the page | Log in on `/admin/login` as customer, then as staff and as viewer. Open `/admin/menu` by address. | Customer: "This account has no access to the admin panel" and no panel. Staff: sent back to Café orders. Viewer: sent back to Reports. The panel menu has no Menu link for them. |
| TC-194-14 | Keyboard | Forms by keyboard | Create a dish and save a price with Tab, Enter and Space only. Close the Edit dialog with Escape. | All fields and buttons can be reached, focus is visible, Escape closes the dialog and the focus goes back to the Edit button. |
| TC-194-15 | Widths | Widths | Repeat TC-194-01 and TC-194-03 at 320, 768 and 1200 px. | The table scrolls inside its own box. No cut text, no horizontal scroll of the page. |

## Admin API

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-194-16 | Access | Guest | Without a token: `GET /admin/products?country=UZB`, `GET /admin/categories`, `POST /admin/categories`, `PUT /admin/products/1/prices/UZB`. | 401 `UNAUTHORIZED` each time. |
| TC-194-17 | Access | CUSTOMER, STAFF, VIEWER | The same calls with each of these tokens. | 403 `FORBIDDEN` each time. Nothing is changed. |
| TC-194-18 | Create | Product without a price | `POST /admin/products?country=UZB` with `visible: false`. | 201, `price` is null, `visible` false. `GET /products?country=UZB` does not list it. |
| TC-194-19 | Price | Price reaches the menu | `PUT /admin/products/{id}/prices/UZB` with `12000`, in stock; then `PATCH` with `visible: true` and the `version`. | 200 and `version` + 1. The public menu has the product with price 12000 and `UZS` at once. |
| TC-194-20 | Conflict | Stale version | Send two `PATCH` with the same old `version`, then a `PUT` price with an old `priceVersion`. | First 200, second 409 `VERSION_CONFLICT`. The first value stays. The stale price is not saved. |
| TC-194-21 | Rules | Bad price and photo path | `PUT` price `-1` and `10.123`; `PATCH` `imageUrl` `https://example.test/x.png`. | 400 `VALIDATION_ERROR` with the field each time. |
| TC-194-22 | Hide | Hidden product and an old order | Order the product, then `PATCH` `visible: false`. Read the order with `GET /me/orders/{orderNumber}`. | The menu does not list it. The order has the same total and still has the product name. |

## Automated checks

These checks run on every pull request. They do not replace the manual page run below.

| Cases | Test | CI job |
|---|---|---|
| TC-194-16, 17 | `wok-and-roll-qa/automation/tests/api/admin-catalog.spec.js`: "only ADMIN may read or change the catalog: guest 401, other roles 403" | QA automation |
| TC-194-18 | `admin-catalog.spec.js`: "a new hidden product with a price stays out of the public menu" | QA automation |
| TC-194-19 | `admin-catalog.spec.js`: "showing it, a new price and out of stock reach the public menu at once" | QA automation |
| TC-194-20 | `admin-catalog.spec.js`: "a stale version gives 409 VERSION_CONFLICT and nothing is overwritten" | QA automation |
| TC-194-21 | `admin-catalog.spec.js`: "bad prices and image paths are rejected with field errors" | QA automation |
| TC-194-22 | `admin-catalog.spec.js`: "hiding the product removes it from the menu, but an old order keeps it" | QA automation |
| TC-194-13 | `automation/tests/e2e/admin-panel.spec.js`: "staff see only the café orders, a viewer only the reports", "a customer account has no access to the panel" | QA automation |
| TC-194-17 (other paths) | `automation/tests/api/roles.spec.js`: `/admin/products` for every role | QA automation |

## Run log

| Run | Date | Commit | Browser | Cases run | Passed | Failed | Notes |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
