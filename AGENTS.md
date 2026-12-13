# AGENTS.md

Static guest-facing page for Amulock (lost-item reminders). Pure HTML/CSS/vanilla JS — no build step, bundler, package manager, linter, tests, or CI. Do not introduce npm/build tooling or expect `npm test` to exist.

## Run locally

Serve the repo root with any static server on port **5174** (e.g. VS Code Live Server with its port set to 5174, or `python3 -m http.server 5174`). Port 5174 is the guest origin the local amulock-api's CORS allowlist accepts (5173 is used by the Venue app's Vite dev server); other origins (e.g. Live Server's default 5500) are rejected at preflight. Assets use absolute paths (`/style.css`, `/icons/...`), so opening `index.html` via `file://` breaks styles and API calls.

## Deployment

The same files are deployed as a Cloudflare Worker (`name = "amulock-guest"`) at <https://amulock-guest.aristealachana.workers.dev> — no build step; the repo root is uploaded as static assets. Three files own the deployment:

- `wrangler.toml` — worker config. The `[vars]` entry `AMULOCK_API_URL` is the API the deployed page talks to (`https://api-dev.amulock.com/api/v1`); the `[assets]` block points at the repo root.
- `worker.js` — runs only for the app's HTML routes (the `run_worker_first` list in `wrangler.toml` — **keep it in sync with `isAppRoute()` in worker.js**). It serves `/counter/<token>` at that URL and injects `AMULOCK_API_URL` into the HTML as `window.AMULOCK_API_URL`, the deployment override documented in `index.html`.
- `.assetsignore` — repo files that must not be uploaded as public assets (worker code, these docs, the QR sandbox). Same format as `.gitignore`.

Commands: `npx wrangler deploy` (after a one-time `npx wrangler login`). Preview the deployed shape locally (worker routing + injection) with `npx wrangler dev --port 5174 --var AMULOCK_API_URL:http://localhost:5000/api/v1` — port 5174 keeps the local API's CORS happy. Plain `npx wrangler dev` also works on any free port, but the page then talks to `api-dev.amulock.com`, whose CORS rejects `localhost` origins.

## How the app is wired

- `index.html` is the entrypoint. It loads `scripts/` as plain `<script>` tags sharing globals; **order matters**: `vendor/qrcodejs.min.js` (vendored QR library, global `QRCode`) → `config.js` → `api.js` → `loader.js` → `dictionary.js` → `app.js`. `app.js` depends on globals from all earlier files.
- The counter token comes from the URL: path `/counter/<token>` (production form) or query `?counter=<token>` (local-testing form, e.g. `localhost:5174/index.html?counter=v_MU8HULy0KgbZ9XlCzz8mqQ`, the seeded "KAFENS" venue). The API validates tokens against `^[vc]_[A-Za-z0-9_-]{22}$`, so short placeholders like `c_abc123` return 422. Without a token the form is disabled and shows the `errorNoCounter` message.
- The API base URL is a layered setting resolved in `scripts/config.js`: the `?api=<url>` query param (saves itself to `localStorage["amulock-api-url"]`; `?api=default` clears it) → that localStorage value → `window.AMULOCK_API_URL` (optional inline `<script>` in `index.html` before `scripts/config.js`, the deployment override — in production `worker.js` injects it from the `AMULOCK_API_URL` var) → the `DEFAULT_API_URL` fallback (local amulock-api `http://localhost:5000/api/v1`; Swagger UI at `http://localhost:5000/docs#/`). Values must be absolute http(s) URLs or same-origin paths like `/api/v1`.
- API calls send an `ngrok-skip-browser-warning` header because the backend may be tunnelled via ngrok — keep it.
- The QR code library (`qrcodejs`) is vendored at `scripts/vendor/qrcodejs.min.js` — load it from there, never from a CDN — so QR generation works offline.

## Conventions

- All user-facing strings live in `scripts/dictionary.js` (`TEXT.el` / `TEXT.en`) and are wired in HTML via `data-i18n` attributes. Any new string must be added to **both** languages, or `applyLanguage()` will set it to `undefined`.
- The page is Greek/English bilingual; `app.js` picks the language from localStorage (`amulock-lang`), then browser language, with English as fallback. Markup defaults to Greek text as a placeholder.
- `pages/test.html` + `scripts/qrcode.js` are a standalone QR-generation sandbox, not part of the main app flow — changes there don't affect `index.html`.
