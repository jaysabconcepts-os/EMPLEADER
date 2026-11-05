export function mergeThread(previous, fresh, resetOnGap = true) {
  if (!previous.items.length) return fresh;
  // A burst larger than one page can leave an unseen gap. Restart paging from
  // the fresh page rather than silently connecting disjoint history windows.
  if (resetOnGap && fresh.items.length && fresh.has_more &&
    fresh.items[0].created_at > previous.items[previous.items.length - 1].created_at &&
    !fresh.items.some(item => previous.items.some(old => old.id === item.id))) return fresh;
  const archived = new Set(fresh.archived_ids || []);
  const items = new Map(previous.items.filter(item => !archived.has(item.id)).map(item => [item.id, item]));
  fresh.items.forEach(item => items.set(item.id, item));
  const ordered = [...items.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const keptOlder = previous.cursor && fresh.cursor &&
    (previous.cursor.created_at < fresh.cursor.created_at ||
      (previous.cursor.created_at === fresh.cursor.created_at && previous.cursor.id < fresh.cursor.id));
  return { ...fresh, items: ordered, cursor: keptOlder ? previous.cursor : fresh.cursor, has_more: keptOlder ? previous.has_more : fresh.has_more };
}
