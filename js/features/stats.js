import { subscribe } from "../store.js";
import { dateKey, daysAgo, mondayOf } from "../utils/dates.js";

const minutesToday = (workouts, key) => workouts.filter((w) => w.date === key).reduce((n, w) => n + w.minutes, 0);
import { currentStreak, doneOn, activeOn } from "./habits.js";
import { thisWeek } from "./workouts.js";
import { glassesOn } from "./water.js";
import { tileShown } from "../utils/features.js";

// Ticked sets in gym workouts on one day
const setsOn = (sessions, key) =>
  sessions.filter((s) => s.date === key).reduce((n, s) => n + s.exercises.reduce((m, e) => m + e.sets.filter((x) => x.doneAt).length, 0), 0);

// ---------- Rules (pure) ----------

// Last 7 days (oldest first) for each tile's mini chart, as 0–1 bar heights
export function weekSeries(state, from = new Date()) {
  const days = Array.from({ length: 7 }, (_, i) => dateKey(daysAgo(6 - i, from)));
  const minutes = (key) => state.workouts.filter((w) => w.date === key).reduce((n, w) => n + w.minutes, 0);
  const maxMinutes = Math.max(state.settings.moveGoal, ...days.map(minutes));
  const maxSets = Math.max(1, ...days.map((key) => setsOn(state.sessions, key)));
  return {
    minutes: days.map((key) => Math.min(1, minutes(key) / state.settings.moveGoal)),
    sets: days.map((key) => setsOn(state.sessions, key) / maxSets),
    habits: days.map((key) => {
      const active = activeOn(state.habits, key).length;
      return active ? doneOn(state.habits, key).length / active : 0;
    }),
    // A day counts toward the streak tile if you checked off any habit
    streak: days.map((key) => (state.habits.some((h) => h.doneDates.includes(key)) ? 1 : 0)),
    workouts: days.map((key) => minutes(key) / maxMinutes),
    water: days.map((key) => Math.min(1, glassesOn(state.water, key) / state.settings.waterGoal)),
  };
}

// ---------- View ----------

function setStat(name, value, note) {
  document.getElementById(`stat-${name}`).textContent = value;
  document.getElementById(`stat-${name}-note`).textContent = note;
}

function setSpark(name, values) {
  const el = document.getElementById(`spark-${name}`);
  if (!el) return;
  if (el.children.length !== values.length) {
    el.innerHTML = "";
    for (let i = 0; i < values.length; i++) el.append(document.createElement("i"));
  }
  values.forEach((v, i) => {
    el.children[i].style.height = `${Math.max(8, Math.round(v * 100))}%`;
    el.children[i].classList.toggle("on", v > 0);
  });
}

function render(state) {
  for (const tile of document.querySelectorAll("[data-tile]")) {
    tile.hidden = !tileShown(state.settings, tile.dataset.tile);
  }

  const today = dateKey();

  const done = doneOn(state.habits, today).length;
  const total = state.habits.length;
  setStat("habits", `${done}/${total}`, total ? `${Math.round((done / total) * 100)}% complete` : "Add a habit");

  let best = null;
  for (const h of state.habits) {
    const s = currentStreak(h.doneDates);
    if (s > 0 && (!best || s > best.streak)) best = { name: h.name, streak: s };
  }
  setStat("streak", `${best ? best.streak : 0} day${best?.streak === 1 ? "" : "s"}`, best ? best.name : "Start one today");

  const week = thisWeek(state.workouts);
  const minutes = week.reduce((sum, w) => sum + w.minutes, 0);
  setStat("workouts", week.length, `${minutes} active min`);

  const goal = state.settings.waterGoal;
  const glasses = glassesOn(state.water, today);
  setStat("water", `${glasses} / ${goal}`, glasses >= goal ? "Goal reached" : `${goal - glasses} glasses to go`);

  const moved = minutesToday(state.workouts, today);
  const move = state.settings.moveGoal;
  setStat("minutes", `${moved} min`, moved >= move ? "Move goal reached" : `${move - moved} min to your ${move}-min goal`);

  const monday = dateKey(mondayOf(new Date()));
  const weekSessions = state.sessions.filter((s) => s.date >= monday);
  const sets = weekSessions.reduce((n, s) => n + s.exercises.reduce((m, e) => m + e.sets.filter((x) => x.doneAt).length, 0), 0);
  const volume = Math.round(weekSessions.reduce((n, s) => n + s.exercises.reduce((m, e) => m + e.sets.reduce((k, x) => k + (x.doneAt ? (x.kg || 0) * (x.reps || 0) : 0), 0), 0), 0));
  setStat("sets", String(sets), volume ? `${volume.toLocaleString()} kg lifted` : sets ? "Bodyweight work" : "Start a workout to fill this");

  const series = weekSeries(state);
  for (const name of Object.keys(series)) setSpark(name, series[name]);
}

export function mount() {
  subscribe(render);
}
