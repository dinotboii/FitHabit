// Small UI sounds, synthesised with the Web Audio API (no audio files).

let ctx = null;
let enabled = true;

// [frequency Hz, start offset s, duration s, glide-to frequency?]
const SOUNDS = {
  tick: [[880, 0, 0.05]],
  pop: [[520, 0, 0.07], [780, 0.05, 0.09]],
  water: [[700, 0, 0.18, 320]],
  success: [[523, 0, 0.14], [659, 0.1, 0.14], [784, 0.2, 0.14], [1047, 0.3, 0.35]],
  beep: [[990, 0, 0.12]],
  go: [[660, 0, 0.12], [990, 0.12, 0.3]],
};

export function setSoundEnabled(on) {
  enabled = on;
}

export function play(name) {
  if (!enabled || !SOUNDS[name]) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    for (const [freq, at, dur, to] of SOUNDS[name]) tone(freq, ctx.currentTime + at, dur, to);
  } catch {
    // Audio unavailable – stay silent.
  }
}

function tone(freq, start, dur, to = freq) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, start);
  if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, start + dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.12, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}
