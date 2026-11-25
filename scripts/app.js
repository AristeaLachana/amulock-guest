const form = document.getElementById("submit-form");
const input = document.getElementById("info");
const errorEl = document.getElementById("form-error");
const methodBtns = document.querySelectorAll("[data-method]");
const langBtns = document.querySelectorAll("[data-lang]");

let method = "mobile";
let lang = getStartLanguage();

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

// ---------- Apply the current language to the page ----------
function applyLanguage() {
    document.documentElement.lang = lang;

    // Every element with data-i18n gets its text from the dictionary
    document.querySelectorAll("[data-i18n]").forEach((el) => {
        el.textContent = t(el.dataset.i18n);
    });

    input.placeholder = method === "mobile" ? t("placeholderMobile") : t("placeholderEmail");

    // Highlight the active language button
    langBtns.forEach((b) => {
        const active = b.dataset.lang === lang;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active);
    });

    errorEl.textContent = "";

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

        const isMobile = method === "mobile";
        input.type = isMobile ? "tel" : "email";
        input.inputMode = isMobile ? "tel" : "email";
        input.autocomplete = isMobile ? "tel" : "email";
        input.placeholder = isMobile ? t("placeholderMobile") : t("placeholderEmail");

        input.value = "";
        errorEl.textContent = "";
        input.focus();
    });
});

// ---------- Mobile: only allow digits and + ( ) - space ----------
input.addEventListener("input", () => {
    if (method === "mobile") {
        input.value = input.value.replace(/[^\d+\s()-]/g, "");
    }
    errorEl.textContent = "";
});

// ---------- Validation ----------
function isValid(value) {
    if (method === "mobile") {
        const digits = value.replace(/\D/g, "");
        return digits.length >= 10 && digits.length <= 15;
    }
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

// ---------- Submit ----------
form.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = input.value.trim();

    if (!isValid(value)) {
        errorEl.textContent = method === "mobile"
            ? t("errorMobile")
            : t("errorEmail");
        input.focus();
        return;
    }

    // !!!!!!!!!!!!!!!!!!!!!!!! TODO: send `value` to your backend here!!!!!!!!!!!!!!!!!!!!

    form.reset();
    window.location.href = "pages/test.html";
});

// ---------- Start ----------
applyLanguage();