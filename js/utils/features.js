// Parts of the app you can switch off in Settings (Daily habits, Water). When one is off, everything that
// depends on it goes too: its card, rings, tiles, records, recap lines and celebrations.

// Rings that are hidden, by choice or because their feature is off
export function hiddenRings(settings) {
  return [
    ...settings.hiddenRings,
    ...(settings.showHabits ? [] : ["habits"]),
    ...(settings.showWater ? [] : ["water"]),
  ];
}

// Summary tiles: habit and water tiles need their feature; "Sets this week" and "Active today"
// take their place when habits or water are off, so the row never empties
export function tileShown(settings, id) {
  if (settings.hiddenTiles.includes(id)) return false;
  if (id === "habits" || id === "streak") return settings.showHabits;
  if (id === "water") return settings.showWater;
  if (id === "sets") return !settings.showHabits;
  if (id === "minutes") return !settings.showWater;
  return true;
}
