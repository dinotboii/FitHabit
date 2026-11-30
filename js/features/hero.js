// Dashboard hero: a greeting banner that reacts to your day (streak, rings, a workout in progress),
// with one tap to train and a strip of this week's days filled by active minutes.

import { subscribe } from "../store.js";
import { hiddenRings } from "../utils/features.js";
import { addDays, dateKey, mondayOf, formatKey } from "../utils/dates.js";
import { currentStreak } from "./habits.js";
import { todayProgress } from "./ring.js";
import { recentTemplates, startFrom } from "./gym.js";

// ---------- Rules (pure) ----------

// The badge when habits are off: workouts this week, against the Coach's target if there is one
function workoutsKicker(count, target) {
  if (target) return `${Math.min(count, target)} of ${target} workouts this week`;
  return count ? `${count} workout${count === 1 ? "" : "s"} this week` : "First workout of the week";
}

export function heroContent(state, now = new Date()) {
  const today = dateKey(now);
  const p = todayProgress(state, now);
  const hidden = hiddenRings(state.settings);
  const rings = [["habits", p.habits], ["water", p.water], ["move", p.move]].filter(([id]) => !hidden.includes(id));
  const closed = rings.filter(([, v]) => v >= 1).length;
  const minutes = state.workouts.filter((w) => w.date === today).reduce((n, w) => n + w.minutes, 0);
  const streak = Math.max(0, ...state.habits.map((h) => currentStreak(h.doneDates, now)));

  let title;
  if (state.activeSession) title = "Your workout is running";
  else if (rings.length && closed === rings.length) title = "Every ring closed!";
  else if (minutes) title = "Nice work today";
  else if (now.getHours() < 12) title = "Ready to move?";
  else if (now.getHours() < 18) title = "Time for a session?";
  else title = "Still time to move";

  const parts = [];
  if (rings.length) parts.push(`${closed} of ${rings.length} ring${rings.length === 1 ? "" : "s"} closed`);
  parts.push(minutes ? `${minutes} active min today` : "no workout yet today");

  const goal = state.settings.moveGoal;
  const monday = mondayOf(now);
  const week = Array.from({ length: 7 }, (_, i) => {
    const key = dateKey(addDays(monday, i));
    const mins = state.workouts.filter((w) => w.date === key).reduce((n, w) => n + w.minutes, 0);
    return { date: key, minutes: mins, fill: Math.min(1, mins / goal), today: key === today, future: key > today };
  });
  const activeDays = week.filter((d) => d.minutes > 0).length;

  return {
    // With habits switched off, the badge counts workouts instead of a habit streak
    kicker: state.settings.showHabits
      ? (streak ? `${streak}-day streak` : "Start a streak today")
      : workoutsKicker(state.workouts.filter((w) => w.date >= dateKey(monday)).length, state.coach?.days),
    title,
    sub: parts.join(" · "),
    active: !!state.activeSession,
    repeat: state.activeSession ? null : recentTemplates(state.sessions, 1)[0] ?? null,
    week,
    activeDays,
  };
}

// ---------- View ----------

function render(state) {
  const c = heroContent(state);
  document.getElementById("hero-kicker-text").textContent = c.kicker;
  document.getElementById("hero-title").textContent = c.title;
  document.getElementById("hero-sub").textContent = c.sub;
  // The button goes to the Workout page, where the Coach card is at the top
  document.getElementById("hero-start-label").textContent = c.active ? "Continue workout" : state.coach ? "See today's plan" : "Get a workout plan";

  const repeat = document.getElementById("hero-repeat");
  repeat.hidden = !c.repeat;
  if (c.repeat) {
    repeat.textContent = `↻ ${c.repeat.name} again`;
    repeat.dataset.session = c.repeat.id;
  }

  document.getElementById("hero-week-count").textContent = `${c.activeDays} active day${c.activeDays === 1 ? "" : "s"} this week`;
  const strip = document.getElementById("hero-week");
  strip.innerHTML = "";
  for (const d of c.week) {
    const day = document.createElement("div");
    day.className = "hero-day" + (d.today ? " today" : "") + (d.future ? " future" : "") + (d.fill >= 1 ? " full" : "");
    day.title = `${formatKey(d.date, { weekday: "long" })}: ${d.minutes} active min`;
    day.style.setProperty("--fill", d.fill);
    const label = document.createElement("span");
    label.textContent = formatKey(d.date, { weekday: "narrow" });
    day.append(document.createElement("i"), label);
    strip.append(day);
  }
}

export function mount() {
  document.getElementById("hero-repeat").addEventListener("click", (e) => startFrom(e.currentTarget.dataset.session));
  subscribe(render);
}
