import { subscribe } from "../store.js";
import { dateKey, mondayOf, parseKey, formatKey } from "../utils/dates.js";
import { longestStreak } from "./habits.js";

export const RECORD_LABELS = {
  longestWorkout: "longest workout",
  bestDay: "most active day",
  bestWeek: "most active week",
  longestStreak: "longest streak",
};

// ---------- Rules (pure) ----------

function maxEntry(map) {
  let best = { key: null, value: 0 };
  for (const [key, value] of map) if (value > best.value) best = { key, value };
  return best;
}

export function personalRecords(state) {
  let longest = { value: 0, date: null, type: null };
  const byDay = new Map();
  const byWeek = new Map();
  for (const w of state.workouts) {
    if (w.minutes > longest.value) longest = { value: w.minutes, date: w.date, type: w.type };
    byDay.set(w.date, (byDay.get(w.date) || 0) + w.minutes);
    const week = dateKey(mondayOf(parseKey(w.date)));
    byWeek.set(week, (byWeek.get(week) || 0) + w.minutes);
  }

  let streak = { value: 0, habit: null };
  for (const h of state.habits) {
    const s = longestStreak(h.doneDates);
    if (s > streak.value) streak = { value: s, habit: h.name };
  }

  const day = maxEntry(byDay);
  const week = maxEntry(byWeek);
  return {
    longestWorkout: longest,
    bestDay: { value: day.value, date: day.key },
    bestWeek: { value: week.value, date: week.key },
    longestStreak: streak,
  };
}

// ---------- View ----------

function setTile(name, value, note) {
  document.getElementById(`pr-${name}`).textContent = value;
  document.getElementById(`pr-${name}-note`).textContent = note;
}

function render(state) {
  const r = personalRecords(state);
  const short = (key) => formatKey(key, { day: "numeric", month: "short", year: "numeric" });

  setTile("workout", r.longestWorkout.value ? `${r.longestWorkout.value} min` : "–",
    r.longestWorkout.value ? `${r.longestWorkout.type} · ${short(r.longestWorkout.date)}` : "Log a workout to set one");
  setTile("day", r.bestDay.value ? `${r.bestDay.value} min` : "–",
    r.bestDay.value ? short(r.bestDay.date) : "Your most active day");
  setTile("week", r.bestWeek.value ? `${r.bestWeek.value} min` : "–",
    r.bestWeek.value ? `Week of ${short(r.bestWeek.date)}` : "Your most active week");
  setTile("streak", r.longestStreak.value ? `${r.longestStreak.value} day${r.longestStreak.value === 1 ? "" : "s"}` : "–",
    r.longestStreak.habit || "Check off a habit to start");
}

export function mount() {
  subscribe(render);
}
