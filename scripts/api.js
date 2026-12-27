// fetch() has no timeout of its own — give up after this long so the UI can recover
const REQUEST_TIMEOUT_MS = 15000;

function fetchWithTimeout(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    return fetch(url, { ...options, signal: controller.signal })
        .finally(() => clearTimeout(timer));
}

// The API's error envelope is {"error": "<Code>", "message": "..."}; callers switch on `code`.
class ApiError extends Error {
    constructor(code, status) {
        super(code);
        this.code = code;     // e.g. "VenueNotFoundError", "NetworkError"
        this.status = status; // 0 when the request never completed
    }
}

// One place for the envelope: fetch rejections and non-JSON bodies (e.g. a tunnel's
// HTML page) become ApiError too, so callers only ever handle one error type.
async function requestJson(url, options) {
    let response;
    try {
        response = await fetchWithTimeout(url, options);
    } catch (err) {
        // fetchWithTimeout aborts after REQUEST_TIMEOUT_MS → name "AbortError"
        throw new ApiError(err.name === "AbortError" ? "TimeoutError" : "NetworkError", 0);
    }

    if (!response.ok) {
        let code = "HttpError";
        try {
            const body = await response.json();
            if (body && typeof body.error === "string") code = body.error;
        } catch (err) {}
        throw new ApiError(code, response.status);
    }

    try {
        return await response.json();
    } catch (err) {
        // A 200 that isn't JSON (e.g. a proxy's HTML page) is still a failed call
        throw new ApiError("InvalidResponseError", response.status);
    }
}

// when the app is loading
async function getVenueInfo(venueToken) {
    const url = `${CONFIG.API_URL}/guest/venues/${encodeURIComponent(venueToken)}`;

    return requestJson(url, {
        method: "GET",
        headers: { "ngrok-skip-browser-warning": "true" },
    });
}

// when submit-btn is clicked: claims are made against the venue's id (UUID),
// not its token — get it from getVenueInfo first
async function sendContact(contactType, contact, venueId, note) {
    const url = `${CONFIG.API_URL}/guest/claims`;

    return requestJson(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify({
            contactType: contactType,
            contact: contact,
            venueId: venueId,
            note: note || null, // "" → null; the server would normalize anyway
        }),
    });
}

// when the ticket screen is up: the guest's claim, polled for status changes
async function getClaim(guestToken) {
    const url = `${CONFIG.API_URL}/guest/claims/${encodeURIComponent(guestToken)}`;

    return requestJson(url, {
        method: "GET",
        headers: { "ngrok-skip-browser-warning": "true" },
    });
}
