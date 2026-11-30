# Website: wok-and-roll-front

**React 18 · TypeScript · Vite 6 · React Router · Radix · react-day-picker · MapLibre GL**

The website that guests, staff and admins use: shop, cart, checkout, booking, account, and the
staff and admin panel. It shows only numbers that come from the backend API.

**Owner:** Serhii Shevchenko (Frontend) · **Design:** Komronkhon Islamov (UI/UX)

---

## Contents

1. [Run it](#run-it)
2. [Commands](#commands)
3. [Settings](#settings)
4. [Where things are](#where-things-are)
5. [Rules](#rules)
6. [Before a pull request](#before-a-pull-request)

---

## Run it

You need **Node.js 22 LTS** (20 or newer works): https://nodejs.org/

Run the commands from the **main project folder** (one level above this one). The repository is
an npm workspace, so the root `package.json` runs this website for you.

```sh
npm install   # first time, and after you download new code
npm run dev   # starts the website
```

Open **http://localhost:5173**.

The website needs the backend on port 8080. Start it first with Docker, as in steps 3 and 4 of the
[main README](../README.md#quick-start-run-the-app-in-6-steps). Every request to `/api` is
forwarded to the backend automatically.

### Without the backend (mock data)

For pure screen work you can run the website with built-in sample data:

1. Create the file `wok-and-roll-front/.env.local` with this line:

   ```
   VITE_API_MOCKS=true
   ```

2. Stop `npm run dev` (`Ctrl + C`) and start it again.

The sample data comes from the API contract fixtures in `src/services/mocks.ts`. Git ignores
`.env.local`. Remove the line (or the file) to use the real backend again.

---

## Commands

Run them from the main project folder.

| Command             | What it does                                                                     |
| ------------------- | -------------------------------------------------------------------------------- |
| `npm run dev`       | Starts the website with live reload on http://localhost:5173                     |
| `npm run build`     | Checks TypeScript and builds the final website into `wok-and-roll-front/dist`    |
| `npm run preview`   | Serves the built website on http://localhost:4173 (the automated tests use this) |
| `npm run lint`      | ESLint (with accessibility rules) and Prettier check. Must pass with no warnings |
| `npm run format`    | Fixes the formatting of all files with Prettier                                  |
| `npm run typecheck` | TypeScript check only                                                            |

---

## Settings

Put them in `wok-and-roll-front/.env.local` (your computer only, never committed).
[`.env.example`](.env.example) shows the names.

| Setting                | Default                         | What it does                                                                                                                                                         |
| ---------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_PROXY_TARGET`     | `http://localhost:8080`         | Where `/api` requests go during `npm run dev`                                                                                                                        |
| `VITE_PUBLIC_SITE_URL` | the address the site is open at | The public address of the site, used in the "Open on your phone" QR code in the footer. A phone cannot open `localhost`, so set it to the public address on a server |
| `VITE_API_MOCKS`       | off                             | `true` uses the built-in sample data instead of the backend                                                                                                          |

---

## Where things are

```
wok-and-roll-front/
├── public/images/        Dish photos (512 × 512 PNG)
└── src/
    ├── main.tsx          Starting point
    ├── app/              App shell and the list of pages (router.tsx)
    ├── pages/            One folder per page: Home, Menu, Cart, Checkout, Booking, Login,
    │                     Account, AdminPanel, Admin, Staff, Reports, NotFound
    ├── components/       Shared parts: layout (header, footer), common, admin, mascot, payment
    ├── context/          Shared state: login (Auth), cart, chosen country and city
    ├── services/         Everything that talks to the API, plus the mock data
    ├── i18n/             Translations, number, money and date formats
    │   └── messages/     The texts of every language
    ├── utils/            Small helpers (dates)
    ├── design-tokens.css Colours and other design values. The dark theme changes only these
    └── *.css             Styles of the pages, the admin panel, the mascot and the chat
```

**Languages:** Uzbek, Kazakh, Georgian, Ukrainian, Chinese, English (UK), English (US). Money,
dates and the clock follow the chosen language (12-hour clock in American English).

**Dish photos:** a file in `public/images` replaces the neutral placeholder of a dish. Keep the
same file name to replace a photo. Photo credits are in the [main README](../README.md#credits).

---

## Rules

- **Prices come only from the API.** The website never calculates a price or a total itself.
- **Every text goes through `i18n`**, never typed straight into a page, so all 7 languages stay
  complete.
- **Colours only from `design-tokens.css`**, so the light and the dark theme both work and text
  keeps at least 4.5:1 contrast.
- **Accessible by default:** every field has a label, every error is shown next to its field,
  everything works with the keyboard. ESLint (`jsx-a11y`) and the axe tests in QA check this.
- **Works at 320, 768 and 1200 px** wide and at 200% zoom, with no sideways scrolling.

---

## Before a pull request

```sh
npm run lint
npm run build
```

Both must pass. On GitHub, **Frontend CI** runs the same checks and **QA automation** runs the
browser tests. Branch and review rules: [HOW-WE-WORK.md](../HOW-WE-WORK.md).
