# QA: wok-and-roll-qa

**Playwright (E2E and API) · axe-core (accessibility) · test strategy, plan and test cases**

Everything that proves the app works: automated browser and API tests, manual test documents,
and the shared numbers every test checks against.

**Owners:** Asif (`MasterSuazuz`, manual) · Khumoyunmirzo (`humoyunmirzo-code`, automation)

Both use the same test cases. If one person is away, the other can continue.

---

## Contents

1. [What is in this folder](#what-is-in-this-folder)
2. [Run the automated tests on your computer](#run-the-automated-tests-on-your-computer)
3. [Useful test commands](#useful-test-commands)
4. [What the tests cover](#what-the-tests-cover)
5. [Tests on GitHub (CI)](#tests-on-github-ci)
6. [Manual testing](#manual-testing)
7. [Found a bug?](#found-a-bug)

---

## What is in this folder

| Folder | What is in it | Owner |
|---|---|---|
| [`automation/`](automation/) | Playwright project: E2E tests (`tests/e2e`), API tests (`tests/api`), config | Khumoyunmirzo |
| [`manual/`](manual/) | Test strategy and test plan | Asif |
| [`test-cases/`](test-cases/) | Test cases, one file per user story | Both |
| [`test-data/`](test-data/) | Shared expected numbers: golden pricing examples | Both |
| [`docs/`](docs/) | QA decision log | Both |

---

## Run the automated tests on your computer

You need everything from [steps 1 to 3 of the main README](../README.md#quick-start-run-the-app-in-6-steps)
(Docker Desktop, Node.js, the code and the `.env` file). You will use **three terminal windows**,
all opened in the main project folder.

> **The tests write to the database.** They place orders, book tables and fill time slots.
> Run them only on your own local database, and reset it afterwards (step 1 shows how).

### Step 1. Start the backend with demo prices (window 1)

The tests expect the demo price scale, so start from an empty database with `REAL_PRICES=false`:

Mac, Linux or Git Bash:

```sh
docker compose down -v
REAL_PRICES=false docker compose up --build
```

Windows PowerShell:

```powershell
docker compose down -v
$env:REAL_PRICES="false"; docker compose up --build
```

`docker compose down -v` deletes the old data. Wait until http://localhost:8080/api/health answers.

### Step 2. Build and start the website the way the tests expect it (window 2)

```sh
npm install
npm run build
npm run preview --prefix wok-and-roll-front -- --host 127.0.0.1
```

The tests open the built website on **http://127.0.0.1:4173**, not the `npm run dev` one.

### Step 3. Run the tests (window 3)

```sh
cd wok-and-roll-qa/automation
npm ci
npx playwright install chromium firefox
npx playwright test
```

- `npm ci` and `npx playwright install` are needed only the first time (on Linux use
  `npx playwright install --with-deps chromium firefox`).
- A full run is about 260 tests and takes around 7 to 10 minutes.
- At the end you see `N passed`. Any `failed` line names the test and the file.

See the results as a web page:

```sh
npx playwright show-report
```

When you are done, stop windows 1 and 2 with `Ctrl + C` and run `docker compose down -v` to reset
the database.

---

## Useful test commands

Run them in `wok-and-roll-qa/automation`.

| I want to... | Command |
|---|---|
| Run everything (Chromium and Firefox) | `npx playwright test` |
| Run only in Chromium (faster) | `npm run test:chromium` |
| Run one file | `npx playwright test tests/e2e/checkout.spec.js` |
| Run tests whose name contains a word | `npx playwright test -g "booking"` |
| Watch the browser while it tests | `npx playwright test --headed` |
| Step through tests in a visual tool | `npx playwright test --ui` |
| Open the last report | `npx playwright show-report` |

**Settings** (environment variables, all optional): `API_BASE_URL` (default
`http://127.0.0.1:8080`) and `ADMIN_PASSWORD`, `STAFF_PASSWORD`, `VIEWER_PASSWORD`,
`CUSTOMER_PASSWORD` (default: the [demo passwords](../README.md#demo-accounts)).

Firefox runs only the guest flows (checkout, booking, booking form, page widths). The API tests
and the tests that fill time slots run once, in Chromium.

---

## What the tests cover

**E2E (in the browser), `automation/tests/e2e`:**

| Area | Test files |
|---|---|
| City, language, theme | `country-switch`, `city-language`, `all-cities`, `theme`, `header` |
| Home and cafés | `smoke`, `home-cafes`, `map`, `mascot`, `phone-qr`, `panko-chat` |
| Menu and cart | `cart-add`, `cart-update-remove` |
| Checkout and slots | `checkout`, `checkout-slots`, `checkout-booking-errors`, `error-messages`, `payment` |
| Booking | `booking`, `booking-form` |
| Accounts and roles | `auth`, `admin-panel` |
| Reports | `report-consistency` (screen, PDF and CSV show the same numbers) |
| Accessibility and layout | `a11y`, `a11y-panel` (axe WCAG 2.1 AA, keyboard, 200% zoom), `responsive` (320, 768, 1200 px) |

**API, `automation/tests/api`:** `menu`, `cafes`, `time-slots`, `orders`, `quote-example-mapping`,
`payment`, `bookings`, `auth`, `roles`, `my-orders`, `staff-status`, `admin-catalog`,
`admin-panel`, `reports`, `report-numbers`, `assistant`.

**Rule:** expected prices come from [`test-data/`](test-data/), never from numbers typed into a
test.

---

## Tests on GitHub (CI)

The **QA automation** workflow builds the website, starts the backend with a fresh database
(`REAL_PRICES=false`), and runs all tests in Chromium and Firefox.

| When | How |
|---|---|
| Automatically | On every pull request into `dev` or `main` that changes the website, the backend or the tests |
| By hand | GitHub → **Actions** → **QA automation** → **Run workflow** → choose the branch |

If it fails, open the run and download the **playwright-report** and **backend-log** files at
the bottom of the page. A pull request is merged only when the run is green.

---

## Manual testing

| Document | What it is |
|---|---|
| [Test strategy](manual/test-strategy.md) | What we test, how and why |
| [Test plan](manual/test-plan.md) | The plan for testing this project |
| [Test cases](test-cases/) | Steps and expected results per story: country switch (50), menu (51), modifiers (52), cart validation (54), pricing matrix (55), place order (56), checkout validation (57), pickup, delivery and slots (58 to 60), login (61), table booking (62), reports (63, 64), admin catalog (65) |
| [Pricing examples](test-data/README.md) | The golden numbers. Backend tests, Playwright tests and the manual price matrix all read the same file. Change it only with a pull request reviewed by QA **and** Timur |

---

## Found a bug?

**Bugs are not files.** Every bug is a GitHub issue made with the **Bug report** form.

1. Open **Issues → New issue → Bug report**.
2. Write the steps, what you expected and what happened. Add a screenshot.
3. Add the **request id** from the `X-Request-Id` response header (browser DevTools → Network),
   so the backend team finds the log line at once.
4. Make the bug a sub-issue of the story, assign the developer and add the `severity:` label.

Full flow: [HOW-WE-WORK.md](../HOW-WE-WORK.md), section 6.
