// Toasts, celebrations and the sound toggle.
// Celebrations are detected by comparing milestones before and after each state change,
// so no feature has to remember to trigger them.

import { update, subscribe } from "../store.js";
import { dateKey } from "../utils/dates.js";
import { play, setSoundEnabled } from "../utils/sound.js";
import { burst } from "../utils/confetti.js";
import { doneOn } from "./habits.js";
import { glassesOn } from "./water.js";
import { personalRecords, RECORD_LABELS } from "./records.js";

// ---------- Rules (pure) ----------

export function milestones(state, today = dateKey()) {
  return {
    allHabits: state.settings.showHabits && state.habits.length > 0 && doneOn(state.habits, today).length === state.habits.length,
    waterGoal: state.settings.showWater && glassesOn(state.water, today) >= state.settings.waterGoal,
    records: personalRecords(state),
  };
}

// Messages to celebrate when going from `before` to `after`
export function newMilestones(before, after) {
  const messages = [];
  if (after.allHabits && !before.allHabits) messages.push("All habits done today! 🎉");
  if (after.waterGoal && !before.waterGoal) messages.push("Water goal reached 💧");
  for (const key of Object.keys(RECORD_LABELS)) {
    if (before.records[key].value > 0 && after.records[key].value > before.records[key].value) {
      messages.push(`New record: ${RECORD_LABELS[key]}! 🏆`);
    }
  }
  return messages;
}

// ---------- View ----------

// A short message. With `action: { label, run }` it gets a button (e.g. Undo) and stays longer.
export function toast(message, { action } = {}) {
  const wrap = document.getElementById("toasts");
  const el = document.createElement("div");
  el.className = "toast" + (action ? " has-action" : "");
  el.setAttribute("role", "status");
  el.append(message);

  let timers = [];
  const close = () => {
    timers.forEach(clearTimeout);
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 400);
  };
  const schedule = () => {
    timers = [setTimeout(close, action ? 6000 : 2800)];
  };

  if (action) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-action";
    btn.textContent = action.label;
    btn.addEventListener("click", () => {
      action.run();
      close();
    });
    el.append(btn);
    // Don't vanish while the pointer or keyboard focus is on it
    el.addEventListener("pointerenter", () => timers.forEach(clearTimeout));
    el.addEventListener("pointerleave", schedule);
    el.addEventListener("focusin", () => timers.forEach(clearTimeout));
    el.addEventListener("focusout", schedule);
  }

  wrap.append(el);
  schedule();
}

// Lets one change (e.g. importing a backup) through without confetti for "new" records
export function skipNextCelebration() {
  previous = null;
}

export function celebrate(messages) {
  messages.forEach((m, i) => setTimeout(() => toast(m), i * 400));
  burst();
  play("success");
}

let previous = null;

function check(state) {
  const now = milestones(state);
  if (previous) {
    const messages = newMilestones(previous, now);
    if (messages.length) celebrate(messages);
  }
  previous = now;
}

function renderSound(state) {
  setSoundEnabled(state.settings.sound);
  const btn = document.getElementById("sound-btn");
  btn.classList.toggle("off", !state.settings.sound);
  btn.setAttribute("aria-pressed", state.settings.sound);
  btn.title = state.settings.sound ? "Sound on" : "Sound off";
}

export function mount() {
  document.getElementById("sound-btn").addEventListener("click", () => {
    update((s) => {
      s.settings.sound = !s.settings.sound;
    });
    play("tick");
  });

  subscribe(renderSound);
  subscribe(check);
}
