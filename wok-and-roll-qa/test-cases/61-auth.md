# Test cases: register, log in, log out and session expiry

Task #192 · Related tasks #134 (auth API, on dev), #179 (auth pages, Serhii) · Asif Najafov (QA Manual) · v0.1 · 25 November 2026

The guest creates an account, logs in, logs out and loses the session after the token expires. The API rules are in `docs/api-contract.md` sections 3.11, 3.12 and 4. API cases can run now. UI cases run after page #179 is merged.

## Before the test

- Build from `dev`. Backend, database and frontend are running. `JWT_SECRET` is set in `.env`.
- Browsers: Chrome and Firefox. Widths: 320, 768 and 1200 px. If Firefox is not available, write "Chrome only".
- Demo users (`wok-and-roll-back/README.md`, local use only): `customer@wokandroll.test` / `CustomerDemo2026`, `staff@wokandroll.test` / `StaffDemo2026`, `viewer@wokandroll.test` / `ViewerDemo2026`, `admin@wokandroll.test` / `AdminDemo2026`.
- Rules from the contract:
  - Register: email valid, at most 255 characters, saved in lower case. Taken email: 409 `EMAIL_TAKEN` (field `email`). Password 8 to 72 characters. Full name required, at most 150 characters. Phone optional, at most 30 characters. The role is always CUSTOMER.
  - Login: a wrong email and a wrong password give the same 401 `INVALID_CREDENTIALS` message.
  - 5 failed logins for one email from one IP in 15 minutes give 429 `TOO_MANY_ATTEMPTS` with `Retry-After`. A good login resets the counter.
  - Token: JWT HS256, valid 24 hours, claims `sub`, `role`, `email`, `iat`, `exp`, `iss` = "wok-and-roll", `aud` = "wok-and-roll-web". No refresh token.
  - The frontend keeps the token in `localStorage` key `wr.auth` and drops it when `exp` has passed. Logout deletes the token. On 401 the frontend deletes the token, shows "Please log in again" and opens Log in. The cart stays.
  - `GET /me` returns id, email, fullName, phone and role. Never the password hash.
- Tools: DevTools (Network and Application tabs). The browser console with `fetch` for API cases. Do not run the 429 cases on a demo user you need later: it is locked for 15 minutes. Use a new test user for them.
- Do not use real passwords. Use only test data.

## Register: API

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-192-01 | Register API | Good registration | `POST /auth/register` with a new email, password `secret123`, full name, phone. | 201. The body has `token` and `role` = CUSTOMER. |
| TC-192-02 | Register API | Role is always CUSTOMER | Send the same request with an extra field `"role": "ADMIN"`. | 201 and `role` is CUSTOMER. `GET /me` also shows CUSTOMER. |
| TC-192-03 | Register API | Email in lower case | Register with `Test.User@Mail.UZ`. Then log in with `test.user@mail.uz`. | Register 201. Login 200. `GET /me` shows the email in lower case. |
| TC-192-04 | Register API | Taken email | Register the same email again. Also try the same email in other letter case. | 409 `EMAIL_TAKEN`, field `email`. No second account is created. |
| TC-192-05 | Register API | Bad email | Send `abc`, `a@`, `@mail.uz`, empty, and an email longer than 255 characters. | 400 `VALIDATION_ERROR` with the field `email` each time. |
| TC-192-06 | Register API | Password length | Send passwords with 7, 8, 72 and 73 characters. | 7 and 73: 400, field `password`. 8 and 72: 201 (use a new email each time). |
| TC-192-07 | Register API | Full name | Send an empty name, a name with 150 characters and a name with 151 characters. | Empty and 151: 400, field `fullName`. 150: 201. |
| TC-192-08 | Register API | Phone | Send no phone, a phone with 30 characters and one with 31 characters. | No phone: 201. 30: 201. 31: 400, field `phone`. |
| TC-192-09 | Register API | Password not in answer | Register, then call `GET /me`. Read both bodies. | No password and no hash anywhere in the answers. |

## Login: API

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-192-10 | Login API | Good login | Log in as `customer@wokandroll.test`. | 200 with `token` and `role` = CUSTOMER. |
| TC-192-11 | Login API | Each role | Log in as staff, viewer and admin. | 200. The `role` is STAFF, VIEWER and ADMIN. |
| TC-192-12 | Login API | Same message | Log in with a wrong password. Then with an email that does not exist. | Both: 401 `INVALID_CREDENTIALS`, the same message. The text does not say which part is wrong. |
| TC-192-13 | Login API | Too many attempts | With a new test user, send 5 wrong logins. Then send the 6th, also with the right password. | The 6th gives 429 `TOO_MANY_ATTEMPTS` and the header `Retry-After` with a number of seconds (about 900). |
| TC-192-14 | Login API | Counter reset | With another new test user, send 4 wrong logins, then 1 good login, then 4 wrong logins. | No 429. The good login reset the counter. |
| TC-192-15 | Login API | Other user not locked | After TC-192-13, log in as a different user from the same computer. | 200. The lock is for one email. |
| TC-192-16 | Login API | Login ignores a bad token | Send a login with the header `Authorization: Bearer abc`. | The login works as normal (200 or 401 by the password), not 401 `UNAUTHORIZED` because of the token. |

## Token and `/me`: API

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-192-17 | Token | Claims | Log in. Decode the token (jwt.io or the console). | Header `alg` is HS256. Claims `sub`, `role`, `email`, `iat`, `exp`. `iss` is "wok-and-roll" and `aud` is "wok-and-roll-web". `exp` minus `iat` is 24 hours. |
| TC-192-18 | `/me` | Good token | `GET /me` with the token. | 200. Fields id, email, fullName, phone, role. |
| TC-192-19 | `/me` | No token | `GET /me` without the header. | 401 `UNAUTHORIZED`. The header `WWW-Authenticate: Bearer` is there. |
| TC-192-20 | `/me` | Broken token | Change one letter in the signature. Send it. | 401 `UNAUTHORIZED`. |
| TC-192-21 | `/me` | Algorithm none | Make a token with `alg` "none" and no signature. Send it. | 401 `UNAUTHORIZED`. |
| TC-192-22 | `/me` | Wrong issuer or audience | Sign a token with a wrong `iss` or a wrong `aud` (use a different secret in a test tool, so the signature is also wrong; note this in the result). | 401 `UNAUTHORIZED`. |
| TC-192-23 | `/me` | Expired token | Use an expired token (ask the developer for a start with `JWT_TTL_HOURS` very small, or use a saved old token). | 401 `UNAUTHORIZED`. |
| TC-192-24 | `/me` | Bad token on a public endpoint | `GET /products?country=UZB` with `Authorization: Bearer abc`. | 401 `UNAUTHORIZED`, as in the contract (a bad token is never treated as a guest). |
| TC-192-25 | Roles | Role table | With a token of each role call `/me`, `/staff/orders`, `/reports/sales-by-region` (valid dates) and `/admin/...` (any admin path). Also call each without a token. | Follows the table in section 8: guest 401 everywhere protected. CUSTOMER: `/me` 200, others 403. STAFF: staff 200, reports 403. VIEWER: reports 200, staff 403. ADMIN: all 200. |

## Pages (after #179)

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-192-26 | Register page | Good registration | Open Register. Fill all fields with good data. Send. | The user is logged in and sees the account state (name or Log out). The token is in `localStorage` key `wr.auth`. |
| TC-192-27 | Register page | Field errors | Send an empty form. Then bad email, short password, long name. | A short message is shown next to each wrong field. Texts are clear, no raw error code. Focus goes to the first wrong field. |
| TC-192-28 | Register page | Taken email | Register an email that exists. | A message about the email is shown next to the email field. No other data is lost in the form. |
| TC-192-29 | Login page | Good login | Log in as the customer. | The user is logged in. The header shows the account state. The user goes to the page they wanted or to the home page. |
| TC-192-30 | Login page | Wrong password | Log in with a wrong password, then with an unknown email. | The same short message in both cases. No hint about which part is wrong. |
| TC-192-31 | Login page | Too many attempts | With a test user, fail 5 times, then a 6th time. | The text says "Too many attempts, try again in N minutes" with a time from `Retry-After`. The button does not allow a fast repeat, or the message stays clear. |
| TC-192-32 | Login page | Password field | Look at the password input. Press the show/hide button if it exists. | The characters are hidden by default. The field has the correct `autocomplete` and type. |
| TC-192-33 | Keyboard | Forms by keyboard | Fill and send Register and Login with Tab, Enter and Space only. | All fields and buttons can be reached. Focus is visible. Enter sends the form. |
| TC-192-34 | Logout | Log out | Log in, then press Log out. Look at `localStorage`. | The key `wr.auth` is gone. The header shows Log in again. `/me` pages are not available. |
| TC-192-35 | Logout | Back button | After logout press the browser Back button. | The private page is not shown again with old data. The user sees Log in or a guest state. |
| TC-192-36 | Logout | Cart stays | Add a dish to the cart as a guest. Log in. Log out. | The cart still has the dish after login and after logout. |
| TC-192-37 | Session | Reload keeps login | Log in. Reload the page (F5). | The user is still logged in. |
| TC-192-38 | Session | Two tabs | Log in in tab 1. Open tab 2. Log out in tab 1. Reload tab 2. | Tab 2 shows the guest state after the reload (the token is gone). |
| TC-192-39 | Session | Expired token on page load | Log in. In DevTools change `exp` in the saved token to a past time (or save an old token in `wr.auth`). Reload. | The frontend drops the token. The user is a guest. No error page. |
| TC-192-40 | Session | 401 while working | Log in. Replace the saved token with a broken one. Open a page that calls `/me`. | The token is deleted, the text "Please log in again" is shown, Log in opens. The cart stays. |
| TC-192-41 | Session | Checkout as customer | Log in. Place an order. Open My orders. | The order is in the list. Without login the order is not linked to the account. |
| TC-192-42 | Token safety | No token in URL | Log in and use the app. Look at the Network tab URLs and the address bar. | The token is never in a URL or query string. |
| TC-192-43 | Responsive | Widths | Repeat TC-192-26, 29 and 34 at 320, 768 and 1200 px. | Forms and header are usable. No text is cut, no horizontal scroll. |

## Run log

Fill after each run (date, commit, browser, result, bug link).

| Run | Date | Commit | Browser | Cases run | Passed | Failed | Notes |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
