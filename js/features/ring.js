// "Today" progress rings: habits, water and active minutes.

import { subscribe } from "../store.js";
import { dateKey } from "../utils/dates.js";
import { doneOn } from "./habits.js";
import { glassesOn } from "./water.js";
import { minutesByDay } from "./workouts.js";
import { hiddenRings } from "../utils/features.js";

// ---------- Rules (pure) ----------

// Each ring as a 0–1 fraction (capped at 1)
export function todayProgress(state, today = new Date()) {
  const key = dateKey(today);
  const habits = state.habits.length ? doneOn(state.habits, key).length / state.habits.length : 0;
  const water = glassesOn(state.water, key) / state.settings.waterGoal;
  const minutes = minutesByDay(state.workouts, 1, today)[0].minutes;
  return {
    habits: Math.min(1, habits),
    water: Math.min(1, water),
    move: Math.min(1, minutes / state.settings.moveGoal),
    minutes,
  };
}

// Average of the rings you've chosen to show, as a whole percentage
export function overallProgress(progress, hiddenRings = []) {
  const shown = ["habits", "water", "move"].filter((r) => !hiddenRings.includes(r));
  if (!shown.length) return null;
  return Math.round((shown.reduce((sum, r) => sum + progress[r], 0) / shown.length) * 100);
}

// ---------- View ----------

function render(state) {
  const p = todayProgress(state);
  for (const ring of ["habits", "water", "move"]) {
    // Rings use pathLength="100", so the offset is simply the % left
    document.getElementById(`ring-${ring}`).style.strokeDashoffset = 100 - p[ring] * 100;
  }
  const hidden = hiddenRings(state.settings);
  for (const el of document.querySelectorAll("[data-ring]")) el.hidden = hidden.includes(el.dataset.ring);
  const overall = overallProgress(p, hidden);
  document.querySelector(".rings-row").hidden = overall === null;
  document.getElementById("ring-total").textContent = `${overall}%`;
  document.getElementById("ring-habits-text").textContent = `${Math.round(p.habits * 100)}%`;
  document.getElementById("ring-water-text").textContent = `${Math.round(p.water * 100)}%`;
  document.getElementById("ring-move-text").textContent = `${p.minutes}/${state.settings.moveGoal} min`;
}

export function mount() {
  subscribe(render);
}
