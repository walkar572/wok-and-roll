# Wok & Roll

Teamwork 2026, Team 12. A web app for a sushi and wok restaurant chain in seven countries
(Uzbekistan, Kazakhstan, Georgia, Ukraine, China, the United Kingdom, the United States): menu with modifiers and roll sets, cart and checkout with
regional prices and VAT, pickup or delivery with time slots, table booking, accounts with order
history, role-based tools for staff and admins, and sales reports with PDF and CSV export.

| Part | Stack | Folder |
|---|---|---|
| Frontend | React 18, TypeScript, Vite, React Router, Radix, react-day-picker, MapLibre GL | [`wok-and-roll-front`](wok-and-roll-front) |
| Backend | Java 21, Spring Boot 3.5, Spring Security (JWT), JdbcClient, Flyway, OpenPDF | [`wok-and-roll-back`](wok-and-roll-back) |
| Database | PostgreSQL 16 | migrations in `wok-and-roll-back/src/main/resources/db/migration` |
| QA | Playwright API and E2E tests, test cases | [`wok-and-roll-qa`](wok-and-roll-qa) |

Docs: [API contract](docs/api-contract.md) · [Architecture](docs/architecture.md) ·
[ERD](wok-and-roll-back/docs/erd.md) ·
[Pricing](wok-and-roll-back/docs/pricing.md) · [How we work](HOW-WE-WORK.md)

## Run it locally

You need Docker and Node.js 20 or newer.

```sh
# 1. Backend and database (from the repository root). Once: a random JWT secret in .env
echo "JWT_SECRET=$(openssl rand -base64 48)" > .env
# Optional, for Panko's AI chat: an Anthropic or a Google Gemini API key in the same .env
# (never commit it)
echo "GEMINI_API_KEY=..." >> .env          # or ANTHROPIC_API_KEY=sk-ant-...
docker compose up --build          # API on http://localhost:8080, Swagger on /swagger-ui.html

# 2. Frontend (a second terminal, from the repository root)
npm install
npm run dev                         # http://localhost:5173, /api is proxied to :8080
```

Port 5432 busy? `DB_PORT=5433 docker compose up --build`.
Without a key everything works, and Panko shows the way to the menu and the booking instead of
answering. With both keys Claude is used, unless `ASSISTANT_PROVIDER=gemini`. The models are the
small, fast ones: `ASSISTANT_MODEL` (default `claude-haiku-5-5`; for Gemini a list separated by
commas, default `gemini-3.1-flash-lite,gemini-3.5-flash-lite,gemini-flash-lite-latest`: the next
model answers while one is overloaded, slow or out of its quota, and the guest waits 6 seconds at
most) and `ASSISTANT_EFFORT` (Claude effort, default `low`; Gemini thinking level, default
`minimal`) can be set in `.env` too. Every IP may ask 20 questions in 10 minutes, and the whole
site `ASSISTANT_DAILY_LIMIT` questions a day (default 300); after that the chat is off until
midnight UTC. The questions go to Google or Anthropic, so the chat tells the guest not to type
personal data; the server keeps no conversation and logs no text.
The database starts with the menu at a price level a café would print (one factor per country on
the demo scale of the project plan, then rounded the way the menus of that country print prices:
udon 48,000 soʻm in Tashkent, 2,590 ₸ in Almaty, £9.95 in London, $12.99 in Boston; with
`REAL_PRICES=false` a new database keeps the demo scale, as the backend tests and the QA CI do),
cafés, delivery zones, a sales history from June to November 2026 and a booking history, so the reports and
the admin panel have data at once.

**Never expose port 8080 to the internet.** If the app is deployed behind a reverse proxy, set
`server.forward-headers-strategy=native` and `server.tomcat.remoteip.internal-proxies` to the
proxy's IP only.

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

### Demo accounts (dev only)

Only for local runs and the demo: the users of #151, created by the migration
`V2026_11_19_0900__seed_demo_users.sql`. Never use them on a server that others can reach.

| Role | Email | Password | Can use |
|---|---|---|---|
| Admin | `admin@wokandroll.test` | `AdminDemo2026` | the whole admin panel: overview, orders, bookings, users, cafés, menu, café orders, reports |
| Staff | `staff@wokandroll.test` | `StaffDemo2026` | the admin panel with café orders and bookings, status changes |
| Viewer | `viewer@wokandroll.test` | `ViewerDemo2026` | the admin panel with reports, PDF and CSV |
| Customer | `customer@wokandroll.test` | `CustomerDemo2026` | My orders (has a history) |

Staff accounts log in to the admin panel at `/admin/login` (the account menu of the site links to it too).
Guests can order and book a table without an account.

## Run it on a server

One machine with Docker (for example AWS EC2, 2 GB of memory) runs everything with
[`docker-compose.prod.yml`](docker-compose.prod.yml): PostgreSQL, the API and the site behind Caddy
([`Caddyfile`](Caddyfile)), which serves the build and passes `/api` to the backend. Only ports 80 and
443 are open.

```bash
git clone https://github.com/walkar572/wok-and-roll.git && cd wok-and-roll
cat > .env <<EOF
JWT_SECRET=$(openssl rand -base64 48)
DB_PASSWORD=$(openssl rand -hex 16)
EOF
# optional: GEMINI_API_KEY=... (Panko's AI chat), SITE_ADDRESS=<host name> (HTTPS by Caddy),
# VITE_PUBLIC_SITE_URL=https://<host name> (the QR code in the footer), REAL_PRICES=false (demo scale)
docker compose -f docker-compose.prod.yml up -d --build
```

A server that ran an older version of this repository needs a new database once (the migrations
changed): `docker compose -f docker-compose.prod.yml down -v`, then `up -d --build` again.

The demo accounts are public (they are in this README): on a server that others can reach, give
them new passwords, for example
`docker compose -f docker-compose.prod.yml exec db psql -U wokroll -d wokroll -c "CREATE EXTENSION IF NOT EXISTS pgcrypto; UPDATE app_user SET password_hash = crypt('<new password>', gen_salt('bf', 10)) WHERE email = 'admin@wokandroll.test';"`.

On AWS the database can live on RDS and the secrets in Secrets Manager:
[`docker-compose.aws.yml`](docker-compose.aws.yml) runs only the API and the site, and
[`deploy/aws.sh`](deploy/aws.sh) reads the secret `wok-and-roll/prod` with the IAM role of the EC2
server ([`deploy/aws-iam-policy.json`](deploy/aws-iam-policy.json): read that one secret only), so no
password is written to a file. On the server: `./deploy/aws.sh setup` once, log in again, then
`./deploy/aws.sh start`; later `update`, `status`, `logs`, `passwords`, `stop`.

## Features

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

## Checks

```sh
npm run lint        # ESLint (with jsx-a11y) and Prettier, frontend
npm run build       # TypeScript and Vite build

cd wok-and-roll-back
mvn verify          # unit tests and Spotless (Google Java Style)
CI=true mvn verify  # also the integration tests; needs PostgreSQL on localhost:5432
```

GitHub Actions runs the same commands on every pull request to `dev` and `main`.

## Repository

Work happens on branches off `dev`; `main` only takes merged
pull requests.
