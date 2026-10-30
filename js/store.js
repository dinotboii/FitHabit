// Single source of truth for app state.
// Every change goes through update(), which saves and then re-renders subscribers.

import { loadData, saveData, clearData } from "./storage.js";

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
