// Coach: plans today's workout for people who don't know what to do.
// You answer five questions once (goal, equipment, time, level, days a week). Each day the coach looks at
// which muscles you trained in the last 3 days, picks a focus (upper, lower, full body or an easy day),
// fills it with exercises from the library, and suggests weights from what you lifted last time.
// Everything is worked out on the device from your own log; nothing is sent anywhere.

import { update, subscribe, getState } from "../store.js";
import { EXERCISES } from "../data/exercises.js";
import { MUSCLES, muscleById } from "../data/muscles.js";
import { COACH_OPTIONS, COACH_DEFAULTS } from "../storage.js";
import { dateKey, mondayOf } from "../utils/dates.js";
import { makeId } from "../utils/id.js";
import { play } from "../utils/sound.js";
import { previousSets, doseDefaults, formatSet, startPlanned } from "./gym.js";
import { openTutorial } from "./explorer.js";

const HOUR = 3600000;
const RECOVERY_HOURS = 72;
const TIRED = 0.35; // readiness below this: give that half of the body a rest

// The two halves of the body for planning. The lower back sits with the legs: squats and deadlifts tire it, not pressing.
const inRegions = (...regions) => MUSCLES.filter((m) => regions.includes(m.region)).map((m) => m.id);
export const UPPER = inRegions("Chest", "Back", "Shoulders", "Arms").filter((id) => id !== "lower-back");
export const LOWER = [...inRegions("Legs", "Hips & glutes"), "lower-back"];

// Each workout is a list of slots; a slot is the muscles one exercise should hit, biggest movements first
const SLOTS = {
  upper: [["chest-mid", "chest-upper"], ["lats", "traps-mid", "teres"], ["delt-front", "delt-side"], ["delt-rear", "traps-mid"], ["triceps", "biceps", "brachialis"], ["abs", "obliques"]],
  lower: [["quads-vm", "quads-vl", "quads-rf"], ["hamstrings-bf", "hamstrings-st"], ["glute-max", "glute-med"], ["abs", "obliques"], ["calves-gastro", "calves-soleus"], ["adductors", "glute-med"]],
  full: [["quads-vm", "quads-vl", "quads-rf"], ["chest-mid", "chest-upper"], ["lats", "traps-mid"], ["hamstrings-bf", "glute-max"], ["delt-front", "delt-side"], ["abs", "obliques"]],
  easy: [["abs"], ["glute-med", "glute-max"], ["obliques"], ["rotator", "traps-lower"], ["hip-flexors", "adductors"], ["serratus"]],
};
const FOCUS_TITLES = { upper: "Upper body", lower: "Lower body", full: "Full body", easy: "Easy recovery day" };
const SLOT_COUNT = { 20: 4, 35: 5, 50: 6 };
// What you can use with each kind of equipment, your own first
const TIERS = { home: ["home"], dumbbell: ["dumbbell", "home"], gym: ["gym", "dumbbell", "home"] };

// Sets, reps and rest for each goal
export const GOALS = {
  strength: { sets: { beginner: 3, intermediate: 4, advanced: 5 }, reps: 5, beginnerReps: 8, rest: 150 },
  muscle: { sets: { beginner: 3, intermediate: 3, advanced: 4 }, reps: 10, rest: 90 },
  fit: { sets: { beginner: 2, intermediate: 3, advanced: 3 }, reps: 12, rest: 60 },
  lose: { sets: { beginner: 2, intermediate: 3, advanced: 3 }, reps: 15, rest: 45 },
};

const LABELS = {
  goal: { strength: "Get stronger", muscle: "Build muscle", fit: "Get fit and healthy", lose: "Lose fat" },
  equipment: { home: "Just my body", dumbbell: "Dumbbells", gym: "A gym" },
  minutes: { 20: "20 min", 35: "35 min", 50: "50 min" },
  level: { beginner: "New to this", intermediate: "Some experience", advanced: "Experienced" },
  days: { 2: "2", 3: "3", 4: "4", 5: "5" },
};
const QUESTIONS = [
  ["goal", "What's your goal?"],
  ["equipment", "What can you use?"],
  ["minutes", "How long do you have?"],
  ["level", "How experienced are you?"],
  ["days", "Days a week you want to train"],
];

let draft = null; // answers being edited in the setup form
let editing = false;
let swaps = {}; // slot → how many times you've swapped it today
let swapsFor = null; // the day (and answers) the swaps belong to

// ---------- Rules (pure) ----------

const isTimed = (ex) => doseDefaults(ex.dose).reps === null;

// How hard each muscle worked in the last 3 days. Each ticked set adds 1 to its main muscles and ½ to the
// ones that help, fading to nothing over 72 hours.
export function muscleLoad(sessions, now = Date.now()) {
  const load = new Map();
  const add = (id, v) => load.set(id, (load.get(id) || 0) + v);
  for (const s of sessions) {
    for (const e of s.exercises) {
      const ex = EXERCISES.find((x) => x.id === e.exerciseId);
      if (!ex) continue;
      for (const set of e.sets) {
        if (!set.doneAt) continue;
        const fade = 1 - (now - set.doneAt) / (RECOVERY_HOURS * HOUR);
        if (fade <= 0 || fade > 1) continue;
        ex.primary.forEach((m) => add(m, fade));
        ex.secondary.forEach((m) => add(m, fade / 2));
      }
    }
  }
  return load;
}

// 0 (worn out) to 1 (fresh) for a group of muscles; the most tired one decides
export function readiness(load, muscleIds) {
  const worst = Math.max(0, ...muscleIds.map((id) => load.get(id) || 0));
  return Math.max(0, Math.min(1, 1 - worst / 6));
}

const pct = (v) => `${Math.round(v * 100)}%`;

// What to train today, and why
export function chooseFocus(profile, load) {
  const up = readiness(load, UPPER);
  const low = readiness(load, LOWER);
  const base = { upper: up, lower: low };
  if (up < TIRED && low < TIRED) {
    return { ...base, focus: "easy", why: "Your whole body worked hard in the last few days, so today is light core and hip work. Rest is when your muscles get stronger." };
  }
  const split = profile.level !== "beginner" && profile.days >= 4;
  if (!split && up >= 0.6 && low >= 0.6) {
    return {
      ...base,
      focus: "full",
      why: profile.level === "beginner"
        ? "Full-body workouts are the quickest way to build the habit and get stronger when you're starting out."
        : `With ${profile.days} days a week, full-body sessions hit every muscle often enough.`,
    };
  }
  if (up < 0.6 && low < 0.6) {
    const focus = low >= up ? "lower" : "upper";
    const part = focus === "lower" ? "legs and glutes" : "upper body";
    const why = Math.abs(up - low) < 0.05
      ? `You trained your whole body recently (about ${pct(low)} recovered), so today is ${part}. Go a little lighter than usual.`
      : `You trained your whole body recently (upper ${pct(up)}, lower ${pct(low)} recovered). Your ${focus === "lower" ? "legs are" : "upper body is"} a bit fresher, so today is ${part}.`;
    return { ...base, focus, why };
  }
  if (low >= up) {
    return { ...base, focus: "lower", why: up < 0.6 ? `Your upper body is still recovering (${pct(up)} ready), so today is legs and glutes.` : "Your legs are the freshest, so today is lower body." };
  }
  return { ...base, focus: "upper", why: low < 0.6 ? `Your legs are still recovering (${pct(low)} ready), so today is chest, back, shoulders and arms.` : "Your upper body is the freshest, so today is upper body." };
}

// A small stable number from a string, so the plan changes from day to day but not on every reload
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) % 1000;
}

// Exercises that fit a slot, best first
export function slotOptions(targets, index, profile, recentIds, seed, taken = new Set()) {
  const tiers = TIERS[profile.equipment];
  const isCore = targets.some((t) => t === "abs" || t === "obliques");
  // A big compound lift works muscles in more than one part of the body (bench: chest + arms; squat: legs + glutes)
  const regionsWorked = (e) => new Set([...e.primary, ...e.secondary].map((m) => muscleById(m)?.region)).size;
  const score = (e) =>
    (e.equipment === profile.equipment ? 3 : 0) + // your own equipment first
    (index < 3 ? Math.min(3, regionsWorked(e) - 1) : 0) + // big compound movements early on
    (targets.includes(e.primary[0]) ? 1 : 0) + // aimed straight at this slot
    (recentIds.has(e.id) ? -2 : 0) + // something different from last time
    (isTimed(e) && !isCore ? -3 : 0) + // holds and carries only in the core slot
    hash(seed + e.id) / 10000; // daily variety among equals
  return EXERCISES
    .filter((e) => tiers.includes(e.equipment) && !taken.has(e.id) && e.primary.some((m) => targets.includes(m)))
    .map((e) => ({ e, s: score(e) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.e);
}

// Sets, reps and a weight to try, from what you did last time
export function prescribe(ex, sets, reps, sessions) {
  if (isTimed(ex)) {
    return { sets, reps: null, kg: null, target: ex.dose.replace(/^\d+\s*×\s*/, `${sets} × `), tip: "A hold or carry: keep good form for the whole time." };
  }
  const prev = previousSets(sessions, ex.id);
  const weighted = ex.equipment !== "home";
  const top = Math.max(0, ...prev.map((x) => x.kg || 0));
  if (weighted && top > 0) {
    const hitAll = prev.every((x) => (x.reps || 0) >= reps);
    const step = ex.equipment === "gym" ? 2.5 : 2;
    const kg = hitAll ? Math.round((top + step) * 100) / 100 : top;
    return {
      sets, reps, kg, target: `${sets} × ${reps} · ${kg} kg`,
      tip: hitAll ? `You got every rep at ${top} kg last time, so go up to ${kg} kg.` : `Stay at ${top} kg until you get all ${sets} × ${reps}.`,
    };
  }
  if (weighted) return { sets, reps, kg: null, target: `${sets} × ${reps}`, tip: `First time: choose a weight you could lift about ${reps + 2} times.` };
  if (prev.length) return { sets, reps, kg: null, target: `${sets} × ${reps}`, tip: `Last time: ${prev.map(formatSet).join(", ")}. Aim for the same or one more.` };
  return { sets, reps, kg: null, target: `${sets} × ${reps}`, tip: "Bodyweight: go slow and controlled." };
}

// Today's plan, or null if the coach hasn't been set up. `swaps` moves a slot to its next-best exercise.
export function buildPlan(state, now = Date.now(), swapCounts = {}) {
  const profile = state.coach;
  if (!profile) return null;
  const load = muscleLoad(state.sessions, now);
  const focus = chooseFocus(profile, load);
  const goal = GOALS[profile.goal];
  const easy = focus.focus === "easy";
  const sets = easy ? 2 : goal.sets[profile.level];
  const reps = easy ? 12 : profile.level === "beginner" && goal.beginnerReps ? goal.beginnerReps : goal.reps;
  const rest = easy ? 45 : goal.rest;

  const recentIds = new Set();
  for (const s of state.sessions) {
    if (now - s.startedAt < 4 * 24 * HOUR) s.exercises.forEach((e) => e.exerciseId && recentIds.add(e.exerciseId));
  }
  const seed = dateKey(new Date(now));
  const taken = new Set();
  const items = [];
  SLOTS[focus.focus].slice(0, SLOT_COUNT[profile.minutes]).forEach((targets, slot) => {
    const options = slotOptions(targets, slot, profile, recentIds, seed, taken);
    if (!options.length) return;
    const ex = options[(swapCounts[slot] || 0) % options.length];
    taken.add(ex.id);
    items.push({
      slot,
      exercise: ex,
      choices: options.length,
      muscles: ex.primary.map((m) => muscleById(m)?.name).filter(Boolean).slice(0, 2).join(" · "),
      ...prescribe(ex, sets, reps, state.sessions),
    });
  });

  // About 45 s of work per set plus the rest after it, and 5 minutes to warm up
  const minutes = Math.round(5 + items.reduce((n, it) => n + it.sets * (0.75 + rest / 60), 0));
  const monday = dateKey(mondayOf(new Date(now)));
  const done = state.sessions.filter((s) => s.date >= monday).length;
  const trainedToday = state.sessions.some((s) => s.date === seed);
  return { ...focus, title: FOCUS_TITLES[focus.focus], items, rest, minutes, trainedToday, week: { done, target: profile.days } };
}

// The plan as a workout in progress: every set filled in with the target reps and weight
export function planExercises(plan) {
  return plan.items.map((it) => ({
    id: makeId(),
    exerciseId: it.exercise.id,
    name: it.exercise.name,
    sets: Array.from({ length: it.sets }, () => ({ kg: it.kg, reps: it.reps, doneAt: null })),
  }));
}

// ---------- Actions ----------

function saveProfile(answers) {
  play("success");
  editing = false;
  swaps = {};
  update((s) => {
    s.coach = { ...answers };
  });
}

function swap(slot) {
  play("tick");
  swaps[slot] = (swaps[slot] || 0) + 1;
  render(getState());
}

function startPlan() {
  const plan = buildPlan(getState(), Date.now(), swaps);
  if (!plan?.items.length) return;
  startPlanned(`Coach: ${plan.title}`, planExercises(plan), plan.rest);
}

// ---------- View ----------

function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

function renderSetup(state) {
  draft ??= { ...(state.coach ?? COACH_DEFAULTS) };
  const form = document.getElementById("coach-setup");
  form.innerHTML = "";
  for (const [key, question] of QUESTIONS) {
    const pills = h("div", { className: "pills coach-pills", role: "radiogroup", ariaLabel: question });
    for (const value of COACH_OPTIONS[key]) {
      const on = draft[key] === value;
      pills.append(h("button", {
        type: "button",
        className: "pill" + (on ? " active" : ""),
        role: "radio",
        ariaChecked: on,
        textContent: LABELS[key][value],
        onclick: () => {
          draft[key] = value;
          play("tick");
          renderSetup(state);
        },
      }));
    }
    form.append(h("div", { className: "coach-q" }, h("span", { className: "tile-label", textContent: question }), pills));
  }
  form.append(h("div", { className: "coach-actions" },
    h("button", { type: "submit", className: "btn", textContent: state.coach ? "Save and update my plan" : "Build my plan" }),
    state.coach ? h("button", { type: "button", className: "btn ghost", textContent: "Cancel", onclick: () => { editing = false; draft = null; render(getState()); } }) : null));
}

function readyBar(label, value) {
  const level = value >= 0.6 ? "fresh" : value >= TIRED ? "ok" : "tired";
  return h("div", { className: `coach-ready-row ${level}` },
    h("span", { textContent: label }),
    h("span", { className: "coach-bar" }, h("i", { style: `width:${Math.round(value * 100)}%` })),
    h("strong", { textContent: pct(value) }));
}

function renderPlan(state) {
  const today = dateKey();
  const key = today + JSON.stringify(state.coach);
  if (swapsFor !== key) {
    swaps = {};
    swapsFor = key;
  }
  const plan = buildPlan(state, Date.now(), swaps);
  const wrap = document.getElementById("coach-plan");
  wrap.innerHTML = "";
  const p = state.coach;

  wrap.append(
    h("div", { className: "coach-top" },
      h("div", { className: "coach-intro" },
        h("p", { className: "coach-kicker", textContent: plan.trainedToday
          ? `You've trained today, nice work. Next workout · about ${plan.minutes} min`
          : `Today · about ${plan.minutes} min · rest ${plan.rest}s` }),
        h("h3", { textContent: plan.trainedToday ? `Next: ${plan.title}` : plan.title }),
        h("p", { className: "coach-why", textContent: plan.trainedToday ? plan.why.replace("today is", "next up is") : plan.why })),
      h("div", { className: "coach-ready" },
        h("span", { className: "tile-label", textContent: "How recovered you are" }),
        readyBar("Upper body", plan.upper),
        readyBar("Lower body", plan.lower),
        h("p", { className: "muted coach-week", textContent: `${plan.week.done} of ${plan.week.target} workouts this week` }))),
    h("ol", { className: "coach-list" }, ...plan.items.map((it, i) =>
      h("li", {},
        h("span", { className: "badge", textContent: i + 1 }),
        h("div", { className: "grow coach-item" },
          h("button", { type: "button", className: "coach-name", textContent: it.exercise.name, title: "How to do it", onclick: () => openTutorial(it.exercise.id) }),
          h("span", { className: "muted", textContent: it.muscles }),
          h("span", { className: "coach-tip", textContent: it.tip })),
        h("span", { className: "coach-target", textContent: it.target }),
        it.choices > 1
          ? h("button", { type: "button", className: "coach-swap", title: "Swap for another exercise", ariaLabel: `Swap ${it.exercise.name}`, textContent: "↻", onclick: () => swap(it.slot) })
          : null))),
    h("div", { className: "coach-actions" },
      h("button", { type: "button", className: "btn", textContent: "▶ Start this workout", onclick: startPlan }),
      h("span", { className: "muted", textContent: `${LABELS.goal[p.goal]} · ${LABELS.equipment[p.equipment]} · ${LABELS.level[p.level]}` })),
  );
}

function render(state) {
  const card = document.getElementById("coach");
  card.hidden = !!state.activeSession;
  if (card.hidden) return;
  const setup = editing || !state.coach;
  document.getElementById("coach-setup").hidden = !setup;
  document.getElementById("coach-plan").hidden = setup;
  document.getElementById("coach-edit").hidden = setup;
  document.getElementById("coach-sub").textContent = setup
    ? "Not sure what to do? Answer five quick questions and I'll plan every workout for you."
    : "Your plan for today, based on what you've trained this week.";
  if (setup) renderSetup(state);
  else renderPlan(state);
}

export function mount() {
  document.getElementById("coach-setup").addEventListener("submit", (e) => {
    e.preventDefault();
    saveProfile(draft);
    draft = null;
  });
  document.getElementById("coach-edit").addEventListener("click", () => {
    editing = true;
    draft = { ...getState().coach };
    render(getState());
  });
  subscribe(render);
}
