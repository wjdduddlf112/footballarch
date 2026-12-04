export async function readJson(path) {
  const response = await fetch(path, {cache:"no-cache"});
  if (!response.ok) throw new Error("HTTP " + response.status + " for " + path);
  return response.json();
}

// Share overlapping requests. Only a small set of recently parsed records is
// kept in memory, and reopening an older record revalidates it through HTTP.
export function createJsonCache(limit, maxAge = 30_000) {
  const requests = new Map(), recent = new Map();
  return path => {
    const cached = recent.get(path);
    if (cached) {
      recent.delete(path);
      if (Date.now() - cached.loaded < maxAge) {
        recent.set(path,cached);
        return Promise.resolve(cached.value);
      }
    }
    if (!requests.has(path)) {
      requests.set(path, readJson(path).then(value => {
        recent.set(path,{value,loaded:Date.now()});
        if (recent.size > limit) recent.delete(recent.keys().next().value);
        return value;
      }).finally(() => requests.delete(path)));
    }
    return requests.get(path);
  };
}

export const loadSeasonData = createJsonCache(3);
