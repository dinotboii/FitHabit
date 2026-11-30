// Entry point: sets up the page, the views (Dashboard / Train / History / Settings) and mounts each feature.

import { notify } from "./store.js";
import * as feedback from "./features/feedback.js";
import * as settings from "./features/settings.js";
import * as stats from "./features/stats.js";
import * as ring from "./features/ring.js";
import * as mood from "./features/mood.js";
import * as habits from "./features/habits.js";
import * as water from "./features/water.js";
import * as workouts from "./features/workouts.js";
import * as chart from "./features/chart.js";
import * as timer from "./features/timer.js";
import * as gym from "./features/gym.js";
import * as timelog from "./features/timelog.js";
import * as share from "./features/share.js";
import * as explorer from "./features/explorer.js";
import * as records from "./features/records.js";
import * as recap from "./features/recap.js";
import * as heatmap from "./features/heatmap.js";
import * as guide from "./features/guide.js";
import * as hero from "./features/hero.js";
import * as coach from "./features/coach.js";

const VIEWS = ["dashboard", "workout", "anatomy", "history", "settings"];
const OLD_NAMES = { train: "anatomy" }; // so old links and bookmarks still land somewhere

// ---------- Views (hash routing: #dashboard, #workout, #anatomy, #history, #settings) ----------

function currentView() {
  const hash = location.hash.slice(1);
  const name = OLD_NAMES[hash] ?? hash;
  return VIEWS.includes(name) ? name : "dashboard";
}

function showView() {
  const name = currentView();
  if (location.hash.slice(1) in OLD_NAMES) history.replaceState(null, "", `#${name}`);
  // Only the page containers: other elements (like the model's Front/Side/Back buttons) use data-view too
  for (const view of document.querySelectorAll(".view[data-view]")) view.hidden = view.dataset.view !== name;
  for (const link of document.querySelectorAll("[data-nav]")) {
    const on = link.getAttribute("href") === `#${name}`;
    link.classList.toggle("active", on);
    if (on) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (name === "anatomy") explorer.show();
  window.scrollTo(0, 0);
  notify(); // re-render things that measure their size
}

// ---------- Page setup ----------

document.getElementById("today").textContent = new Date().toLocaleDateString(undefined, {
  weekday: "long", day: "numeric", month: "long", year: "numeric",
});

document.getElementById("log-workout-btn").addEventListener("click", () => {
  if (currentView() !== "dashboard") location.hash = "#dashboard";
  requestAnimationFrame(() => {
    document.getElementById("workouts").scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("workout-minutes").focus({ preventScroll: true });
  });
});

// feedback first, so it records the starting milestones before anything changes
for (const feature of [feedback, settings, hero, stats, ring, mood, habits, water, workouts, chart, timer, gym, coach, timelog, share, explorer, guide, records, recap, heatmap]) {
  feature.mount();
}

// Always load the newest version when online, and keep working offline (see sw.js)
navigator.serviceWorker?.register("sw.js").catch(() => {});

window.addEventListener("hashchange", showView);
showView();
