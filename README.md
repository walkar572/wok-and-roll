# Wok & Roll

**Online ordering for a sushi and wok restaurant chain in 7 countries.**
ITPU Teamwork 2026, Team 12.

Guests choose a city, browse the menu, build a cart with regional prices and VAT, and order for
pickup or delivery at a chosen time. They can also book a table. Staff and admins get a role-based
panel with orders, bookings, the menu and sales reports (on screen, PDF and CSV).

Countries: Uzbekistan, Kazakhstan, Georgia, Ukraine, China, the United Kingdom, the United States.

---

## Contents

1. [Quick start: run the app in 6 steps](#quick-start-run-the-app-in-6-steps)
2. [Stop, restart and reset](#stop-restart-and-reset)
3. [Demo accounts](#demo-accounts)
4. [Something went wrong?](#something-went-wrong)
5. [Optional settings](#optional-settings)
6. [Security rules](#security-rules)
7. [Put it on a server](#put-it-on-a-server)
8. [What the app can do](#what-the-app-can-do)
9. [For developers](#for-developers)
10. [Credits](#credits)
11. [Team](#team)

---

## How it fits together

```mermaid
flowchart LR
  U[You in the browser] -->|localhost:5173| F[Website<br/>React + Vite]
  F -->|/api| B[Backend API<br/>Spring Boot, port 8080]
  B --> D[(Database<br/>PostgreSQL 16, port 5432)]
  B -.->|optional| AI[Claude or Gemini<br/>for Panko's chat]
```

| Part | What it is | Built with | Folder and guide |
|---|---|---|---|
| Website | What guests, staff and admins see | React 18, TypeScript, Vite, React Router, Radix, react-day-picker, MapLibre GL | [`wok-and-roll-front`](wok-and-roll-front/README.md) |
| Backend | The API: prices, orders, bookings, logins, reports | Java 21, Spring Boot 3.5, Spring Security (JWT), JdbcClient, Flyway, OpenPDF | [`wok-and-roll-back`](wok-and-roll-back/README.md) |
| Database | Stores menu, orders, bookings, users | PostgreSQL 16 | migrations in `wok-and-roll-back/src/main/resources/db/migration` |
| Tests | Automated browser and API tests, test documents | Playwright, axe-core | [`wok-and-roll-qa`](wok-and-roll-qa/README.md) |

---

## Quick start: run the app in 6 steps

You do not need to know Java or React. Docker runs the backend and the database for you.

### Step 1. Install two programs (once)

| Program | Why you need it | Download |
|---|---|---|
| **Docker Desktop** | Runs the database and the backend | https://www.docker.com/products/docker-desktop/ |
| **Node.js 22 LTS** (20 or newer works) | Runs the website | https://nodejs.org/ |
| Git (optional) | Downloads the code. You can use a ZIP file instead | https://git-scm.com/downloads |

After installing, **open Docker Desktop and wait until it says it is running.**

**How to open a terminal:**
- Windows: press the Start button, type `PowerShell`, press Enter.
- Mac: press Cmd + Space, type `Terminal`, press Enter.

Check that both programs work. Type each line and press Enter:

```sh
docker --version
node --version
```

You should see version numbers. `node` must say `v20` or higher.

### Step 2. Get the code

**Option A, with Git:**

```sh
git clone https://github.com/walkar572/wok-and-roll.git
cd wok-and-roll
```

**Option B, without Git:** on the repository page click the green **Code** button, then
**Download ZIP**. Unzip it and open a terminal in the unzipped folder.

This is the public copy of the team repository of ITPU Teamwork 2026, team 12.
`main` has the latest release, `dev` has the newest work.

### Step 3. Create the secret file `.env` (once)

The backend needs a secret key to sign logins. It will not start without it. Run **one** of these
in the project folder:

Mac, Linux or Git Bash:

```sh
echo "JWT_SECRET=$(openssl rand -base64 48)" > .env
```

Windows PowerShell:

```powershell
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
"JWT_SECRET=" + [Convert]::ToBase64String($b) | Out-File -Encoding ascii .env
```

This creates a file called `.env` next to `docker-compose.yml`. Git ignores it. **Never send it
to anyone and never commit it.**

### Step 4. Start the backend and the database

```sh
docker compose up --build
```

- The first start takes a few minutes (it downloads and builds everything). Later starts are fast.
- The backend is ready when this page answers: http://localhost:8080/api/health
- **Keep this terminal window open.** Closing it stops the backend.

### Step 5. Start the website

Open a **second** terminal window in the same project folder and run:

```sh
npm install
npm run dev
```

`npm install` is needed the first time and after you download new code.

### Step 6. Open the app

Go to **http://localhost:5173** in your browser.

- The shop: http://localhost:5173
- The staff and admin panel: http://localhost:5173/admin/login (use a [demo account](#demo-accounts))
- The API documentation (Swagger): http://localhost:8080/swagger-ui.html

The database already has the menu, 14 cafés, delivery zones, and a sales and booking history
from June to November 2026, so the reports and the admin panel have data from the first minute.

---

## Stop, restart and reset

| I want to... | Do this |
|---|---|
| Stop the app | Press `Ctrl + C` in both terminal windows, then run `docker compose down` |
| Start it again later | `docker compose up` in one window, `npm run dev` in another |
| Start after downloading new code | `docker compose up --build` and `npm install` then `npm run dev` |
| Delete all orders and start with fresh demo data | `docker compose down -v`, then `docker compose up --build` |

---

## Demo accounts

**Only for your own computer and the demo.** Never use them on a server that other people can
reach. They are created by the migration `V2026_11_19_0900__seed_demo_users.sql` (#151).

| Role | Email | Password | Can use |
|---|---|---|---|
| Admin | `admin@wokandroll.test` | `AdminDemo2026` | The whole admin panel: overview, orders, bookings, users, cafés, menu, café orders, reports |
| Staff | `staff@wokandroll.test` | `StaffDemo2026` | The panel with café orders and bookings, status changes |
| Viewer | `viewer@wokandroll.test` | `ViewerDemo2026` | The panel with reports, PDF and CSV |
| Customer | `customer@wokandroll.test` | `CustomerDemo2026` | My orders (already has a history) |

Staff log in at `/admin/login` (the account menu of the site links to it too). Guests can order
and book a table without an account.

---

## Something went wrong?

| What you see | What to do |
|---|---|
| `Set JWT_SECRET in .env` | Step 3 is missing, or `.env` is not in the main project folder (next to `docker-compose.yml`) |
| `Cannot connect to the Docker daemon` or `docker: command not found` | Open Docker Desktop and wait until it is running. Then try again |
| `port is already allocated` for **5432** | Another database uses that port. Mac/Linux: `DB_PORT=5433 docker compose up --build`. PowerShell: `$env:DB_PORT="5433"; docker compose up --build` |
| `port is already allocated` for **8080** | Another program (or a second copy of the backend) uses port 8080. Close it, then try again |
| The website opens but the menu is empty or shows an error | The backend is not running or is still starting. Check http://localhost:8080/api/health |
| `npm: command not found` or a Node error | Install Node.js 22 LTS and open a **new** terminal window |
| Data looks strange after many tests | Reset: `docker compose down -v`, then `docker compose up --build` |

Still stuck? Copy the last 20 lines of the terminal and ask in the team chat.

---

## Optional settings

All settings go in the same `.env` file as `JWT_SECRET`, one per line, for example
`GEMINI_API_KEY=...`. Restart with `docker compose up` after a change.

| Setting | Default | What it does |
|---|---|---|
| `JWT_SECRET` | none, **required** | Signs the login tokens. 32 characters or more |
| `GEMINI_API_KEY` | empty | Turns on Panko's AI chat with Google Gemini |
| `ANTHROPIC_API_KEY` | empty | Turns on Panko's AI chat with Claude (`sk-ant-...`) |
| `ASSISTANT_PROVIDER` | Claude, if both keys are set | Set `gemini` to use Gemini when both keys are set |
| `ASSISTANT_MODEL` | `claude-haiku-5-5`; for Gemini `gemini-3.1-flash-lite,gemini-3.5-flash-lite,gemini-flash-lite-latest` | The model. For Gemini a list separated by commas: the next model answers while one is overloaded, slow or out of its quota, and the guest waits 6 seconds at most |
| `ASSISTANT_EFFORT` | `low` (Claude), `minimal` (Gemini) | How hard the model thinks |
| `ASSISTANT_DAILY_LIMIT` | `300` | Questions a day on the whole site. After that the chat is off until midnight UTC. Each IP can also ask at most 20 questions in 10 minutes |
| `REAL_PRICES` | `true` | `false` keeps the demo price scale of the project plan (the tests use it). Works only on a new database (`docker compose down -v` first) |
| `DB_PORT` | `5432` | The port of the database on your computer |

**About the AI chat.** Without a key everything works, and Panko shows the way to the menu and
the booking instead of answering. The questions go to Google or Anthropic, so the chat tells the
guest not to type personal data. The server keeps no conversation and logs no text.

**About prices.** By default the menu has a price level a café would print: one factor per
country on the demo scale of the project plan, then rounded the way menus of that country print
prices (udon 48,000 soʻm in Tashkent, 2,590 ₸ in Almaty, £9.95 in London, $12.99 in Boston).
With `REAL_PRICES=false` a new database keeps the demo scale, as the backend tests and the QA CI do.

---

## Security rules

- **Never expose port 8080 to the internet.** If the app is deployed behind a reverse proxy, set
  `server.forward-headers-strategy=native` and `server.tomcat.remoteip.internal-proxies` to the
  proxy's IP only.
- Never commit `.env` or any API key. Git already ignores `.env`.
- The demo accounts are for local runs and the demo only.

---

## Put it on a server

**On AWS** (the scheme of the course: EC2 with Docker, the database on RDS, the passwords in
Secrets Manager): follow **[deploy/AWS.md](deploy/AWS.md)**, step by step in the AWS console. On the
server [`deploy/aws.sh`](deploy/aws.sh) does the rest: `setup`, `start`, `update`, `status`, `logs`,
`passwords`, `reset-db`, `stop`.

**On any one server with Docker** (the database in a container on the same machine):

```bash
git clone https://github.com/walkar572/wok-and-roll.git && cd wok-and-roll
cat > .env <<EOF
JWT_SECRET=$(openssl rand -base64 48)
DB_PASSWORD=$(openssl rand -hex 16)
EOF
# optional: GEMINI_API_KEY=... (Panko), SITE_ADDRESS=<host name> (HTTPS by Caddy, for example
# 3-120-45-67.sslip.io for the IP 3.120.45.67)
docker compose -f docker-compose.prod.yml up -d --build
```

[`docker-compose.prod.yml`](docker-compose.prod.yml) runs PostgreSQL, the API and Caddy
([`Caddyfile`](Caddyfile)), which serves the website, gets the HTTPS certificate and passes `/api`
to the API. Only ports 80 and 443 are open; the API takes the visitor's IP only from Caddy.
Give the demo accounts new passwords on a server others can reach (they are in this README).
A server that ran an older version of this repository needs a new database once:
`docker compose -f docker-compose.prod.yml down -v`.

---

## What the app can do

| Area | What works |
|---|---|
| Header | Stays at the top while the page scrolls (menu, city, language and cart always one tap away); soft rounded highlight on hover; on a phone a black menu grows out of the menu button, has the city switcher, and the language list and the menu never open over each other |
| Dark theme | A sun / moon button in the header (a row of the menu on a phone) switches between the light and the dark theme; the first visit follows the system setting, the choice is kept after that, and the page never flashes light on the way. Only the colour tokens change (`design-tokens.css`), so every page, the receipt and the admin panel follow; text keeps at least 4.5:1 contrast |
| City and language | Chosen apart and saved apart; the first visit is always Tashkent and English (UK), never All cities. The city switcher (Tashkent, Almaty, Tbilisi, Kyiv, Shanghai, London, Boston, each with its country and currency) changes the prices, the currency, the cafés and the delivery zones; its first item, All cities, shows all 14 cafés on one world map and city by city (each city with a button that chooses it; booking a table there chooses its city on the way), while the menu, the cart, checkout and booking show the city list instead of prices, so nothing can be ordered across cities; the language switcher (every language written in itself) changes only the texts: Uzbek, Kazakh, Georgian, Ukrainian, Chinese, English (UK), English (US) — dishes, messages, money and dates too, a 12-hour clock in American English; money has the sign of the currency (`£9.95`, `$12.99`, `2 590,00 ₸`); the sum has no sign, so its name (`48,000.00 soʻm`); the brand "Wok & Roll" and the "Wok. Roll." of the home title stay. The Kazakh, Georgian, Ukrainian and Chinese texts are not reviewed by a native speaker yet; the Uzbek ones are being checked by a native speaker in the team |
| Home | Red paper lanterns on threads that slowly go down and up over the first screen (also in the page margins; still with reduced motion, never in the way of a click); a slideshow of dishes from the menu with their price in the chosen country, the slide buttons in its bottom right corner (arrows, swipe, pause; it stops on hover and with reduced motion); the cafés of the chosen city on a map and in a list, with a city switcher above them, address, hours, "open now" in the café's time zone, phone and "Book a table" (the booking form opens with that café); the map credit "© OpenStreetMap" is always open, and if the map cannot load, the list of cafés stays and works; four favourite dishes |
| Footer | "Open on your phone": on a tablet or a computer a QR code of the page that is open (the menu, the cart, a booking...), so a guest continues on the phone; hidden on a phone. The address is `VITE_PUBLIC_SITE_URL` when the build has it (set it to the public address: a phone cannot open `localhost`), else the address the site is open at |
| Mascot | Panko, a red panda chef in the brand colours (SVG), in the corner of every page of the shop: he breathes, wags his striped tail, blinks, twitches his ears and tosses noodles in his wok over the fire with steam; he waves on hover, says hello once a visit, and on a click waves, tosses the wok and opens the chat with him. A round arrow button in the very corner tucks him away into it and brings him back (with a hello), and the choice is remembered; not in the admin panel; still with reduced motion and paused behind an open dialog; on a phone he stands at the end of the page, above the footer, so he never covers a button |
| Panko, the AI chat | A click on Panko opens a chat beside him (the whole screen on a phone): ask about dishes, sets, prices, cafés, hours, delivery or discounts in any of the 7 languages, or tap a ready question. The answer streams in as he writes it (Gemini or Claude, whichever key the server has) and knows only the real menu, prices and cafés of the chosen city; the dishes he recommends come as cards that open the dish to add it to the cart. He writes prices with the sign of the currency, like the site. Stop, try again, new chat; 20 questions per IP in 10 minutes and 300 a day on the whole site; a line under the input says that the questions go to Google or Anthropic and asks not to type personal data; the chat stays for the visit and is not saved on the server. Without an API key on the server he shows the way to the menu and the booking |
| Menu and cart | 31 dishes in 6 categories (sushi and rolls, sets, from the wok, sides, desserts, drinks); 7 roll sets 13–19 % cheaper than their dishes one by one (the card shows the saving, the dishes of the set and their price struck through); dish cards with the ingredients and the portion (pieces, grams, ml) that grow a little and light up on hover, regional prices and stock, modifiers that change the unit price, cart with a live counter, quantity validation; the cart has the dishes on the left and a receipt on the right (under them on a phone): the city, every dish with its quantity, the totals and the Checkout button |
| Checkout | Pickup café or delivery zone with a fee, date and 30-minute time slots (full and past slots disabled), validation with messages next to the fields (the phone hint shows a number of the chosen country), totals from the server on the same receipt, idempotent order placement; the success page and the order details show the receipt of the order (café address, number, time) |
| Payment (demo) | After the order (success page) or in My orders a new or confirmed order can be paid by card: a demo provider, no money moves; the test card `4242 4242 4242 4242` pays, `4000 0000 0000 0002` is declined. Only the card brand and the last 4 digits are kept. The order, the admin panel and the staff list show "Paid online"; an unpaid order is paid at the café or to the courier as before |
| Booking | Café, date (30 days ahead), time, 1–8 guests; the server picks the smallest free table; no double booking even for parallel requests |
| Accounts | Register, log in, log out, session expiry; My orders with paging and order details |
| Admin panel | Its own login (`/admin/login`) and screen with a dark side menu, without the shop's header; sections by role. Overview of the last 7, 30 or 90 days (orders, delivery share, bookings and guests, accounts, orders per day, orders by status, revenue per country, top dishes, latest orders); every order with filters (search, country, café, status, dates) and one order in full with its receipt and status buttons; every booking; every account with its role and orders; every café with its tables and today; the menu admin, café orders and reports. Filters are kept in the address; lists load page by page |
| Roles | Panel sections and routes by role (ADMIN everything, STAFF café orders, VIEWER reports, CUSTOMER no panel), the same rules on the server |
| Reports | Orders by country (period filter) and total by month (country and year filters), money tables, KPIs, Generate PDF with preview, Download PDF, Export CSV — the same numbers everywhere |
| Admin | Price, stock and visibility of every dish per country, with conflict detection |
| Staff | Orders and bookings of a café for a day, status changes (cancel frees the slot) |

---

## For developers

### Project map

```
wok-and-roll/
├── wok-and-roll-front/   Website (React + TypeScript)        → its README
├── wok-and-roll-back/    API and database migrations (Java)  → its README
├── wok-and-roll-qa/      Automated tests and test documents  → its README
├── docs/                 API contract, architecture, plans, decision and change logs
├── docker-compose.yml    Database + backend in Docker
├── package.json          npm workspace: runs the website from the root folder
└── HOW-WE-WORK.md        Branches, board, reviews, bugs
```

### Checks before a pull request

```sh
npm run lint     # ESLint (with jsx-a11y) and Prettier, website
npm run build    # TypeScript and Vite build

cd wok-and-roll-back
mvn verify           # unit tests and Spotless (Google Java Style)
CI=true mvn verify   # also the integration tests; needs PostgreSQL on localhost:5432
```

### Automatic checks on GitHub (CI)

| Workflow | What it checks | When it runs |
|---|---|---|
| Frontend CI | Install, lint, TypeScript and Vite build | Pull requests and pushes to `dev` and `main` that change the website |
| Backend CI | `mvn verify` with PostgreSQL: tests and code style | Pull requests and pushes to `dev` and `main` that change the backend |
| QA automation | All Playwright E2E and API tests in Chromium and Firefox | Pull requests to `dev` and `main` that change the website, backend or tests, and by hand (Actions → QA automation → Run workflow) |

### Branches and releases

- Work happens on a branch off `dev`, then a pull request into `dev` with one approval.
  Details: [HOW-WE-WORK.md](HOW-WE-WORK.md).
- `main` only takes release pull requests from `dev` (one approval, all checks green).
- Releases are tagged on `main`, for example `v1.0.0-rc1`.

### Documentation

| Document | What is in it |
|---|---|
| [API contract](docs/api-contract.md) | Every endpoint, request and response |
| [Architecture](docs/architecture.md) | How the parts are built and why |
| [ERD](wok-and-roll-back/docs/erd.md) | The database tables |
| [Pricing](wok-and-roll-back/docs/pricing.md) | How totals, VAT, discounts and fees are calculated |
| [Auth](wok-and-roll-back/docs/auth.md) | Logins, tokens and roles |
| [Technical write-up](docs/technical-write-up.md) | The project explained in one document |
| [Decision log](docs/decision-log.md) and [Change log](docs/change-log.md) | What we decided and what changed in the plan |
| [Use cases](docs/use-cases.md) and [MVP plan](docs/mvp-plan.md) | What we set out to build |
| [How we work](HOW-WE-WORK.md) | Board columns, branches, reviews, bug flow |

---

## Credits

Dish photos live in `wok-and-roll-front/public/images` (512 × 512 PNG, the dish on a cream
background where the photo allows it). Until a file is there, the dish shows a neutral
placeholder; a photo can be replaced by a file with the same name. Twenty-five photos are free stock
photos under the [Pexels license](https://www.pexels.com/license/), cropped and, where the table
allowed it, put on the cream background:
[California roll](https://www.pexels.com/photo/sushi-roll-on-white-ceramic-plate-10692544/),
[set for two](https://www.pexels.com/photo/close-up-photo-of-sushi-served-on-table-248444/),
[teriyaki noodles](https://www.pexels.com/photo/close-up-of-chicken-noodles-dish-24738507/),
[edamame](https://www.pexels.com/photo/close-up-of-fresh-edamame-beans-in-bowl-28460867/),
[Philadelphia roll](https://www.pexels.com/photo/sushi-on-ceramic-plate-3620705/),
[dragon roll](https://www.pexels.com/photo/plate-of-sushi-858496/),
[crunchy shrimp roll](https://www.pexels.com/photo/plate-of-sushi-343870/),
[chicken ramen](https://www.pexels.com/photo/top-view-of-a-bowl-of-ramen-20802552/),
[beef yakisoba](https://www.pexels.com/photo/photo-of-food-on-a-white-plate-6718705/),
[spicy egg fried rice](https://www.pexels.com/photo/close-up-of-a-bowl-of-kimchi-fried-rice-with-an-egg-24738523/),
[chicken karaage](https://www.pexels.com/photo/fried-chicken-1860202/),
[spring rolls](https://www.pexels.com/photo/fried-spring-rolls-and-dumplings-on-top-of-tray-218769/),
[peanuts](https://www.pexels.com/photo/close-up-photo-of-a-bowl-full-of-roasted-groundnuts-on-brown-wooden-table-2112789/),
[mochi ice cream](https://www.pexels.com/photo/mochi-ice-cream-on-the-wooden-tray-6645975/),
[matcha cheesecake](https://www.pexels.com/photo/sliced-cake-on-black-plate-1860209/),
[matcha latte](https://www.pexels.com/photo/a-glass-of-matcha-latte-8004562/),
[jasmine tea](https://www.pexels.com/photo/cup-of-aromatic-jasmine-tea-served-on-table-in-garden-7138780/),
[salmon sashimi](https://www.pexels.com/photo/sushi-on-a-wooden-bowl-8472633/),
[mango sticky rice](https://www.pexels.com/photo/mango-and-rice-with-dipping-sauce-on-a-white-plate-19856579/),
[Philadelphia set](https://www.pexels.com/photo/36772661/),
[salmon set](https://www.pexels.com/photo/7719911/),
[dragon set](https://www.pexels.com/photo/20570605/),
[classic set](https://www.pexels.com/photo/17894270/),
[party set](https://www.pexels.com/photo/36317039/),
[lunch combo](https://www.pexels.com/photo/2098085/).

The café map on the home page uses [MapLibre GL](https://maplibre.org/) with free vector tiles
from [OpenFreeMap](https://openfreemap.org/) (no API key). Map data © OpenStreetMap
contributors; the attribution is shown on the map.

---

## Team

| Name | Role |
|---|---|
| Maksudbek Makhmudov | Team Lead |
| Guzal Khikmatova | Deputy Team Lead |
| Komronkhon Islamov | UI/UX Designer |
| Serhii Shevchenko | Frontend |
| Abdulaziz Azizov | Backend |
| Timur Nasirdinov | Backend |
| Nodir Makhkamov | Backend |
| Asif Najafov | QA (manual) |
| Khumoyunmirzo Makhsudov | QA (automation) |
