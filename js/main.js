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
import * as explorer from "./features/explorer.js";
import * as records from "./features/records.js";
import * as recap from "./features/recap.js";
import * as heatmap from "./features/heatmap.js";

const VIEWS = ["dashboard", "train", "history", "settings"];

// ---------- Views (hash routing: #dashboard, #train, #history, #settings) ----------

function currentView() {
  const name = location.hash.slice(1);
  return VIEWS.includes(name) ? name : "dashboard";
}

function showView() {
  const name = currentView();
  for (const view of document.querySelectorAll("[data-view]")) view.hidden = view.dataset.view !== name;
  for (const link of document.querySelectorAll("[data-nav]")) {
    const on = link.getAttribute("href") === `#${name}`;
    link.classList.toggle("active", on);
    if (on) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (name === "train") explorer.show();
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
for (const feature of [feedback, settings, stats, ring, mood, habits, water, workouts, chart, timer, explorer, records, recap, heatmap]) {
  feature.mount();
}

window.addEventListener("hashchange", showView);
showView();
