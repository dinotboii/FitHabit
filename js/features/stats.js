import { subscribe } from "../store.js";
import { dateKey } from "../utils/dates.js";
import { currentStreak, doneOn } from "./habits.js";
import { thisWeek } from "./workouts.js";
import { glassesOn } from "./water.js";

function setStat(name, value, note) {
  document.getElementById(`stat-${name}`).textContent = value;
  document.getElementById(`stat-${name}-note`).textContent = note;
}

function render(state) {
  for (const tile of document.querySelectorAll("[data-tile]")) {
    tile.hidden = state.settings.hiddenTiles.includes(tile.dataset.tile);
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
}

export function mount() {
  subscribe(render);
}
