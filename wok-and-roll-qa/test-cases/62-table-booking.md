# Test cases: table booking

Task #191 · Related tasks #174 (booking API), #183 (booking page) · Asif Najafov (QA Manual) · v0.1 · 25 November 2026

The guest books a table in a café. Booking rules are not checkout rules: the date, the time step, the guests and the table logic are different. The API rules are in `docs/api-contract.md` section 3.10. API cases run after #174 is on dev. UI cases run after page #183 is merged.

## Before the test

- Build from `dev`. Backend, database (with the `btree_gist` exclusion constraint) and frontend are running. Seed data for the 5 countries is loaded.
- Browsers: Chrome and Firefox. Widths: 320, 768 and 1200 px.
- Rules from the contract:
  - Fields: `cafeId`, `date`, `time`, `guests`, `contactName`, `contactPhone`, `contactEmail` (optional), `comment` (optional). Contact rules are the same as in checkout (section 3.9).
  - Date: from today to 30 days ahead, in the time zone of the café. Wrong date: 400 `PAST_DATE` or `VALIDATION_ERROR`.
  - Time: `HH:mm`, 30-minute step, from `opensAt` to 90 minutes before `closesAt`. For today the time must be at least 60 minutes from now (`PAST_DATE`).
  - Guests: whole number from 1 to 8. For more than 8 the text says "For more than 8 guests, please call the café".
  - A booking lasts 90 minutes. Each café has tables for 2, 4, 6 and 8 seats. The server takes the smallest free table with enough seats.
  - No free table: 409 `NO_TABLE_AVAILABLE`, text "No table for 4 guests at 19:30. Please choose another time." Nothing is saved.
  - No double booking, even with two requests at the same time.
  - `Idempotency-Key` works as in orders: same key and same body gives the same answer, same key and other body gives 422 `IDEMPOTENCY_KEY_REUSED`. With a token the booking is linked to the user.
  - Success body: `bookingNumber` (`BK-` and 8 characters), `status` CONFIRMED, `cafe`, `date`, `time`, `endTime`, `guests`, `tableSeats`, `contactName`.
- Tools: DevTools Network tab, the console with `fetch`, two browsers for the parallel cases. A database client for the table checks (ask the developer for access or the SQL results).
- Test data only. Phone `+998901234567`, name `Test Guest`.

## Booking: API

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-191-01 | Good booking | Basic booking | `POST /bookings` for café 1, a date 3 days ahead, time 19:30, 4 guests. | 201. `bookingNumber` starts with `BK-`. `status` CONFIRMED. `time` 19:30, `endTime` 21:00, `tableSeats` 4. |
| TC-191-02 | Tables | Smallest table | Book 1 guest, 2 guests, 3, 5, 7 and 8 guests (different times or days). | `tableSeats` is 2, 2, 4, 6, 8 and 8. The smallest free table is used. |
| TC-191-03 | Guests | Limits | Send guests 0, 1, 8, 9 and 2.5 and "abc". | 1 and 8: 201. 0, 9, 2.5 and "abc": 400 `VALIDATION_ERROR`, field `guests`. |
| TC-191-04 | Guests | More than 8 | Send 9 guests. | The message says "For more than 8 guests, please call the café". |
| TC-191-05 | Date | Today and 30 days | Book with the date today (time at least 60 minutes ahead) and with the date today + 30 days. | Both 201. |
| TC-191-06 | Date | Out of range | Book yesterday and today + 31 days. | 400 (`PAST_DATE` or `VALIDATION_ERROR`). Nothing is saved. |
| TC-191-07 | Date | Bad format | Send `2026-13-40`, `21.11.2026`, an empty date. | 400 `VALIDATION_ERROR`, field `date`. |
| TC-191-08 | Date | Café time zone | For a café with another time zone (KAZ, GEO, UKR, CHN), book "today" near midnight in the café. | The rules use the date and time of the café, not of the server. Write the café time and the result. |
| TC-191-09 | Time | 30-minute step | Send 19:15, 19:31 and 19:30. | 19:15 and 19:31: 400, field `time`. 19:30: 201. |
| TC-191-10 | Time | First and last time | For a café that is open 10:00 to 22:00 send 10:00, 09:30, 20:30 and 21:00. | 10:00 and 20:30 (90 minutes before closing): 201. 09:30 and 21:00: 400. |
| TC-191-11 | Time | Today, less than 60 minutes | Book for today with a time 30 minutes from now. | 400 `PAST_DATE`. 60 minutes or more from now: 201. |
| TC-191-12 | Time | Bad format | Send `7:30 pm`, `19:30:00`, empty. | 400, field `time`. |
| TC-191-13 | Café | Unknown café | Send `cafeId` 9999 and 0. | 400 `UNKNOWN_CAFE`. |
| TC-191-14 | Café | Inactive café | Ask the developer to deactivate a café, then book it. | 400 `UNKNOWN_CAFE`. |
| TC-191-15 | Contact | Contact rules | Send an empty name, a bad phone, a bad email, a comment longer than the limit (same rules as checkout, section 3.9). | 400 with the field name in `fields`. Valid optional email and comment: 201. |
| TC-191-16 | Contact | Email and comment optional | Send `contactEmail` null and no comment. | 201. |
| TC-191-17 | Full | No table | Fill all tables for one café at 19:30 (for example all tables of 8 seats), then book 8 guests at 19:30. | 409 `NO_TABLE_AVAILABLE`, text "No table for 8 guests at 19:30. Please choose another time." Nothing is saved. |
| TC-191-18 | Overlap | 90 minutes | Book a table for 4 at 19:30. Book 4 guests at 20:30 and at 21:00 (same café, other tables are full). | 20:30: 409 (overlaps until 21:00). 21:00: 201 (the first booking ends at 21:00; the end is not included). |
| TC-191-19 | Overlap | Bigger table used | All tables of 4 are taken at 19:30. Book 4 guests at 19:30. | 201 with `tableSeats` 6 (the next free bigger table). |
| TC-191-20 | Parallel | Same last table | Send two bookings for the last table at the same time (two tabs or two `fetch` calls with `Promise.all`). | One gets 201, the other 409. Not two 201. The database has one booking for that table and time. |
| TC-191-21 | Parallel | Many requests | Send 10 requests at once for a café with 3 free tables for the same time. | Not more than the number of free tables get 201. No 500 error. |
| TC-191-22 | Idempotency | Same key, same body | Send one booking twice with the same `Idempotency-Key`. | The same answer, the same `bookingNumber`. One row in the database. |
| TC-191-23 | Idempotency | Same key, other body | Send the same key with another time. | 422 `IDEMPOTENCY_KEY_REUSED`. |
| TC-191-24 | Auth | With token | Book with a customer token. | 201. The booking is linked to the user (check in the database). |
| TC-191-25 | Auth | Bad token | Book with `Authorization: Bearer abc`. | 401. The API does not treat the user as a guest. |
| TC-191-26 | Auth | Guest | Book without a token. | 201. |
| TC-191-27 | Orders | Separate from orders | Book a table. Look at slot capacity for the same café and time in checkout. | Booking does not use order slots. The slot capacity does not change. |

## Booking page (after #183)

| ID | Area | Title | Steps | Expected result |
|---|---|---|---|---|
| TC-191-28 | Page | Open the page | Open the booking page for each country. | The cafés of the country are shown. The first café is chosen. The form matches Figma (ask Komronkhon for the frame ids). |
| TC-191-29 | Page | Date field | Open the date picker. Try today, today + 30 and today + 31. | Days before today and after today + 30 cannot be chosen. |
| TC-191-30 | Page | Time list | Choose a café and a date. Look at the times. | The times are 30 minutes apart from opening to 90 minutes before closing. For today the times less than 60 minutes ahead are not available. |
| TC-191-31 | Page | Guests | Choose 1, 8 and try to enter 9 or 0. | 1 to 8 only. For more than 8 the page shows the "please call the café" text, with no error code. |
| TC-191-32 | Page | Good booking | Fill all fields and send. | A success view shows the booking number, the café, the date, the time, the end time, the guests and the table. |
| TC-191-33 | Page | Field errors | Send an empty form, then wrong phone and email. | A short message is next to each wrong field. Focus goes to the first wrong field. |
| TC-191-34 | Page | No table | Book a time that is full (as in TC-191-17). | The text from the API is shown near the time field. The user can choose another time. The form data is not lost. |
| TC-191-35 | Page | Double click | Press the send button two times quickly. | Only one booking is created. The button is disabled while sending. |
| TC-191-36 | Page | Change country | Fill the form, then change the country. | The café is cleared and the cafés of the new country are loaded. The old time is cleared. |
| TC-191-37 | Page | Server error | Block `POST /bookings` in DevTools or stop the backend. Send. | A clear short text is shown. No raw error text. The form data stays. |
| TC-191-38 | Page | Logged-in user | Log in as the customer and book. | The name and phone may be filled from the account. The booking is linked to the user. |
| TC-191-39 | Page | Keyboard | Use Tab, Enter and Space only. | All parts can be reached, focus is visible, Enter sends. |
| TC-191-40 | Page | Widths | Repeat TC-191-32 at 320, 768 and 1200 px. | No cut text, no horizontal scroll. |

## Run log

| Run | Date | Commit | Browser | Cases run | Passed | Failed | Notes |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
