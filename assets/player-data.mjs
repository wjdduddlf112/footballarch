import {normalizeName, positions} from "./archive.mjs?v=20261203-r5";

export function playerBucket(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 25).toString(16).padStart(2,"0");
}

const requests = new Map();
function read(path) {
  if (!requests.has(path)) {
    requests.set(path, fetch("./data/players/" + path + ".json").then(response => {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    }).catch(error => {
      requests.delete(path);
      throw error;
    }));
  }
  return requests.get(path);
}

export async function loadPlayer(id, context) {
  let key = id;
  if (context) {
    const alias = context + ":" + id;
    key = (await read("aliases/" + playerBucket(alias)))[alias];
  }
  if (!key) return null;
  const direct = (await read("profiles/" + playerBucket(key)))[key];
  if (direct || context) return direct;
  const canonical = (await read("redirects"))[key];
  return canonical ? (await read("profiles/" + playerBucket(canonical)))[canonical] : null;
}

export const loadDirectory = () => read("search");

// Allow a single insertion, deletion, substitution or adjacent transposition on longer tokens.
function near(a, b) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.length > b.length ? a.slice(i+1) === b.slice(i) : a.slice(i) === b.slice(i+1);
  return a.slice(i+1) === b.slice(i+1) ||
    (a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2));
}

const searchCache = new WeakMap();
function searchRows(directory) {
  if (!searchCache.has(directory)) {
    const clubs = directory[1].map(normalizeName);
    searchCache.set(directory, directory[0].map(player => {
      const names = player.slice(1,3).map(normalizeName);
      const original = [...player.slice(1,3),...(player[6] || [])];
      const aliases = (player[6] || []).map(normalizeName);
      const tokens = original.flatMap(n => String(n).split(/[\s-]+/u).map(normalizeName));
      const tags = [...names,...aliases,normalizeName(player[3]),normalizeName(player[4]),...(player[8] || []).map(normalizeName),...player[7].map(i => clubs[i])];
      return {player,names,aliases,tokens,tags};
    }));
  }
  return searchCache.get(directory);
}

export function directorySearch(directory,text,position = "all") {
  const words = String(text).trim().split(/\s+/).map(normalizeName).filter(Boolean);
  const q = words.join("");
  const buckets = Array.from({length:6}, () => []);
  for (const {player,names,aliases,tokens,tags} of searchRows(directory)) {
    if (position !== "all" && positions[player[5]] !== position) continue;
    let rank;
    if (!q || names.includes(q)) rank = 0;
    else if (aliases.includes(q)) rank = 1;
    else if (tokens.includes(q) || names.some(n => n.startsWith(q))) rank = 2;
    else if ([...names,...aliases].some(n => n.includes(q))) rank = 3;
    else if (words.every(word => tags.some(n => n.includes(word)))) rank = 4;
    else if (words.every(word => tokens.some(token => token === word || near(word,token)))) rank = 5;
    else continue;
    buckets[rank].push(player);
  }
  return buckets.flat();
}
