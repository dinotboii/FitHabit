// Share card: turns a finished workout into an image for social media.
// Three styles: Photo (your picture with the stats over it), Card (a ring of time per exercise),
// and Sticker (transparent PNG to put on a story). Sizes for posts, stories and squares.
// Drawn on a <canvas>. Shared with the phone's share sheet where available, otherwise downloaded.
// Photos stay in memory only. They are never saved with your data.

import { getState, update } from "../store.js";
import { formatKey } from "../utils/dates.js";
import { play } from "../utils/sound.js";
import { exerciseTimes, formatDuration, sessionStats, clockTime } from "./gym.js";

export const SIZES = {
  post: { label: "Post 4:5", w: 1080, h: 1350 },
  story: { label: "Story 9:16", w: 1080, h: 1920 },
  square: { label: "Square", w: 1080, h: 1080 },
};
export const STYLES = { photo: "Photo", card: "Card", sticker: "Sticker" };

// Midnight palette, matching the app and the Lap logo
const COLORS = ["#2dd4bf", "#60a5fa", "#a3e635", "#fb7185", "#fbbf24", "#a78bfa"];
const ACCENT = "#5eead4";
const FONT = "Poppins, system-ui, sans-serif";

const opts = { style: "card", size: "post", focus: 0.5, exercises: true };
let session = null;
let photo = null; // { img, url }

// ---------- Rules (pure) ----------

// Source rectangle that makes an image cover a W×H box; focusY picks which part stays (0 top, 1 bottom)
export function coverCrop(iw, ih, W, H, focusY = 0.5) {
  const scale = Math.max(W / iw, H / ih);
  const sw = W / scale;
  const sh = H / scale;
  return { sx: (iw - sw) / 2, sy: (ih - sh) * Math.min(1, Math.max(0, focusY)), sw, sh };
}

// The numbers and lines that go on the card
export function shareSummary(s) {
  const { sets, volume } = sessionStats(s);
  const stats = [{ label: "Time", value: formatDuration(s.durationMs) }];
  if (sets) stats.push({ label: "Sets", value: String(sets) });
  if (volume) stats.push({ label: "Volume", value: `${volume.toLocaleString("en-US")} kg` });
  else if (sets) stats.push({ label: "Exercises", value: String(s.exercises.length) });

  const exercises = exerciseTimes(s, s.durationMs).map((p) => {
    // Best set: heaviest, then most reps
    const top = [...p.sets].sort((a, b) => (b.kg || 0) - (a.kg || 0) || (b.reps || 0) - (a.reps || 0))[0];
    const best = top?.kg ? `${top.kg} kg × ${top.reps ?? "?"}` : top?.reps != null ? `${top.reps} reps` : "";
    return { name: p.name, ms: p.ms, detail: [`${p.sets.length} set${p.sets.length === 1 ? "" : "s"}`, best].filter(Boolean).join(" · ") };
  });
  return { title: s.name, stats, exercises };
}

export function fileName(s) {
  const slug = s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workout";
  return `fithabit-${slug}-${s.date}.png`;
}

// ---------- Drawing ----------

function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

// Biggest size from `size` down to `min` that fits the width, then trimmed if it still doesn't
function fitTitle(ctx, text, max, size, min, weight = 700) {
  for (let px = size; px >= min; px -= 4) {
    ctx.font = `${weight} ${px}px ${FONT}`;
    if (ctx.measureText(text).width <= max) return { text, px };
  }
  return { text: fit(ctx, text, max), px: min };
}

// The Lap logo (same shapes as the SVG in index.html, 48 units square) and the FitHabit name
function logo(ctx, x, y, u, color = "#fff") {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  ctx.lineCap = "round";
  const track = () => {
    ctx.beginPath();
    ctx.roundRect(4.5, 12, 39, 24, 12);
  };
  const lap = 2 * (39 - 24) + 2 * Math.PI * 12; // perimeter of the track
  ctx.lineWidth = 5;
  track();
  ctx.strokeStyle = "rgba(45, 212, 191, 0.3)";
  ctx.stroke();
  track();
  ctx.setLineDash([lap * 0.72, lap]);
  ctx.strokeStyle = "#2dd4bf";
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(13, 19.5, 22, 9, 4.5);
  ctx.strokeStyle = "#60a5fa";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(12.5, 12, 4.8, 0, Math.PI * 2);
  ctx.fillStyle = "#a3e635";
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = color;
  ctx.font = `600 ${40 * u}px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.fillText("FitHabit", x + 58 * u, y + 24 * u);
  ctx.textBaseline = "alphabetic";
}

function statsRow(ctx, stats, x, y, width, u, { label = "rgba(255,255,255,0.7)", value = "#fff", size = 64 } = {}) {
  const col = width / stats.length;
  stats.forEach((st, i) => {
    ctx.fillStyle = label;
    ctx.font = `500 ${30 * u}px ${FONT}`;
    ctx.fillText(st.label, x + i * col, y - size * u - 18 * u);
    ctx.fillStyle = value;
    ctx.font = `700 ${size * u}px ${FONT}`;
    ctx.fillText(fit(ctx, st.value, col - 20 * u), x + i * col, y);
  });
}

function exerciseRows(ctx, rows, x, yTop, width, u, rowH, { dot = false } = {}) {
  rows.forEach((r, i) => {
    const y = yTop + i * rowH + rowH * 0.62;
    let left = x;
    if (dot) {
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.beginPath();
      ctx.arc(x + 10 * u, y - 11 * u, 10 * u, 0, Math.PI * 2);
      ctx.fill();
      left += 36 * u;
    }
    ctx.font = `400 ${30 * u}px ${FONT}`;
    const right = r.right ?? r.detail;
    const rw = ctx.measureText(right).width;
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.textAlign = "right";
    ctx.fillText(right, x + width, y);
    ctx.textAlign = "left";
    ctx.fillStyle = "#fff";
    ctx.font = `500 ${34 * u}px ${FONT}`;
    ctx.fillText(fit(ctx, r.name, width - rw - (left - x) - 30 * u), left, y);
  });
}

function dateLine(s) {
  return `${formatKey(s.date, { weekday: "long", day: "numeric", month: "long" })} · ${clockTime(s.startedAt)}`;
}

function drawPhoto(ctx, W, H, u, s, sum) {
  const pad = 72 * u;
  if (photo) {
    const c = coverCrop(photo.img.naturalWidth, photo.img.naturalHeight, W, H, opts.focus);
    ctx.drawImage(photo.img, c.sx, c.sy, c.sw, c.sh, 0, 0, W, H);
  } else {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#0f766e");
    g.addColorStop(1, "#0b1117");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  let g = ctx.createLinearGradient(0, 0, 0, H * 0.22);
  g.addColorStop(0, "rgba(0,0,0,0.5)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H * 0.22);

  const rows = opts.exercises ? sum.exercises.slice(0, opts.size === "story" ? 6 : opts.size === "square" ? 3 : 4) : [];
  const rowH = 58 * u;
  const blockH = 120 * u + 110 * u + (rows.length ? rows.length * rowH + 40 * u : 0) + 170 * u;
  const top = Math.max(H * 0.3, H - pad - blockH - 120 * u);
  g = ctx.createLinearGradient(0, top - 80 * u, 0, H);
  g.addColorStop(0, "rgba(10,6,10,0)");
  g.addColorStop(0.35, "rgba(10,6,10,0.55)");
  g.addColorStop(1, "rgba(10,6,10,0.9)");
  ctx.fillStyle = g;
  ctx.fillRect(0, top - 80 * u, W, H - top + 80 * u);

  logo(ctx, pad, pad, u);

  let y = H - pad;
  statsRow(ctx, sum.stats, pad, y, W - 2 * pad, u);
  y -= 170 * u;
  if (rows.length) {
    const yTop = y - rows.length * rowH;
    exerciseRows(ctx, rows, pad, yTop, W - 2 * pad, u, rowH);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(pad, y + 34 * u, W - 2 * pad, 2 * u);
    y = yTop - 44 * u;
  }
  const t = fitTitle(ctx, sum.title, W - 2 * pad, 84 * u, 52 * u);
  ctx.fillStyle = "#fff";
  ctx.font = `700 ${t.px}px ${FONT}`;
  ctx.fillText(t.text, pad, y);
  ctx.fillStyle = ACCENT;
  ctx.font = `500 ${32 * u}px ${FONT}`;
  ctx.fillText(fit(ctx, dateLine(s), W - 2 * pad), pad, y - t.px - 14 * u);
}

function drawCard(ctx, W, H, u, s, sum) {
  const pad = 72 * u;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#102029");
  g.addColorStop(1, "#070b10");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, W * 0.7);
  glow.addColorStop(0, "rgba(45,212,191,0.18)");
  glow.addColorStop(1, "rgba(45,212,191,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  logo(ctx, pad, pad, u);
  ctx.fillStyle = ACCENT;
  ctx.font = `500 ${32 * u}px ${FONT}`;
  const dateY = pad + 140 * u;
  ctx.fillText(fit(ctx, dateLine(s), W - 2 * pad), pad, dateY);
  const t = fitTitle(ctx, sum.title, W - 2 * pad, 84 * u, 52 * u);
  ctx.fillStyle = "#fff";
  ctx.font = `700 ${t.px}px ${FONT}`;
  const titleY = dateY + t.px + 10 * u;
  ctx.fillText(t.text, pad, titleY);

  const statsY = H - pad;
  const statsTop = statsY - 150 * u;
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(pad, statsTop - 30 * u, W - 2 * pad, 2 * u);
  statsRow(ctx, sum.stats, pad, statsY, W - 2 * pad, u);

  // Ring of time per exercise with a legend: stacked (ring above the list) when there's height
  // for a decent ring and up to 6 rows, otherwise side by side (ring left, list right)
  const areaTop = titleY + 50 * u;
  const areaH = statsTop - 60 * u - areaTop;
  const rowH = 60 * u;
  const lw = 40 * u;
  const all = opts.exercises ? sum.exercises : [];
  let r, cx, cy;
  let legend = null;
  if (!all.length) {
    r = Math.min(W * 0.3, areaH / 2 - lw);
    cx = W / 2;
    cy = areaTop + areaH / 2;
  } else {
    const stackRows = Math.min(all.length, 6);
    const stackR = Math.min(W * 0.24, (areaH - stackRows * rowH - 50 * u) / 2 - lw / 2);
    if (stackR >= 150 * u) {
      r = stackR;
      cx = W / 2;
      cy = areaTop + lw / 2 + r;
      legend = { x: pad, y: cy + r + lw / 2 + 30 * u, w: W - 2 * pad, rows: stackRows };
    } else {
      r = Math.min(areaH / 2 - lw / 2, W * 0.19);
      cx = pad + lw / 2 + r;
      cy = areaTop + areaH / 2;
      const x = cx + r + lw / 2 + 50 * u;
      const rows = Math.max(1, Math.min(all.length, 6, Math.floor(areaH / rowH)));
      legend = { x, y: cy - (rows * rowH) / 2, w: W - pad - x, rows };
    }
  }

  ctx.lineWidth = lw;
  ctx.lineCap = "butt";
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  const total = sum.exercises.reduce((n, e) => n + e.ms, 0);
  if (total > 0) {
    const gap = sum.exercises.length > 1 ? 0.025 : 0;
    let a = -Math.PI / 2;
    sum.exercises.forEach((e, i) => {
      const span = (e.ms / total) * Math.PI * 2;
      ctx.strokeStyle = COLORS[i % COLORS.length];
      ctx.beginPath();
      ctx.arc(cx, cy, r, a + gap, Math.max(a + gap + 0.001, a + span - gap));
      ctx.stroke();
      a += span;
    });
  } else {
    ctx.strokeStyle = "#2dd4bf";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff";
  ctx.font = `700 ${Math.round(r * 0.42)}px ${FONT}`;
  ctx.fillText(formatDuration(s.durationMs), cx, cy + r * 0.12);
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.font = `500 ${Math.max(24 * u, Math.round(r * 0.13))}px ${FONT}`;
  ctx.fillText(`${clockTime(s.startedAt)} – ${clockTime(s.endedAt)}`, cx, cy + r * 0.36);
  ctx.textAlign = "left";

  if (legend) {
    const list = all.slice(0, legend.rows).map((e) => ({ name: e.name, right: formatDuration(e.ms) }));
    if (all.length > legend.rows) list[list.length - 1] = { name: `+ ${all.length - legend.rows + 1} more`, right: "" };
    exerciseRows(ctx, list, legend.x, legend.y, legend.w, u, rowH, { dot: true });
  }
}

function drawSticker(ctx, W, H, u, s, sum) {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 16 * u;
  ctx.shadowOffsetY = 3 * u;
  ctx.textAlign = "center";

  const t = fitTitle(ctx, sum.title, W - 160 * u, 64 * u, 40 * u);
  const rowH = 56 * u;
  const listW = Math.min(W - 160 * u, 820 * u);
  let rows = opts.exercises ? sum.exercises.slice(0, { story: 8, post: 5, square: 4 }[opts.size]) : [];

  // Shrink the numbers, then drop exercise rows, until everything fits between the margins
  const avail = H - 160 * u;
  let valueSize = opts.size === "square" ? 96 : 120;
  const height = () => t.px + 60 * u + sum.stats.length * (valueSize + 90) * u + (rows.length ? 30 * u + rows.length * rowH : 0) + 80 * u;
  while (height() > avail && valueSize > 64) valueSize -= 8;
  while (height() > avail && rows.length) rows = rows.slice(0, -1);
  let y = (H - height()) / 2;

  ctx.fillStyle = "#fff";
  ctx.font = `700 ${t.px}px ${FONT}`;
  ctx.fillText(t.text, W / 2, y + t.px);
  y += t.px + 60 * u;

  for (const st of sum.stats) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = `500 ${34 * u}px ${FONT}`;
    ctx.fillText(st.label, W / 2, y + 34 * u);
    ctx.fillStyle = "#fff";
    ctx.font = `700 ${valueSize * u}px ${FONT}`;
    ctx.fillText(st.value, W / 2, y + 34 * u + valueSize * u);
    y += (valueSize + 90) * u;
  }
  ctx.textAlign = "left";

  if (rows.length) {
    const more = sum.exercises.length - rows.length;
    const list = rows.map((e) => ({ name: e.name, right: e.detail }));
    if (more > 0) list[list.length - 1] = { name: `+ ${more + 1} more exercises`, right: "" };
    exerciseRows(ctx, list, (W - listW) / 2, y, listW, u, rowH);
    y += rows.length * rowH + 30 * u;
  }
  ctx.font = `600 ${40 * u}px ${FONT}`;
  const lw = 58 * u + ctx.measureText("FitHabit").width;
  logo(ctx, (W - lw) / 2, y + 10 * u, u);
  ctx.restore();
}

function draw() {
  if (!session) return;
  const canvas = document.getElementById("share-canvas");
  const { w, h } = SIZES[opts.size];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const u = w / 1080;
  const sum = shareSummary(session);
  if (opts.style === "photo") drawPhoto(ctx, w, h, u, session, sum);
  else if (opts.style === "sticker") drawSticker(ctx, w, h, u, session, sum);
  else drawCard(ctx, w, h, u, session, sum);
  document.getElementById("share-preview").classList.toggle("transparent", opts.style === "sticker");
}

// ---------- Controls ----------

function pills(id, choices, key) {
  const wrap = document.getElementById(id);
  wrap.innerHTML = "";
  for (const [value, label] of Object.entries(choices)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pill" + (opts[key] === value ? " active" : "");
    b.setAttribute("aria-pressed", opts[key] === value);
    b.textContent = typeof label === "string" ? label : label.label;
    b.addEventListener("click", () => {
      opts[key] = value;
      play("tick");
      renderControls();
      draw();
    });
    wrap.append(b);
  }
}

function renderControls() {
  pills("share-style", STYLES, "style");
  pills("share-size", SIZES, "size");
  const usesPhoto = opts.style === "photo";
  document.getElementById("share-photo-row").hidden = !usesPhoto;
  document.getElementById("share-focus-row").hidden = !usesPhoto || !photo;
  document.getElementById("share-photo-clear").hidden = !photo;
  document.getElementById("share-photo-label").textContent = photo ? "Change photo" : "Add a photo";
  document.getElementById("share-hint").textContent = {
    photo: photo ? "Slide to choose which part of the photo shows." : "Add a gym selfie or a photo from your workout. It stays on your device.",
    card: "Each colour in the ring is the time you spent on one exercise.",
    sticker: "A see-through PNG. Put it over your own photo in an Instagram or WhatsApp story.",
  }[opts.style];
}

async function loadPhoto(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    setStatus("That photo couldn't be opened. Try a JPG or PNG.", true);
    return;
  }
  if (photo) URL.revokeObjectURL(photo.url);
  photo = { img, url };
  opts.style = "photo";
  opts.focus = 0.5;
  document.getElementById("share-focus").value = 50;
  setStatus("");
  renderControls();
  draw();
}

function clearPhoto() {
  if (photo) URL.revokeObjectURL(photo.url);
  photo = null;
  document.getElementById("share-photo").value = "";
  renderControls();
  draw();
}

function setStatus(text, error = false) {
  const el = document.getElementById("share-status");
  el.textContent = text;
  el.classList.toggle("error", error);
}

function toBlob() {
  return new Promise((resolve) => document.getElementById("share-canvas").toBlob(resolve, "image/png"));
}

async function download() {
  const blob = await toBlob();
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName(session) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  play("pop");
  setStatus("Saved to your downloads.");
}

async function shareNative() {
  const blob = await toBlob();
  const file = new File([blob], fileName(session), { type: "image/png" });
  const text = `${session.name}: ${formatDuration(session.durationMs)} with FitHabit`;
  try {
    await navigator.share({ files: [file], title: session.name, text });
    setStatus("");
  } catch (err) {
    if (err?.name !== "AbortError") setStatus("Sharing didn't work here. Download the image instead.", true);
  }
}

function canShareFiles() {
  try {
    return !!navigator.canShare?.({ files: [new File([""], "x.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

export async function openShare(sessionId) {
  session = getState().sessions.find((s) => s.id === sessionId) ?? null;
  if (!session) return;
  document.getElementById("share-name").value = session.name;
  if (!photo && opts.style === "photo") opts.style = "card";
  setStatus("");
  renderControls();
  document.getElementById("share-native").hidden = !canShareFiles();
  document.getElementById("share").showModal();
  draw();
  // Draw again once the font is ready, so the image doesn't use a fallback font
  try {
    await document.fonts.load(`700 64px Poppins`);
    await document.fonts.load(`500 32px Poppins`);
  } catch {}
  draw();
}

// Renames the workout everywhere: the time log, and its entry in the Dashboard's workout list
export function renameSession(id, name) {
  const clean = name.trim().slice(0, 40);
  if (!clean) return;
  update((s) => {
    const found = s.sessions.find((x) => x.id === id);
    if (found) found.name = clean;
    for (const w of s.workouts) if (w.sessionId === id) w.note = clean;
  });
}

export function mount() {
  // Typing updates the preview straight away; leaving the box (or Enter) saves the new name
  const name = document.getElementById("share-name");
  name.addEventListener("input", () => {
    if (!session) return;
    session = { ...session, name: name.value.trim() || "Workout" };
    draw();
  });
  name.addEventListener("change", () => {
    if (!session || !name.value.trim()) return;
    renameSession(session.id, name.value);
    setStatus("Workout renamed.");
  });
  name.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      name.blur();
    }
  });

  document.getElementById("share-photo").addEventListener("change", (e) => loadPhoto(e.target.files[0]));
  document.getElementById("share-photo-clear").addEventListener("click", clearPhoto);
  document.getElementById("share-focus").addEventListener("input", (e) => {
    opts.focus = Number(e.target.value) / 100;
    draw();
  });
  document.getElementById("share-exercises").addEventListener("change", (e) => {
    opts.exercises = e.target.checked;
    draw();
  });
  document.getElementById("share-download").addEventListener("click", download);
  document.getElementById("share-native").addEventListener("click", shareNative);

  // Drop a photo straight onto the preview
  const preview = document.getElementById("share-preview");
  preview.addEventListener("dragover", (e) => {
    e.preventDefault();
    preview.classList.add("drop");
  });
  preview.addEventListener("dragleave", () => preview.classList.remove("drop"));
  preview.addEventListener("drop", (e) => {
    e.preventDefault();
    preview.classList.remove("drop");
    loadPhoto(e.dataTransfer.files[0]);
  });
}
