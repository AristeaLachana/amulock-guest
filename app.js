const loader = document.getElementById("loader");
const landing = document.getElementById("landing");

// How long the logo stays on screen (in milliseconds)
const LOADER_TIME = 2000;

window.addEventListener("load", () => {
  setTimeout(() => {
    loader.classList.add("is-hidden");   // logo fades out
    landing.classList.add("is-visible"); // landing page fades in
  }, LOADER_TIME);
});