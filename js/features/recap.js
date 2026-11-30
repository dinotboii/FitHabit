import { update, subscribe } from "../store.js";
import { dateKey, addDays, mondayOf, formatKey } from "../utils/dates.js";
import { doneOn, activeOn } from "./habits.js";
import { glassesOn } from "./water.js";
import { TYPE_ICONS } from "./workouts.js";
import { moodFor } from "./mood.js";

// ---------- Rules (pure) ----------

export function summarizeWeek(state, monday) {
  const keys = Array.from({ length: 7 }, (_, i) => dateKey(addDays(monday, i)));
  const workouts = state.workouts.filter((w) => keys.includes(w.date));

  const perDay = keys.map((key) => ({
    date: key,
    minutes: workouts.filter((w) => w.date === key).reduce((sum, w) => sum + w.minutes, 0),
  }));
  const bestDay = perDay.reduce((best, d) => (d.minutes > (best?.minutes || 0) ? d : best), null);

  const types = new Map();
  for (const w of workouts) types.set(w.type, (types.get(w.type) || 0) + 1);
  const topType = [...types].sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  // Out of the habits that existed on each day, not today's list × 7
  const habitsDone = keys.reduce((sum, key) => sum + doneOn(state.habits, key).length, 0);
  const habitsDue = keys.reduce((sum, key) => sum + activeOn(state.habits, key).length, 0);
  const moods = keys.map((key) => state.mood[key]).filter(Boolean);

  return {
    start: keys[0],
    end: keys[6],
    workouts: workouts.length,
    minutes: perDay.reduce((sum, d) => sum + d.minutes, 0),
    habitPct: habitsDue ? Math.round((habitsDone / habitsDue) * 100) : 0,
    waterAvg: Math.round((keys.reduce((sum, key) => sum + glassesOn(state.water, key), 0) / 7) * 10) / 10,
    bestDay,
    topType,
    moodAvg: moods.length ? Math.round(moods.reduce((a, b) => a + b, 0) / moods.length) : null,
    active: workouts.length > 0 || habitsDone > 0,
  };
}

// Last full week (Mon–Sun) compared with the week before
export function weeklyRecap(state, from = new Date()) {
  const thisMonday = mondayOf(from);
  return {
    last: summarizeWeek(state, addDays(thisMonday, -7)),
    before: summarizeWeek(state, addDays(thisMonday, -14)),
    thisMonday: dateKey(thisMonday),
  };
}

// ---------- View ----------

// Workout types come from saved (possibly imported) data, so escape them before using innerHTML
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function delta(now, before, unit = "") {
  const diff = Math.round((now - before) * 10) / 10;
  if (!diff) return `<span class="delta">same as week before</span>`;
  return `<span class="delta ${diff > 0 ? "up" : "down"}">${diff > 0 ? "+" : ""}${diff}${unit} vs week before</span>`;
}

function range(week) {
  return `${formatKey(week.start, { day: "numeric", month: "short" })} – ${formatKey(week.end, { day: "numeric", month: "short" })}`;
}

function render(state) {
  const { last, before, thisMonday } = weeklyRecap(state);
  document.getElementById("recap-range").textContent = range(last);

  const body = document.getElementById("recap-body");
  if (!last.active) {
    body.innerHTML = `<p class="muted">Nothing was logged last week. This week is a fresh start 💪</p>`;
  } else {
    // Values below are numbers, our own labels, or escaped with esc()
    body.innerHTML = `
      <div class="recap-metrics">
        <div><span class="tile-label">Workouts</span><strong>${last.workouts}</strong>${delta(last.workouts, before.workouts)}</div>
        <div><span class="tile-label">Active minutes</span><strong>${last.minutes}</strong>${delta(last.minutes, before.minutes)}</div>
        <div data-feature="habits"><span class="tile-label">Habits done</span><strong>${last.habitPct}%</strong>${delta(last.habitPct, before.habitPct, " pts")}</div>
        <div data-feature="water"><span class="tile-label">Water / day</span><strong>${last.waterAvg}</strong>${delta(last.waterAvg, before.waterAvg)}</div>
      </div>
      <ul class="recap-highlights">
        ${last.bestDay ? `<li>⭐ Best day: <strong>${formatKey(last.bestDay.date, { weekday: "long" })}</strong> with ${last.bestDay.minutes} active min</li>` : ""}
        ${last.topType ? `<li>${TYPE_ICONS[last.topType] || "✨"} Favourite workout: <strong>${esc(last.topType)}</strong></li>` : ""}
        ${last.moodAvg ? `<li>${moodFor(last.moodAvg).emoji} Average mood: <strong>${moodFor(last.moodAvg).label}</strong></li>` : ""}
      </ul>`;
  }

  // Dashboard banner until this week's recap has been seen
  const banner = document.getElementById("recap-banner");
  banner.hidden = !state.settings.showRecapBanner || !last.active || state.settings.recapSeen === thisMonday;
  document.getElementById("recap-banner-text").textContent = `Your weekly recap for ${range(last)} is ready`;
}

function markSeen() {
  update((s) => {
    s.settings.recapSeen = weeklyRecap(s).thisMonday;
  });
}

export function mount() {
  document.getElementById("recap-view").addEventListener("click", () => {
    markSeen();
    location.hash = "#history";
  });
  document.getElementById("recap-dismiss").addEventListener("click", markSeen);
  subscribe(render);
}
