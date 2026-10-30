import { update, subscribe } from "../store.js";
import { dateKey } from "../utils/dates.js";
import { play } from "../utils/sound.js";

// ---------- Rules (pure) ----------

export function glassesOn(water, key) {
  return water[key] || 0;
}

// ---------- Actions ----------

let justFilled = -1; // glass index to animate on next render

function setGlasses(count, previous) {
  justFilled = count > previous ? count - 1 : -1;
  play(count > previous ? "water" : "tick");
  update((s) => {
    s.water[dateKey()] = count;
  });
}

// ---------- View ----------

function render(state) {
  const wrap = document.getElementById("water-glasses");
  const goal = state.settings.waterGoal;
  const count = glassesOn(state.water, dateKey());
  wrap.innerHTML = "";

  for (let i = 0; i < goal; i++) {
    const glass = document.createElement("button");
    glass.className = "glass" + (i < count ? " full" : "") + (i === justFilled ? " filling" : "");
    glass.title = `${i + 1} glass${i ? "es" : ""}`;
    // Clicking the last full glass empties it; otherwise fill up to this one
    glass.addEventListener("click", () => setGlasses(i + 1 === count ? i : i + 1, count));
    wrap.append(glass);
  }
  justFilled = -1;

  // The bottle drains as you drink toward your goal
  const left = Math.max(0, 1 - count / goal);
  document.getElementById("bottle-fill").style.height = `${left * 100}%`;
  document.getElementById("bottle-label").textContent = count >= goal ? "Empty!" : `${goal - count} left`;

  document.getElementById("water-summary").textContent =
    count >= goal ? "Goal reached, nice work!" : `${count} of ${goal} glasses · ${goal - count} to go`;
}

export function mount() {
  subscribe(render);
}
