// Settings page: your name, daily goals, what the dashboard shows, theme and sound.
// Also renders the greeting and applies the theme, since both come from settings.

import { update, subscribe, reset, getState } from "../store.js";
import { play } from "../utils/sound.js";

export const TILES = [
  { id: "habits", label: "Habits today" },
  { id: "streak", label: "Best streak" },
  { id: "workouts", label: "Workouts this week" },
  { id: "water", label: "Water today" },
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

// "system" follows the device; returns the theme actually shown
export function resolveTheme(theme, deviceIsLight) {
  return theme === "light" || (theme === "system" && deviceIsLight) ? "light" : "dark";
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
  document.querySelector('meta[name="color-scheme"]').content = shown;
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
  for (const radio of document.querySelectorAll('input[name="theme"]')) setField(radio, radio.value === s.theme);
}

function switchRow(label, attrs) {
  const row = document.createElement("label");
  row.className = "switch-row";
  const box = Object.assign(document.createElement("input"), { type: "checkbox", className: "switch" });
  for (const [k, v] of Object.entries(attrs)) box.setAttribute(k, v);
  row.append(label, box);
  return row;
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
  document.getElementById("set-mood").addEventListener("change", (e) => setSetting("showMood", e.target.checked));
  document.getElementById("set-banner").addEventListener("change", (e) => setSetting("showRecapBanner", e.target.checked));
  document.getElementById("set-sound").addEventListener("change", (e) => {
    setSetting("sound", e.target.checked);
    play("tick");
  });
  for (const radio of document.querySelectorAll('input[name="theme"]')) {
    radio.addEventListener("change", () => setSetting("theme", radio.value));
  }

  document.getElementById("settings-reset").addEventListener("click", () => {
    if (confirm("Delete all habits, workouts, water and mood data and reset your settings? This can't be undone.")) reset();
  });

  // Follow the device when the theme is "system"
  lightQuery().addEventListener("change", () => applyTheme(getState().settings.theme));

  subscribe(render);
}
