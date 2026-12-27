const form = document.getElementById("submit-form");
const input = document.getElementById("info");
const noteInput = document.getElementById("note");
const errorEl = document.getElementById("form-error");
const methodBtns = [...document.querySelectorAll("[data-method]")];
const langBtns = [...document.querySelectorAll("[data-lang]")];
const qr = document.getElementById("qrcode");
const submitBtn = document.getElementById("submit-btn");
const venueNameEl = document.getElementById("venue-name");
const formOfferEl = document.getElementById("form-offer");
const ticketEl = document.getElementById("ticket");
const ticketTitleEl = ticketEl.querySelector("h2");
const ticketOfferEl = document.getElementById("ticket-offer");
const ticketStatusEl = document.getElementById("ticket-status");
const ticketAgainBtn = document.getElementById("ticket-again");

let method = "phone";
let lang = getStartLanguage();
let venueName = "";
let offerText = ""; // the open event's offer text, e.g. "Show your claim at the bar for a free shot"
let venueId = null; // UUID the claim is made against; null until the venue lookup succeeds
let venueInfoPromise = null; // the in-flight/done venue lookup, shared by startup and submit

// Which language to start with: saved choice, else the phone's language, else English
function getStartLanguage() {
    try {
        const saved = localStorage.getItem("amulock-lang");
        if (saved && TEXT[saved]) return saved;
    } catch (err) {}
    return (navigator.language || "").startsWith("el") ? "el" : "en";
}

// Short helper: t("title") gives the title in the current language
function t(key) {
    const text = TEXT[lang][key];
    if (text === undefined) {
        console.warn(`[i18n] missing ${lang}.${key}`);
        return "";
    }
    return text;
}

// ---------- Errors ----------
// The error currently shown ("" when none), remembered so applyLanguage() can
// re-render it in the other language instead of wiping it.
let currentErrorKey = "";

function showError(key) {
    currentErrorKey = key;
    errorEl.textContent = t(key);
}

function clearError() {
    currentErrorKey = "";
    errorEl.textContent = "";
}

// Errors about what the guest typed (errorMobile/errorEmail) clear as soon as they
// edit the field or switch method; page-level errors (errorNoVenue,
// errorVenueNotFound, errorCloakroomClosed, errorServer) describe the form itself
// and must not be wiped by editing it.
const INPUT_ERROR_KEYS = ["errorMobile", "errorEmail"];

function clearInputError() {
    if (INPUT_ERROR_KEYS.includes(currentErrorKey)) clearError();
}

// Only the two errors a guest can act on; everything else keeps the generic message
function messageFor(err) {
    if (err instanceof ApiError) {
        if (err.code === "VenueNotFoundError") return "errorVenueNotFound";
        if (err.code === "EventNotOpenError") return "errorCloakroomClosed";
    }
    return "errorServer";
}

// ---------- Segmented toggles (.seg: language, contact method) ----------
// The selected button of a .seg group: is-active, aria-checked, and the only one in
// the Tab order — arrows move within the group
function setSelected(btns, selected) {
    btns.forEach((b) => {
        const active = b === selected;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-checked", active);
        b.tabIndex = active ? 0 : -1;
    });
}

// ---------- Apply the current language to the page ----------
function applyLanguage() {
    document.documentElement.lang = lang;
    document.title = t("pageTitle");

    // Every element with data-i18n gets its text from the dictionary
    document.querySelectorAll("[data-i18n]").forEach((el) => {
        el.textContent = t(el.dataset.i18n);
    });

    // aria-label is an attribute, so it has its own hook next to data-i18n
    document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
        el.setAttribute("aria-label", t(el.dataset.i18nAria));
    });

    input.placeholder = method === "phone" ? t("placeholderMobile") : t("placeholderEmail");
    noteInput.placeholder = t("placeholderNote");

    // The venue line and the claim status line are built by hand (no
    // data-i18n), so refresh them here too
    renderVenue();
    renderClaimStatus();

    // Highlight the active language button
    setSelected(langBtns, langBtns.find((b) => b.dataset.lang === lang));

    errorEl.textContent = currentErrorKey ? t(currentErrorKey) : "";

    // Remember the choice for next time
    try {
        localStorage.setItem("amulock-lang", lang);
    } catch (err) {}
}

// ---------- Language buttons ----------
langBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
        lang = btn.dataset.lang;
        applyLanguage();
    });
});

// ---------- Switch between Mobile and Email ----------
function setMethod(btn) {
    method = btn.dataset.method;
    setSelected(methodBtns, btn);

    const isPhone = method === "phone";
    input.type = isPhone ? "tel" : "email";
    input.inputMode = isPhone ? "tel" : "email";
    input.autocomplete = isPhone ? "tel" : "email";
    input.placeholder = isPhone ? t("placeholderMobile") : t("placeholderEmail");

    input.value = "";
    clearInputError();
}

methodBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
        setMethod(btn);
        input.focus(); // picking a method goes straight to the field
    });
});

// ---------- Arrow keys inside a .seg (a radiogroup: one Tab stop, arrows move in it) ----------
// ← → ↑ ↓ step to the previous/next button (wrapping round), Home/End jump to the first/last.
// The button is picked the way a click picks it, then takes focus: for the method group the
// click moves focus to the input, the focus() right after brings it back to the radio.
document.querySelectorAll(".seg").forEach((group) => {
    group.addEventListener("keydown", (e) => {
        const btns = [...group.querySelectorAll(".seg__btn")];
        const current = btns.indexOf(e.target);
        if (current === -1) return;

        let next;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (current + 1) % btns.length;
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (current - 1 + btns.length) % btns.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = btns.length - 1;
        else return;

        e.preventDefault(); // the arrows would scroll the page
        btns[next].click();
        btns[next].focus();
    });
});

// ---------- Mobile: only allow digits and + ( ) - space ----------
input.addEventListener("input", () => {
    if (method === "phone") {
        const cleaned = input.value.replace(/[^\d+\s()-]/g, "");
        if (cleaned !== input.value) input.value = cleaned; // only rewrite when something was stripped, so the caret doesn't jump
    }
    clearInputError();
});

// ---------- Validation ----------
function isValid(value) {
    if (method === "phone") {
        const digits = value.replace(/\D/g, "");
        return digits.length >= 10 && digits.length <= 15;
    }
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

// ---------- QR ----------
// Rendered at 2x of its 160 CSS px display size (style.css): a blurry code is the last thing
// a guest wants to show at the counter.
const QR_SIZE = 320;

function generateQR(guestToken) {
    // Clear previous QR code
    qr.innerHTML = "";

    new QRCode(qr, {
        text: guestToken,
        width: QR_SIZE,
        height: QR_SIZE,
        colorDark: "#000000",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H,
    });

    // qrcodejs leaves the <img> without an alt; the ticket text already says what the code is for
    const img = qr.querySelector("img");
    if (img) img.alt = "";
}

// ---------- Ticket (after submit) ----------
function showTicket(claim) {
    // Generate the QR first: if the library is missing this throws while the
    // form is still visible, so the submit handler can show the error there.
    generateQR(claim.guestToken);
    form.hidden = true;
    ticketEl.hidden = false;
    ticketTitleEl.focus(); // the form (and its focused button) is gone: announce what replaced it
    startClaimPolling(claim);
}

// The only way back from a final ticket ("collected", "no longer active"): nothing else
// brings the form up again.
function resetToForm() {
    stopClaimPolling();
    claimStatus = "";
    renderClaimStatus();
    ticketAgainBtn.hidden = true;
    ticketEl.hidden = true;
    form.hidden = false;
    submitBtn.disabled = false;
    submitBtn.classList.remove("is-loading");
    input.value = "";
    noteInput.value = "";
    clearError();
    input.focus();
}
ticketAgainBtn.addEventListener("click", resetToForm);

// ---------- Claim persistence ----------
// The ticket is kept in sessionStorage so a reload or a restored tab brings it back instead
// of making the guest register again (the API has no dedupe: that would be a second claim).
// sessionStorage rather than localStorage so a new tab starts clean — a venue tablet that
// opens the page afresh must not show the previous guest's ticket.
const CLAIM_STORAGE_KEY = "amulock-claim";

function loadClaim() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(CLAIM_STORAGE_KEY));
        if (saved && saved.venueToken === VENUE_TOKEN && saved.guestToken) return saved;
    } catch (err) {}
    return null;
}

function saveClaim(claim) {
    try {
        sessionStorage.setItem(
            CLAIM_STORAGE_KEY,
            JSON.stringify({ venueToken: VENUE_TOKEN, guestToken: claim.guestToken, status: claim.status }),
        );
    } catch (err) {}
}

function clearClaim() {
    try {
        sessionStorage.removeItem(CLAIM_STORAGE_KEY);
    } catch (err) {}
}

// ---------- Claim status (ticket screen) ----------
// GET /guest/claims/{guestToken} is polled so the guest sees drop-off and pickup happen.
// collected/unclaimed (and a claim deleted on event close) are final. The next poll is only
// scheduled once the previous one has answered, so requests never pile up, and nothing is
// polled while the tab is hidden (visibilitychange resumes with an immediate poll). 10 s
// covers the drop-off window right after registering; the API allows 600 reads per minute
// per IP — guests on the venue's Wi-Fi share that budget — so it slows down afterwards.
const CLAIM_POLL_FAST_MS = 10000;
const CLAIM_POLL_FAST_FOR_MS = 120000;
const CLAIM_POLL_SLOW_MS = 30000;
const CLAIM_STATUS_KEYS = {
    pending: "claimPending",
    stored: "claimStored",
    collected: "claimCollected",
    unclaimed: "claimUnclaimed",
    gone: "claimGone", // client-side only: the API answers 404 ClaimNotFoundError for a deleted claim
};
const FINAL_CLAIM_KEYS = ["claimCollected", "claimUnclaimed", "claimGone"];

let claimStatus = ""; // dictionary key of the current status ("" before the ticket)
let polledClaim = null; // the claim being polled; null when polling is stopped
let claimTimer = null; // the pending setTimeout; null when none is scheduled
let pollInFlight = false;
let claimPollStartedAt = 0;

function renderClaimStatus() {
    ticketStatusEl.textContent = claimStatus ? t(claimStatus) : "";
}

// `claim` is the API's claim object ({ guestToken, status }), remembered so the ticket survives a reload
function setClaimStatus(claim) {
    const key = CLAIM_STATUS_KEYS[claim.status];
    if (!key) console.warn("[claim] unknown status from API:", claim.status);
    claimStatus = key || "claimPending";
    saveClaim(claim);
    renderClaimStatus();

    if (FINAL_CLAIM_KEYS.includes(claimStatus)) {
        stopClaimPolling();
        if (claimStatus !== "claimUnclaimed") clearClaim(); // done or deleted: next visit starts at the form
    }
    ticketAgainBtn.hidden = polledClaim !== null; // offered once polling has stopped
}

function stopClaimPolling() {
    clearTimeout(claimTimer);
    claimTimer = null;
    polledClaim = null;
}

function startClaimPolling(claim) {
    stopClaimPolling();
    claimPollStartedAt = Date.now();
    polledClaim = claim;
    setClaimStatus(claim); // stopClaimPolling() inside if the status is already final
    if (polledClaim) pollClaim(); // poll right away: a restored ticket may be stale
}

async function pollClaim() {
    if (pollInFlight || !polledClaim) return;
    pollInFlight = true;
    const claim = polledClaim;
    try {
        let fresh = null;
        try {
            fresh = await getClaim(claim.guestToken);
        } catch (err) {
            // pending claims are deleted when the event closes; a network blip
            // or timeout just waits for the next poll
            if (err instanceof ApiError && err.code === "ClaimNotFoundError") {
                setClaimStatus({ guestToken: claim.guestToken, status: "gone" });
            }
        }
        if (fresh && polledClaim) setClaimStatus(fresh); // polledClaim is null if reset meanwhile
        if (!polledClaim || document.hidden) return; // final, reset, or hidden: visibilitychange resumes
        const fast = Date.now() - claimPollStartedAt < CLAIM_POLL_FAST_FOR_MS;
        claimTimer = setTimeout(pollClaim, fast ? CLAIM_POLL_FAST_MS : CLAIM_POLL_SLOW_MS);
    } finally {
        pollInFlight = false;
    }
}

document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        clearTimeout(claimTimer);
        claimTimer = null;
    } else if (polledClaim && !claimTimer) {
        pollClaim(); // back in view: refresh now, then continue
    }
});

// ---------- Venue line + offer text ----------
function renderVenue() {
    venueNameEl.textContent = venueName ? t("welcome") + venueName + "!" : "";
}

function renderOffer() {
    formOfferEl.textContent = offerText;
    ticketOfferEl.textContent = offerText;
}

// ---------- Submit ----------
form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const value = input.value.trim();
    const note = noteInput.value.trim();

    if (!isValid(value)) {
        showError(method === "phone" ? "errorMobile" : "errorEmail");
        input.focus();
        return;
    }

    submitBtn.disabled = true;
    submitBtn.classList.add("is-loading");

    try {
        // claims need the venue's id; if the startup lookup failed or is still
        // in flight, retry it here instead of sending a claim that can't work
        if (!venueId) {
            await ensureVenueInfo();
        }

        const result = await sendContact(method, value, venueId, note);
        if (!result.guestToken) throw new Error("No guestToken in response");
        saveClaim(result); // the claim exists on the server from here on: remember it before the QR can throw
        showTicket(result);
    } catch (err) {
        console.error("Submit failed:", err);
        // a 422 from the API is about the contact it was asked to store (ContactInput validates it)
        const contactInvalid = err instanceof ApiError && err.code === "ValidationError";
        showError(contactInvalid ? (method === "phone" ? "errorMobile" : "errorEmail") : messageFor(err));
        submitBtn.disabled = false;
        submitBtn.classList.remove("is-loading");
    }
});

// ---------- Start ----------
applyLanguage();
function showVenue(info) {
    venueId = info.venueId ?? null;
    venueName = info.venueName ?? "";
    offerText = info.event?.offerText ?? "";
    renderVenue();
    renderOffer();
}

// One shared lookup: a fast submit reuses the startup request instead of racing a
// duplicate. A failure resets the promise so the next submit retries fresh.
function ensureVenueInfo() {
    if (!venueInfoPromise) {
        venueInfoPromise = getVenueInfo(VENUE_TOKEN).then(showVenue);
        venueInfoPromise.catch(() => { venueInfoPromise = null; });
    }
    return venueInfoPromise;
}

if (!VENUE_TOKEN) {
    showError("errorNoVenue");
    submitBtn.disabled = true;
} else if (!TOKEN_PATTERN.test(VENUE_TOKEN)) {
    // the API would answer 422 ValidationError; say it in the guest's words instead
    showError("errorVenueNotFound");
    submitBtn.disabled = true;
} else {
    // a ticket kept for this tab comes back as it was (reload, restored tab). The venue
    // lookup still runs: the offer text lives on the ticket too.
    const saved = loadClaim();
    if (saved) showTicket({ guestToken: saved.guestToken, status: saved.status || "pending" });
    ensureVenueInfo().catch((err) => {
        console.error("Could not load venue info:", err);
        showError(messageFor(err));
    });
}
