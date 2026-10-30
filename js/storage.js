// Saves and loads app data in the browser (localStorage).
// Data shape (version 3):
// {
//   version:  3,
//   settings: {
//     name: "", theme: "dark" | "light" | "system",
//     waterGoal: 8, moveGoal: 30, sound: true, recapSeen: "2026-10-26" | null,
//     hiddenTiles: ["streak", ...], hiddenRings: ["move", ...], showMood: true, showRecapBanner: true,
//   },
//   habits:   [{ id, name, doneDates: ["2026-10-26", ...] }],
//   workouts: [{ id, type, minutes, date, note? }],   note = exercise name, e.g. "Goblet squat"
//   water:    { "2026-10-26": 3 },
//   mood:     { "2026-10-26": 4 }      1 (drained) – 5 (great)
// }

import { makeId } from "./utils/id.js";

const STORAGE_KEY = "fithabit-data";
export const SCHEMA_VERSION = 3;

export const DEFAULT_SETTINGS = {
  name: "",
  theme: "dark",
  waterGoal: 8,
  moveGoal: 30,
  sound: true,
  recapSeen: null,
  hiddenTiles: [],
  hiddenRings: [],
  showMood: true,
  showRecapBanner: true,
};

export function defaultData() {
  return {
    version: SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    habits: [
      { id: makeId(), name: "Drink water first thing", doneDates: [] },
      { id: makeId(), name: "10k steps", doneDates: [] },
      { id: makeId(), name: "Stretch 10 min", doneDates: [] },
    ],
    workouts: [],
    water: {},
    mood: {},
  };
}

// Upgrades data saved by an older version of the app to the current shape.
// Add one step here whenever the shape changes, and bump SCHEMA_VERSION.
export function migrate(data) {
  if (!data || typeof data !== "object") return defaultData();

  // v0 → v1: added `version` and `settings`
  if (!data.version) {
    data = {
      ...data,
      version: 1,
      settings: { waterGoal: 8 },
      habits: data.habits || [],
      workouts: data.workouts || [],
      water: data.water || {},
    };
  }

  // v1 → v2: daily move goal, sound setting, weekly recap flag, mood check-ins
  if (data.version === 1) {
    data = { ...data, version: 2, settings: { ...DEFAULT_SETTINGS, ...data.settings }, mood: data.mood || {} };
  }

  // v2 → v3: name, theme and dashboard layout settings
  if (data.version === 2) {
    data = { ...data, version: 3, settings: { ...DEFAULT_SETTINGS, ...data.settings } };
  }

  return data;
}

export function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? migrate(JSON.parse(raw)) : defaultData();
  } catch {
    return defaultData();
  }
}

export function saveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage unavailable (e.g. private mode) – app still works for this visit.
  }
}

export function clearData() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}
