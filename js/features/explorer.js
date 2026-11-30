// Anatomy page: pick a muscle on the 3D model (or from the list), see exercises
// for your equipment, and open a step-by-step tutorial.

import { MUSCLES, REGIONS, muscleById } from "../data/muscles.js";
import { EQUIPMENT, exercisesFor, exerciseById } from "../data/exercises.js";
import { play } from "../utils/sound.js";
import { startWith } from "./timer.js";
import { addExercise } from "./gym.js";

const POPULAR = ["glute-max", "lats", "delt-rear", "abs", "quads-vm", "triceps"];

let model = null;
let loading = null;
let selected = null;
let equipment = "home";

// Tiny DOM helper: h("p", { className: "muted" }, "text", childNode)
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

// ---------- Model ----------

// The 3D model (and three.js) only loads the first time the Anatomy page opens
export function show() {
  if (loading) return;
  const host = document.getElementById("model");
  loading = import("./muscle-model.js")
    .then(({ createMuscleModel }) => createMuscleModel(host, {
      onSelect: (id) => selectMuscle(id),
      onHover: showLabel,
    }))
    .then((m) => {
      model = m;
      if (selected) model.highlight([selected]);
      document.getElementById("model-status").hidden = true;
    })
    .catch((err) => {
      console.error(err);
      document.getElementById("model-status").textContent =
        "The 3D view isn't available on this device. Pick a muscle from the list instead.";
    });
}

function showLabel(id, x, y) {
  const label = document.getElementById("model-label");
  if (!id) {
    label.hidden = true;
    return;
  }
  const rect = document.getElementById("model").getBoundingClientRect();
  label.textContent = muscleById(id).name;
  label.style.left = `${x - rect.left}px`;
  label.style.top = `${y - rect.top}px`;
  label.hidden = false;
}

// ---------- Actions ----------

export function selectMuscle(id, { turn = false } = {}) {
  selected = id;
  play("tick");
  document.getElementById("muscle-select").value = id;
  model?.highlight([id], [], { turnTo: turn ? muscleById(id).view : null });
  renderPanel();
}

// ---------- View ----------

function renderPanel() {
  const panel = document.getElementById("muscle-detail");
  panel.innerHTML = "";

  if (!selected) {
    panel.append(
      h("p", { className: "muted" }, "Tap any muscle on the model, or pick one from the list above."),
      h("p", { className: "tile-label" }, "Popular picks"),
      h("div", { className: "chips" }, ...POPULAR.map((id) =>
        h("button", { type: "button", className: "preset", textContent: muscleById(id).name, onclick: () => selectMuscle(id, { turn: true }) }))),
    );
    return;
  }

  const m = muscleById(selected);
  const tabs = h("div", { className: "pills", role: "tablist" });
  for (const eq of EQUIPMENT) {
    const count = exercisesFor(m.id, eq.id).length;
    tabs.append(h("button", {
      type: "button",
      className: "pill" + (eq.id === equipment ? " active" : ""),
      role: "tab",
      ariaSelected: eq.id === equipment,
      textContent: `${eq.label} · ${count}`,
      onclick: () => {
        equipment = eq.id;
        play("tick");
        renderPanel();
      },
    }));
  }

  const list = h("ul", { className: "exercise-list" });
  for (const ex of exercisesFor(m.id, equipment)) {
    list.append(h("li", {},
      h("button", { type: "button", className: "exercise", onclick: () => openTutorial(ex.id) },
        h("span", { className: "grow two-line" },
          h("strong", { textContent: ex.name }),
          h("span", { className: "muted", textContent: `${ex.dose} · ${ex.steps.length} steps` })),
        h("span", { className: "chip" + (ex.role === "primary" ? " hot" : ""), textContent: ex.role === "primary" ? "Main mover" : "Also works" }),
        h("span", { className: "chevron", ariaHidden: "true", textContent: "›" }))));
  }

  panel.append(
    h("div", { className: "muscle-head" },
      h("span", { className: "chip", textContent: m.region }),
      h("h3", { textContent: m.name }),
      h("p", { className: "latin", textContent: m.latin })),
    h("p", { className: "about", textContent: m.about }),
    tabs,
    h("p", { className: "muted", textContent: EQUIPMENT.find((e) => e.id === equipment).hint }),
    list,
  );
}

export function openTutorial(id) {
  const ex = exerciseById(id);
  const dialog = document.getElementById("tutorial");
  const body = document.getElementById("tutorial-body");
  body.innerHTML = "";
  play("pop");

  model?.highlight(ex.primary, ex.secondary);

  const target = (muscleId, main) =>
    h("button", {
      type: "button",
      className: "chip" + (main ? " hot" : ""),
      textContent: muscleById(muscleId).name,
      onclick: () => {
        dialog.close();
        selectMuscle(muscleId, { turn: true });
      },
    });

  body.append(
    h("div", { className: "tutorial-head" },
      h("span", { className: "chip", textContent: EQUIPMENT.find((e) => e.id === ex.equipment).label }),
      h("h3", { id: "tutorial-title", textContent: ex.name }),
      h("p", { className: "muted", textContent: `Start with ${ex.dose}` })),
    h("p", { className: "tile-label", textContent: "Targets (highlighted on the model)" }),
    h("div", { className: "chips" }, ...ex.primary.map((mid) => target(mid, true)), ...ex.secondary.map((mid) => target(mid, false))),
    h("h4", { textContent: "How to do it" }),
    h("ol", { className: "steps" }, ...ex.steps.map((s) => h("li", { textContent: s }))),
    h("h4", { textContent: "Coach tips" }),
    h("ul", { className: "tips" }, ...ex.tips.map((t) => h("li", { textContent: t }))),
    h("p", { className: "avoid" }, h("strong", { textContent: "Avoid: " }), ex.avoid),
    h("div", { className: "tutorial-actions" },
      h("button", {
        type: "button",
        className: "btn",
        textContent: "＋ Add to workout",
        onclick: () => {
          dialog.close();
          addExercise(ex.id);
        },
      }),
      h("button", {
        type: "button",
        className: "btn ghost",
        textContent: "▶ Start timer",
        onclick: () => {
          dialog.close();
          startWith(ex.name);
        },
      }),
      h("a", {
        className: "btn ghost",
        href: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${ex.name} exercise form`)}`,
        target: "_blank",
        rel: "noopener",
        textContent: "Watch a demo ↗",
      })),
  );

  dialog.showModal();
}

export function mount() {
  const select = document.getElementById("muscle-select");
  select.append(new Option("Choose a muscle…", "", true, true));
  select.options[0].disabled = true;
  for (const region of REGIONS) {
    const group = h("optgroup", { label: region });
    for (const m of MUSCLES.filter((x) => x.region === region)) group.append(new Option(m.name, m.id));
    select.append(group);
  }
  select.addEventListener("change", () => selectMuscle(select.value, { turn: true }));

  for (const btn of document.querySelectorAll("#model-views .pill")) {
    btn.addEventListener("click", () => model?.setView(btn.dataset.view));
  }
  document.getElementById("zoom-in").addEventListener("click", () => model?.zoom(-0.4));
  document.getElementById("zoom-out").addEventListener("click", () => model?.zoom(0.4));

  // Back to the selected muscle's highlight when the tutorial closes
  document.getElementById("tutorial").addEventListener("close", () => model?.highlight(selected ? [selected] : []));

  renderPanel();
}
