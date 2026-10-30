import { update, subscribe } from "../store.js";
import { dateKey } from "../utils/dates.js";
import { play } from "../utils/sound.js";

export const MOODS = [
  { value: 1, emoji: "😫", label: "Drained" },
  { value: 2, emoji: "😕", label: "Low" },
  { value: 3, emoji: "😐", label: "Okay" },
  { value: 4, emoji: "🙂", label: "Good" },
  { value: 5, emoji: "😄", label: "Great" },
];

export function moodFor(value) {
  return MOODS.find((m) => m.value === value);
}

// ---------- Actions ----------

function setMood(value) {
  play("tick");
  update((s) => {
    const today = dateKey();
    if (s.mood[today] === value) delete s.mood[today];
    else s.mood[today] = value;
  });
}

// ---------- View ----------

function render(state) {
  document.getElementById("mood-section").hidden = !state.settings.showMood;
  const current = state.mood[dateKey()];
  for (const btn of document.querySelectorAll("#mood-picker button")) {
    const on = Number(btn.dataset.mood) === current;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", on);
  }
  document.getElementById("mood-label").textContent = current
    ? `Feeling ${moodFor(current).label.toLowerCase()} today`
    : "How do you feel today?";
}

export function mount() {
  const picker = document.getElementById("mood-picker");
  for (const m of MOODS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.mood = m.value;
    btn.title = m.label;
    btn.setAttribute("aria-label", m.label);
    btn.textContent = m.emoji;
    btn.addEventListener("click", () => setMood(m.value));
    picker.append(btn);
  }
  subscribe(render);
}
