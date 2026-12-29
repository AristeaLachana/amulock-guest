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
const ticketOfferEl = document.getElementById("ticket-offer");
const ticketStatusEl = document.getElementById("ticket-status");
const ticketsBtn = document.getElementById("tickets-btn");
const ticketsCountEl = document.getElementById("tickets-count");
const ticketsCardEl = document.getElementById("tickets-card");
const ticketsTitleEl = ticketsCardEl.querySelector("h2");
const ticketsHeroEl = document.getElementById("tickets-hero");
const heroItemEl = document.getElementById("hero-item");
const heroNoEl = document.getElementById("hero-no");
const heroStampEl = document.getElementById("hero-stamp");
const ticketsListEl = document.getElementById("tickets-list");
const ticketsEmptyEl = document.getElementById("tickets-empty");
const ticketsRegisteredEl = document.getElementById("tickets-registered");
const ticketsNewBtn = document.getElementById("tickets-new");

let method = "phone";
let lang = getStartLanguage();
let venueName = "";
let offerText = ""; // the open event's offer text, e.g. "Show your claim at the bar for a free shot"
let venueId = null; // UUID the claim is made against; null until the venue lookup succeeds
let venueInfoPromise = null; // the in-flight/done venue lookup, shared by startup and submit
let heroClaim = null; // the claim shown full-size as the tickets view's hero (null = none)
let lastQrToken = ""; // guestToken the visible QR was generated for — regenerate only on change
let announceRegistered = false; // one-shot: the tickets view's success banner is the fresh submit's news — re-entering the view retires it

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

    // The venue line, the claim status line, the tickets view and the nav badge are
    // built by hand (no data-i18n), so refresh them here too
    renderVenue();
    renderClaimStatus();
    renderTicketsView();
    renderTicketsNav();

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

// ---------- Views (form / tickets) ----------
// One card visible at a time. The focused card's h2 (tabindex="-1") announces the switch
// to screen readers; the form keeps its own focus target (the input). Leaving the tickets
// view stops the hero's poll and clears the status line — the chips are covered by the
// view's one-shot refresh instead of a second polling loop.
let view = "form";

function showView(name) {
    view = name;
    renderTicketsNav(); // view changes count as nav updates too (e.g. a migrated claim)
    if (name !== "tickets") {
        stopClaimPolling();
        claimStatus = "";
        renderClaimStatus();
    }
    form.hidden = name !== "form";
    ticketsCardEl.hidden = name !== "tickets";
    if (name === "tickets") ticketsTitleEl.focus();
}

// The way back to the form for another claim, from the tickets view's bottom button.
// Nothing stored is cleared: the claims (and the nav badge) survive; only the fields
// and errors reset.
function resetToForm() {
    showView("form");
    submitBtn.disabled = false;
    submitBtn.classList.remove("is-loading");
    input.value = "";
    noteInput.value = "";
    clearError();
    input.focus();
}
ticketsNewBtn.addEventListener("click", resetToForm);

// ---------- Tickets nav button ----------
// A counter for the tab's claims in the header: hidden at 0, else the count. Refreshed
// from upsertClaim()/clearClaim() on storage changes and from showView() on view changes.
function renderTicketsNav() {
    const count = loadClaims().length;
    ticketsCountEl.textContent = String(count);
    ticketsBtn.hidden = count === 0;
}
ticketsBtn.addEventListener("click", () => showTickets());

// ---------- Claim persistence ----------
// Claims are kept in sessionStorage so a reload or a restored tab brings them back instead
// of making the guest register again (the API has no dedupe: that would be a second
// claim). One key holds every claim of the tab — { venueToken, claims: [...] } — because
// a guest can register several items before the first one is collected. What the guest
// typed (contact/note) is stored too: the API never echoes it back. The contact is kept
// so the record is complete but is never displayed; the note titles the hero and rows.
// sessionStorage rather than localStorage so a new tab starts clean —
// a venue tablet that opens the page afresh must not show the previous guest's tickets.
const CLAIM_STORAGE_KEY = "amulock-claims";
const LEGACY_CLAIM_KEY = "amulock-claim"; // single-claim key of earlier releases

function loadClaims() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(CLAIM_STORAGE_KEY));
        if (saved && saved.venueToken === VENUE_TOKEN && Array.isArray(saved.claims)) {
            return saved.claims.filter((claim) => claim && claim.guestToken);
        }
    } catch (err) {}

    // One-time migration: the old key held a single { venueToken, guestToken, status }
    // record without contact/note/createdAt — carry it into the array shape so a reload
    // mid-session doesn't drop a live claim (its row falls back to the generic item
    // title, without a time). Only claimed
    // for this venue — the venueToken check the old key's loader did, kept as-is.
    let legacy = null;
    try {
        legacy = JSON.parse(sessionStorage.getItem(LEGACY_CLAIM_KEY));
    } catch (err) {}
    if (legacy && legacy.venueToken === VENUE_TOKEN && legacy.guestToken) {
        const claims = [{ guestToken: legacy.guestToken, status: legacy.status || "pending" }];
        writeClaims(claims);
        try {
            sessionStorage.removeItem(LEGACY_CLAIM_KEY);
        } catch (err) {}
        return claims;
    }
    return [];
}

function writeClaims(claims) {
    try {
        sessionStorage.setItem(CLAIM_STORAGE_KEY, JSON.stringify({ venueToken: VENUE_TOKEN, claims: claims }));
    } catch (err) {}
}

// Newest last in storage; the view renders newest-first. Upsert by guestToken: a poll
// only moves the status (what the guest typed stays), a fresh submit appends.
function upsertClaim(claim) {
    const claims = loadClaims();
    const stored = claims.find((c) => c.guestToken === claim.guestToken);
    if (stored) {
        stored.status = claim.status;
        if (!stored.createdAt && claim.createdAt) stored.createdAt = claim.createdAt;
    } else {
        claims.push({
            guestToken: claim.guestToken,
            status: claim.status,
            createdAt: claim.createdAt || null,
            contactType: claim.contactType || null,
            contact: claim.contact || "",
            note: claim.note || "",
        });
    }
    writeClaims(claims);
    renderTicketsNav();
}

// Removes a single claim — only ever called for "gone": the API deleted it, so keeping
// it would offer a dead QR. collected/unclaimed stay in the view for the session.
function clearClaim(guestToken) {
    writeClaims(loadClaims().filter((c) => c.guestToken !== guestToken));
    renderTicketsNav();
}

// ---------- Claim status (the tickets view's hero) ----------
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
// The same statuses as the collapsed rows' short labels — the hero shows the full
// claim* sentences above instead
const CLAIM_PILL_KEYS = {
    pending: "statusPending",
    stored: "statusStored",
    collected: "statusCollected",
    unclaimed: "statusUnclaimed",
    gone: "statusGone",
};
// The sentence keys mapped back to their statuses — the hero stamp renders from
// claimStatus like the sentence does, so it needs the status spelling back
const CLAIM_STATUS_FROM_KEY = Object.fromEntries(
    Object.entries(CLAIM_STATUS_KEYS).map(([status, key]) => [key, status])
);
const FINAL_CLAIM_KEYS = ["claimCollected", "claimUnclaimed", "claimGone"];
// The same three in the spellings stored on a saved claim (the API's statuses plus the
// client-side "gone") — the view's refresh skips claims already in a terminal state
const FINAL_STORED_STATUSES = ["collected", "unclaimed", "gone"];

let claimStatus = ""; // dictionary key of the current status ("" before the hero is shown)
let polledClaim = null; // the claim being polled; null when polling is stopped
let claimTimer = null; // the pending setTimeout; null when none is scheduled
let pollInFlight = false;
let claimPollStartedAt = 0;

// The hero's two status surfaces: the long sentence and the rotated stamp both re-render
// from claimStatus, so a poll's transition restyles the stamp the moment it happens.
function renderClaimStatus() {
    ticketStatusEl.textContent = claimStatus ? t(claimStatus) : "";

    // the stamp: the same status, short and stamped — its class carries the status,
    // its label the status* text (both empty until the hero has one)
    const status = CLAIM_STATUS_FROM_KEY[claimStatus];
    heroStampEl.textContent = status ? t(CLAIM_PILL_KEYS[status]) : "";
    heroStampEl.className = "tag__stamp" + (status ? " tag__stamp--" + status : "");
}

// `claim` is the API's claim object ({ guestToken, status }), remembered so the hero survives a reload
function setClaimStatus(claim) {
    const key = CLAIM_STATUS_KEYS[claim.status];
    if (!key) console.warn("[claim] unknown status from API:", claim.status);
    claimStatus = key || "claimPending";
    // the hero's object is a storage snapshot, not the stored record itself — keep its
    // status in sync so a row tap / re-render always shows what the poll last saw
    if (heroClaim && heroClaim.guestToken === claim.guestToken) heroClaim.status = claim.status;
    upsertClaim(claim);
    renderClaimStatus();

    if (FINAL_CLAIM_KEYS.includes(claimStatus)) {
        stopClaimPolling();
        // "gone" (deleted server-side) leaves storage too; collected/unclaimed stay —
        // they are kept for the whole session. The hero stays either way and shows the
        // final sentence; only the rail needs re-rendering (the gone claim lost its chip).
        if (claimStatus === "claimGone") {
            clearClaim(claim.guestToken);
            renderTicketsView();
        }
    }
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
    if (polledClaim) pollClaim(); // poll right away: a restored hero may be stale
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
    } else if (view === "tickets") {
        refreshNonFinalClaims(); // the chips' one-shot catch-up, repeated on return
        if (polledClaim && !claimTimer) pollClaim(); // back in view: refresh now, then continue
    }
});

// ---------- Tickets view (wallet: the selected claim as the hero tag, the rest as chips) ----------
// One combined view instead of a separate ticket screen and list. The hero renders as a
// cloakroom tag — the claim full-size (№, item title, QR, ticketText line, offer, stamp
// + long status sentence) — and is the claim being polled; every other claim hangs off
// the tag rail as a chip. Storage is newest-last — the view reads it backwards — and
// the contact a guest typed is stored but never displayed anywhere.
function showTickets(claimToSelect) {
    announceRegistered = false; // entering the view spends the banner's news — the submit path re-arms it after this call
    showView("tickets");
    const claims = loadClaims();
    heroClaim = claimToSelect || claims[claims.length - 1] || null; // default: the newest
    renderTicketsView();
    if (heroClaim) startClaimPolling(heroClaim); // polling follows the hero
    refreshNonFinalClaims(); // one-shot catch-up when the view opens, not a polling loop
}

function renderTicketsView() {
    const claims = loadClaims();
    ticketsHeroEl.hidden = !heroClaim;
    ticketsEmptyEl.hidden = !!(heroClaim || claims.length); // defensive: the nav button hides at 0
    ticketsRegisteredEl.hidden = !announceRegistered; // renders keep the banner as it is — only the flag moves it

    if (heroClaim) {
        heroItemEl.textContent = heroClaim.note || t("itemFallback");
        // the tag number: the claim's place in registration order (storage is
        // oldest-first) — purely cosmetic, the QR stays the real identifier. A gone
        // hero has left storage and loses its number along with its chip.
        const heroNo = claims.findIndex((c) => c.guestToken === heroClaim.guestToken) + 1;
        heroNoEl.textContent = heroNo > 0 ? "№ " + heroNo : "";
        // the QR only regenerates when the hero claim changes — never on plain
        // re-renders or language switches (the code itself never changes)
        if (heroClaim.guestToken !== lastQrToken) {
            generateQR(heroClaim.guestToken);
            lastQrToken = heroClaim.guestToken;
        }
        renderClaimStatus();
    }

    // the rail: every claim but the hero, newest first, each chip keeping its
    // registration number (№ = place in storage order). Only the rail is rebuilt — the
    // hero markup is static so its QR element survives
    ticketsListEl.innerHTML = "";
    for (let i = claims.length - 1; i >= 0; i--) {
        if (heroClaim && claims[i].guestToken === heroClaim.guestToken) continue;
        ticketsListEl.appendChild(ticketChipEl(claims[i], i + 1));
    }
}

// 21:42 in the guest's language — no date, the tickets are all from tonight
function formatClaimTime(createdAt) {
    if (!createdAt) return "";
    const date = new Date(createdAt);
    if (isNaN(date)) return "";
    return date.toLocaleTimeString(lang === "el" ? "el-GR" : "en-GB", { hour: "2-digit", minute: "2-digit" });
}

// A small hanging tag for a collapsed claim: the number, a status dot and the note.
// Tapping swaps that claim into the hero and moves polling with it. Migrated records
// (the old single-claim key) have no note — they fall back to the generic item title.
function ticketChipEl(claim, number) {
    const statusKey = CLAIM_PILL_KEYS[claim.status] || "statusPending";
    const labelText = t(statusKey);
    const time = formatClaimTime(claim.createdAt);

    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag tag--chip tag--chip--" + (claim.status || "pending");

    const no = document.createElement("span");
    no.className = "tag__chip-no";
    no.textContent = number; // plain digits — the aria-label spells it out with the rest

    const dot = document.createElement("span");
    dot.className = "tag__chip-dot";
    dot.setAttribute("aria-hidden", "true"); // the color is decorative; the label text carries the meaning

    const title = document.createElement("span");
    title.className = "tag__chip-title";
    title.textContent = claim.note || t("itemFallback");

    chip.appendChild(no);
    chip.appendChild(dot);
    chip.appendChild(title);

    // "3, black bag, Stored, 21:58" — one sentence instead of a row of loose spans
    chip.setAttribute("aria-label", [number, title.textContent, labelText, time].filter(Boolean).join(", "));

    chip.addEventListener("click", () => {
        heroClaim = claim;
        announceRegistered = false; // a different claim's context: the banner retires here too
        renderTicketsView();
        startClaimPolling(claim);
        heroItemEl.focus();
    });
    return chip;
}

// One-shot refresh of every non-final claim: sequential getClaim calls that update the
// stored status, drop "gone" claims (chip + storage entry) and re-render as answers come
// in. Runs when the tickets view opens and again on visibilitychange while it is open.
// The hero is skipped — polling already owns it — so only the chips are refreshed here.
let listRefreshInFlight = false;

async function refreshNonFinalClaims() {
    if (listRefreshInFlight || view !== "tickets") return;
    listRefreshInFlight = true;
    try {
        for (const claim of loadClaims()) {
            if (FINAL_STORED_STATUSES.includes(claim.status)) continue;
            if (polledClaim && claim.guestToken === polledClaim.guestToken) continue; // the polled hero
            if (view !== "tickets") break; // the guest moved on: stop poking the API
            try {
                const fresh = await getClaim(claim.guestToken);
                upsertClaim({ guestToken: claim.guestToken, status: fresh.status });
            } catch (err) {
                // like the hero's poll: a deleted claim is "gone", a network blip waits
                if (err instanceof ApiError && err.code === "ClaimNotFoundError") {
                    clearClaim(claim.guestToken);
                }
            }
            if (view === "tickets") renderTicketsView();
        }
        if (view === "tickets") renderTicketsView();
    } finally {
        listRefreshInFlight = false;
    }
}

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
        // the claim exists on the server from here on: remember it before the QR can
        // throw, together with what the guest typed — the API never echoes contact/note
        upsertClaim({
            guestToken: result.guestToken,
            status: result.status || "pending",
            createdAt: result.createdAt,
            contactType: method,
            contact: value,
            note: note,
        });
        showTickets({
            guestToken: result.guestToken,
            status: result.status || "pending",
            createdAt: result.createdAt,
            contactType: method,
            contact: value,
            note: note,
        }); // the new claim becomes the hero
        // the one-shot success banner: showTickets' internal renders already ran (none
        // follow for a single claim), so show it here; the flag keeps it across later
        // re-renders (language switch, refresh) and every re-entry of the view hides it
        announceRegistered = true;
        ticketsRegisteredEl.hidden = false;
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
    // tickets kept for this tab come back as they were (reload, restored tab): the tickets
    // view opens with the newest claim as its hero, whatever its status. The venue lookup
    // still runs: the offer text lives on the hero too.
    const claims = loadClaims(); // also runs the one-time migration from the old single-claim key
    if (claims.length) showTickets();
    ensureVenueInfo().catch((err) => {
        console.error("Could not load venue info:", err);
        showError(messageFor(err));
    });
}
