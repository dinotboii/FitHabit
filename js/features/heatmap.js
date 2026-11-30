// GitHub-style calendar of habit completion for the last 20 weeks.

import { subscribe, getState } from "../store.js";
import { dateKey, addDays, mondayOf, formatKey } from "../utils/dates.js";
import { activeOn, doneOn } from "./habits.js";

const WEEKS = 20;
let selected = "all";

// ---------- Rules (pure) ----------

// Columns of 7 days (Mon–Sun), oldest week first. level: 0–4, or null for future days.
export function heatmapWeeks(habits, habitId = "all", today = new Date(), weeks = WEEKS) {
  const tracked = habitId === "all" ? habits : habits.filter((h) => h.id === habitId);
  const todayKey = dateKey(today);
  const first = addDays(mondayOf(today), -7 * (weeks - 1));

  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const key = dateKey(addDays(first, w * 7 + d));
      if (key > todayKey) return { date: key, level: null, done: 0, total: 0 };
      // Only habits that existed that day count, so new habits don't make old days look missed
      const active = activeOn(tracked, key);
      const done = doneOn(active, key).length;
      const level = active.length ? Math.ceil((done / active.length) * 4) : 0;
      return { date: key, level, done, total: active.length };
    }),
  );
}

// ---------- View ----------

function render(state) {
  // Keep the habit picker in sync with the habit list
  const select = document.getElementById("heatmap-habit");
  if (selected !== "all" && !state.habits.some((h) => h.id === selected)) selected = "all";
  select.innerHTML = "";
  select.append(new Option("All habits", "all", false, selected === "all"));
  for (const h of state.habits) select.append(new Option(h.name, h.id, false, h.id === selected));

  const weeks = heatmapWeeks(state.habits, selected);
  const grid = document.getElementById("heatmap");
  const months = document.getElementById("heatmap-months");
  grid.innerHTML = "";
  months.innerHTML = "";

  let lastMonth = null;
  let perfect = 0;
  for (const week of weeks) {
    const month = formatKey(week[0].date, { month: "short" });
    const label = document.createElement("span");
    label.textContent = month !== lastMonth ? month : "";
    lastMonth = month;
    months.append(label);

    for (const day of week) {
      const cell = document.createElement("span");
      cell.className = "cell";
      if (day.level === null) {
        cell.classList.add("future");
      } else {
        cell.dataset.level = day.level;
        if (day.total && day.done === day.total) perfect++;
        const when = formatKey(day.date, { weekday: "short", day: "numeric", month: "short" });
        cell.title = day.total ? `${when}: ${day.done}/${day.total} done` : `${when}: no habits yet`;
      }
      grid.append(cell);
    }
  }

  document.getElementById("heatmap-summary").textContent =
    `${perfect} perfect day${perfect === 1 ? "" : "s"} in the last ${WEEKS} weeks`;

  // Show the most recent weeks first on narrow screens
  const scroller = grid.closest(".heatmap-scroll");
  scroller.scrollLeft = scroller.scrollWidth;
}

export function mount() {
  document.getElementById("heatmap-habit").addEventListener("change", (e) => {
    selected = e.target.value;
    render(getState());
  });
  subscribe(render);
}
