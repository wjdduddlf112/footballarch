import {normalizeName, positions} from "./archive.mjs";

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
  return key ? (await read("profiles/" + playerBucket(key)))[key] : null;
}

export const loadDirectory = () => read("search");

export function directorySearch(directory, text, position = "all") {
  const words = String(text).trim().split(/\s+/).map(normalizeName).filter(Boolean);
  const query = words.join("");
  const {[0]:players,[1]:clubs} = directory;
  if (!query) return players.filter(p => position === "all" || positions[p[5]] === position);
  const best = [], matches = [];
  for (const player of players) {
    const [,ko,name,born,country,,aliases,teams] = player;
    if (position !== "all" && positions[player[5]] !== position) continue;
    const primary = [ko,name,...(aliases || [])].map(normalizeName);
    if (primary.includes(query)) { best.push(player); continue; }
    const tags = [...primary,normalizeName(born),normalizeName(country),...(teams || []).map(i => normalizeName(clubs[i]))];
    if (primary.some(value => value.includes(query)) || words.every(word => tags.some(tag => tag.includes(word)))) matches.push(player);
  }
  return best.concat(matches);
}
