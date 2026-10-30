import { subscribe, getState } from "../store.js";
import { dateKey, formatKey } from "../utils/dates.js";
import { minutesByDay } from "./workouts.js";
import { moodFor } from "./mood.js";

const MIN_HEIGHT = 240;
const PAD = { top: 34, right: 12, bottom: 30, left: 40 };

let range = 7;
let points = []; // [{ x, y, date, minutes, mood }] – used by the hover tooltip

// ---------- Rules (pure) ----------

// Round the chart's top value up so the 4 gridlines land on multiples of 5
export function niceMax(value) {
  const step = Math.ceil(Math.max(30, value) / 4 / 5) * 5;
  return step * 4;
}

// ---------- View ----------

function render(state) {
  const el = document.getElementById("chart");
  const width = el.clientWidth;
  if (!width) return;
  const height = Math.max(MIN_HEIGHT, el.clientHeight);

  const days = minutesByDay(state.workouts, range);
  const max = niceMax(Math.max(...days.map((d) => d.minutes)));
  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const bottom = PAD.top + innerH;
  const x = (i) => PAD.left + (i / (days.length - 1)) * innerW;
  const y = (v) => bottom - (v / max) * innerH;

  points = days.map((d, i) => ({ ...d, x: x(i), y: y(d.minutes), mood: state.mood[d.date] }));

  // Smooth curve through the points (control points at each segment's midpoint)
  let line = `M${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i];
    const mx = (p.x + q.x) / 2;
    line += ` C${mx},${p.y} ${mx},${q.y} ${q.x},${q.y}`;
  }
  const area = `${line} L${points.at(-1).x},${bottom} L${points[0].x},${bottom} Z`;

  let grid = "";
  for (let t = 0; t <= 4; t++) {
    const v = (max / 4) * t;
    grid += `<line class="grid-line" x1="${PAD.left}" x2="${width - PAD.right}" y1="${y(v)}" y2="${y(v)}"/>
      <text class="axis" x="${PAD.left - 10}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }

  // Label every day for 1W; every 5th day (ending today) for 1M
  const every = range === 7 ? 1 : 5;
  let labels = "";
  points.forEach((p, i) => {
    if ((points.length - 1 - i) % every) return;
    const text = range === 7 ? formatKey(p.date, { weekday: "short" }) : formatKey(p.date, { day: "numeric", month: "short" });
    labels += `<text class="axis" x="${p.x}" y="${height - 8}" text-anchor="middle">${text}</text>`;
  });

  // Mood check-ins along the top: emoji for 1W, coloured dots for 1M
  let moods = "";
  for (const p of points) {
    if (!p.mood) continue;
    moods += range === 7
      ? `<text class="mood-emoji" x="${p.x}" y="16" text-anchor="middle">${moodFor(p.mood).emoji}</text>`
      : `<circle class="mood-dot" data-mood="${p.mood}" cx="${p.x}" cy="12" r="4"/>`;
  }

  el.innerHTML = `
    <svg width="${width}" height="${height}" role="img" aria-label="Active minutes per day">
      <defs>
        <linearGradient id="area-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style="stop-color: var(--accent); stop-opacity: 0.45"/>
          <stop offset="1" style="stop-color: var(--accent); stop-opacity: 0"/>
        </linearGradient>
      </defs>
      ${grid}
      <path d="${area}" fill="url(#area-fill)"/>
      <path class="chart-line" d="${line}"/>
      ${labels}
      ${moods}
      <line id="hover-line" class="hover-line" y1="${PAD.top}" y2="${bottom}" visibility="hidden"/>
      <circle id="hover-dot" class="hover-dot" r="6" visibility="hidden"/>
    </svg>`;

  const total = days.reduce((sum, d) => sum + d.minutes, 0);
  document.getElementById("chart-total").textContent = `${total} active min in the last ${range === 7 ? "7" : "30"} days`;
}

function showTooltip(e) {
  const el = document.getElementById("chart");
  const mx = e.clientX - el.getBoundingClientRect().left;
  const p = points.reduce((best, q) => (Math.abs(q.x - mx) < Math.abs(best.x - mx) ? q : best), points[0]);
  if (!p) return;

  const line = document.getElementById("hover-line");
  const dot = document.getElementById("hover-dot");
  line.setAttribute("x1", p.x);
  line.setAttribute("x2", p.x);
  dot.setAttribute("cx", p.x);
  dot.setAttribute("cy", p.y);
  line.setAttribute("visibility", "visible");
  dot.setAttribute("visibility", "visible");

  const tip = document.getElementById("chart-tooltip");
  tip.querySelector(".tip-date").textContent =
    p.date === dateKey() ? "Today" : formatKey(p.date, { day: "numeric", month: "short", year: "numeric" });
  tip.querySelector(".tip-value").textContent = `${p.minutes} min${p.mood ? ` · ${moodFor(p.mood).emoji}` : ""}`;
  tip.style.left = `${Math.min(Math.max(p.x, 70), el.clientWidth - 70)}px`;
  tip.style.top = `${p.y}px`;
  tip.hidden = false;
}

function hideTooltip() {
  document.getElementById("hover-line")?.setAttribute("visibility", "hidden");
  document.getElementById("hover-dot")?.setAttribute("visibility", "hidden");
  document.getElementById("chart-tooltip").hidden = true;
}

export function mount() {
  const el = document.getElementById("chart");
  el.addEventListener("pointermove", showTooltip);
  el.addEventListener("pointerleave", hideTooltip);

  for (const btn of document.querySelectorAll("#chart-range .pill")) {
    btn.addEventListener("click", () => {
      range = Number(btn.dataset.range);
      for (const b of document.querySelectorAll("#chart-range .pill")) {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-pressed", b === btn);
      }
      hideTooltip();
      render(getState());
    });
  }

  // Re-render on any size change, including when its view becomes visible
  new ResizeObserver(() => render(getState())).observe(el);
  subscribe(render);
}
