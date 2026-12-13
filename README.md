# Amulock Guest

Guest-facing web page for **Amulock**, a lost-item reminder service. Guests open a
venue-specific link, leave a phone number or email, and receive a QR code to show
at the counter. If they leave an item behind, the venue can use that registration
to notify them.

This is a **static page** — pure HTML, CSS, and vanilla JavaScript. No build step,
bundler, or package manager. It is deployed as a Cloudflare Worker at
<https://amulock-guest.aristealachana.workers.dev> (see [Deploy](#deploy)).

## How it works

1. The guest opens a link that contains a **counter token**, e.g.
   `https://guest.amulock.app/counter/v_MU8HULy0KgbZ9XlCzz8mqQ`.
2. The page calls the API to fetch the venue's name and shows a welcome message.
3. The guest enters a mobile number or email address (client-side validation:
   10–15 digits for phone, standard email format).
4. On submit, the contact details are sent to the API, which responds with a
   **guest token**.
5. The page replaces the form with a QR code of that token — the guest shows it
   at the counter.

The page is bilingual (**Greek / English**). The initial language is picked from
a saved choice in `localStorage`, then the browser language, falling back to
English. Guests can switch at any time with the ΕΛ / EN buttons.

## Run locally

Serve the repo root with any static server on port **5174**:

```bash
python3 -m http.server 5174
```

(or VS Code Live Server with its port set to 5174).

Then open the page with a counter token as a query parameter:

```
http://localhost:5174/index.html?counter=v_MU8HULy0KgbZ9XlCzz8mqQ
```

(the seeded "KAFENS" venue token for the local API).

Notes:

- **Port 5174 matters** — it is the guest origin the local
  [amulock-api](http://localhost:5000/docs) CORS allowlist accepts. Port 5173 is
  used by the Venue app's Vite dev server; other origins (e.g. Live Server's
  default 5500) are rejected at preflight.
- Assets use absolute paths (`/style.css`, `/icons/...`), so opening
  `index.html` directly via `file://` breaks styles and API calls.
- Without a token, the form is disabled and shows the `errorNoCounter` message.
  The API validates tokens against `^[vc]_[A-Za-z0-9_-]{22}$`, so short
  placeholders like `c_abc123` return 422.
- The QR code library ([qrcodejs]) is vendored at
  `scripts/vendor/qrcodejs.min.js` (no CDN), so QR generation works without
  internet access; only the Manrope font comes from Google Fonts and falls
  back gracefully.

## Deploy

The page is served by a Cloudflare Worker, `amulock-guest`, at
<https://amulock-guest.aristealachana.workers.dev>. The repo root is uploaded
as static assets — no build step — and `worker.js` adds two things a plain
static upload can't:

- **`/counter/<token>` routing** — the production URL form serves the app at
  that URL (the local-testing query form `?counter=<token>` works everywhere).
- **API URL injection** — the `AMULOCK_API_URL` var from `wrangler.toml` is
  injected into the served HTML as `window.AMULOCK_API_URL` before
  `scripts/config.js` runs, pointing the deployed page at
  `https://api-dev.amulock.com/api/v1` (the API's CORS allowlist includes this
  page's origin).

`.assetsignore` keeps repo-only files (worker code, this README, the QR
sandbox, …) out of the upload.

Deploy the current files:

```bash
npx wrangler login    # once; opens the browser for Cloudflare access
npx wrangler deploy
```

To preview the deployed shape locally — worker routing and injection
included — against the local API:

```bash
npx wrangler dev --port 5174 --var AMULOCK_API_URL:http://localhost:5000/api/v1
```

then open <http://localhost:5174/counter/v_MU8HULy0KgbZ9XlCzz8mqQ>. Port 5174
is the guest origin the local API's CORS allowlist accepts.

## Project structure

```
index.html          Entry point / guest form
style.css           All styling
worker.js           Cloudflare Worker: /counter/<token> routing + API URL injection
wrangler.toml       Worker config (name, assets, AMULOCK_API_URL var)
.assetsignore       Repo files kept out of the asset upload
scripts/
  config.js         API base URL setting + counter-token extraction from the URL
  api.js            GET venue info, POST contact details
  loader.js         Splash-screen handling
  dictionary.js     All user-facing strings (TEXT.el / TEXT.en)
  app.js            Page logic: language, validation, submit, QR ticket
  qrcode.js         Used only by pages/test.html (QR sandbox)
  vendor/
    qrcodejs.min.js Vendored QR code library (global `QRCode`)
pages/
  test.html         Standalone QR-generation sandbox (not part of the app flow, not deployed)
icons/              Logos and favicon
```

The scripts are loaded as plain `<script>` tags sharing globals, and **order
matters**: `vendor/qrcodejs.min.js` (the vendored QR library) → `config.js` →
`api.js` → `loader.js` → `dictionary.js` → `app.js`. `app.js` depends on
globals from all earlier files.

## Configuration

The API base URL is a setting resolved in `scripts/config.js` when the page
loads, highest priority first:

1. **`?api=<url>` query param** — quick override that also saves itself as the
   sticky setting, e.g.
   `index.html?counter=…&api=https://xyz.ngrok.app/api/v1`.
   `?api=default` (or `?api=reset`) clears the saved setting.
2. **`localStorage` (`amulock-api-url`)** — the sticky setting, kept per
   browser just like the `amulock-lang` language choice.
3. **`window.AMULOCK_API_URL`** — optional inline `<script>` in `index.html`
   loaded *before* `scripts/config.js`; this is how a deployment points the
   page at its own API.
4. **`DEFAULT_API_URL`** in `scripts/config.js` — fallback, currently the
   local amulock-api at `http://localhost:5000/api/v1`.

Values must be absolute http(s) URLs or same-origin paths starting with `/`
(for when the page is served behind the API's reverse proxy); anything else
is ignored with a console warning. Trailing slashes are stripped. The
backend's CORS allowlist must include the origin the page is served from.

API calls send an `ngrok-skip-browser-warning` header, because the backend may
be tunnelled via ngrok — keep it.

### API endpoints used

| Method | Path                        | Purpose                        |
| ------ | --------------------------- | ------------------------------ |
| GET    | `/guest/venues/{token}`     | Fetch venue info by token      |
| POST   | `/guest/claims`             | Submit contact, get guest token |

## Conventions

- All user-facing strings live in `scripts/dictionary.js` (`TEXT.el` /
  `TEXT.en`) and are wired in HTML via `data-i18n` attributes. Any new string
  must be added to **both** languages, or `applyLanguage()` will set it to
  `undefined`.
- Markup defaults to Greek text as a placeholder; `app.js` replaces it at
  startup via the dictionary.
- `pages/test.html` + `scripts/qrcode.js` are a standalone QR-generation
  sandbox — changes there don't affect `index.html`.

[qrcodejs]: https://github.com/davidshimjs/qrcodejs
