// Workout timer: stopwatch or work/rest intervals. Finishing logs the workout.
// Time is measured from timestamps, so it stays correct when the tab is in the background.

import { play } from "../utils/sound.js";
import { addWorkout, fillTypeSelect } from "./workouts.js";
import { toast } from "./feedback.js";

let mode = "stopwatch";
let running = false;
let startedAt = 0; // Date.now() when the current run started
let banked = 0; // ms from earlier runs (before pauses)
let exercise = null; // exercise name to attach to the log
let tickId = null;
let lastPhase = null;
let lastSecond = null;

// ---------- Rules (pure) ----------

// Where we are in an interval workout `ms` milliseconds in. The last rest is skipped.
export function intervalPhase(ms, { work, rest, rounds }) {
  const workMs = work * 1000;
  const restMs = rest * 1000;
  const cycle = workMs + restMs;
  if (ms >= rounds * cycle - restMs) return { done: true, phase: "Done", round: rounds, left: 0, progress: 1 };

  const round = Math.floor(ms / cycle) + 1;
  const within = ms % cycle;
  const isWork = within < workMs;
  const length = isWork ? workMs : restMs;
  const into = isWork ? within : within - workMs;
  return { done: false, phase: isWork ? "Work" : "Rest", round, left: length - into, progress: into / length };
}

export function formatTime(ms) {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${String(m).padStart(2, "0")}:${s}`;
}

// ---------- Timer control ----------

function elapsed() {
  return banked + (running ? Date.now() - startedAt : 0);
}

// A number typed into an interval field, kept within its limits; empty or junk → fallback
export function readSetting(value, fallback, min) {
  const n = Math.round(Number(value));
  return value === "" || !Number.isFinite(n) ? fallback : Math.max(min, n);
}

function config() {
  const num = (id, fallback, min) => readSetting(document.getElementById(id).value, fallback, min);
  // Rest may be 0 (back-to-back rounds); work and rounds need at least 1
  return { work: num("int-work", 40, 1), rest: num("int-rest", 20, 0), rounds: num("int-rounds", 8, 1) };
}

function start() {
  if (mode === "intervals" && intervalPhase(elapsed(), config()).done) reset();
  if (!elapsed()) play("go");
  startedAt = Date.now();
  running = true;
  tickId = setInterval(tick, 200);
  tick();
}

function pause() {
  banked = elapsed();
  running = false;
  clearInterval(tickId);
  tick();
}

function reset() {
  running = false;
  clearInterval(tickId);
  banked = 0;
  lastPhase = null;
  lastSecond = null;
  tick();
}

function finish() {
  const ms = elapsed();
  if (ms < 1000) {
    toast("Start the timer first ⏱");
    return;
  }
  const type = document.getElementById("timer-type").value;
  const minutes = Math.max(1, Math.round(ms / 60000));
  addWorkout(type, minutes, exercise);
  toast(`Logged ${minutes} min ${type}${exercise ? ` · ${exercise}` : ""}`);
  setExercise(null);
  reset();
}

// Called from an exercise tutorial: attach the exercise and start a stopwatch
export function startWith(name) {
  setExercise(name);
  document.getElementById("timer-type").value = "Strength";
  if (!running && !elapsed()) {
    setMode("stopwatch");
    start();
  }
  location.hash = "#workout"; // the timer lives on the Workout page
  requestAnimationFrame(() => document.getElementById("timer-card").scrollIntoView({ behavior: "smooth", block: "center" }));
}

function setExercise(name) {
  exercise = name;
  document.getElementById("timer-now").hidden = !name;
  document.getElementById("timer-exercise").textContent = name || "";
}

function setMode(next) {
  mode = next;
  for (const b of document.querySelectorAll("#timer-mode .pill")) {
    b.classList.toggle("active", b.dataset.mode === mode);
    b.setAttribute("aria-pressed", b.dataset.mode === mode);
  }
  document.getElementById("interval-settings").hidden = mode !== "intervals";
  reset();
}

// ---------- View ----------

function tick() {
  const ms = elapsed();
  let time;
  let phase;
  let progress;
  let state = "";

  if (mode === "intervals") {
    const cfg = config();
    const p = intervalPhase(ms, cfg);
    if (p.done && running) {
      pause();
      play("success");
      toast("Intervals complete! Tap Finish to log it 🎉");
      return;
    }

    // Beep on each new phase, and tick through the last 3 seconds
    const key = `${p.round}-${p.phase}`;
    if (running && lastPhase && key !== lastPhase) play(p.phase === "Work" ? "go" : "beep");
    lastPhase = key;
    const secLeft = Math.ceil(p.left / 1000);
    if (running && secLeft <= 3 && secLeft > 0 && secLeft !== lastSecond) play("tick");
    lastSecond = secLeft;

    time = formatTime(ms ? p.left : cfg.work * 1000);
    phase = p.done ? "Done!" : ms ? `${p.phase} · Round ${p.round}/${cfg.rounds}` : `${cfg.rounds} rounds of ${cfg.work}s / ${cfg.rest}s`;
    progress = ms ? p.progress : 0;
    state = ms && !p.done ? p.phase.toLowerCase() : "";
  } else {
    time = formatTime(ms);
    phase = running ? "Running" : ms ? "Paused" : "Ready";
    progress = (ms % 60000) / 60000;
  }

  document.getElementById("timer-time").textContent = time;
  document.getElementById("timer-phase").textContent = phase;
  document.getElementById("timer-progress").style.strokeDashoffset = 100 - progress * 100;
  document.getElementById("timer-face").dataset.state = state;

  const startBtn = document.getElementById("timer-start");
  startBtn.textContent = running ? "Pause" : ms ? "Resume" : "Start";
  startBtn.classList.toggle("ghost", running);
  for (const input of document.querySelectorAll("#interval-settings input")) input.disabled = ms > 0;
  for (const b of document.querySelectorAll("#timer-mode .pill")) b.disabled = ms > 0;

  // Topbar pill so a running timer is visible from other pages
  const pill = document.getElementById("timer-pill");
  pill.hidden = !ms;
  pill.classList.toggle("paused", !running);
  document.getElementById("timer-pill-time").textContent = formatTime(ms);
}

export function mount() {
  fillTypeSelect(document.getElementById("timer-type"), "Strength");

  document.getElementById("timer-start").addEventListener("click", () => (running ? pause() : start()));
  document.getElementById("timer-reset").addEventListener("click", reset);
  document.getElementById("timer-finish").addEventListener("click", finish);
  document.getElementById("timer-clear").addEventListener("click", () => setExercise(null));
  for (const b of document.querySelectorAll("#timer-mode .pill")) {
    b.addEventListener("click", () => setMode(b.dataset.mode));
  }
  for (const input of document.querySelectorAll("#interval-settings input")) input.addEventListener("input", tick);

  tick();
}
