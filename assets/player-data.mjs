import {createJsonCache} from "./json-data.mjs?v=20261205-perf";
import {normalizeName, positions} from "./archive.mjs?v=20261205-stability";

export function playerBucket(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 25).toString(16).padStart(2,"0");
}

const readProfile = createJsonCache(8);
const readAlias = createJsonCache(8);
const readDirectory = createJsonCache(2);
const playerPath = path => "./data/players/" + path + ".json";

export async function loadPlayer(id, context) {
  let key = id;
  if (context) {
    const alias = context + ":" + id;
    key = (await readAlias(playerPath("aliases/" + playerBucket(alias))))[alias];
  }
  if (!key) return null;
  const direct = (await readProfile(playerPath("profiles/" + playerBucket(key))))[key];
  if (direct || context) return direct;
  const canonical = (await readDirectory(playerPath("redirects")))[key];
  return canonical ? (await readProfile(playerPath("profiles/" + playerBucket(canonical))))[canonical] : null;
}

export const loadDirectory = () => readDirectory(playerPath("search"));

// Allow a single insertion, deletion, substitution or adjacent transposition on longer tokens.
function near(a, b) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (i === a.length && a.length === b.length) return true;
  if (a.length < b.length) return sameTail(a,i,b,i+1);
  if (a.length > b.length) return sameTail(a,i+1,b,i);
  return sameTail(a,i+1,b,i+1) ||
    (a[i] === b[i+1] && a[i+1] === b[i] && sameTail(a,i+2,b,i+2));
}

function sameTail(a, startA, b, startB) {
  for (; startA < a.length; startA++, startB++) if (a[startA] !== b[startB]) return false;
  return true;
}

const searchCache = new WeakMap();
function searchIndex(directory) {
  if (!searchCache.has(directory)) searchCache.set(directory,{rows:[],clubs:directory[1].map(normalizeName),countries:new Map()});
  return searchCache.get(directory);
}

const normalizeToken = word => /^[a-z0-9]+$/i.test(word) ? word.toLowerCase() : normalizeName(word);

function addSearchRow(directory,{rows,clubs,countries}) {
  const player = directory[0][rows.length], original = player.slice(1,3);
  const names = original.map(normalizeName);
  const aliases = (player[6] || []).map(normalizeName);
  const tokens = original.concat(player[6] || []).flatMap(n => String(n).split(/[\s-]+/u).map(normalizeToken));
  const country = name => {
    if (!countries.has(name)) countries.set(name,normalizeName(name));
    return countries.get(name);
  };
  const tags = [...names,...aliases,normalizeName(player[3]),country(player[4]),...(player[8] || []).map(country),...player[7].map(i => clubs[i])];
  rows.push({player,names,aliases,tokens,tags});
}

function searchRows(directory) {
  const index = searchIndex(directory);
  while (index.rows.length < directory[0].length) addSearchRow(directory,index);
  return index.rows;
}

export function prepareDirectorySearch(directory) {
  const index = searchIndex(directory);
  if (index.scheduled || index.rows.length === directory[0].length) return;
  index.scheduled = true;
  const schedule = globalThis.requestIdleCallback ?
    callback => requestIdleCallback(callback,{timeout:150}) :
    callback => setTimeout(() => callback({timeRemaining:() => 5}),10);
  const prepare = deadline => {
    const stop = performance.now() + Math.max(1,Math.min(6,deadline.timeRemaining()));
    while (index.rows.length < directory[0].length && performance.now() < stop) addSearchRow(directory,index);
    if (index.rows.length < directory[0].length) schedule(prepare);
    else index.scheduled = false;
  };
  schedule(prepare);
}

export function directorySearch(directory,text,position = "all",limit = Infinity) {
  const words = String(text).trim().split(/\s+/).map(normalizeName).filter(Boolean);
  const q = words.join("");
  const matchesPosition = player => position === "all" || positions[player[5]] === position;
  if (!q) return (position === "all" ? directory[0] : directory[0].filter(matchesPosition)).slice(0,limit);

  const buckets = Array.from({length:6}, () => []), remaining = [];
  const canFuzzyMatch = words.length > 1 || q.length >= 4;
  for (const row of searchRows(directory)) {
    const {player,names,aliases,tokens,tags} = row;
    if (!matchesPosition(player)) continue;
    let rank;
    if (names.includes(q)) rank = 0;
    else if (aliases.includes(q)) rank = 1;
    else if (tokens.includes(q) || names.some(n => n.startsWith(q))) rank = 2;
    else if (names.some(n => n.includes(q)) || aliases.some(n => n.includes(q))) rank = 3;
    else if (words.length === 1 ? tags.some(n => n.includes(q)) : words.every(word => tags.some(n => n.includes(word)))) rank = 4;
    else if (!canFuzzyMatch) continue;
    else if (limit < Infinity) { remaining.push(row); continue; }
    else if (words.every(word => tokens.some(token => word === token || near(word,token)))) rank = 5;
    else continue;
    buckets[rank].push(player);
  }
  let count = buckets.reduce((sum,bucket) => sum + bucket.length,0);
  // Suggestions can stop after the higher-ranked matches fill their list.
  for (const {player,tokens} of remaining) {
    if (count >= limit) break;
    if (words.every(word => tokens.some(token => word === token || near(word,token)))) {
      buckets[5].push(player);
      count++;
    }
  }
  return buckets.flat().slice(0,limit);
}
