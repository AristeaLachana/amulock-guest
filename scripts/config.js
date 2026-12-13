// Fallback API base URL: the local amulock-api (its Swagger UI is at http://localhost:5000/docs).
const DEFAULT_API_URL = 'http://localhost:5000/api/v1';

// localStorage key for the sticky API URL setting (the language works the same way: "amulock-lang").
const API_URL_STORAGE_KEY = 'amulock-api-url';

const CONFIG = {
    API_URL: resolveApiUrl()
};

// Decide which API this page talks to. Highest priority first:
//   1. "?api=<url>" in the page URL — quick override that also saves itself as the sticky setting.
//      "?api=default" (or "?api=reset") clears the sticky setting.
//   2. The sticky setting in localStorage.
//   3. window.AMULOCK_API_URL — set it in an inline <script> in index.html BEFORE this file;
//      that's how a deployment points the page at its API without editing this file.
//   4. DEFAULT_API_URL above.
function resolveApiUrl() {
    const fromQuery = new URLSearchParams(location.search).get('api');
    if (fromQuery) {
        if (fromQuery === 'default' || fromQuery === 'reset') {
            clearSavedApiUrl();
        } else {
            const normalized = normalizeApiUrl(fromQuery);
            if (normalized) {
                saveSavedApiUrl(normalized);
            } else {
                console.warn('[config] ignoring invalid ?api= value:', fromQuery);
            }
        }
    }

    const saved = normalizeApiUrl(readSavedApiUrl());
    if (saved) return saved;

    const injected = normalizeApiUrl(window.AMULOCK_API_URL);
    if (injected) return injected;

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
        return trimmed.startsWith('/') ? trimmed : '';
    }
}

// localStorage can throw (e.g. Safari private mode), so every access is guarded —
// same as the language handling in app.js.
function readSavedApiUrl() {
    try { return localStorage.getItem(API_URL_STORAGE_KEY); } catch (err) { return null; }
}

function saveSavedApiUrl(url) {
    try { localStorage.setItem(API_URL_STORAGE_KEY, url); } catch (err) {}
}

function clearSavedApiUrl() {
    try { localStorage.removeItem(API_URL_STORAGE_KEY); } catch (err) {}
}

// "/counter/v_MU8HULy0KgbZ9XlCzz8mqQ" -> "v_MU8HULy0KgbZ9XlCzz8mqQ"
function getCounterToken() {
    const parts = location.pathname.split("/").filter(Boolean);
    const i = parts.indexOf("counter");
    if (i !== -1 && parts[i + 1]) return decodeURIComponent(parts[i + 1]);

    return new URLSearchParams(location.search).get("counter");
}

const COUNTER_TOKEN = getCounterToken();
