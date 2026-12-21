// Fallback API base URL: the local amulock-api (its Swagger UI is at http://localhost:5000/docs).
const DEFAULT_API_URL = 'http://localhost:5000/api/v1';

// Tokens as the API validates them (app/utils/tokens.py); app.js uses it to say "this link
// isn't valid" without a 422 round trip.
const TOKEN_PATTERN = /^[vc]_[A-Za-z0-9_-]{22}$/;

const CONFIG = {
    API_URL: resolveApiUrl()
};

// Decide which API this page talks to: window.AMULOCK_API_URL — set it in an inline
// <script> in index.html BEFORE this file (in production worker.js injects it from
// the AMULOCK_API_URL var in wrangler.toml) — or DEFAULT_API_URL above.
function resolveApiUrl() {
    const injected = normalizeApiUrl(window.AMULOCK_API_URL);
    if (injected) return injected;

    if (window.AMULOCK_API_URL) {
        console.warn('[config] ignoring invalid AMULOCK_API_URL:', window.AMULOCK_API_URL);
    }
    return DEFAULT_API_URL;
}

// Keeps only usable values: absolute http(s) URLs (trailing slashes stripped, so
// ".../api/v1/" doesn't become ".../api/v1//guest/..."), or same-origin paths such
// as "/api/v1" for when the page is served behind the API's reverse proxy.
// Returns "" for anything else.
function normalizeApiUrl(value) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim().replace(/\/+$/, '');
    if (!trimmed) return '';
    try {
        const url = new URL(trimmed);
        return url.protocol === 'http:' || url.protocol === 'https:' ? trimmed : '';
    } catch (err) {
        // A same-origin path starts with "/" but never "//" or "/\": a browser treats those as
        // protocol-relative, which would leave the origin.
        return /^\/[^/\\]/.test(trimmed) ? trimmed : '';
    }
}

// "/venue/v_MU8HULy0KgbZ9XlCzz8mqQ" -> "v_MU8HULy0KgbZ9XlCzz8mqQ"
function getVenueToken() {
    const parts = location.pathname.split("/").filter(Boolean);
    const i = parts.indexOf("venue");
    if (i !== -1 && parts[i + 1]) {
        try {
            return decodeURIComponent(parts[i + 1]);
        } catch (err) {
            // "%E0%A4%A" and friends throw URIError; return the raw segment so the
            // token check can reject it instead of killing app.js at startup
            return parts[i + 1];
        }
    }

    // ?venue=<token> is the current query form; ?counter=<token> is the legacy
    // alias, kept so old bookmarks and local-test URLs keep working.
    const params = new URLSearchParams(location.search);
    return params.get("venue") || params.get("counter");
}

const VENUE_TOKEN = getVenueToken();
