const loader = document.getElementById("loader");
const landing = document.getElementById("landing");

// How long the logo stays on screen (in milliseconds). The logo-in animation is
// 0.8 s (style.css); the rest used to be dead time at a counter queue.
const LOADER_TIME = 1000;

window.addEventListener("load", () => {
    setTimeout(() => {
        loader.classList.add("is-hidden");   // logo fades out
        landing.classList.add("is-visible"); // landing page fades in
    }, LOADER_TIME);
});
