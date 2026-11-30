// Put a deleted item (with an `id`) back where it was. Does nothing if it's already there.
export function restoreAt(list, item, index) {
  if (list.some((x) => x.id === item.id)) return list;
  const copy = [...list];
  copy.splice(Math.min(index, copy.length), 0, item);
  return copy;
}
