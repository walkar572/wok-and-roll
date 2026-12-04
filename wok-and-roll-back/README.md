# Backend: wok-and-roll-back

**Java 21 · Spring Boot 3.5 · Spring Security (JWT) · JdbcClient · Flyway · OpenPDF · PostgreSQL 16**

The API behind the website: menu and regional prices, cart totals, orders, pickup and delivery
time slots, table booking, logins and roles, the admin panel, sales reports (PDF and CSV), demo
payments and Panko's AI chat. One Spring Boot app for the whole team.

**Owners:** Abdulaziz (`Sanakoor`), Timur (`idroxoos`), Nodir (`nodirmakhkamov`) · **Reviewer:** Maksudbek

---

## Contents

1. [Run it](#run-it)
2. [Useful addresses](#useful-addresses)
3. [Settings](#settings)
4. [Demo users](#demo-users)
5. [How the API works](#how-the-api-works)
6. [Where things are](#where-things-are)
7. [Rules](#rules)
8. [Before a pull request](#before-a-pull-request)
9. [Who built what](#who-built-what)

---

## Run it

### Option A: with Docker (recommended, nothing else to install)

From the **main project folder** (one level above this one):

1. Create the secret file once, as in
   [step 3 of the main README](../README.md#step-3-create-the-secret-file-env-once).
2. Start the database and the backend:

   ```sh
   docker compose up --build
   ```

3. Wait until http://localhost:8080/api/health answers.

| I want to... | Do this |
|---|---|
| Stop | `Ctrl + C`, then `docker compose down` |
| Delete all data and start fresh | `docker compose down -v` |
| Port 5432 is busy on my computer | `DB_PORT=5433 docker compose up --build` (PowerShell: `$env:DB_PORT="5433"; docker compose up --build`). The app still talks to the database inside Docker on 5432 |

### Option B: without Docker, for backend work

You need **Java 21** and **Maven 3.9+**, and a PostgreSQL 16 database.

1. Start only the database (from the main project folder):

   ```sh
   docker compose up db
   ```

   No Docker Compose? Start a database container on its own:

   ```sh
   docker run --name wokroll-db -e POSTGRES_USER=wokroll -e POSTGRES_PASSWORD=wokroll \
     -e POSTGRES_DB=wokroll -p 5432:5432 -d postgres:16
   ```

2. Run the app from this folder with the `dev` profile:

   ```sh
   cd wok-and-roll-back
   SPRING_PROFILES_ACTIVE=dev mvn spring-boot:run
   ```

   PowerShell: `$env:SPRING_PROFILES_ACTIVE="dev"; mvn spring-boot:run`

   The `dev` profile uses a public development secret for the tokens. **Only on your own
   computer, never for the demo.** Or set your own `JWT_SECRET` instead.

Flyway creates the tables and the demo data on the first start.

---

## Useful addresses

| Address | What it is |
|---|---|
| http://localhost:8080/swagger-ui.html | Swagger UI: try every endpoint in the browser (use **Authorize** for a token) |
| http://localhost:8080/v3/api-docs | OpenAPI description (JSON) |
| http://localhost:8080/api/health | Health check: answers when the app is ready |

---

## Settings

Environment variables. Defaults are in `src/main/resources/application.yml`. With Docker, put
them in the `.env` file of the main project folder.

| Setting | Default | What it does |
|---|---|---|
| `JWT_SECRET` | none, **required** | Signs the login tokens. 32 characters or more. Without it the app refuses to start (except with the `dev` profile) |
| `JWT_TTL_HOURS` | `24` | How long a login lasts |
| `DB_URL` | `jdbc:postgresql://localhost:5432/wokroll` | The database address |
| `DB_USERNAME` / `DB_PASSWORD` | `wokroll` / `wokroll` | The database login |
| `SERVER_PORT` | `8080` | The port of the API |
| `REAL_PRICES` | `true` | `false` keeps the demo price scale (tests and QA CI). Applies to a new database only |
| `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `ASSISTANT_*` | empty | Panko's AI chat. See [Optional settings](../README.md#optional-settings) |

---

## Demo users

Created by the migration `V2026_11_19_0900__seed_demo_users.sql` (#151). Only for local runs, QA
and the demo, never for real data.

| Email | Password | Role |
|---|---|---|
| `admin@wokandroll.test` | `AdminDemo2026` | ADMIN |
| `staff@wokandroll.test` | `StaffDemo2026` | STAFF |
| `viewer@wokandroll.test` | `ViewerDemo2026` | VIEWER |
| `customer@wokandroll.test` | `CustomerDemo2026` | CUSTOMER |

The demo users do not replace `JWT_SECRET`; the app still needs it.

---

## How the API works

### Login and roles (#62)

- `POST /api/v1/auth/register` and `POST /api/v1/auth/login` return `{token, role}`. Send the
  token as `Authorization: Bearer <token>`.
- Guests need no token for countries, categories, products, cart quote, orders and bookings.

| Path | Who may call it |
|---|---|
| `/api/v1/me/**` | Any logged-in user |
| `/api/v1/staff/**` | STAFF or ADMIN |
| `/api/v1/reports/**` | VIEWER or ADMIN |
| `/api/v1/admin/**` | ADMIN |

- A bad or expired token gives `401 UNAUTHORIZED` with `WWW-Authenticate: Bearer` on every
  endpoint, also on public ones, except `POST /auth/login` and `/auth/register`, which ignore the
  token. The website then deletes the token and the guest flow works again.
- Tokens must be HS256 with `iss: wok-and-roll` and `aud: wok-and-roll-web`.
- 5 failed logins for one email from one IP in 15 minutes give `429 TOO_MANY_ATTEMPTS` with
  `Retry-After` (seconds). A good login resets the counter. The counter is in memory, so a restart
  clears it.
- A password must fit in 72 bytes (BCrypt). Letters outside English take 2 bytes, emoji 4, so a
  very long Cyrillic password gives `400 VALIDATION_ERROR` on `password`.
- Full design: [docs/auth.md](docs/auth.md).

### One error format

Every error has the same JSON:

```json
{ "code": "...", "message": "...", "fields": { "field": "problem" }, "requestId": "..." }
```

In services throw `NotFoundException`, `BadRequestException` or `ApiException` (package
`common.error`). Do not write your own try/catch in controllers.

### Request id (#152)

Every response has the header `X-Request-Id`. A client may send its own (letters, digits and `-`,
at most 64 characters); otherwise the server creates a UUID. The same id is in the error body as
`requestId` and in every log line after the level, for example `ERROR [qa-bug-152]`.
**QA adds it to every bug report**, so the log line is easy to find.

---

## Where things are

```
wok-and-roll-back/
├── Dockerfile                    Builds and runs the app (used by docker compose)
├── pom.xml                       Maven: Java 21, dependencies, Spotless
├── docs/                         auth.md, erd.md (tables), pricing.md (how totals work)
└── src/
    ├── main/resources/
    │   ├── application.yml       Settings and their defaults
    │   └── db/migration/         Flyway migrations: tables and demo data
    ├── main/java/com/wokandroll/back/
    │   ├── WokAndRollApplication.java
    │   ├── config/  common/      Swagger, settings, the error format, shared code
    │   ├── auth/                 Register, login, JWT, roles
    │   ├── country/  catalog/    Countries, categories, dishes, modifiers, regional prices
    │   ├── cart/  pricing/       Cart quote and the only place where prices are calculated
    │   ├── order/  payment/      Orders and the demo card payment
    │   ├── cafe/  delivery/      Cafés, delivery zones and fees
    │   ├── slot/  booking/       Pickup and delivery time slots, table booking
    │   ├── staff/  admin/        Staff tools and the admin panel
    │   ├── report/               Sales reports, PDF and CSV
    │   └── assistant/            Panko's AI chat
    └── test/                     Unit and integration tests
```

Inside a feature: `controller → service → repository`, with `dto` for the API shapes.

**Database changes:** add a new migration file in `db/migration`. Never change a migration that
has already run; Flyway checks them on every start.

---

## Rules

- **Layers:** `controller → service → repository`. DTOs in the API. One error format.
- **Money:** `BigDecimal`, half-up, 2 decimals. Prices are calculated **only** in `pricing`; the
  website shows API numbers.
- **Style:** Google Java Style (Spotless). CI must be green.
- **Tests:** unit tests for business logic. Pricing tests use the shared file in
  [`../wok-and-roll-qa/test-data/`](../wok-and-roll-qa/test-data/).
- **Swagger:** update it in the same pull request as the endpoint.
- **Tests and security:** a `@WebMvcTest` needs `@Import(SecurityConfig.class)`, otherwise every
  request returns 401. Tests take `JWT_SECRET` from `src/test/resources/application.properties`.

---

## Before a pull request

```sh
mvn spotless:apply   # fixes the formatting (Google Java Style)
mvn verify           # tests + format check, same as Backend CI
CI=true mvn verify   # also the integration tests; needs PostgreSQL on localhost:5432
```

For the integration tests, `docker compose up db` from the main project folder gives you the
database.

### How to work

1. Branch from `dev`: `feature/<issue#>-short-name`.
2. Change files only in this folder (and `test-data` if you add price examples).
3. Pull request into `dev` with `Refs #<issue#>`, 1 approval. See [HOW-WE-WORK.md](../HOW-WE-WORK.md).

---

## Who built what

| Package | What | Owner | Issues |
|---|---|---|---|
| `config`, `common` | Skeleton, Swagger, global error handler | Timur | [#31](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/31) |
| `db/migration` | Flyway schema and seed data | Abdulaziz | [#32](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/32), [#33](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/33) |
| `country`, `catalog` | Countries, categories, products, regional prices | Abdulaziz | [#50](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/50), [#51](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/51) |
| `catalog` (modifiers) | Modifiers API | Nodir | [#52](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/52) |
| `cart`, `pricing`, `order` | Cart quote, pricing service, orders | Timur | [#34](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/34), [#53](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/53)–[#57](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/57) |
| `auth`, `account`, `admin` | JWT, roles, order history, admin | Nodir | [#35](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/35), [#62](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/62)–[#64](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/64) |
| `delivery`, `booking`, RBAC | Pickup, delivery, time slots, booking, roles | Abdulaziz | [#58](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/58)–[#61](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/61), [#65](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/65) |
| `report` | Aggregates API, PDF | Nodir | [#66](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/66)–[#68](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/68) |
| `report` (CSV) | CSV export | Timur | [#69](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/69) |
| Docker | `docker-compose.yml` (app + PostgreSQL) | Nodir | [#36](https://github.com/ITPU-Teamwork-2026/t12-wok-and-roll/issues/36) |
