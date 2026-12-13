// Worker for https://amulock-guest.aristealachana.workers.dev.
//
// The guest page itself is plain static files (index.html + style.css +
// scripts/ + icons/); the assets binding serves those like any static host.
// This worker only adds what a static upload can't:
//
//   1. /counter/<token> — the production URL form. The app is served at that
//      URL (scripts/config.js pulls the token out of location.pathname),
//      where the asset layer alone would 404. The query form ?counter=<token>
//      keeps working everywhere, including local dev.
//   2. HTML injection — the AMULOCK_API_URL var (wrangler.toml [vars]) is
//      written into the page as window.AMULOCK_API_URL before
//      scripts/config.js runs. That is the deployment override documented in
//      index.html: it points the page at its API without editing config.js,
//      and can be changed per deployment.

// The <script> tag the API URL is injected in front of. If index.html ever
// drops this tag, the worker logs an error and serves the page unmodified —
// scripts/config.js then falls back to DEFAULT_API_URL (the local API).
const CONFIG_SCRIPT_TAG = '<script src="/scripts/config.js"></script>';

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        if (isAppRoute(url.pathname) && (request.method === "GET" || request.method === "HEAD")) {
            return serveApp(request, env, url);
        }

        // Everything else — style.css, scripts/, icons/, unknown paths — is
        // served by the static assets without the worker being involved
        // (see run_worker_first in wrangler.toml).
        return env.ASSETS.fetch(request);
    },
};

// The HTML routes this worker owns. Keep in sync with the run_worker_first
// list in wrangler.toml. /index.html is not listed: the asset layer already
// redirects it to / (default html_handling), which lands here.
function isAppRoute(pathname) {
    return (
        pathname === "/" ||
        pathname === "/counter" ||
        pathname.startsWith("/counter/")
    );
}

async function serveApp(request, env, url) {
    // Always ask the assets binding for / as a fresh GET: forwarding the
    // original request would let its If-None-Match turn the answer into a
    // 304 with an empty body, swallowing the page.
    const asset = await env.ASSETS.fetch(new URL("/", url.origin));
    if (!asset.ok) return asset; // index.html missing — show the asset error as-is

    let html = await asset.text();

    const apiUrl = env.AMULOCK_API_URL;
    if (apiUrl) {
        // JSON.stringify leaves "<" as-is, so a value containing "</script>"
        // would break out of the injected tag — escape it. The replacer
        // function keeps "$&"-style patterns in the value literal.
        const json = JSON.stringify(apiUrl).replace(/</g, "\\u003c");
        const override = `<script>window.AMULOCK_API_URL = ${json};</script>`;
        if (html.includes(CONFIG_SCRIPT_TAG)) {
            html = html.replace(CONFIG_SCRIPT_TAG, () => `${override}\n    ${CONFIG_SCRIPT_TAG}`);
        } else {
            console.error("[worker] scripts/config.js tag not found in index.html — API URL not injected");
        }
    }

    // The body was modified, so the asset's etag no longer describes it:
    // serve the page uncached, so an AMULOCK_API_URL change reaches guests
    // on the next load.
    return new Response(request.method === "HEAD" ? null : html, {
        status: 200,
        headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-cache",
        },
    });
}
