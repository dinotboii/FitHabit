// Saves and loads app data in the browser (localStorage), and turns it into / back from backup files.
// Data shape (version 6):
// {
//   version:  6,
//   settings: {
//     name: "", theme: "dark" | "light" | "pastel" | "system",
//     waterGoal: 8, moveGoal: 30, sound: true, recapSeen: "2026-10-26" | null,
//     hiddenTiles: ["streak", ...], hiddenRings: ["move", ...], showMood: true, showRecapBanner: true,
//     showHabits: false, showWater: false,   habit and water tracking, off unless switched on in Settings
//     restSeconds: 90,
//   },
//   habits:   [{ id, name, createdAt: "2026-10-01", doneDates: ["2026-10-26", ...] }],
//   workouts: [{ id, type, minutes, date, note?, sessionId? }],   note = exercise or workout name; sessionId = gym session it came from
//   water:    { "2026-10-26": 3 },
//   mood:     { "2026-10-26": 4 },     1 (drained) – 5 (great)
//   sessions: [{ id, name, date, startedAt, endedAt, durationMs, exercises }]   finished gym workouts (the time log)
//   activeSession: null | { id, name, startedAt, pausedAt, pausedMs, restUntil, restLength, restLeft, exercises }
//   coach:    null | { goal, equipment, minutes, level, days }   the Coach's answers (see COACH_OPTIONS)
//     exercises: [{ id, exerciseId?, name, sets: [{ kg, reps, doneAt }] }]   times are Date.now() ms; kg, reps, doneAt may be null
// }

import { makeId } from "./utils/id.js";
import { dateKey } from "./utils/dates.js";

export const STORAGE_KEY = "fithabit-data";
export const SCHEMA_VERSION = 6;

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
  showHabits: false,
  showWater: false,
  restSeconds: 90,
};

export function defaultData(today = dateKey()) {
  return {
    version: SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    habits: [
      { id: makeId(), name: "Drink water first thing", createdAt: today, doneDates: [] },
      { id: makeId(), name: "10k steps", createdAt: today, doneDates: [] },
      { id: makeId(), name: "Stretch 10 min", createdAt: today, doneDates: [] },
    ],
    workouts: [],
    water: {},
    mood: {},
    sessions: [],
    activeSession: null,
    coach: null,
  };
}

// Upgrades data saved by an older version of the app to the current shape.
// Add one step here whenever the shape changes, and bump SCHEMA_VERSION.
export function migrate(data, today = dateKey()) {
  if (!data || typeof data !== "object") return defaultData(today);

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

  // v3 → v4: habits remember the day they were added, so earlier days don't count against them.
  // Existing habits start on their first check-off (or today if they have none yet).
  if (data.version === 3) {
    data = { ...data, version: 4, habits: (data.habits || []).map((h) => ({ ...h, createdAt: h.createdAt || firstDate(h.doneDates) || today })) };
  }

  // v4 → v5: gym sessions (the time log), a workout in progress, and a rest-timer length
  if (data.version === 4) {
    data = { ...data, version: 5, settings: { ...DEFAULT_SETTINGS, ...data.settings }, sessions: data.sessions || [], activeSession: null };
  }

  // v5 → v6: the Coach's answers (null until you set it up)
  if (data.version === 5) {
    data = { ...data, version: 6, coach: data.coach ?? null };
  }

  return data;
}

// ---------- Cleaning up data (stored or imported) ----------

const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isText = (v) => typeof v === "string" && v.trim() !== "";
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isBool = (v) => typeof v === "boolean";
const intIn = (lo, hi) => (v) => Number.isInteger(v) && v >= lo && v <= hi;
const isStrList = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");
const isTime = (v) => Number.isFinite(v) && v > 0;
const numIn = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const positive = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

// A gym session's exercises and sets, with junk dropped and numbers kept in range
function normalizeExercises(list) {
  return (Array.isArray(list) ? list : [])
    .filter((e) => isObject(e) && isText(e.name))
    .map((e) => ({
      id: isText(e.id) ? e.id : makeId(),
      ...(isText(e.exerciseId) ? { exerciseId: e.exerciseId } : {}),
      name: e.name.slice(0, 60),
      sets: (Array.isArray(e.sets) ? e.sets : []).filter(isObject).slice(0, 50).map((x) => ({
        kg: numIn(x.kg, 0, 2000),
        reps: Number.isInteger(x.reps) ? numIn(x.reps, 0, 999) : null,
        doneAt: isTime(x.doneAt) ? x.doneAt : null,
      })),
    }));
}

function normalizeSession(x) {
  if (!isObject(x) || !isTime(x.startedAt) || !isTime(x.endedAt) || x.endedAt < x.startedAt) return null;
  const span = x.endedAt - x.startedAt;
  return {
    id: isText(x.id) ? x.id : makeId(),
    name: isText(x.name) ? x.name.slice(0, 40) : "Workout",
    date: isDate(x.date) ? x.date : dateKey(new Date(x.startedAt)),
    startedAt: x.startedAt,
    endedAt: x.endedAt,
    durationMs: Number.isFinite(x.durationMs) && x.durationMs >= 0 ? Math.min(x.durationMs, span) : span,
    exercises: normalizeExercises(x.exercises),
  };
}

// The Coach's answers. Anything missing or unknown falls back to a sensible default.
export const COACH_OPTIONS = {
  goal: ["strength", "muscle", "fit", "lose"],
  equipment: ["home", "dumbbell", "gym"],
  minutes: [20, 35, 50],
  level: ["beginner", "intermediate", "advanced"],
  days: [2, 3, 4, 5],
};
export const COACH_DEFAULTS = { goal: "fit", equipment: "home", minutes: 35, level: "beginner", days: 3 };

function normalizeCoach(x) {
  if (!isObject(x)) return null;
  const pick = (key) => (COACH_OPTIONS[key].includes(x[key]) ? x[key] : COACH_DEFAULTS[key]);
  return { goal: pick("goal"), equipment: pick("equipment"), minutes: pick("minutes"), level: pick("level"), days: pick("days") };
}

function normalizeActive(x) {
  if (!isObject(x) || !isTime(x.startedAt)) return null;
  return {
    id: isText(x.id) ? x.id : makeId(),
    name: typeof x.name === "string" ? x.name.slice(0, 40) : "Workout",
    startedAt: x.startedAt,
    pausedAt: isTime(x.pausedAt) ? x.pausedAt : null,
    pausedMs: positive(x.pausedMs),
    restUntil: isTime(x.restUntil) ? x.restUntil : null,
    restLength: positive(x.restLength),
    restLeft: positive(x.restLeft),
    exercises: normalizeExercises(x.exercises),
  };
}

function firstDate(dates) {
  return Array.isArray(dates) ? dates.filter(isDate).sort()[0] : undefined;
}

// Keep only { "YYYY-MM-DD": value } entries whose value passes `ok`
function dateMap(map, ok) {
  if (!isObject(map)) return {};
  return Object.fromEntries(Object.entries(map).filter(([k, v]) => isDate(k) && ok(v)));
}

// Fixes up current-version data: drops broken entries and fills in missing settings,
// so a hand-edited or partly corrupted file can't crash the app.
export function normalizeData(data, today = dateKey()) {
  const s = isObject(data.settings) ? data.settings : {};
  const pick = (key, ok) => (ok(s[key]) ? s[key] : DEFAULT_SETTINGS[key]);

  const habits = (Array.isArray(data.habits) ? data.habits : [])
    .filter((h) => isObject(h) && isText(h.name))
    .map((h) => {
      const doneDates = [...new Set((Array.isArray(h.doneDates) ? h.doneDates : []).filter(isDate))];
      return {
        id: isText(h.id) ? h.id : makeId(),
        name: h.name.slice(0, 40),
        createdAt: isDate(h.createdAt) ? h.createdAt : firstDate(doneDates) || today,
        doneDates,
      };
    });

  const workouts = (Array.isArray(data.workouts) ? data.workouts : [])
    .filter((w) => isObject(w) && isText(w.type) && isDate(w.date) && Number.isFinite(w.minutes) && w.minutes > 0)
    .map((w) => ({
      id: isText(w.id) ? w.id : makeId(),
      type: w.type.slice(0, 30),
      minutes: Math.max(1, Math.min(1440, Math.round(w.minutes))),
      date: w.date,
      ...(isText(w.note) ? { note: w.note.slice(0, 80) } : {}),
      ...(isText(w.sessionId) ? { sessionId: w.sessionId } : {}),
    }));

  return {
    version: SCHEMA_VERSION,
    settings: {
      name: typeof s.name === "string" ? s.name.slice(0, 30) : DEFAULT_SETTINGS.name,
      theme: pick("theme", (v) => ["dark", "light", "pastel", "system"].includes(v)),
      waterGoal: pick("waterGoal", intIn(1, 20)),
      moveGoal: pick("moveGoal", intIn(5, 300)),
      sound: pick("sound", isBool),
      recapSeen: pick("recapSeen", isDate),
      hiddenTiles: pick("hiddenTiles", isStrList),
      hiddenRings: pick("hiddenRings", isStrList),
      showMood: pick("showMood", isBool),
      showRecapBanner: pick("showRecapBanner", isBool),
      showHabits: pick("showHabits", isBool),
      showWater: pick("showWater", isBool),
      restSeconds: pick("restSeconds", intIn(10, 600)),
    },
    habits,
    workouts,
    water: dateMap(data.water, intIn(0, 99)),
    mood: dateMap(data.mood, intIn(1, 5)),
    sessions: (Array.isArray(data.sessions) ? data.sessions : []).map(normalizeSession).filter(Boolean),
    activeSession: normalizeActive(data.activeSession),
    coach: normalizeCoach(data.coach),
  };
}

// ---------- Backups (export / import) ----------

export function backupFileName(today = dateKey()) {
  return `fithabit-backup-${today}.json`;
}

export function serializeBackup(data) {
  return JSON.stringify(data, null, 2);
}

// Text of a backup file → clean, current-version data.
// Throws an Error whose message can be shown to the user if the file can't be used.
export function parseBackup(text, today = dateKey()) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  if (!isObject(data) || !Array.isArray(data.habits) || !Array.isArray(data.workouts)) {
    throw new Error("That file doesn't look like a FitHabit backup.");
  }
  if (Number(data.version) > SCHEMA_VERSION) {
    throw new Error("That backup is from a newer version of FitHabit.");
  }
  return normalizeData(migrate(data, today), today);
}

// ---------- Browser storage ----------

export function loadData() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return defaultData(); // storage blocked
  }
  if (!raw) return defaultData();
  try {
    return normalizeData(migrate(JSON.parse(raw)));
  } catch {
    // Unreadable data: keep a copy so the next save doesn't destroy it for good
    try {
      localStorage.setItem(`${STORAGE_KEY}-corrupt-${Date.now()}`, raw);
    } catch {}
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
