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
import { intervalPhase, formatTime } from "../js/features/timer.js";
import { migrate, SCHEMA_VERSION, DEFAULT_SETTINGS } from "../js/storage.js";
import { clampGoal, resolveTheme, greeting } from "../js/features/settings.js";
import { MUSCLES, REGIONS } from "../js/data/muscles.js";
import { EXERCISES, EQUIPMENT, exercisesFor } from "../js/data/exercises.js";
import { mondayOf, dateKey } from "../js/utils/dates.js";

const today = new Date(2026, 9, 26); // Monday 26 Oct 2026

function state(overrides = {}) {
  return {
    version: SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    habits: [],
    workouts: [],
    water: {},
    mood: {},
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

// ---------- Timer ----------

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
  assert.deepEqual(data.habits, old.habits);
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
  assert.equal(data.version, 3);
  assert.deepEqual(data.settings, { ...DEFAULT_SETTINGS, waterGoal: 6, moveGoal: 45, sound: false, recapSeen: "2026-10-26" });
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

test("system theme follows the device", () => {
  assert.equal(resolveTheme("dark", true), "dark");
  assert.equal(resolveTheme("light", false), "light");
  assert.equal(resolveTheme("system", true), "light");
  assert.equal(resolveTheme("system", false), "dark");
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
