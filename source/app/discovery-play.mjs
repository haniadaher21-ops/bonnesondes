/** Only albums from issues available at the active date; newest edition wins duplicates. */
export function publishedRecords(editions, activeDate) {
  const found = new Map();
  for (const edition of [...editions].filter(row => row.startsOn <= activeDate).sort((a,b) => b.startsOn.localeCompare(a.startsOn))) {
    for (const item of edition.albums ?? []) {
      if (item.format === 'Album' && item.id && item.url && !found.has(item.id)) {
        found.set(item.id, { item, number: edition.number, startsOn: edition.startsOn });
      }
    }
  }
  return [...found.values()];
}

/** Pick a different item whenever available. Injectable RNG for deterministic tests. */
export function randomOther(items, current, key, rng = Math.random) {
  const others = items.filter(item => item[key] !== current);
  const pool = others.length ? others : items;
  return pool.length ? pool[Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))] : undefined;
}
