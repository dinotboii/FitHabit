import { update, subscribe, getState } from "../store.js";
import { dateKey, daysAgo, addDays, parseKey } from "../utils/dates.js";
import { makeId } from "../utils/id.js";
import { restoreAt } from "../utils/list.js";
import { play } from "../utils/sound.js";
import { toast } from "./feedback.js";

// ---------- Rules (pure) ----------

// Consecutive days completed, counting back from today (or yesterday if today isn't done yet)
export function currentStreak(doneDates, from = new Date()) {
  const done = new Set(doneDates);
  const start = done.has(dateKey(from)) ? 0 : 1;
  let streak = 0;
  while (done.has(dateKey(daysAgo(start + streak, from)))) streak++;
  return streak;
}

// Longest run of consecutive days ever completed
export function longestStreak(doneDates) {
  const days = [...new Set(doneDates)].sort();
  let best = 0;
  let run = 0;
  days.forEach((key, i) => {
    run = i > 0 && dateKey(addDays(parseKey(days[i - 1]), 1)) === key ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

export function doneOn(habits, key) {
  return habits.filter((h) => h.doneDates.includes(key));
}

// Habits that existed on that day (added on or before it). Habits without a
// start date count on every day. A check-off on a day always counts.
export function activeOn(habits, key) {
  return habits.filter((h) => !h.createdAt || h.createdAt <= key || h.doneDates.includes(key));
}
// ---------- Actions ----------

let justChecked = null; // habit id to animate on next render

function addHabit(name) {
  play("tick");
  update((s) => s.habits.push({ id: makeId(), name, createdAt: dateKey(), doneDates: [] }));
}

function toggleHabit(id) {
  const today = dateKey();
  update((s) => {
    const habit = s.habits.find((h) => h.id === id);
    const done = habit.doneDates.includes(today);
    habit.doneDates = done ? habit.doneDates.filter((d) => d !== today) : [...habit.doneDates, today];
    justChecked = done ? null : id;
    play(done ? "tick" : "pop");
  });
}

function deleteHabit(id) {
  const index = getState().habits.findIndex((h) => h.id === id);
  if (index < 0) return;
  const habit = getState().habits[index];
  update((s) => {
    s.habits = s.habits.filter((h) => h.id !== id);
  });
  toast(`Deleted "${habit.name}"`, {
    action: {
      label: "Undo",
      run: () => {
        play("pop");
        update((s) => {
          s.habits = restoreAt(s.habits, habit, index);
        });
      },
    },
  });
}

// ---------- View ----------

function render(state) {
  const list = document.getElementById("habit-list");
  const today = dateKey();
  list.innerHTML = "";

  for (const habit of state.habits) {
    const done = habit.doneDates.includes(today);
    const li = document.createElement("li");
    li.className = (done ? "done" : "") + (habit.id === justChecked ? " pop" : "");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "check";
    checkbox.checked = done;
    checkbox.setAttribute("aria-label", `Mark "${habit.name}" done`);
    checkbox.addEventListener("change", () => toggleHabit(habit.id));

    const name = document.createElement("span");
    name.className = "habit-name grow";
    name.textContent = habit.name;

    const streak = document.createElement("span");
    const s = currentStreak(habit.doneDates);
    streak.className = "chip" + (s > 0 ? " hot" : "");
    streak.textContent = s > 0 ? `🔥 ${s} day${s === 1 ? "" : "s"}` : "No streak";

    const del = document.createElement("button");
    del.className = "delete";
    del.title = "Delete habit";
    del.setAttribute("aria-label", `Delete "${habit.name}"`);
    del.textContent = "×";
    del.addEventListener("click", () => deleteHabit(habit.id));

    li.append(checkbox, name, streak, del);
    list.append(li);
  }
  justChecked = null;

  document.getElementById("habit-count").textContent =
    `${doneOn(state.habits, today).length}/${state.habits.length} today`;
}

export function mount() {
  document.getElementById("habit-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("habit-input");
    const name = input.value.trim();
    if (!name) return;
    input.value = "";
    addHabit(name);
  });

  subscribe(render);
}
