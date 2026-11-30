// Time log: how long each gym workout took. Start and end times, total duration and time per
// exercise, with this week's totals and a bar for each day of the week.

import { update, subscribe, getState } from "../store.js";
import { addDays, dateKey, mondayOf, formatKey } from "../utils/dates.js";
import { restoreAt } from "../utils/list.js";
import { play } from "../utils/sound.js";
import { toast } from "./feedback.js";
import { exerciseTimes, formatDuration, formatSet, sessionStats, clockTime, startFrom } from "./gym.js";
import { openShare } from "./share.js";

const PAGE = 10;
let shown = PAGE;
const open = new Set(); // ids of expanded entries, kept across re-renders

// ---------- Rules (pure) ----------

export function timeLogSummary(sessions, from = new Date()) {
  const weekStart = dateKey(mondayOf(from));
  const week = sessions.filter((s) => s.date >= weekStart);
  const total = sessions.reduce((n, s) => n + s.durationMs, 0);
  let longest = null;
  for (const s of sessions) if (!longest || s.durationMs > longest.durationMs) longest = s;
  return {
    weekMs: week.reduce((n, s) => n + s.durationMs, 0),
    weekCount: week.length,
    avgMs: sessions.length ? total / sessions.length : 0,
    longest,
  };
}

// Workout time for each day of the week (Monday first) that contains `from`
export function weekByDay(sessions, from = new Date()) {
  const monday = mondayOf(from);
  const today = dateKey(from);
  return Array.from({ length: 7 }, (_, i) => {
    const key = dateKey(addDays(monday, i));
    return {
      date: key,
      ms: sessions.filter((s) => s.date === key).reduce((n, s) => n + s.durationMs, 0),
      future: key > today,
      today: key === today,
    };
  });
}

// ---------- Actions ----------

function deleteSession(id) {
  const state = getState();
  const index = state.sessions.findIndex((s) => s.id === id);
  if (index < 0) return;
  const session = state.sessions[index];
  const wIndex = state.workouts.findIndex((w) => w.sessionId === id);
  const workout = state.workouts[wIndex];

  update((s) => {
    s.sessions = s.sessions.filter((x) => x.id !== id);
    s.workouts = s.workouts.filter((w) => w.sessionId !== id);
  });
  toast(`Deleted ${session.name} · ${formatDuration(session.durationMs)}`, {
    action: {
      label: "Undo",
      run: () => {
        play("pop");
        update((s) => {
          s.sessions = restoreAt(s.sessions, session, index);
          if (workout) s.workouts = restoreAt(s.workouts, workout, wIndex);
        });
      },
    },
  });
}

// ---------- View ----------

function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

function renderSummary(state) {
  const sum = timeLogSummary(state.sessions);
  const set = (id, value) => (document.getElementById(id).textContent = value);
  set("tl-week", sum.weekMs ? formatDuration(sum.weekMs) : "0 min");
  set("tl-count", String(sum.weekCount));
  set("tl-avg", sum.avgMs ? formatDuration(sum.avgMs) : "–");
  set("tl-longest", sum.longest ? formatDuration(sum.longest.durationMs) : "–");
  set("tl-longest-note", sum.longest ? sum.longest.name : "");

  const days = weekByDay(state.sessions);
  const max = Math.max(...days.map((d) => d.ms), 45 * 60000);
  const wrap = document.getElementById("timelog-week");
  wrap.innerHTML = "";
  for (const d of days) {
    const label = formatKey(d.date, { weekday: "short" });
    wrap.append(h("div", { className: "tl-day" + (d.today ? " today" : "") + (d.future ? " future" : ""), title: d.ms ? `${label}: ${formatDuration(d.ms)}` : label },
      h("span", { className: "tl-day-value", textContent: d.ms ? formatDuration(d.ms) : "" }),
      h("span", { className: "tl-bar" }, h("i", { style: `height:${(d.ms / max) * 100}%` })),
      h("span", { className: "tl-day-label", textContent: label.slice(0, 2) })));
  }
}

function renderEntry(s) {
  const { sets, volume } = sessionStats(s);
  const day = formatKey(s.date, { weekday: "short", day: "numeric", month: "short" });
  const parts = exerciseTimes(s, s.durationMs);

  const details = h("details", { className: "tl-entry", open: open.has(s.id) });
  details.addEventListener("toggle", () => (details.open ? open.add(s.id) : open.delete(s.id)));

  details.append(
    h("summary", {},
      h("span", { className: "badge tl-date" },
        h("b", { textContent: formatKey(s.date, { day: "numeric" }) }),
        h("small", { textContent: formatKey(s.date, { month: "short" }) })),
      h("span", { className: "grow two-line" },
        h("strong", { textContent: s.name }),
        h("span", { className: "muted", textContent: `${day} · ${clockTime(s.startedAt)} – ${clockTime(s.endedAt)}` })),
      h("span", { className: "amount tl-duration", textContent: formatDuration(s.durationMs) }),
      h("span", { className: "chevron", ariaHidden: "true", textContent: "›" })),
    h("div", { className: "tl-body" },
      parts.length
        ? h("ul", { className: "tl-parts" }, ...parts.map((p) => h("li", {},
            h("span", { className: "grow two-line" },
              h("strong", { textContent: p.name }),
              h("span", { className: "muted", textContent: p.sets.map(formatSet).join(", ") })),
            h("span", { className: "tl-part-time" },
              h("i", { style: `width:${s.durationMs ? (p.ms / s.durationMs) * 100 : 0}%` })),
            h("span", { className: "amount", textContent: formatDuration(p.ms) }))))
        : h("p", { className: "muted", textContent: "No sets were ticked off in this workout. Only the time was logged." }),
      h("div", { className: "tl-foot" },
        h("span", { className: "muted", textContent: [`${sets} set${sets === 1 ? "" : "s"}`, volume ? `${volume.toLocaleString()} kg lifted` : null].filter(Boolean).join(" · ") }),
        h("span", { className: "tl-actions" },
          h("button", { type: "button", className: "btn small", textContent: "Share", onclick: () => openShare(s.id) }),
          s.exercises.length ? h("button", { type: "button", className: "btn ghost small", textContent: "↻ Repeat", onclick: () => startFrom(s.id) }) : null,
          h("button", { type: "button", className: "btn danger small", textContent: "Delete", onclick: () => deleteSession(s.id) })))),
  );
  return h("li", {}, details);
}

function render(state) {
  renderSummary(state);

  const all = [...state.sessions].sort((a, b) => b.startedAt - a.startedAt);
  const list = document.getElementById("timelog-list");
  list.innerHTML = "";
  if (!all.length) {
    list.append(h("li", { className: "empty", textContent: "No workouts timed yet. Start one and press Finish when you're done. It'll show up here with how long it took." }));
  }
  for (const s of all.slice(0, shown)) list.append(renderEntry(s));

  const more = document.getElementById("timelog-more");
  more.hidden = all.length <= shown;
  more.textContent = `Show ${Math.min(PAGE, all.length - shown)} more`;
}

export function mount() {
  document.getElementById("timelog-more").addEventListener("click", () => {
    shown += PAGE;
    render(getState());
  });
  subscribe(render);
}
