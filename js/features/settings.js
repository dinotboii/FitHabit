// Settings page: your name, daily goals, what the dashboard shows, theme and sound.
// Also renders the greeting and applies the theme, since both come from settings.

import { update, subscribe, reset, replace, getState } from "../store.js";
import { parseBackup, serializeBackup, backupFileName } from "../storage.js";
import { play } from "../utils/sound.js";
import { skipNextCelebration } from "./feedback.js";
import { tileShown } from "../utils/features.js";

export const TILES = [
  { id: "habits", label: "Habits today" },
  { id: "streak", label: "Best streak" },
  { id: "workouts", label: "Workouts this week" },
  { id: "water", label: "Water today" },
  { id: "sets", label: "Sets this week" },
  { id: "minutes", label: "Active today" },
];

export const RINGS = [
  { id: "habits", label: "Habits ring" },
  { id: "water", label: "Water ring" },
  { id: "move", label: "Move ring" },
];

export const GOAL_LIMITS = { waterGoal: [1, 20], moveGoal: [5, 300] };

// ---------- Rules (pure) ----------

// A goal typed by the user → a whole number within its limits, or null if it isn't a number
export function clampGoal(key, value) {
  const [lo, hi] = GOAL_LIMITS[key];
  const n = Math.round(Number(value));
  if (value === "" || !Number.isFinite(n)) return null;
  return Math.min(hi, Math.max(lo, n));
}

// The theme actually shown. "system" follows the device (Light by day, Midnight at night).
export function resolveTheme(theme, deviceIsLight) {
  if (theme === "pastel" || theme === "light") return theme;
  return theme === "system" && deviceIsLight ? "light" : "dark";
}

// Greeting split into plain and highlighted parts: "Good morning, " + "Dini"
export function greeting(name, hour = new Date().getHours()) {
  const period = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const trimmed = name.trim();
  return trimmed ? { plain: `Good ${period}, `, accent: trimmed } : { plain: "Good ", accent: period };
}

// ---------- Actions ----------

function setSetting(key, value) {
  update((s) => {
    s.settings[key] = value;
  });
}

// Show or hide one item in a hidden-list setting (hiddenTiles, hiddenRings)
function setShown(key, id, shown) {
  update((s) => {
    const hidden = new Set(s.settings[key]);
    if (shown) hidden.delete(id);
    else hidden.add(id);
    s.settings[key] = [...hidden];
  });
}

// ---------- View ----------

const lightQuery = () => matchMedia("(prefers-color-scheme: light)");

function applyTheme(theme) {
  const shown = resolveTheme(theme, lightQuery().matches);
  document.documentElement.dataset.theme = shown;
  document.querySelector('meta[name="color-scheme"]').content = shown === "dark" ? "dark" : "light";
}

function renderGreeting(name) {
  const { plain, accent } = greeting(name);
  const h1 = document.getElementById("greeting");
  const span = document.createElement("span");
  span.className = "accent";
  span.textContent = accent;
  h1.replaceChildren(plain, span);
}

// Keep the form in step with the data, without fighting the field being typed in
function setField(el, value) {
  if (document.activeElement === el) return;
  if (el.type === "checkbox" || el.type === "radio") el.checked = value;
  else el.value = value;
}

function render(state) {
  const s = state.settings;
  applyTheme(s.theme);
  renderGreeting(s.name);

  setField(document.getElementById("set-name"), s.name);
  setField(document.getElementById("set-water"), s.waterGoal);
  setField(document.getElementById("set-move"), s.moveGoal);
  for (const box of document.querySelectorAll("[data-tile-toggle]")) setField(box, !s.hiddenTiles.includes(box.dataset.tileToggle));
  for (const box of document.querySelectorAll("[data-ring-toggle]")) setField(box, !s.hiddenRings.includes(box.dataset.ringToggle));
  setField(document.getElementById("set-mood"), s.showMood);
  setField(document.getElementById("set-banner"), s.showRecapBanner);
  setField(document.getElementById("set-sound"), s.sound);

  // Habit and water tracking: switched off, their parts of the app (and their settings) are hidden
  setField(document.getElementById("set-habits"), s.showHabits);
  setField(document.getElementById("set-water-track"), s.showWater);
  document.body.classList.toggle("no-habits", !s.showHabits);
  document.body.classList.toggle("no-water", !s.showWater);
  const available = { ...s, hiddenTiles: [] };
  for (const box of document.querySelectorAll("[data-tile-toggle]")) box.closest(".switch-row").hidden = !tileShown(available, box.dataset.tileToggle);
  for (const box of document.querySelectorAll("[data-ring-toggle]")) {
    const id = box.dataset.ringToggle;
    box.closest(".switch-row").hidden = (id === "habits" && !s.showHabits) || (id === "water" && !s.showWater);
  }
  // With "Match my device" on, no card is picked; the one being shown right now gets a dashed outline
  const shown = resolveTheme(s.theme, lightQuery().matches);
  for (const radio of document.querySelectorAll('input[name="theme"]')) {
    setField(radio, radio.value === s.theme);
    radio.closest(".theme-option").classList.toggle("auto", s.theme === "system" && radio.value === shown);
  }
  setField(document.getElementById("set-system"), s.theme === "system");
}

function switchRow(label, attrs) {
  const row = document.createElement("label");
  row.className = "switch-row";
  const box = Object.assign(document.createElement("input"), { type: "checkbox", className: "switch" });
  for (const [k, v] of Object.entries(attrs)) box.setAttribute(k, v);
  row.append(label, box);
  return row;
}

// ---------- Backups ----------

function setStatus(text, isError = false) {
  const el = document.getElementById("data-status");
  el.textContent = text;
  el.classList.toggle("error", isError);
}

function exportBackup() {
  const blob = new Blob([serializeBackup(getState())], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: backupFileName() });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus(`Saved ${backupFileName()} to your downloads.`);
}

async function importBackup(file) {
  let data;
  try {
    data = parseBackup(await file.text());
  } catch (err) {
    setStatus(err.message, true);
    return;
  }
  const summary = `${data.habits.length} habit${data.habits.length === 1 ? "" : "s"} and ${data.workouts.length} workout${data.workouts.length === 1 ? "" : "s"}`;
  if (!confirm(`Replace everything in FitHabit with this backup (${summary})? Your current data will be overwritten.`)) {
    setStatus("Import cancelled. Nothing was changed.");
    return;
  }
  skipNextCelebration();
  replace(data);
  play("success");
  setStatus(`Imported ${summary}.`);
}

function mountBackup() {
  const fileInput = document.getElementById("data-import-file");
  document.getElementById("data-export").addEventListener("click", exportBackup);
  document.getElementById("data-import").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const [file] = fileInput.files;
    fileInput.value = ""; // so picking the same file again still fires "change"
    if (file) importBackup(file);
  });
}

export function mount() {
  // Dashboard toggles are built from the lists above
  const tiles = document.getElementById("tile-toggles");
  for (const t of TILES) tiles.append(switchRow(t.label, { "data-tile-toggle": t.id }));
  const rings = document.getElementById("ring-toggles");
  for (const r of RINGS) rings.append(switchRow(r.label, { "data-ring-toggle": r.id }));

  document.getElementById("set-name").addEventListener("input", (e) => setSetting("name", e.target.value.slice(0, 30)));

  for (const key of ["waterGoal", "moveGoal"]) {
    const input = document.getElementById(key === "waterGoal" ? "set-water" : "set-move");
    input.addEventListener("change", () => {
      const value = clampGoal(key, input.value);
      if (value === null) {
        input.blur();
        render(getState()); // put the saved goal back
        return;
      }
      input.value = value;
      setSetting(key, value);
    });
  }

  tiles.addEventListener("change", (e) => setShown("hiddenTiles", e.target.dataset.tileToggle, e.target.checked));
  rings.addEventListener("change", (e) => setShown("hiddenRings", e.target.dataset.ringToggle, e.target.checked));
  document.getElementById("set-habits").addEventListener("change", (e) => setSetting("showHabits", e.target.checked));
  document.getElementById("set-water-track").addEventListener("change", (e) => setSetting("showWater", e.target.checked));
  document.getElementById("set-mood").addEventListener("change", (e) => setSetting("showMood", e.target.checked));
  document.getElementById("set-banner").addEventListener("change", (e) => setSetting("showRecapBanner", e.target.checked));
  document.getElementById("set-sound").addEventListener("change", (e) => {
    setSetting("sound", e.target.checked);
    play("tick");
  });
  for (const radio of document.querySelectorAll('input[name="theme"]')) {
    radio.addEventListener("change", () => setSetting("theme", radio.value)); // picking a card turns "Match my device" off
  }
  // Turning "Match my device" off keeps whatever theme is showing right now, so nothing jumps
  document.getElementById("set-system").addEventListener("change", (e) => {
    setSetting("theme", e.target.checked ? "system" : resolveTheme("system", lightQuery().matches));
  });

  mountBackup();

  document.getElementById("settings-reset").addEventListener("click", () => {
    if (confirm("Delete all habits, workouts, water and mood data and reset your settings? This can't be undone.")) reset();
  });

  // Follow the device when the theme is "system"
  lightQuery().addEventListener("change", () => render(getState()));

  subscribe(render);
}
