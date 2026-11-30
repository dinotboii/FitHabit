// Single source of truth for app state.
// Every change goes through update(), which saves and then re-renders subscribers.

import { loadData, saveData, clearData, STORAGE_KEY } from "./storage.js";

let state = loadData();
const listeners = new Set();

export function getState() {
  return state;
}

// Mutate state inside `fn`, then save and notify.
export function update(fn) {
  fn(state);
  saveData(state);
  notify();
}

// Mutate and save without re-rendering: for text typed into inputs, where a re-render would steal focus.
export function save(fn) {
  fn(state);
  saveData(state);
}

// Swap in a whole new state (e.g. an imported backup), then save and notify.
export function replace(data) {
  state = data;
  saveData(state);
  notify();
}

// Calls `fn(state)` now and after every change.
export function subscribe(fn) {
  listeners.add(fn);
  fn(state);
}

export function reset() {
  clearData();
  state = loadData();
  notify();
}

export function notify() {
  for (const fn of listeners) fn(state);
}

// Another tab changed the data: pick it up, so the two tabs don't overwrite each other
// (globalThis + ?. so the tests can import this file in Node, which has no window)
globalThis.addEventListener?.("storage", (e) => {
  if (e.key !== STORAGE_KEY && e.key !== null) return;
  state = loadData();
  notify();
});
