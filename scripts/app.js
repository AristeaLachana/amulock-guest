const form = document.getElementById("submit-form");
const input = document.getElementById("info");
const noteInput = document.getElementById("note");
const errorEl = document.getElementById("form-error");
const methodBtns = document.querySelectorAll("[data-method]");
const langBtns = document.querySelectorAll("[data-lang]");
const qr = document.getElementById("qrcode");

let method = "phone";
let lang = getStartLanguage();
let venueName = "";
let venueId = null; // UUID the claim is made against; null until the venue lookup succeeds

// Which language to start with: saved choice, else the phone's language, else English
function getStartLanguage() {
    try {
        const saved = localStorage.getItem("amulock-lang");
        if (saved && TEXT[saved]) return saved;
    } catch (err) {}
    return navigator.language.startsWith("el") ? "el" : "en";
}

// Short helper: t("title") gives the title in the current language
function t(key) {
    return TEXT[lang][key];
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

// Only the two errors a guest can act on; everything else keeps the generic message
function messageFor(err) {
    if (err instanceof ApiError) {
        if (err.code === "VenueNotFoundError") return "errorVenueNotFound";
        if (err.code === "EventNotOpenError") return "errorCloakroomClosed";
    }
    return "errorServer";
}

// ---------- Apply the current language to the page ----------
function applyLanguage() {
    document.documentElement.lang = lang;

    // Every element with data-i18n gets its text from the dictionary
    document.querySelectorAll("[data-i18n]").forEach((el) => {
        el.textContent = t(el.dataset.i18n);
    });

    input.placeholder = method === "phone" ? t("placeholderMobile") : t("placeholderEmail");
    noteInput.placeholder = t("placeholderNote");

    // The venue line and the claim status line are built by hand (no
    // data-i18n), so refresh them here too
    renderVenue();
    renderClaimStatus();

    // Highlight the active language button
    langBtns.forEach((b) => {
        const active = b.dataset.lang === lang;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active);
    });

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
methodBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
        method = btn.dataset.method;

        methodBtns.forEach((b) => {
            const active = b === btn; //value will be true or false
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-pressed", active);
        });

        const isPhone = method === "phone";
        input.type = isPhone ? "tel" : "email";
        input.inputMode = isPhone ? "tel" : "email";
        input.autocomplete = isPhone ? "tel" : "email";
        input.placeholder = isPhone ? t("placeholderMobile") : t("placeholderEmail");

        input.value = "";
        clearError();
        input.focus();
    });
});

// ---------- Mobile: only allow digits and + ( ) - space ----------
input.addEventListener("input", () => {
    if (method === "phone") {
        input.value = input.value.replace(/[^\d+\s()-]/g, "");
    }
    clearError();
});

// ---------- Validation ----------
function isValid(value) {
    if (method === "phone") {
        const digits = value.replace(/\D/g, "");
        return digits.length >= 10 && digits.length <= 15;
    }
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

function generateQR(guestToken) {
    // Clear previous QR code
    qr.innerHTML = "";

    new QRCode(qr, {
        text: guestToken,
        width: 128,
        height: 128,
        colorDark: "#000000",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H,
    });
}

function showTicket(claim) {
    // Generate the QR first: if the library is missing this throws while the
    // form is still visible, so the submit handler can show the error there.
    generateQR(claim.guestToken);
    form.hidden = true;
    document.getElementById("ticket").hidden = false;
    startClaimPolling(claim);
}

// ---------- Claim status (ticket screen) ----------
// GET /guest/claims/{guestToken} is polled so the guest sees drop-off and pickup
// happen. collected/unclaimed (and a claim deleted on event close) are final.
const CLAIM_POLL_MS = 10000;
const CLAIM_STATUS_KEYS = {
    pending: "claimPending",
    stored: "claimStored",
    collected: "claimCollected",
    unclaimed: "claimUnclaimed",
};
const FINAL_CLAIM_KEYS = ["claimCollected", "claimUnclaimed", "claimGone"];

let claimStatus = ""; // dictionary key of the current status ("" before submit)
let claimTimer = null;

function renderClaimStatus() {
    document.getElementById("ticket-status").textContent = claimStatus ? t(claimStatus) : "";
}

function setClaimStatus(key) {
    claimStatus = key;
    renderClaimStatus();
    if (FINAL_CLAIM_KEYS.includes(key)) stopClaimPolling();
}

function stopClaimPolling() {
    if (claimTimer) clearInterval(claimTimer);
    claimTimer = null;
}

function startClaimPolling(claim) {
    stopClaimPolling();
    setClaimStatus(CLAIM_STATUS_KEYS[claim.status] || "claimPending");
    if (FINAL_CLAIM_KEYS.includes(claimStatus)) return;

    claimTimer = setInterval(async () => {
        let fresh;
        try {
            fresh = await getClaim(claim.guestToken);
        } catch (err) {
            // pending claims are deleted when the event closes; a network blip
            // or timeout just waits for the next poll
            if (err instanceof ApiError && err.code === "ClaimNotFoundError") {
                setClaimStatus("claimGone");
            }
            return;
        }
        setClaimStatus(CLAIM_STATUS_KEYS[fresh.status] || "claimPending");
    }, CLAIM_POLL_MS);
}

function renderVenue() {
    const el = document.getElementById("venue-name");
    el.textContent = venueName ? t("welcome") + venueName + "!" : "";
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

    const submitBtn = document.getElementById("submit-btn");
    submitBtn.disabled = true;
    submitBtn.classList.add("is-loading");

    try {
        // claims need the venue's id; if the startup lookup failed or is still
        // in flight, retry it here instead of sending a claim that can't work
        if (!venueId) {
            showVenue(await getVenueInfo(VENUE_TOKEN));
        }

        const result = await sendContact(method, value, venueId, note);
        if (!result.guestToken) throw new Error("No guestToken in response");
        showTicket(result);
    } catch (err) {
        console.error("Submit failed:", err);
        showError(messageFor(err));
        submitBtn.disabled = false;
        submitBtn.classList.remove("is-loading");
    }
});

// ---------- Start ----------
applyLanguage();
function showVenue(info) {
    venueId = info.venueId ?? null;
    venueName = info.venueName ?? "";
    renderVenue();
}

if (!VENUE_TOKEN) {
    showError("errorNoVenue");
    document.getElementById("submit-btn").disabled = true;
} else {
    getVenueInfo(VENUE_TOKEN)
        .then(showVenue)
        .catch((err) => {
            console.error("Could not load venue info:", err);
            showError(messageFor(err));
        });
}