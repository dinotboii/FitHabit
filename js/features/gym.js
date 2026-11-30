// Workout page: a live gym session. A workout clock, sets of kg × reps with last time's numbers,
// and a rest timer that starts when you tick off a set. Finishing saves it to the time log
// (timelog.js) and logs it as a Strength workout for the Dashboard.
// Every time is a Date.now() timestamp, so the clocks stay right in a background tab and after a reload.

import { update, save, subscribe, getState } from "../store.js";
import { EXERCISES, EQUIPMENT, exerciseById } from "../data/exercises.js";
import { muscleById } from "../data/muscles.js";
import { dateKey } from "../utils/dates.js";
import { makeId } from "../utils/id.js";
import { restoreAt } from "../utils/list.js";
import { play } from "../utils/sound.js";
import { toast } from "./feedback.js";
import { formatTime } from "./timer.js";
import { openShare } from "./share.js";

export const REST_PRESETS = [60, 90, 120, 180];

let tickId = null;
let lastSig = null;
let restAlerted = null; // the restUntil we've already beeped for
let lastRestSecond = null;
let pickerEquipment = "all";

// ---------- Rules (pure) ----------

// Workout time so far, leaving out pauses
export function elapsedMs(a, now = Date.now()) {
  if (!a) return 0;
  return Math.max(0, (a.pausedAt ?? now) - a.startedAt - (a.pausedMs || 0));
}

// Rest time left (frozen while the workout is paused)
export function restRemaining(a, now = Date.now()) {
  if (!a) return 0;
  if (a.pausedAt) return a.restLeft || 0;
  return a.restUntil ? Math.max(0, a.restUntil - now) : 0;
}

export function pauseAt(a, now) {
  if (a.pausedAt) return;
  a.restLeft = restRemaining(a, now);
  a.restUntil = null;
  a.pausedAt = now;
}

export function resumeAt(a, now) {
  if (!a.pausedAt) return;
  a.pausedMs += now - a.pausedAt;
  a.pausedAt = null;
  if (a.restLeft) a.restUntil = now + a.restLeft;
  a.restLeft = 0;
}

export function startRest(a, seconds, now) {
  a.restLength = seconds * 1000;
  a.restUntil = now + a.restLength;
  a.restLeft = 0;
}

// Add (or take away) rest time; rest that runs out is cleared
export function adjustRestBy(a, ms, now) {
  if (a.pausedAt) {
    a.restLeft = Math.max(0, a.restLeft + ms);
    return;
  }
  if (!a.restUntil || a.restUntil <= now) return;
  a.restUntil += ms;
  a.restLength = Math.max(1000, a.restLength + ms);
  if (a.restUntil <= now) a.restUntil = null;
}

// "3 × 8–12" → 3 sets of 8. Timed or distance doses ("3 × 30 s", "3 × 30–40 m") get no rep count.
export function doseDefaults(dose = "") {
  const m = /^(\d+)\s*×\s*(\d+)(?:–\d+)?(\s*[sm]\b)?/.exec(dose);
  if (!m) return { sets: 3, reps: null };
  return { sets: Math.min(10, Number(m[1])), reps: m[3] ? null : Number(m[2]) };
}

// The ticked sets from the most recent finished session that had this exercise
export function previousSets(sessions, exerciseId, name) {
  let best = null;
  for (const s of sessions) {
    if (best && s.startedAt <= best.startedAt) continue;
    const ex = s.exercises.find((e) => (exerciseId ? e.exerciseId === exerciseId : e.name === name) && e.sets.some((x) => x.doneAt));
    if (ex) best = { startedAt: s.startedAt, sets: ex.sets.filter((x) => x.doneAt) };
  }
  return best ? best.sets : [];
}

// What an empty box suggests: last time's numbers for that set, else the set above it in this
// workout, else last time's final set, else the exercise's starting reps
export function setHint(prev, i, dose, sets = []) {
  const above = sets.slice(0, i).reverse().find((x) => x.kg != null || x.reps != null);
  const p = prev[i] ?? above ?? prev.at(-1);
  return { kg: p?.kg ?? null, reps: p?.reps ?? doseDefaults(dose).reps };
}

export function sessionStats(s) {
  let sets = 0;
  let volume = 0;
  let exercises = 0;
  for (const e of s.exercises) {
    const done = e.sets.filter((x) => x.doneAt);
    if (done.length) exercises++;
    sets += done.length;
    for (const x of done) volume += (x.kg || 0) * (x.reps || 0);
  }
  return { sets, volume: Math.round(volume), exercises };
}

// Time spent on each exercise. Each ticked set gets the time since the set before it (or the start),
// so a set's time includes the rest before it. If a pause makes the parts add up to more than the
// workout's time, they're scaled down to fit. Ordered by when you started each exercise.
export function exerciseTimes(s, totalMs) {
  const done = [];
  s.exercises.forEach((e, i) => e.sets.forEach((x) => x.doneAt && done.push({ i, at: x.doneAt })));
  done.sort((a, b) => a.at - b.at);

  const times = new Map();
  let prev = s.startedAt;
  for (const d of done) {
    times.set(d.i, (times.get(d.i) || 0) + Math.max(0, d.at - prev));
    prev = d.at;
  }
  const sum = [...times.values()].reduce((a, b) => a + b, 0);
  const scale = totalMs != null && sum > totalMs ? totalMs / sum : 1;
  return [...times].map(([i, ms]) => ({
    name: s.exercises[i].name,
    ms: ms * scale,
    sets: s.exercises[i].sets.filter((x) => x.doneAt),
  }));
}

export function formatDuration(ms) {
  if (ms < 60000) return `${Math.round(ms / 1000)}s`;
  const total = Math.round(ms / 60000);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m} min`;
}

export function formatSet(x) {
  if (!x) return "–";
  if (x.kg) return `${x.kg} × ${x.reps ?? "?"}`;
  return x.reps != null ? `${x.reps} reps` : "–";
}

export function defaultName(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return "Late-night workout";
  if (h < 12) return "Morning workout";
  if (h < 17) return "Afternoon workout";
  return "Evening workout";
}

const blankSet = () => ({ kg: null, reps: null, doneAt: null });

export function newSession(now, name, exercises = []) {
  return { id: makeId(), name, startedAt: now, pausedAt: null, pausedMs: 0, restUntil: null, restLength: 0, restLeft: 0, exercises };
}

// Turns the session in progress into a time-log entry (ticked sets only) plus the matching Dashboard workout
export function finishSession(a, now = Date.now()) {
  const durationMs = elapsedMs(a, now);
  const session = {
    id: a.id,
    name: a.name.trim() || defaultName(new Date(a.startedAt)),
    date: dateKey(new Date(a.startedAt)),
    startedAt: a.startedAt,
    endedAt: now,
    durationMs,
    exercises: a.exercises
      .map((e) => ({ ...e, sets: e.sets.filter((x) => x.doneAt) }))
      .filter((e) => e.sets.length),
  };
  const workout = {
    id: makeId(),
    type: "Strength",
    minutes: Math.max(1, Math.round(durationMs / 60000)),
    date: session.date,
    note: session.name,
    sessionId: session.id,
  };
  return { session, workout };
}

// The same exercises and number of sets as an old session, with empty boxes (last time shows as hints)
export function repeatExercises(session) {
  return session.exercises.map((e) => ({
    id: makeId(),
    ...(e.exerciseId ? { exerciseId: e.exerciseId } : {}),
    name: e.name,
    sets: e.sets.map(blankSet),
  }));
}

// Your latest sessions with different names, to repeat with one tap
export function recentTemplates(sessions, count = 3) {
  const seen = new Set();
  const out = [];
  for (const s of [...sessions].sort((a, b) => b.startedAt - a.startedAt)) {
    if (!s.exercises.length || seen.has(s.name)) continue;
    seen.add(s.name);
    out.push(s);
    if (out.length === count) break;
  }
  return out;
}

export function parseKg(v) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 2000 ? Math.round(n * 100) / 100 : null;
}

export function parseReps(v) {
  if (v === "" || v == null) return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 999 ? n : null;
}

export function clockTime(ms) {
  return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

// ---------- Actions ----------

function withActive(fn) {
  update((s) => {
    if (s.activeSession) fn(s.activeSession, s);
  });
}

function begin(name, exercises = []) {
  play("go");
  update((s) => {
    s.activeSession = newSession(Date.now(), name || defaultName(), exercises);
  });
  location.hash = "#workout";
}

export function startEmpty() {
  if (getState().activeSession) return void (location.hash = "#workout");
  begin();
}

export function startFrom(sessionId) {
  const old = getState().sessions.find((s) => s.id === sessionId);
  if (!old) return;
  if (getState().activeSession) {
    toast("Finish or discard the workout you're doing first");
    location.hash = "#workout";
    return;
  }
  begin(old.name, repeatExercises(old));
}

// Starts a workout that's already filled in (used by the Coach), with its own rest length
export function startPlanned(name, exercises, restSeconds) {
  if (getState().activeSession) {
    toast("Finish or discard the workout you're doing first");
    location.hash = "#workout";
    return;
  }
  if (restSeconds) {
    update((s) => {
      s.settings.restSeconds = restSeconds;
    });
  }
  begin(name, exercises);
}

// Adds an exercise to the workout, starting one if needed (also used by the Anatomy page tutorials)
export function addExercise(exerciseId) {
  const ex = exerciseById(exerciseId);
  if (!ex) return;
  const fresh = !getState().activeSession;
  if (fresh) begin();
  else play("pop");
  withActive((a) => {
    a.exercises.push({ id: makeId(), exerciseId: ex.id, name: ex.name, sets: Array.from({ length: doseDefaults(ex.dose).sets }, blankSet) });
  });
  location.hash = "#workout";
  if (!fresh) toast(`Added ${ex.name}`);
}

function removeExercise(id) {
  const a = getState().activeSession;
  const index = a.exercises.findIndex((e) => e.id === id);
  if (index < 0) return;
  const ex = a.exercises[index];
  withActive((x) => {
    x.exercises = x.exercises.filter((e) => e.id !== id);
  });
  toast(`Removed ${ex.name}`, {
    action: { label: "Undo", run: () => withActive((x) => { x.exercises = restoreAt(x.exercises, ex, index); }) },
  });
}

function addSet(id) {
  play("tick");
  withActive((a) => {
    const e = a.exercises.find((x) => x.id === id);
    if (e && e.sets.length < 50) e.sets.push(blankSet());
  });
}

function removeSet(id) {
  withActive((a) => {
    const e = a.exercises.find((x) => x.id === id);
    if (e?.sets.length) e.sets.pop();
  });
}

function toggleSet(id, i) {
  const now = Date.now();
  let ticked = false;
  withActive((a, s) => {
    const e = a.exercises.find((x) => x.id === id);
    const set = e?.sets[i];
    if (!set) return;
    if (set.doneAt) {
      set.doneAt = null;
      return;
    }
    // Empty boxes take the numbers shown as hints
    const hint = setHint(previousSets(s.sessions, e.exerciseId, e.name), i, exerciseById(e.exerciseId)?.dose, e.sets);
    set.kg ??= hint.kg;
    set.reps ??= hint.reps;
    resumeAt(a, now); // ticking a set means you're back at it
    set.doneAt = now;
    startRest(a, s.settings.restSeconds, now);
    ticked = true;
  });
  play(ticked ? "pop" : "tick");
}

function setValue(id, i, field, raw) {
  save((s) => {
    const set = s.activeSession?.exercises.find((x) => x.id === id)?.sets[i];
    if (set) set[field] = field === "kg" ? parseKg(raw) : parseReps(raw);
  });
}

function togglePause() {
  const now = Date.now();
  withActive((a) => (a.pausedAt ? resumeAt(a, now) : pauseAt(a, now)));
  play("tick");
}

function setRestSeconds(seconds) {
  play("tick");
  update((s) => {
    s.settings.restSeconds = seconds;
  });
}

function finish() {
  const a = getState().activeSession;
  if (!a) return;
  const { session, workout } = finishSession(a);
  play("success");
  update((s) => {
    s.sessions.push(session);
    s.workouts.push(workout);
    s.activeSession = null;
  });
  const { sets, volume } = sessionStats(session);
  toast(`Logged ${session.name} · ${formatDuration(session.durationMs)}${sets ? ` · ${sets} sets` : ""}${volume ? ` · ${volume.toLocaleString()} kg` : ""}`, {
    action: { label: "Share", run: () => openShare(session.id) },
  });
}

function discard() {
  const a = getState().activeSession;
  if (!a) return;
  update((s) => {
    s.activeSession = null;
  });
  toast("Workout discarded", {
    action: { label: "Undo", run: () => update((s) => { s.activeSession ??= a; }) },
  });
}

// ---------- View ----------

function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const equipmentLabel = (id) => EQUIPMENT.find((e) => e.id === id)?.label ?? "";

function exerciseMeta(ex) {
  if (!ex) return "Custom";
  return [equipmentLabel(ex.equipment), ...ex.primary.slice(0, 2).map((m) => muscleById(m)?.name)].filter(Boolean).join(" · ");
}

function renderIdle(state) {
  const wrap = document.getElementById("session-repeat");
  wrap.innerHTML = "";
  const templates = recentTemplates(state.sessions);
  document.getElementById("session-repeat-label").hidden = !templates.length;
  for (const t of templates) {
    wrap.append(h("button", {
      type: "button",
      className: "preset",
      textContent: `↻ ${t.name} · ${t.exercises.length} exercise${t.exercises.length === 1 ? "" : "s"}`,
      onclick: () => startFrom(t.id),
    }));
  }
}

function renderLift(state, e, number) {
  const ex = exerciseById(e.exerciseId);
  const prev = previousSets(state.sessions, e.exerciseId, e.name);

  const rows = e.sets.map((set, i) => {
    const hint = setHint(prev, i, ex?.dose, e.sets);
    const kg = h("input", {
      type: "number", inputMode: "decimal", min: 0, max: 2000, step: "any",
      value: set.kg ?? "", placeholder: hint.kg ?? "–",
      ariaLabel: `${e.name} set ${i + 1} weight in kg`,
      oninput: (ev) => setValue(e.id, i, "kg", ev.target.value),
    });
    const reps = h("input", {
      type: "number", inputMode: "numeric", min: 0, max: 999, step: 1,
      value: set.reps ?? "", placeholder: hint.reps ?? "–",
      ariaLabel: `${e.name} set ${i + 1} reps`,
      oninput: (ev) => setValue(e.id, i, "reps", ev.target.value),
    });
    const check = h("input", {
      type: "checkbox", className: "check", checked: !!set.doneAt,
      ariaLabel: `Set ${i + 1} done`,
      onchange: () => toggleSet(e.id, i),
    });
    return h("div", { className: "set-row" + (set.doneAt ? " done" : "") },
      h("span", { className: "set-no", textContent: i + 1 }),
      h("span", { className: "set-prev", textContent: formatSet(prev[i]) }),
      kg, reps, check);
  });

  const doneCount = e.sets.filter((x) => x.doneAt).length;
  return h("article", { className: "lift" },
    h("header", { className: "lift-head" },
      h("span", { className: "badge", textContent: number }),
      h("div", { className: "grow two-line" },
        h("strong", { textContent: e.name }),
        h("span", { className: "muted", textContent: `${exerciseMeta(ex)} · ${doneCount}/${e.sets.length} sets` })),
      h("button", { type: "button", className: "delete", title: "Remove exercise", ariaLabel: `Remove ${e.name}`, textContent: "×", onclick: () => removeExercise(e.id) })),
    h("div", { className: "set-row head", ariaHidden: "true" },
      h("span", { textContent: "Set" }), h("span", { textContent: "Previous" }),
      h("span", { textContent: "kg" }), h("span", { textContent: "Reps" }), h("span", { textContent: "✓" })),
    ...rows,
    h("div", { className: "lift-actions" },
      h("button", { type: "button", className: "link-btn", textContent: "+ Add set", onclick: () => addSet(e.id) }),
      e.sets.length ? h("button", { type: "button", className: "link-btn quiet", textContent: "Remove last set", onclick: () => removeSet(e.id) }) : null));
}

function renderActive(state, a) {
  const name = document.getElementById("session-name");
  if (document.activeElement !== name) name.value = a.name;

  const list = document.getElementById("session-exercises");
  list.innerHTML = "";
  if (!a.exercises.length) {
    list.append(h("p", { className: "session-empty" },
      "Add your first exercise from the library, or open a muscle on the ",
      h("a", { href: "#anatomy", textContent: "Anatomy page" }),
      " and tap “Add to workout”."));
  }
  a.exercises.forEach((e, i) => list.append(renderLift(state, e, i + 1)));

  const presets = document.getElementById("rest-presets");
  presets.innerHTML = "";
  for (const sec of REST_PRESETS) {
    const on = state.settings.restSeconds === sec;
    presets.append(h("button", {
      type: "button", className: "pill" + (on ? " active" : ""), ariaPressed: on,
      textContent: sec < 120 ? `${sec}s` : `${sec / 60} min`,
      onclick: () => setRestSeconds(sec),
    }));
  }
}

function render(state) {
  const a = state.activeSession;
  document.getElementById("session-idle").hidden = !!a;
  document.getElementById("session-active").hidden = !a;

  if (!a) {
    lastSig = null;
    renderIdle(state);
    stopTicking();
    tick();
    return;
  }
  // Rebuild the set rows only when something in them changed, so typing isn't interrupted
  const sig = JSON.stringify([a.id, a.exercises, state.sessions.length, state.settings.restSeconds]);
  if (sig !== lastSig) {
    lastSig = sig;
    renderActive(state, a);
  }
  if (!tickId) tickId = setInterval(tick, 250);
  tick();
}

function stopTicking() {
  clearInterval(tickId);
  tickId = null;
}

// Clocks, rest bar and stats: cheap text updates, 4 times a second
function tick() {
  const state = getState();
  const a = state.activeSession;
  const pill = document.getElementById("session-pill");
  if (!a) {
    pill.hidden = true;
    return;
  }
  const now = Date.now();
  const time = formatTime(Math.floor(elapsedMs(a, now) / 1000) * 1000);

  document.getElementById("session-time").textContent = time;
  document.getElementById("session-status").textContent = a.pausedAt ? "Paused" : `Started ${clockTime(a.startedAt)}`;
  document.getElementById("session-clock").classList.toggle("paused", !!a.pausedAt);
  const pause = document.getElementById("session-pause");
  pause.textContent = a.pausedAt ? "Resume" : "Pause";

  const total = a.exercises.reduce((n, e) => n + e.sets.length, 0);
  const { sets, volume } = sessionStats(a);
  document.getElementById("session-sets").textContent = `${sets}/${total}`;
  document.getElementById("session-volume").textContent = `${volume.toLocaleString()} kg`;
  document.getElementById("session-exercise-count").textContent = a.exercises.length;

  // Rest timer
  const left = restRemaining(a, now);
  const resting = left > 0;
  const rest = document.getElementById("rest");
  rest.classList.toggle("running", resting);
  document.getElementById("rest-running").hidden = !resting;
  document.getElementById("rest-idle").hidden = resting;
  if (resting) {
    document.getElementById("rest-time").textContent = formatTime(left);
    document.getElementById("rest-bar").style.width = `${Math.min(100, (1 - left / (a.restLength || left)) * 100)}%`;
    document.getElementById("rest-label").textContent = a.pausedAt ? "Rest (paused)" : "Rest";
    const sec = Math.ceil(left / 1000);
    if (!a.pausedAt && sec <= 3 && sec !== lastRestSecond) play("tick");
    lastRestSecond = sec;
  } else if (a.restUntil && a.restUntil <= now && restAlerted !== a.restUntil) {
    restAlerted = a.restUntil;
    lastRestSecond = null;
    play("go");
    navigator.vibrate?.([120, 80, 120]);
    toast("Rest's over. Next set!");
  }

  pill.hidden = false;
  pill.classList.toggle("paused", !!a.pausedAt);
  document.getElementById("session-pill-time").textContent = time;
}

// ---------- Exercise picker ----------

function renderPicker() {
  const state = getState();
  const q = document.getElementById("picker-search").value.trim().toLowerCase();

  const used = new Map();
  for (const s of state.sessions) for (const e of s.exercises) if (e.exerciseId) used.set(e.exerciseId, (used.get(e.exerciseId) || 0) + 1);

  const tabs = document.getElementById("picker-equipment");
  tabs.innerHTML = "";
  for (const eq of [{ id: "all", label: "All" }, ...EQUIPMENT]) {
    tabs.append(h("button", {
      type: "button", className: "pill" + (eq.id === pickerEquipment ? " active" : ""), ariaPressed: eq.id === pickerEquipment,
      textContent: eq.label,
      onclick: () => { pickerEquipment = eq.id; renderPicker(); },
    }));
  }

  const matches = EXERCISES
    .filter((ex) => pickerEquipment === "all" || ex.equipment === pickerEquipment)
    .filter((ex) => !q || ex.name.toLowerCase().includes(q) ||
      [...ex.primary, ...ex.secondary].some((m) => muscleById(m)?.name.toLowerCase().includes(q)))
    .sort((x, y) => (used.get(y.id) || 0) - (used.get(x.id) || 0) || x.name.localeCompare(y.name));

  const list = document.getElementById("picker-list");
  list.innerHTML = "";
  if (!matches.length) list.append(h("li", { className: "muted picker-empty", textContent: "No exercises match that search." }));
  for (const ex of matches) {
    const n = used.get(ex.id);
    list.append(h("li", {},
      h("button", {
        type: "button", className: "exercise",
        onclick: () => {
          document.getElementById("picker").close();
          addExercise(ex.id);
        },
      },
        h("span", { className: "grow two-line" },
          h("strong", { textContent: ex.name }),
          h("span", { className: "muted", textContent: `${exerciseMeta(ex)} · ${ex.dose}` })),
        n ? h("span", { className: "chip hot", textContent: `Done ${n}×` }) : null,
        h("span", { className: "chevron", ariaHidden: "true", textContent: "+" }))));
  }
}

function openPicker() {
  const search = document.getElementById("picker-search");
  search.value = "";
  renderPicker();
  document.getElementById("picker").showModal();
  search.focus();
}

export function mount() {
  document.getElementById("session-start").addEventListener("click", startEmpty);
  document.getElementById("session-start-add").addEventListener("click", () => {
    startEmpty();
    openPicker();
  });
  document.getElementById("session-add").addEventListener("click", openPicker);
  document.getElementById("session-pause").addEventListener("click", togglePause);
  document.getElementById("session-finish").addEventListener("click", finish);
  document.getElementById("session-discard").addEventListener("click", discard);
  document.getElementById("session-name").addEventListener("input", (e) => {
    save((s) => {
      if (s.activeSession) s.activeSession.name = e.target.value.slice(0, 40);
    });
  });
  document.getElementById("rest-minus").addEventListener("click", () => withActive((a) => adjustRestBy(a, -15000, Date.now())));
  document.getElementById("rest-plus").addEventListener("click", () => withActive((a) => adjustRestBy(a, 15000, Date.now())));
  document.getElementById("rest-skip").addEventListener("click", () => withActive((a) => {
    a.restUntil = null;
    a.restLeft = 0;
  }));
  document.getElementById("picker-search").addEventListener("input", renderPicker);

  // A rest that ran out before this page loaded shouldn't beep again
  const a = getState().activeSession;
  if (a?.restUntil && a.restUntil <= Date.now()) restAlerted = a.restUntil;

  subscribe(render);
}
