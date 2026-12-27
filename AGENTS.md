# AGENTS.md

Static guest-facing page for Amulock (lost-item reminders). Pure HTML/CSS/vanilla JS — no build step, bundler, package manager, linter, tests, or CI. Do not introduce npm/build tooling or expect `npm test` to exist.

## Run locally

Run the deployed shape locally with `npx wrangler dev --port 5174 --var AMULOCK_API_URL:http://localhost:5000/api/v1` and open `http://localhost:5174/venue/<token>` (e.g. `/venue/v_MU8HULy0KgbZ9XlCzz8mqQ`, the seeded "KAFENS" venue) — the token is read from the URL path, which only the worker routes. Port 5174 is the guest origin the local amulock-api's CORS allowlist accepts (5173 is used by the Venue app's Vite dev server); other origins (e.g. Live Server's default 5500) are rejected at preflight. A plain static server on 5174 (VS Code Live Server, `python3 -m http.server 5174`) still serves the page, but only its no-token state: `/venue/<token>` 404s there and no query parameter carries a token. Assets use absolute paths (`/style.css`, `/icons/...`), so opening `index.html` via `file://` breaks styles and API calls.

## Deployment

The same files are deployed as a Cloudflare Worker (`name = "amulock-guest"`) at <https://amulock-guest.aristealachana.workers.dev> — no build step; the repo root is uploaded as static assets. Four files own the deployment:

- `wrangler.toml` — worker config. The `[vars]` entry `AMULOCK_API_URL` is the API the deployed page talks to (`https://api-dev.amulock.com/api/v1`); the `[assets]` block points at the repo root.
- `worker.js` — runs only for the app's HTML routes (the `run_worker_first` list in `wrangler.toml` — **keep it in sync with `isAppRoute()` in worker.js**). It serves `/venue/<token>` at that URL, injects `AMULOCK_API_URL` into the HTML as `window.AMULOCK_API_URL`, the deployment override documented in `index.html`, and sets that HTML's security headers: a CSP whose only inline allowance is the hash of the injected override, plus `nosniff`, frame denial, `no-referrer`, `noindex` and HSTS.
- `_headers` — headers for the static assets (`X-Content-Type-Options: nosniff`); Workers reads it, never serves it.
- `.assetsignore` — repo files that must not be uploaded as public assets (worker code and config, docs, secrets/editor files, the QR sandbox). Same format as `.gitignore`. The upload is the working tree, not git HEAD, so untracked files count.

Commands: `npx wrangler deploy` (after a one-time `npx wrangler login`). Preview the deployed shape locally (worker routing + injection) with `npx wrangler dev --port 5174 --var AMULOCK_API_URL:http://localhost:5000/api/v1` — port 5174 keeps the local API's CORS happy. Plain `npx wrangler dev` also works on any free port, but the page then talks to `api-dev.amulock.com`, whose CORS rejects `localhost` origins.

## How the app is wired

- `index.html` is the entrypoint. It loads `scripts/` as plain `<script>` tags sharing globals; **order matters**: `vendor/qrcodejs.min.js` (vendored QR library, global `QRCode`) → `config.js` → `api.js` → `loader.js` → `dictionary.js` → `app.js`. `app.js` depends on globals from all earlier files.
- The venue token comes from the URL path `/venue/<token>` — the only form; no query parameter carries it. `config.js` also exports `TOKEN_PATTERN`, the API's token rule (`^[vc]_[A-Za-z0-9_-]{22}$`); `app.js` checks it up front, so a malformed token (including an undecodable path segment) shows `errorVenueNotFound` with the form disabled and no API call. Without a token the form is disabled and shows the `errorNoVenue` message.
- The API base URL is resolved in `scripts/config.js` from `window.AMULOCK_API_URL` (optional inline `<script>` in `index.html` before `scripts/config.js`, the deployment override — in production `worker.js` injects it from the `AMULOCK_API_URL` var) → the `DEFAULT_API_URL` fallback (local amulock-api `http://localhost:5000/api/v1`; Swagger UI at `http://localhost:5000/docs#/`). Values must be absolute http(s) URLs or same-origin paths like `/api/v1`. Under the deployed CSP only the worker-injected override runs — a hand-written inline `<script>` in `index.html` is blocked there (it still works on a plain static server); pass the value through `AMULOCK_API_URL` instead.
- After a successful submit `app.js` keeps the ticket in `sessionStorage` (key `amulock-claim`, one record per venue token) so a reload or a restored tab brings it back instead of a second claim; it is cleared once collected or gone, kept while unclaimed, and a new tab starts at the form. The ticket polls `GET /guest/claims/{guestToken}` (immediately, then 10 s for two minutes, then 30 s, never while the tab is hidden).
- API calls send an `ngrok-skip-browser-warning` header because the backend may be tunnelled via ngrok — keep it.
- The QR code library (`qrcodejs`) is vendored at `scripts/vendor/qrcodejs.min.js` — load it from there, never from a CDN — so QR generation works offline. The Manrope font is self-hosted the same way under `fonts/` (OFL); the page must make no third-party requests.

## Conventions

- All user-facing strings live in `scripts/dictionary.js` (`TEXT.el` / `TEXT.en`) and are wired in HTML via `data-i18n` attributes for text and `data-i18n-aria` for `aria-label`s (`pageTitle` sets the `<title>`). Any new string must be added to **both** languages — a missing one leaves the element empty and logs a console warning.
- The page is Greek/English bilingual; `app.js` picks the language from localStorage (`amulock-lang`), then browser language, with English as fallback. Markup defaults to Greek text as a placeholder.
- `pages/test.html` + `scripts/qrcode.js` are a standalone QR-generation sandbox, not part of the main app flow — changes there don't affect `index.html`.
