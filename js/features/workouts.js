import { update, subscribe, getState } from "../store.js";
import { restoreAt } from "../utils/list.js";
import { dateKey, daysAgo, formatKey } from "../utils/dates.js";
import { makeId } from "../utils/id.js";
import { play } from "../utils/sound.js";
import { toast } from "./feedback.js";

export const WORKOUT_TYPES = ["Run", "Walk", "Gym", "Strength", "HIIT", "Cycling", "Yoga", "Other"];

export const TYPE_ICONS = {
  Run: "🏃", Walk: "🚶", Gym: "🏋️", Strength: "💪", HIIT: "⚡", Cycling: "🚴", Yoga: "🧘", Other: "✨",
};

const DEFAULT_PRESETS = [
  { type: "Run", minutes: 30 },
  { type: "Walk", minutes: 20 },
  { type: "Strength", minutes: 45 },
  { type: "Yoga", minutes: 15 },
];

// ---------- Rules (pure) ----------

// Total minutes per day for the last `days` days, oldest first
export function minutesByDay(workouts, days, from = new Date()) {
  const result = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = dateKey(daysAgo(i, from));
    const minutes = workouts.filter((w) => w.date === key).reduce((sum, w) => sum + w.minutes, 0);
    result.push({ date: key, minutes });
  }
  return result;
}

// Workouts logged in the last 7 days, including today
export function thisWeek(workouts, from = new Date()) {
  const weekStart = dateKey(daysAgo(6, from));
  return workouts.filter((w) => w.date >= weekStart);
}

// Your most-repeated type + duration combos, topped up with defaults
export function quickPresets(workouts, count = 4) {
  const tally = new Map();
  for (const w of workouts) {
    const key = `${w.type}|${w.minutes}`;
    tally.set(key, (tally.get(key) || 0) + 1);
  }
  const yours = [...tally]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => ({ type: key.split("|")[0], minutes: Number(key.split("|")[1]) }));

  const presets = [];
  for (const p of [...yours, ...DEFAULT_PRESETS]) {
    if (presets.length < count && !presets.some((q) => q.type === p.type && q.minutes === p.minutes)) presets.push(p);
  }
  return presets;
}

// ---------- Actions ----------

export function addWorkout(type, minutes, note) {
  play("pop");
  update((s) => s.workouts.push({ id: makeId(), type, minutes, date: dateKey(), ...(note ? { note } : {}) }));
}

function deleteWorkout(id) {
  const index = getState().workouts.findIndex((w) => w.id === id);
  if (index < 0) return;
  const workout = getState().workouts[index];
  update((s) => {
    s.workouts = s.workouts.filter((w) => w.id !== id);
  });
  toast(`Deleted ${workout.type} · ${workout.minutes} min`, {
    action: {
      label: "Undo",
      run: () => {
        play("pop");
        update((s) => {
          s.workouts = restoreAt(s.workouts, workout, index);
        });
      },
    },
  });
}

// ---------- View ----------

function renderPresets(state) {
  const wrap = document.getElementById("workout-presets");
  wrap.innerHTML = "";
  for (const p of quickPresets(state.workouts)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset";
    btn.textContent = `${TYPE_ICONS[p.type] || "✨"} ${p.type} · ${p.minutes} min`;
    btn.addEventListener("click", () => {
      addWorkout(p.type, p.minutes);
      toast(`Logged ${p.type} · ${p.minutes} min`);
    });
    wrap.append(btn);
  }
}

function render(state) {
  const list = document.getElementById("workout-list");
  list.innerHTML = "";

  // Newest first; reverse keeps same-day entries newest first too
  const recent = [...state.workouts].reverse().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

  if (!recent.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "No workouts yet. Tap a quick-add or log one above.";
    list.append(empty);
  }

  for (const w of recent) {
    const li = document.createElement("li");

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = TYPE_ICONS[w.type] || w.type.slice(0, 2);

    const text = document.createElement("div");
    text.className = "grow two-line";
    const type = document.createElement("strong");
    type.textContent = w.type;
    const date = document.createElement("span");
    date.className = "muted";
    const when = w.date === dateKey() ? "Today" : formatKey(w.date, { weekday: "short", day: "numeric", month: "short" });
    date.textContent = w.note ? `${when} · ${w.note}` : when;
    text.append(type, date);

    const minutes = document.createElement("span");
    minutes.className = "amount";
    minutes.textContent = `${w.minutes} min`;

    const del = document.createElement("button");
    del.className = "delete";
    del.title = "Delete workout";
    del.setAttribute("aria-label", `Delete ${w.type} workout`);
    del.textContent = "×";
    del.addEventListener("click", () => deleteWorkout(w.id));

    li.append(badge, text, minutes, del);
    list.append(li);
  }

  renderPresets(state);
}

export function fillTypeSelect(select, selected) {
  select.innerHTML = "";
  for (const type of WORKOUT_TYPES) select.append(new Option(`${TYPE_ICONS[type]} ${type}`, type, false, type === selected));
}

export function mount() {
  const select = document.getElementById("workout-type");
  fillTypeSelect(select, "Run");

  document.getElementById("workout-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const minutesInput = document.getElementById("workout-minutes");
    const minutes = Number(minutesInput.value);
    if (!minutes) return;
    minutesInput.value = "";
    addWorkout(select.value, minutes);
  });

  subscribe(render);
}
