// Run with: node --test
import { test } from "node:test";
import assert from "node:assert/strict";

import { currentStreak, longestStreak } from "../js/features/habits.js";
import { minutesByDay, thisWeek, quickPresets } from "../js/features/workouts.js";
import { niceMax } from "../js/features/chart.js";
import { personalRecords } from "../js/features/records.js";
import { summarizeWeek, weeklyRecap } from "../js/features/recap.js";
import { heatmapWeeks } from "../js/features/heatmap.js";
import { todayProgress, overallProgress } from "../js/features/ring.js";
import { milestones, newMilestones } from "../js/features/feedback.js";
import { intervalPhase, formatTime, readSetting } from "../js/features/timer.js";
import { migrate, normalizeData, parseBackup, serializeBackup, backupFileName, SCHEMA_VERSION, DEFAULT_SETTINGS } from "../js/storage.js";
import { restoreAt } from "../js/utils/list.js";
import { clampGoal, resolveTheme, greeting } from "../js/features/settings.js";
import { MUSCLES, REGIONS } from "../js/data/muscles.js";
import { EXERCISES, EQUIPMENT, exercisesFor } from "../js/data/exercises.js";
import { mondayOf, dateKey } from "../js/utils/dates.js";
import {
  elapsedMs, restRemaining, pauseAt, resumeAt, startRest, adjustRestBy, doseDefaults, previousSets, setHint,
  sessionStats, exerciseTimes, formatDuration, formatSet, finishSession, repeatExercises, recentTemplates,
  newSession, parseKg, parseReps,
} from "../js/features/gym.js";
import { timeLogSummary, weekByDay } from "../js/features/timelog.js";
import { coverCrop, shareSummary, fileName, renameSession } from "../js/features/share.js";
import { getState, replace } from "../js/store.js";
import { setsByMuscle, guideExercises, searchGuide } from "../js/features/guide.js";
import { heroContent } from "../js/features/hero.js";
import { hiddenRings, tileShown } from "../js/utils/features.js";
import { weekSeries } from "../js/features/stats.js";
import { muscleLoad, readiness, chooseFocus, buildPlan, prescribe, planExercises, GOALS, UPPER, LOWER } from "../js/features/coach.js";
import { EXERCISES as LIB } from "../js/data/exercises.js";

const today = new Date(2026, 9, 26); // Monday 26 Oct 2026

// Most tests have every feature switched on; the feature tests switch them off
function state(overrides = {}) {
  return {
    version: SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS, showHabits: true, showWater: true },
    habits: [],
    workouts: [],
    water: {},
    mood: {},
    sessions: [],
    activeSession: null,
    coach: null,
    ...overrides,
  };
}

// ---------- Habits ----------

test("streak counts back from today", () => {
  assert.equal(currentStreak(["2026-10-24", "2026-10-25", "2026-10-26"], today), 3);
});

test("streak still counts from yesterday when today isn't done yet", () => {
  assert.equal(currentStreak(["2026-10-24", "2026-10-25"], today), 2);
});

test("streak breaks on a missed day", () => {
  assert.equal(currentStreak(["2026-10-23", "2026-10-26"], today), 1);
  assert.equal(currentStreak([], today), 0);
});

test("streak crosses month boundaries", () => {
  assert.equal(currentStreak(["2026-09-30", "2026-10-01"], new Date(2026, 9, 1)), 2);
});

test("longest streak finds the best run ever, in any order", () => {
  assert.equal(longestStreak(["2026-10-01", "2026-09-29", "2026-09-30", "2026-10-10", "2026-10-11"]), 3);
  assert.equal(longestStreak([]), 0);
});

// ---------- Workouts ----------

test("minutesByDay sums per day, oldest first", () => {
  const workouts = [
    { minutes: 30, date: "2026-10-26" },
    { minutes: 15, date: "2026-10-26" },
    { minutes: 20, date: "2026-10-20" },
    { minutes: 99, date: "2026-10-19" }, // outside the 7-day window
  ];
  const days = minutesByDay(workouts, 7, today);
  assert.equal(days.length, 7);
  assert.deepEqual(days[0], { date: "2026-10-20", minutes: 20 });
  assert.deepEqual(days[6], { date: "2026-10-26", minutes: 45 });
  assert.equal(thisWeek(workouts, today).length, 3);
});

test("quick presets put your repeated workouts first, then defaults", () => {
  const workouts = [
    { type: "Cycling", minutes: 40 }, { type: "Cycling", minutes: 40 }, { type: "Cycling", minutes: 40 },
    { type: "Run", minutes: 30 }, { type: "Run", minutes: 30 },
    { type: "Yoga", minutes: 60 }, // only once, so not a preset
  ];
  const presets = quickPresets(workouts);
  assert.deepEqual(presets[0], { type: "Cycling", minutes: 40 });
  assert.deepEqual(presets[1], { type: "Run", minutes: 30 });
  assert.equal(presets.length, 4);
  assert.equal(presets.filter((p) => p.type === "Run" && p.minutes === 30).length, 1, "no duplicates");
});

test("niceMax rounds up to gridline-friendly values", () => {
  assert.equal(niceMax(0), 40);
  assert.equal(niceMax(45), 60);
  assert.equal(niceMax(130), 140);
});

// ---------- Rings & celebrations ----------

test("today's rings are fractions capped at 1", () => {
  const s = state({
    habits: [{ id: "a", doneDates: ["2026-10-26"] }, { id: "b", doneDates: [] }],
    water: { "2026-10-26": 12 },
    workouts: [{ minutes: 15, date: "2026-10-26" }],
  });
  assert.deepEqual(todayProgress(s, today), { habits: 0.5, water: 1, move: 0.5, minutes: 15 });
});

test("celebrations fire only when a milestone is newly reached", () => {
  const before = state({ habits: [{ id: "a", name: "Read", doneDates: ["2026-10-25"] }] });
  const after = state({ habits: [{ id: "a", name: "Read", doneDates: ["2026-10-25", "2026-10-26"] }] });
  const messages = newMilestones(milestones(before, "2026-10-26"), milestones(after, "2026-10-26"));
  assert.ok(messages.some((m) => m.includes("All habits done")));
  assert.ok(messages.some((m) => m.includes("longest streak")));
  assert.deepEqual(newMilestones(milestones(after, "2026-10-26"), milestones(after, "2026-10-26")), []);
});

test("first-ever records are not celebrated as 'new records'", () => {
  const before = state();
  const after = state({ workouts: [{ type: "Run", minutes: 30, date: "2026-10-26" }] });
  assert.deepEqual(newMilestones(milestones(before), milestones(after)), []);
});

// ---------- History ----------

test("personal records", () => {
  const s = state({
    habits: [{ id: "a", name: "Read", doneDates: ["2026-10-01", "2026-10-02"] }],
    workouts: [
      { type: "Run", minutes: 30, date: "2026-10-19" },
      { type: "Gym", minutes: 50, date: "2026-10-20" },
      { type: "Walk", minutes: 40, date: "2026-10-26" },
      { type: "Walk", minutes: 20, date: "2026-10-26" },
    ],
  });
  const r = personalRecords(s);
  assert.deepEqual(r.longestWorkout, { value: 50, date: "2026-10-20", type: "Gym" });
  assert.deepEqual(r.bestDay, { value: 60, date: "2026-10-26" });
  assert.deepEqual(r.bestWeek, { value: 80, date: "2026-10-19" });
  assert.deepEqual(r.longestStreak, { value: 2, habit: "Read" });
});

test("mondayOf handles Sundays and Mondays", () => {
  assert.equal(dateKey(mondayOf(new Date(2026, 9, 25))), "2026-10-19"); // Sunday
  assert.equal(dateKey(mondayOf(today)), "2026-10-26");
});

test("weekly recap summarises last week against the week before", () => {
  const s = state({
    habits: [{ id: "a", name: "Read", doneDates: ["2026-10-19", "2026-10-20"] }],
    workouts: [
      { type: "Run", minutes: 30, date: "2026-10-20" },
      { type: "Run", minutes: 20, date: "2026-10-23" },
      { type: "Yoga", minutes: 15, date: "2026-10-14" },
    ],
    water: { "2026-10-20": 7 },
    mood: { "2026-10-20": 4, "2026-10-21": 5 },
  });
  const { last, before, thisMonday } = weeklyRecap(s, today);
  assert.equal(thisMonday, "2026-10-26");
  assert.equal(last.start, "2026-10-19");
  assert.equal(last.workouts, 2);
  assert.equal(last.minutes, 50);
  assert.equal(last.habitPct, 29); // 2 of 7
  assert.equal(last.waterAvg, 1);
  assert.deepEqual(last.bestDay, { date: "2026-10-20", minutes: 30 });
  assert.equal(last.topType, "Run");
  assert.equal(last.moodAvg, 5); // 4.5 rounds up
  assert.equal(before.minutes, 15);
  assert.equal(summarizeWeek(state(), mondayOf(today)).active, false);
});

test("heatmap has 20 week columns, ends today, and levels by completion", () => {
  const habits = [
    { id: "a", doneDates: ["2026-10-26", "2026-10-25"] },
    { id: "b", doneDates: ["2026-10-26"] },
  ];
  const weeks = heatmapWeeks(habits, "all", today);
  assert.equal(weeks.length, 20);
  const last = weeks.at(-1);
  assert.deepEqual(last[0], { date: "2026-10-26", level: 4, done: 2, total: 2 });
  assert.equal(last[1].level, null, "future days are empty");
  assert.equal(weeks.at(-2)[6].level, 2, "Sunday: 1 of 2 habits");
  assert.equal(heatmapWeeks(habits, "b", today).at(-2)[6].level, 0);
});

test("habits don't count against days before they were added", () => {
  const habits = [
    { id: "a", createdAt: "2026-10-01", doneDates: ["2026-10-24", "2026-10-25"] },
    { id: "b", createdAt: "2026-10-25", doneDates: [] },
  ];
  const sat = heatmapWeeks(habits, "all", today).at(-2)[5];
  assert.deepEqual(sat, { date: "2026-10-24", level: 4, done: 1, total: 1 }, "b didn't exist yet");
  const sun = heatmapWeeks(habits, "all", today).at(-2)[6];
  assert.equal(sun.total, 2);
  assert.equal(heatmapWeeks(habits, "b", today).at(-2)[5].total, 0);

  // Recap: a habit added on Sunday counts for 1 day, not 7
  const s = state({ habits: [
    { id: "a", name: "Read", createdAt: "2026-10-01", doneDates: ["2026-10-19", "2026-10-20"] },
    { id: "b", name: "Walk", createdAt: "2026-10-25", doneDates: ["2026-10-25"] },
  ] });
  assert.equal(summarizeWeek(s, mondayOf(new Date(2026, 9, 19))).habitPct, 38); // 3 of 8
});

// ---------- Timer ----------

test("interval settings: rest can be 0, junk falls back to the default", () => {
  assert.equal(readSetting("0", 20, 0), 0);
  assert.equal(readSetting("", 20, 0), 20);
  assert.equal(readSetting("abc", 40, 1), 40);
  assert.equal(readSetting("0", 40, 1), 1);
  const noRest = { work: 30, rest: 0, rounds: 2 };
  assert.equal(intervalPhase(29_000, noRest).round, 1);
  assert.equal(intervalPhase(30_000, noRest).round, 2);
  assert.equal(intervalPhase(60_000, noRest).done, true);
});

test("interval phases: work, rest, rounds, and the last rest is skipped", () => {
  const cfg = { work: 40, rest: 20, rounds: 3 };
  assert.deepEqual(intervalPhase(0, cfg), { done: false, phase: "Work", round: 1, left: 40000, progress: 0 });
  assert.equal(intervalPhase(45000, cfg).phase, "Rest");
  assert.equal(intervalPhase(61000, cfg).round, 2);
  assert.equal(intervalPhase(160000, cfg).done, true); // 3×60 − 20
  assert.equal(intervalPhase(159000, cfg).phase, "Work");
});

test("formatTime", () => {
  assert.equal(formatTime(0), "00:00");
  assert.equal(formatTime(65000), "01:05");
  assert.equal(formatTime(3725000), "1:02:05");
});

// ---------- Exercise library ----------

test("every exercise targets real muscles and has a complete tutorial", () => {
  const ids = new Set(MUSCLES.map((m) => m.id));
  const equipment = new Set(EQUIPMENT.map((e) => e.id));
  const seen = new Set();
  for (const ex of EXERCISES) {
    assert.ok(!seen.has(ex.id), `duplicate id ${ex.id}`);
    seen.add(ex.id);
    assert.ok(equipment.has(ex.equipment), `${ex.id}: unknown equipment`);
    for (const m of [...ex.primary, ...ex.secondary]) assert.ok(ids.has(m), `${ex.id}: unknown muscle ${m}`);
    assert.ok(ex.primary.length > 0, `${ex.id}: no primary muscle`);
    assert.ok(ex.steps.length >= 3 && ex.tips.length && ex.avoid && ex.dose, `${ex.id}: incomplete tutorial`);
  }
});

test("every muscle has at least one exercise for home, dumbbells and gym", () => {
  for (const m of MUSCLES) {
    assert.ok(REGIONS.includes(m.region), `${m.id}: unknown region`);
    for (const eq of EQUIPMENT) {
      assert.ok(exercisesFor(m.id, eq.id).length > 0, `${m.name} has no ${eq.label} exercise`);
    }
  }
});

test("exercisesFor lists main movers before supporting exercises", () => {
  const list = exercisesFor("triceps", "home");
  const firstSecondary = list.findIndex((e) => e.role === "secondary");
  assert.ok(list[0].role === "primary");
  assert.ok(firstSecondary === -1 || list.slice(firstSecondary).every((e) => e.role === "secondary"));
});

// ---------- Storage ----------

test("migrate upgrades unversioned data all the way and keeps it", () => {
  const old = { habits: [{ id: "a", name: "Read", doneDates: ["2026-10-25"] }], workouts: [], water: { "2026-10-26": 3 } };
  const data = migrate(old);
  assert.equal(data.version, SCHEMA_VERSION);
  assert.deepEqual(data.settings, DEFAULT_SETTINGS);
  assert.deepEqual(data.habits, [{ ...old.habits[0], createdAt: "2026-10-25" }]);
  assert.deepEqual(data.water, old.water);
  assert.deepEqual(data.mood, {});
});

test("migrate v1 → current keeps existing settings", () => {
  const v1 = { version: 1, settings: { waterGoal: 10 }, habits: [], workouts: [], water: {} };
  const data = migrate(v1);
  assert.equal(data.version, SCHEMA_VERSION);
  assert.equal(data.settings.waterGoal, 10);
  assert.equal(data.settings.sound, true);
  assert.deepEqual(data.mood, {});
});

test("migrate leaves current data alone and rejects garbage", () => {
  const current = state();
  assert.equal(migrate(current), current);
  assert.equal(migrate(null).version, SCHEMA_VERSION);
});

test("migrate v2 → v3 adds layout and theme settings, keeping the rest", () => {
  const v2 = { version: 2, settings: { waterGoal: 6, moveGoal: 45, sound: false, recapSeen: "2026-10-26" }, habits: [], workouts: [], water: {}, mood: {} };
  const data = migrate(v2);
  assert.equal(data.version, SCHEMA_VERSION);
  assert.deepEqual(data.settings, { ...DEFAULT_SETTINGS, waterGoal: 6, moveGoal: 45, sound: false, recapSeen: "2026-10-26" });
});

test("migrate v3 → v4 gives habits a start date: first check-off, or today", () => {
  const v3 = state({
    version: 3,
    habits: [
      { id: "a", name: "Read", doneDates: ["2026-10-20", "2026-10-02"] },
      { id: "b", name: "New", doneDates: [] },
    ],
  });
  const data = migrate(v3, "2026-10-26");
  assert.equal(data.version, SCHEMA_VERSION);
  assert.equal(data.habits[0].createdAt, "2026-10-02");
  assert.equal(data.habits[1].createdAt, "2026-10-26");
});

test("normalizeData drops broken entries and fills in bad settings", () => {
  const messy = {
    settings: { waterGoal: 999, theme: "neon", name: 42, sound: false },
    habits: [
      { id: "a", name: "Read", createdAt: "2026-10-01", doneDates: ["2026-10-02", "2026-10-02", "nope"] },
      { name: "" },
      "junk",
      { name: "No id or dates" },
    ],
    workouts: [
      { id: "w", type: "Run", minutes: 30.4, date: "2026-10-02", note: "" },
      { type: "Run", minutes: -5, date: "2026-10-02" },
      { type: "Run", minutes: 10, date: "yesterday" },
    ],
    water: { "2026-10-02": 3, "bad": 2, "2026-10-03": "lots" },
    mood: { "2026-10-02": 9, "2026-10-03": 4 },
  };
  const data = normalizeData(messy, "2026-10-26");
  assert.equal(data.version, SCHEMA_VERSION);
  assert.deepEqual(data.settings, { ...DEFAULT_SETTINGS, sound: false });
  assert.equal(data.habits.length, 2);
  assert.deepEqual(data.habits[0], { id: "a", name: "Read", createdAt: "2026-10-01", doneDates: ["2026-10-02"] });
  assert.equal(data.habits[1].createdAt, "2026-10-26");
  assert.ok(data.habits[1].id);
  assert.deepEqual(data.workouts, [{ id: "w", type: "Run", minutes: 30, date: "2026-10-02" }]);
  assert.deepEqual(data.water, { "2026-10-02": 3 });
  assert.deepEqual(data.mood, { "2026-10-03": 4 });
});

test("backups round-trip, and bad files are rejected with a clear message", () => {
  const s = state({ habits: [{ id: "a", name: "Read", createdAt: "2026-10-01", doneDates: ["2026-10-02"] }], water: { "2026-10-02": 2 } });
  assert.deepEqual(parseBackup(serializeBackup(s)), s);
  assert.throws(() => parseBackup("{not json"), /valid JSON/);
  assert.throws(() => parseBackup(JSON.stringify({ hello: 1 })), /FitHabit backup/);
  assert.throws(() => parseBackup(JSON.stringify({ ...s, version: SCHEMA_VERSION + 1 })), /newer version/);
  assert.equal(parseBackup(JSON.stringify({ habits: [], workouts: [] })).version, SCHEMA_VERSION, "old backups are upgraded");
  assert.equal(backupFileName("2026-10-26"), "fithabit-backup-2026-10-26.json");
});

test("restoreAt puts a deleted item back in its place, once", () => {
  const list = [{ id: "a" }, { id: "c" }];
  assert.deepEqual(restoreAt(list, { id: "b" }, 1).map((x) => x.id), ["a", "b", "c"]);
  assert.deepEqual(restoreAt(list, { id: "z" }, 9).map((x) => x.id), ["a", "c", "z"]);
  assert.equal(restoreAt(list, { id: "a" }, 0), list, "no duplicates");
});

// ---------- Settings ----------

test("goals are rounded and kept within limits; junk is rejected", () => {
  assert.equal(clampGoal("waterGoal", "10"), 10);
  assert.equal(clampGoal("waterGoal", "0"), 1);
  assert.equal(clampGoal("waterGoal", "99"), 20);
  assert.equal(clampGoal("moveGoal", "42.6"), 43);
  assert.equal(clampGoal("moveGoal", ""), null);
  assert.equal(clampGoal("moveGoal", "abc"), null);
});

test("themes: system follows the device, the others stay as picked", () => {
  assert.equal(resolveTheme("dark", true), "dark");
  assert.equal(resolveTheme("light", false), "light");
  assert.equal(resolveTheme("system", true), "light");
  assert.equal(resolveTheme("system", false), "dark");
  assert.equal(resolveTheme("pastel", false), "pastel");
  assert.equal(resolveTheme("pastel", true), "pastel", "pastel stays pastel whatever the device says");
  assert.equal(normalizeData(state({ settings: { ...DEFAULT_SETTINGS, theme: "pastel" } })).settings.theme, "pastel");
});

test("greeting uses your name when set", () => {
  assert.deepEqual(greeting("", 9), { plain: "Good ", accent: "morning" });
  assert.deepEqual(greeting("  Dini ", 15), { plain: "Good afternoon, ", accent: "Dini" });
  assert.deepEqual(greeting("Dini", 20).plain, "Good evening, ");
});

test("overall ring progress averages only the rings shown", () => {
  const p = { habits: 1, water: 0.5, move: 0 };
  assert.equal(overallProgress(p), 50);
  assert.equal(overallProgress(p, ["move"]), 75);
  assert.equal(overallProgress(p, ["habits", "water", "move"]), null);
});

// ---------- Workout: gym sessions and the time log ----------

const MIN = 60000;
const T0 = new Date(2026, 9, 26, 18, 0).getTime(); // Mon 26 Oct 2026, 6:00 pm

test("workout clock leaves out pauses, and rest freezes while paused", () => {
  const a = newSession(T0, "Push day");
  assert.equal(elapsedMs(a, T0 + 10 * MIN), 10 * MIN);

  startRest(a, 90, T0 + 10 * MIN);
  assert.equal(restRemaining(a, T0 + 10 * MIN + 30000), 60000);

  pauseAt(a, T0 + 10 * MIN + 30000);
  assert.equal(elapsedMs(a, T0 + 20 * MIN), 10 * MIN + 30000, "clock stops while paused");
  assert.equal(restRemaining(a, T0 + 20 * MIN), 60000, "rest is frozen too");

  resumeAt(a, T0 + 20 * MIN);
  assert.equal(elapsedMs(a, T0 + 21 * MIN), 11.5 * MIN, "10:30 before the pause + 1 min after");
  assert.equal(restRemaining(a, T0 + 20 * MIN + 20000), 40000, "rest carries on where it stopped");
});

test("rest can be lengthened, shortened and runs out", () => {
  const a = newSession(T0, "x");
  startRest(a, 60, T0);
  adjustRestBy(a, 15000, T0);
  assert.equal(restRemaining(a, T0), 75000);
  adjustRestBy(a, -90000, T0 + 1000);
  assert.equal(a.restUntil, null, "taking away more than is left clears it");
  assert.equal(restRemaining(a, T0 + 1000), 0);
  startRest(a, 60, T0);
  assert.equal(restRemaining(a, T0 + 61000), 0);
});

test("doses give default sets and reps; timed holds get no reps", () => {
  assert.deepEqual(doseDefaults("3 × 8–12"), { sets: 3, reps: 8 });
  assert.deepEqual(doseDefaults("4 × 5–8"), { sets: 4, reps: 5 });
  assert.deepEqual(doseDefaults("3 × 10 per side"), { sets: 3, reps: 10 });
  assert.deepEqual(doseDefaults("3 × 30–60 s"), { sets: 3, reps: null });
  assert.deepEqual(doseDefaults("3 × 30–40 m"), { sets: 3, reps: null });
  assert.deepEqual(doseDefaults("3 × as many as you can"), { sets: 3, reps: null });
  assert.deepEqual(doseDefaults(undefined), { sets: 3, reps: null });
  for (const ex of EXERCISES) assert.ok(doseDefaults(ex.dose).sets >= 1, ex.id);
});

function lift(exerciseId, name, sets) {
  return { id: `${exerciseId}-${Math.random()}`, exerciseId, name, sets };
}

test("previous sets come from the latest session with that exercise", () => {
  const sessions = [
    { id: "new", startedAt: T0 + 2 * 86400000, exercises: [lift("bench", "Bench press", [{ kg: 80, reps: 5, doneAt: 1 }, { kg: 80, reps: 4, doneAt: 2 }])] },
    { id: "old", startedAt: T0, exercises: [lift("bench", "Bench press", [{ kg: 70, reps: 8, doneAt: 1 }])] },
    { id: "skip", startedAt: T0 + 3 * 86400000, exercises: [lift("bench", "Bench press", [{ kg: 90, reps: 1, doneAt: null }])] },
  ];
  assert.deepEqual(previousSets(sessions, "bench").map(formatSet), ["80 × 5", "80 × 4"]);
  assert.deepEqual(previousSets(sessions, "squat"), []);

  const prev = previousSets(sessions, "bench");
  assert.deepEqual(setHint(prev, 1, "3 × 8–12"), { kg: 80, reps: 4 });
  assert.deepEqual(setHint(prev, 3, "3 × 8–12"), { kg: 80, reps: 4 }, "extra sets copy the last one");
  assert.deepEqual(setHint([], 0, "3 × 8–12"), { kg: null, reps: 8 }, "first time: the suggested reps");
  const now = [{ kg: 60, reps: 10, doneAt: 1 }, { kg: null, reps: null, doneAt: null }];
  assert.deepEqual(setHint([], 1, "3 × 8–12", now), { kg: 60, reps: 10 }, "first time: copy the set above");
  assert.deepEqual(setHint(prev, 1, "3 × 8–12", now), { kg: 80, reps: 4 }, "last time beats the set above");
});

test("finishing a session keeps ticked sets and logs a Strength workout", () => {
  const a = newSession(T0, "  ", [
    lift("bench", "Bench press", [{ kg: 60, reps: 10, doneAt: T0 + 5 * MIN }, { kg: 70, reps: 8, doneAt: T0 + 9 * MIN }, { kg: 70, reps: null, doneAt: null }]),
    lift("fly", "Cable fly", [{ kg: null, reps: null, doneAt: null }]),
  ]);
  pauseAt(a, T0 + 20 * MIN);
  resumeAt(a, T0 + 25 * MIN);
  const { session, workout } = finishSession(a, T0 + 50 * MIN);

  assert.equal(session.name, "Evening workout", "a blank name falls back to the time of day");
  assert.equal(session.date, "2026-10-26");
  assert.equal(session.durationMs, 45 * MIN);
  assert.equal(session.endedAt, T0 + 50 * MIN);
  assert.equal(session.exercises.length, 1, "exercises with no ticked sets are dropped");
  assert.equal(session.exercises[0].sets.length, 2);
  assert.deepEqual(sessionStats(session), { sets: 2, volume: 1160, exercises: 1 });
  assert.deepEqual({ ...workout, id: "w" }, { id: "w", type: "Strength", minutes: 45, date: "2026-10-26", note: "Evening workout", sessionId: session.id });
});

test("time per exercise counts from the set before, and is scaled to fit pauses", () => {
  const s = {
    startedAt: T0,
    exercises: [
      lift("a", "Squat", [{ kg: 100, reps: 5, doneAt: T0 + 4 * MIN }, { kg: 100, reps: 5, doneAt: T0 + 8 * MIN }]),
      lift("b", "Lunge", [{ kg: 20, reps: 10, doneAt: T0 + 14 * MIN }]),
      lift("c", "Plank", [{ kg: null, reps: null, doneAt: null }]),
    ],
  };
  const times = exerciseTimes(s, 30 * MIN);
  assert.deepEqual(times.map((t) => [t.name, t.ms / MIN, t.sets.length]), [["Squat", 8, 2], ["Lunge", 6, 1]]);

  const scaled = exerciseTimes(s, 7 * MIN); // e.g. a pause made the gaps longer than the workout's time
  assert.equal(Math.round(scaled.reduce((n, t) => n + t.ms, 0) / 1000), 7 * 60);
});

test("repeat copies exercises and set counts with empty boxes; recent templates are unique by name", () => {
  const old = { id: "o", name: "Legs", startedAt: T0, exercises: [lift("squat", "Squat", [{ kg: 100, reps: 5, doneAt: 1 }, { kg: 100, reps: 5, doneAt: 2 }])] };
  const copy = repeatExercises(old);
  assert.equal(copy[0].exerciseId, "squat");
  assert.deepEqual(copy[0].sets, [{ kg: null, reps: null, doneAt: null }, { kg: null, reps: null, doneAt: null }]);
  assert.notEqual(copy[0].id, old.exercises[0].id);

  const later = { ...old, id: "n", startedAt: T0 + 1 };
  const push = { ...old, id: "p", name: "Push", startedAt: T0 + 2 };
  const empty = { ...old, id: "e", name: "Cardio", startedAt: T0 + 3, exercises: [] };
  assert.deepEqual(recentTemplates([old, later, push, empty]).map((s) => s.id), ["p", "n"]);
});

test("durations, sets and typed numbers are formatted and parsed sensibly", () => {
  assert.equal(formatDuration(42000), "42s");
  assert.equal(formatDuration(42 * MIN), "42 min");
  assert.equal(formatDuration(65 * MIN), "1h 05m");
  assert.equal(formatSet({ kg: 60, reps: 10 }), "60 × 10");
  assert.equal(formatSet({ kg: null, reps: 12 }), "12 reps");
  assert.equal(formatSet(undefined), "–");
  assert.equal(parseKg("72.5"), 72.5);
  assert.equal(parseKg(""), null);
  assert.equal(parseKg("-3"), null);
  assert.equal(parseReps("8.6"), 9);
  assert.equal(parseReps("abc"), null);
});

test("time log: this week's total, average, longest, and a bar per weekday", () => {
  const day = (d, h, mins, name = "W") => {
    const start = new Date(2026, 9, d, h).getTime();
    return { id: `${d}-${h}`, name, date: dateKey(new Date(start)), startedAt: start, endedAt: start + mins * MIN, durationMs: mins * MIN, exercises: [] };
  };
  const sessions = [day(25, 9, 90, "Last week"), day(26, 7, 30), day(26, 18, 45, "Legs"), day(28, 18, 60)];
  const from = new Date(2026, 9, 28, 20); // Wednesday

  const sum = timeLogSummary(sessions, from);
  assert.equal(sum.weekMs, 135 * MIN, "Monday onwards only");
  assert.equal(sum.weekCount, 3);
  assert.equal(sum.avgMs, 56.25 * MIN);
  assert.equal(sum.longest.name, "Last week");

  const week = weekByDay(sessions, from);
  assert.equal(week.length, 7);
  assert.deepEqual(week.map((d) => d.ms / MIN), [75, 0, 60, 0, 0, 0, 0]);
  assert.deepEqual(week.map((d) => d.today), [false, false, true, false, false, false, false]);
  assert.deepEqual(week.map((d) => d.future), [false, false, false, true, true, true, true]);
});

test("migrate v4 → v5 adds sessions and a rest setting; normalize cleans sessions", () => {
  const v4 = { ...state({ version: 4 }), settings: { ...DEFAULT_SETTINGS, restSeconds: undefined, waterGoal: 6 } };
  delete v4.sessions;
  delete v4.activeSession;
  const data = normalizeData(migrate(v4, "2026-10-26"), "2026-10-26");
  assert.equal(data.version, SCHEMA_VERSION);
  assert.deepEqual(data.sessions, []);
  assert.equal(data.activeSession, null);
  assert.equal(data.settings.restSeconds, 90);
  assert.equal(data.settings.waterGoal, 6);

  const messy = normalizeData({
    ...state(),
    settings: { restSeconds: 5 },
    sessions: [
      { id: "ok", name: "Push", startedAt: T0, endedAt: T0 + 40 * MIN, durationMs: 99 * MIN,
        exercises: [{ name: "Bench", sets: [{ kg: 60, reps: 8.5, doneAt: T0 + MIN }, { kg: -1, reps: 5, doneAt: "x" }, "junk"] }, { name: "" }] },
      { name: "ends before it starts", startedAt: T0, endedAt: T0 - 1 },
      "junk",
    ],
    activeSession: { startedAt: T0, name: "Now", pausedMs: -4, exercises: [] },
  }, "2026-10-26");
  assert.equal(messy.settings.restSeconds, 90, "out-of-range rest falls back");
  assert.equal(messy.sessions.length, 1);
  const [s] = messy.sessions;
  assert.equal(s.date, "2026-10-26");
  assert.equal(s.durationMs, 40 * MIN, "duration can't be longer than start → end");
  assert.equal(s.exercises.length, 1);
  assert.deepEqual(s.exercises[0].sets, [{ kg: 60, reps: null, doneAt: T0 + MIN }, { kg: null, reps: 5, doneAt: null }]);
  assert.equal(messy.activeSession.name, "Now");
  assert.equal(messy.activeSession.pausedMs, 0);
  assert.equal(normalizeData({ ...state(), activeSession: { name: "no start" } }).activeSession, null);
});

// ---------- Share card ----------

test("photos are cropped to cover the card, keeping the chosen part", () => {
  // A tall 1000×3000 photo on a 1080×1350 post: full width, a slice of the height
  const mid = coverCrop(1000, 3000, 1080, 1350, 0.5);
  assert.equal(Math.round(mid.sw), 1000);
  assert.equal(Math.round(mid.sh), 1250);
  assert.equal(Math.round(mid.sy), 875);
  assert.equal(coverCrop(1000, 3000, 1080, 1350, 0).sy, 0);
  assert.equal(Math.round(coverCrop(1000, 3000, 1080, 1350, 1).sy), 1750);
  // A wide photo: full height, centred across
  const wide = coverCrop(4000, 1000, 1080, 1080);
  assert.deepEqual([wide.sw, wide.sh, wide.sx, wide.sy].map(Math.round), [1000, 1000, 1500, 0]);
});

test("share summary shows time, sets, volume and each exercise's best set", () => {
  const s = {
    name: "Push day!", date: "2026-10-26", startedAt: T0, endedAt: T0 + 50 * MIN, durationMs: 48 * MIN,
    exercises: [
      lift("bench", "Bench press", [{ kg: 60, reps: 10, doneAt: T0 + 5 * MIN }, { kg: 72.5, reps: 6, doneAt: T0 + 9 * MIN }, { kg: 72.5, reps: 8, doneAt: T0 + 13 * MIN }]),
      lift("dips", "Dips", [{ kg: null, reps: 12, doneAt: T0 + 20 * MIN }, { kg: null, reps: 15, doneAt: T0 + 24 * MIN }]),
    ],
  };
  const sum = shareSummary(s);
  assert.equal(sum.title, "Push day!");
  assert.deepEqual(sum.stats, [{ label: "Time", value: "48 min" }, { label: "Sets", value: "5" }, { label: "Volume", value: "1,615 kg" }]);
  assert.deepEqual(sum.exercises.map((e) => [e.name, e.detail]), [["Bench press", "3 sets · 72.5 kg × 8"], ["Dips", "2 sets · 15 reps"]]);
  assert.equal(fileName(s), "fithabit-push-day-2026-10-26.png");

  const timeOnly = shareSummary({ ...s, name: "!!", exercises: [] });
  assert.deepEqual(timeOnly.stats, [{ label: "Time", value: "48 min" }]);
  assert.equal(fileName({ ...s, name: "!!" }), "fithabit-workout-2026-10-26.png");

  const bodyweight = shareSummary({ ...s, exercises: [s.exercises[1]] });
  assert.deepEqual(bodyweight.stats.map((x) => x.label), ["Time", "Sets", "Exercises"], "no volume without weights");
});

// ---------- Anatomy: muscle guide ----------

test("sets per muscle this week: main muscles fully, helpers separately, ticked sets only", () => {
  const session = (date, sets) => ({ date, exercises: [{ exerciseId: "push-up", name: "Push-up", sets }] });
  const done = { kg: null, reps: 10, doneAt: 1 };
  const sessions = [
    session("2026-10-26", [done, done, { ...done, doneAt: null }]),
    session("2026-10-20", [done]), // exactly 7 days back counts
    session("2026-10-19", [done]), // 8 days back doesn't
    { date: "2026-10-26", exercises: [{ name: "Custom thing", sets: [done] }] }, // not in the library: ignored
  ];
  const m = setsByMuscle(sessions, today);
  assert.deepEqual(m.get("chest-mid"), { primary: 3, secondary: 0 });
  assert.deepEqual(m.get("triceps"), { primary: 3, secondary: 0 });
  assert.deepEqual(m.get("delt-front"), { primary: 0, secondary: 3 });
  assert.equal(m.get("lats"), undefined);
});

test("guide lists every muscle's exercises, main movers first, for one or all equipment", () => {
  for (const m of MUSCLES) {
    const all = guideExercises(m.id);
    assert.ok(all.length >= 3, `${m.id} has exercises`);
    const firstHelper = all.findIndex((e) => e.role !== "primary");
    assert.ok(firstHelper === -1 || all.slice(firstHelper).every((e) => e.role !== "primary"), `${m.id}: main movers first`);
    assert.ok(guideExercises(m.id, "gym").every((e) => e.equipment === "gym"));
    assert.equal(all.length, EQUIPMENT.reduce((n, eq) => n + exercisesFor(m.id, eq.id).length, 0));
  }
});

test("guide search matches muscles by name or region, and exercises by name", () => {
  assert.equal(searchGuide("").length, MUSCLES.length);
  const byRegion = searchGuide("legs");
  assert.ok(byRegion.length > 0 && byRegion.every((r) => r.muscle.region === "Legs"));
  const lats = searchGuide("lats");
  assert.ok(lats.some((r) => r.muscle.id === "lats" && r.exercises.length === guideExercises("lats").length), "a muscle match keeps all its exercises");
  const pushUps = searchGuide("push-up", "home");
  assert.ok(pushUps.length > 0);
  for (const r of pushUps) assert.ok(r.exercises.every((e) => e.name.toLowerCase().includes("push-up")), "an exercise match keeps only matching exercises");
  assert.deepEqual(searchGuide("zzzz"), []);
});

test("renaming a workout updates the time log and its Dashboard entry; blank names are ignored", () => {
  replace(state({
    sessions: [{ id: "s1", name: "Afternoon workout", date: "2026-10-26", startedAt: T0, endedAt: T0 + MIN, durationMs: MIN, exercises: [] }],
    workouts: [{ id: "w1", type: "Strength", minutes: 1, date: "2026-10-26", note: "Afternoon workout", sessionId: "s1" },
               { id: "w2", type: "Run", minutes: 20, date: "2026-10-26" }],
  }));
  renameSession("s1", "  Leg day  ");
  assert.equal(getState().sessions[0].name, "Leg day");
  assert.equal(getState().workouts[0].note, "Leg day");
  assert.equal(getState().workouts[1].note, undefined, "other workouts untouched");
  renameSession("s1", "   ");
  assert.equal(getState().sessions[0].name, "Leg day");
});

// ---------- Dashboard hero and tile charts ----------

test("hero reacts to the day: streak, rings, a running workout and this week's days", () => {
  const morning = new Date(2026, 9, 28, 9); // Wednesday
  const empty = heroContent(state(), morning);
  assert.equal(empty.title, "Ready to move?");
  assert.equal(empty.kicker, "Start a streak today");
  assert.equal(empty.sub, "0 of 3 rings closed · no workout yet today");
  assert.equal(empty.week.length, 7);
  assert.deepEqual(empty.week.map((d) => d.today), [false, false, true, false, false, false, false]);
  assert.deepEqual(empty.week.map((d) => d.future), [false, false, false, true, true, true, true]);

  const busy = state({
    habits: [{ id: "h", name: "Read", createdAt: "2026-10-01", doneDates: ["2026-10-26", "2026-10-27", "2026-10-28"] }],
    workouts: [{ id: "w", type: "Run", minutes: 45, date: "2026-10-28" }, { id: "x", type: "Walk", minutes: 15, date: "2026-10-26" }],
    water: { "2026-10-28": 8 },
    sessions: [{ id: "s", name: "Legs", date: "2026-10-27", startedAt: T0, endedAt: T0 + MIN, durationMs: MIN, exercises: [lift("squat", "Squat", [{ kg: 60, reps: 5, doneAt: 1 }])] }],
  });
  const done = heroContent(busy, morning);
  assert.equal(done.title, "Every ring closed!");
  assert.equal(done.kicker, "3-day streak");
  assert.equal(done.sub, "3 of 3 rings closed · 45 active min today");
  assert.equal(done.repeat.name, "Legs");
  assert.deepEqual(done.week.slice(0, 3).map((d) => d.fill), [0.5, 0, 1]);
  assert.equal(done.activeDays, 2);

  const hidden = heroContent({ ...busy, settings: { ...busy.settings, hiddenRings: ["water", "habits"] } }, morning);
  assert.equal(hidden.sub, "1 of 1 ring closed · 45 active min today");

  const running = heroContent({ ...busy, activeSession: newSession(T0, "Push") }, morning);
  assert.equal(running.title, "Your workout is running");
  assert.equal(running.active, true);
  assert.equal(running.repeat, null, "no repeat button while a workout is running");
});

test("tile charts cover the last 7 days as 0–1 heights", () => {
  const s = state({
    habits: [
      { id: "a", name: "A", createdAt: "2026-10-20", doneDates: ["2026-10-26", "2026-10-25"] },
      { id: "b", name: "B", createdAt: "2026-10-26", doneDates: [] },
    ],
    workouts: [{ id: "w", type: "Run", minutes: 60, date: "2026-10-26" }, { id: "v", type: "Run", minutes: 15, date: "2026-10-24" }],
    water: { "2026-10-26": 4, "2026-10-20": 20 },
  });
  const w = weekSeries(s, today); // 20 Oct → 26 Oct
  assert.deepEqual(w.habits, [0, 0, 0, 0, 0, 1, 0.5], "B only counts from the day it was added");
  assert.deepEqual(w.streak, [0, 0, 0, 0, 0, 1, 1]);
  assert.deepEqual(w.workouts, [0, 0, 0, 0, 0.25, 0, 1], "scaled to the busiest day (or the move goal)");
  assert.deepEqual(w.water, [1, 0, 0, 0, 0, 0, 0.5], "capped at the goal");
});

// ---------- Coach ----------

const HOUR = 3600000;
const coachState = (coach, sessions = []) => state({ coach, sessions });
const workout = (at, exerciseId, sets = 4, kg = 60, reps = 10) => ({
  id: `s${at}`, name: "W", date: dateKey(new Date(at)), startedAt: at, endedAt: at + HOUR, durationMs: HOUR,
  exercises: [{ id: "e", exerciseId, name: exerciseId, sets: Array.from({ length: sets }, (_, i) => ({ kg, reps, doneAt: at + i * 60000 })) }],
});
const NOW = new Date(2026, 9, 28, 18).getTime();
const beginner = { goal: "fit", equipment: "home", minutes: 35, level: "beginner", days: 3 };

test("coach: muscles tire from recent sets and recover over 3 days", () => {
  const squats = [workout(NOW - 24 * HOUR, "back-squat", 6)];
  const load = muscleLoad(squats, NOW);
  const squat = LIB.find((e) => e.id === "back-squat");
  assert.ok(squat, "the library has a back squat");
  assert.ok(load.get(squat.primary[0]) > 3.5 && load.get(squat.primary[0]) < 4.5, "6 sets a day ago ≈ 4");
  assert.equal(muscleLoad(squats, NOW + 3 * 24 * HOUR).size, 0, "fully recovered after 72 h");
  assert.ok(readiness(load, LOWER) < 0.5);
  assert.equal(readiness(load, ["chest-mid", "triceps"]), 1);
  assert.ok(LOWER.includes("lower-back") && !UPPER.includes("lower-back"), "the lower back counts with the legs");
});

test("coach: picks full body when fresh, the rested half when not, and an easy day when worn out", () => {
  assert.equal(chooseFocus(beginner, new Map()).focus, "full");
  const split = { ...beginner, level: "intermediate", days: 4 };
  assert.notEqual(chooseFocus(split, new Map()).focus, "full", "4+ days and not a beginner: upper/lower split");

  const legsDay = muscleLoad([workout(NOW - 20 * HOUR, "back-squat", 6), workout(NOW - 19 * HOUR, "deadlift", 5)], NOW);
  const f = chooseFocus(beginner, legsDay);
  assert.equal(f.focus, "upper");
  assert.match(f.why, /legs are still recovering/i);

  const everything = new Map([...legsDay, ...["chest-mid", "lats", "triceps", "delt-front"].map((m) => [m, 6])]);
  assert.equal(chooseFocus(beginner, everything).focus, "easy");
});

test("coach: builds a plan from your equipment, sized to your time, with no repeats", () => {
  const plan = buildPlan(coachState(beginner), NOW);
  assert.equal(plan.focus, "full");
  assert.equal(plan.items.length, 5, "35 minutes → 5 exercises");
  assert.ok(plan.items.every((it) => it.exercise.equipment === "home"));
  assert.equal(new Set(plan.items.map((it) => it.exercise.id)).size, plan.items.length);
  assert.equal(plan.rest, GOALS.fit.rest);
  assert.deepEqual(plan.week, { done: 0, target: 3 });
  assert.ok(plan.minutes > 15 && plan.minutes < 45, `about ${plan.minutes} min`);

  const gym = buildPlan(coachState({ ...beginner, equipment: "gym", minutes: 50, goal: "strength", level: "advanced" }), NOW);
  assert.equal(gym.items.length, 6);
  assert.equal(gym.items[0].exercise.equipment, "gym", "your own equipment comes first");
  assert.ok(gym.items.filter((it) => it.reps !== null).every((it) => it.sets === 5 && it.reps === 5));

  assert.deepEqual(buildPlan(coachState(beginner), NOW).items.map((i) => i.exercise.id), plan.items.map((i) => i.exercise.id), "same plan all day");
  const swapped = buildPlan(coachState(beginner), NOW, { 1: 1 });
  assert.notEqual(swapped.items[1].exercise.id, plan.items[1].exercise.id, "swap gives a different exercise");
  assert.equal(buildPlan(coachState(null), NOW), null);
});

test("coach: suggests more weight once you hit every rep, and fills in the workout", () => {
  const bench = LIB.find((e) => e.id === "bench-press");
  const hit = prescribe(bench, 3, 10, [workout(NOW - 48 * HOUR, bench.id, 3, 60, 10)]);
  assert.equal(hit.kg, 62.5);
  assert.match(hit.tip, /go up to 62.5 kg/);
  const missed = prescribe(bench, 3, 10, [workout(NOW - 48 * HOUR, bench.id, 3, 60, 8)]);
  assert.equal(missed.kg, 60);
  assert.equal(prescribe(bench, 3, 10, []).kg, null);

  const plank = LIB.find((e) => e.id === "plank");
  assert.equal(prescribe(plank, 3, 10, []).reps, null, "holds keep their time");

  const plan = buildPlan(coachState(beginner), NOW);
  const ex = planExercises(plan);
  assert.equal(ex.length, plan.items.length);
  assert.deepEqual(ex[0].sets[0], { kg: plan.items[0].kg, reps: plan.items[0].reps, doneAt: null });
  assert.equal(ex[0].sets.length, plan.items[0].sets);
});

test("coach answers are cleaned up and old data gets an empty coach", () => {
  assert.equal(normalizeData(state({ coach: "junk" })).coach, null);
  assert.deepEqual(normalizeData(state({ coach: { goal: "fly", equipment: "gym", minutes: 99 } })).coach, { goal: "fit", equipment: "gym", minutes: 35, level: "beginner", days: 3 });
  const v5 = { ...state({ version: 5 }) };
  delete v5.coach;
  assert.equal(migrate(v5).coach, null);
  assert.equal(migrate(v5).version, SCHEMA_VERSION);
});

test("coach: when both halves are tired it says so, and after training it shows the next workout", () => {
  const both = muscleLoad([workout(NOW - 2 * HOUR, "back-squat", 3), workout(NOW - 2 * HOUR, "bench-press", 3), workout(NOW - 2 * HOUR, "deadlift", 1)], NOW);
  const f = chooseFocus({ ...beginner, level: "intermediate" }, both);
  assert.ok(f.upper < 0.6 && f.lower < 0.6 && f.upper >= 0.35);
  assert.match(f.why, /whole body recently/);
  const today = buildPlan(coachState(beginner, [workout(NOW - 2 * HOUR, "back-squat", 3)]), NOW);
  assert.equal(today.trainedToday, true);
  assert.equal(buildPlan(coachState(beginner), NOW).trainedToday, false);
});

// ---------- Switching off habits and water ----------

test("habits and water are off by default, and switching them off hides their rings and tiles", () => {
  assert.equal(DEFAULT_SETTINGS.showHabits, false);
  assert.equal(DEFAULT_SETTINGS.showWater, false);
  const off = { ...DEFAULT_SETTINGS };
  assert.deepEqual(hiddenRings(off), ["habits", "water"]);
  assert.deepEqual(["habits", "streak", "workouts", "water", "sets", "minutes"].filter((t) => tileShown(off, t)), ["workouts", "sets", "minutes"]);
  const on = { ...off, showHabits: true, showWater: true };
  assert.deepEqual(["habits", "streak", "workouts", "water", "sets", "minutes"].filter((t) => tileShown(on, t)), ["habits", "streak", "workouts", "water"]);
  assert.equal(tileShown({ ...on, hiddenTiles: ["streak"] }, "streak"), false, "hiding a tile still works");
});

test("with habits and water off: no habit or water celebrations, and the hero counts workouts", () => {
  const off = (o = {}) => ({ ...state(o), settings: { ...DEFAULT_SETTINGS } });
  const done = off({ habits: [{ id: "a", name: "Read", createdAt: "2026-10-01", doneDates: ["2026-10-26"] }], water: { "2026-10-26": 99 } });
  assert.deepEqual(newMilestones(milestones(off(), "2026-10-26"), milestones(done, "2026-10-26")), []);

  const morning = new Date(2026, 9, 28, 9);
  const h = heroContent(off({ workouts: [{ id: "w", type: "Run", minutes: 40, date: "2026-10-26" }] }), morning);
  assert.equal(h.kicker, "1 workout this week");
  assert.equal(heroContent({ ...off({ workouts: [{ id: "w", type: "Run", minutes: 40, date: "2026-10-26" }] }), coach: { goal: "fit", equipment: "home", minutes: 35, level: "beginner", days: 3 } }, morning).kicker, "1 of 3 workouts this week");
  assert.equal(h.sub, "0 of 1 ring closed · no workout yet today", "only the move ring counts");
  assert.equal(heroContent(off(), morning).kicker, "First workout of the week");
});
