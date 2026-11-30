// Muscle guide (Anatomy page): every muscle, grouped by body region, with the exercises that train it.
// Filter by equipment or search. Tapping an exercise opens its tutorial; "Show on model" highlights
// the muscle on the 3D model. Each muscle also shows how many sets you've given it in the last 7 days.

import { subscribe, getState } from "../store.js";
import { MUSCLES, REGIONS } from "../data/muscles.js";
import { EQUIPMENT, exercisesFor, exerciseById } from "../data/exercises.js";
import { dateKey, daysAgo } from "../utils/dates.js";
import { play } from "../utils/sound.js";
import { openTutorial, selectMuscle } from "./explorer.js";
import { addExercise } from "./gym.js";

const SHOW = 4; // exercises per muscle before "Show more"
let equipment = "all";
let query = "";
const expanded = new Set();

// ---------- Rules (pure) ----------

// Ticked sets per muscle over the last `days` days, from gym sessions.
// A set counts fully for the exercise's main muscles and as `secondary` for the ones it also works.
export function setsByMuscle(sessions, from = new Date(), days = 7) {
  const since = dateKey(daysAgo(days - 1, from));
  const out = new Map();
  const add = (id, key) => {
    const row = out.get(id) ?? { primary: 0, secondary: 0 };
    row[key]++;
    out.set(id, row);
  };
  for (const s of sessions) {
    if (s.date < since) continue;
    for (const e of s.exercises) {
      const ex = exerciseById(e.exerciseId);
      if (!ex) continue;
      for (const set of e.sets) {
        if (!set.doneAt) continue;
        ex.primary.forEach((id) => add(id, "primary"));
        ex.secondary.forEach((id) => add(id, "secondary"));
      }
    }
  }
  return out;
}

// Exercises for a muscle: one equipment type, or all of them (main movers first either way)
export function guideExercises(muscleId, eq = "all") {
  const list = eq === "all" ? EQUIPMENT.flatMap((e) => exercisesFor(muscleId, e.id)) : exercisesFor(muscleId, eq);
  return [...list].sort((a, b) => (a.role === b.role ? 0 : a.role === "primary" ? -1 : 1));
}

// Muscles (and their exercises) matching a search. A muscle matches by its name, Latin name or
// region and keeps all its exercises; otherwise it shows only the exercises whose names match.
export function searchGuide(q, eq = "all") {
  const needle = q.trim().toLowerCase();
  return MUSCLES.map((m) => {
    const exercises = guideExercises(m.id, eq);
    if (!needle) return { muscle: m, exercises };
    const hit = [m.name, m.latin, m.region].some((t) => t.toLowerCase().includes(needle));
    return { muscle: m, exercises: hit ? exercises : exercises.filter((e) => e.name.toLowerCase().includes(needle)), hit };
  }).filter((r) => !needle || r.hit || r.exercises.length);
}

// ---------- View ----------

function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const slug = (region) => `guide-${region.toLowerCase().replace(/[^a-z]+/g, "-")}`;

function showOnModel(id) {
  selectMuscle(id, { turn: true });
  document.querySelector(".explorer").scrollIntoView({ behavior: "smooth", block: "start" });
}

function weekNote(row) {
  if (!row) return null;
  if (row.primary) return h("span", { className: "chip hot", title: `${row.secondary} more as a helper muscle`, textContent: `${row.primary} set${row.primary === 1 ? "" : "s"} this week` });
  return h("span", { className: "chip", textContent: `Helped in ${row.secondary} set${row.secondary === 1 ? "" : "s"}` });
}

function muscleCard(m, exercises, weekly) {
  const open = expanded.has(m.id) || query.trim();
  const shown = open ? exercises : exercises.slice(0, SHOW);
  const eqLabel = (id) => EQUIPMENT.find((e) => e.id === id).label;

  const list = h("ul", { className: "guide-ex" }, ...shown.map((ex) =>
    h("li", {},
      h("button", { type: "button", className: "guide-ex-open", onclick: () => openTutorial(ex.id), title: "How to do it" },
        h("span", { className: "grow two-line" },
          h("strong", { textContent: ex.name }),
          h("span", { className: "muted", textContent: [equipment === "all" ? eqLabel(ex.equipment) : null, ex.dose].filter(Boolean).join(" · ") })),
        h("span", { className: "role" + (ex.role === "primary" ? " main" : ""), textContent: ex.role === "primary" ? "Main" : "Also" })),
      h("button", { type: "button", className: "guide-add", title: `Add ${ex.name} to your workout`, ariaLabel: `Add ${ex.name} to your workout`, textContent: "+", onclick: () => addExercise(ex.id) }))));

  return h("article", { className: "muscle-card", id: `muscle-${m.id}` },
    h("header", {},
      h("div", { className: "grow" },
        h("h4", { textContent: m.name }),
        h("p", { className: "latin", textContent: m.latin })),
      weekNote(weekly.get(m.id))),
    h("p", { className: "about", textContent: m.about }),
    exercises.length ? list : h("p", { className: "muted", textContent: "No exercises for this equipment. Try another filter." }),
    h("footer", {},
      h("button", { type: "button", className: "link-btn", textContent: "Show on model", onclick: () => showOnModel(m.id) }),
      exercises.length > SHOW && !query.trim()
        ? h("button", {
            type: "button", className: "link-btn quiet",
            textContent: open ? "Show fewer" : `Show all ${exercises.length}`,
            onclick: () => {
              open ? expanded.delete(m.id) : expanded.add(m.id);
              render(getState());
            },
          })
        : null));
}

function render(state) {
  const tabs = document.getElementById("guide-equipment");
  tabs.innerHTML = "";
  for (const eq of [{ id: "all", label: "All" }, ...EQUIPMENT]) {
    tabs.append(h("button", {
      type: "button", className: "pill" + (eq.id === equipment ? " active" : ""), ariaPressed: eq.id === equipment,
      textContent: eq.label,
      onclick: () => {
        equipment = eq.id;
        play("tick");
        render(getState());
      },
    }));
  }

  const weekly = setsByMuscle(state.sessions);
  const results = searchGuide(query, equipment);
  const body = document.getElementById("guide-body");
  const regions = document.getElementById("guide-regions");
  body.innerHTML = "";
  regions.innerHTML = "";

  if (!results.length) {
    body.append(h("p", { className: "muted guide-empty", textContent: `Nothing matches “${query.trim()}”. Try a muscle like “glutes” or an exercise like “row”.` }));
    return;
  }

  for (const region of REGIONS) {
    const rows = results.filter((r) => r.muscle.region === region);
    if (!rows.length) continue;
    const trained = rows.filter((r) => weekly.get(r.muscle.id)?.primary).length;
    regions.append(h("a", { className: "preset", href: `#${slug(region)}`, textContent: `${region} · ${rows.length}`,
      onclick: (e) => {
        e.preventDefault(); // keep the page's #anatomy hash
        document.getElementById(slug(region)).scrollIntoView({ behavior: "smooth", block: "start" });
      } }));
    body.append(h("section", { className: "guide-region", id: slug(region) },
      h("h3", {}, region, h("span", { className: "muted", textContent: trained ? ` · ${trained} of ${rows.length} trained this week` : "" })),
      h("div", { className: "muscle-grid" }, ...rows.map((r) => muscleCard(r.muscle, r.exercises, weekly)))));
  }
}

export function mount() {
  document.getElementById("guide-search").addEventListener("input", (e) => {
    query = e.target.value;
    render(getState());
  });
  subscribe(render);
}
