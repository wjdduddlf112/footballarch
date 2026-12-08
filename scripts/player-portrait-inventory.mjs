import {readFileSync,readdirSync,existsSync} from "node:fs";
import {aggregateWorld} from "../assets/hall-of-fame.mjs";

const root = new URL("../data/",import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path,root)));
const profiles = Object.assign({},...readdirSync(new URL("players/profiles/",root))
  .filter(path => path.endsWith(".json")).map(path => read("players/profiles/" + path)));
const redirects = read("players/redirects.json");
function resolve(id) {
  const seen = new Set();
  while (Object.hasOwn(redirects,id)) {
    if (seen.has(id)) throw new Error("Redirect cycle: " + id);
    seen.add(id);
    id = redirects[id];
  }
  return id;
}

const world = read("world-index.json");
const unique = ids => new Set(Array.from(ids,resolve).filter(id => Object.hasOwn(profiles,id)));
const records = Object.values(profiles);
const worldSeasons = Object.values(world.seasons);
const groups = {
  hallOfFame:unique(aggregateWorld(world).inducted.map(row => row.id)),
  worldBestXi:unique(worldSeasons.flatMap(row => row.bestXi.slots.map(slot => slot.playerId))),
  worldClass:unique(worldSeasons.flatMap(row => row.worldClass.rankings.map(player => player.playerId))),
  competitionBestXi:unique(records.filter(player => player.records.some(record => record.xi)).map(player => player.id)),
  competitionTopClass:unique(records.filter(player => player.records.some(record => record.top)).map(player => player.id)),
  all:unique(Object.keys(profiles))
};
const registered = Object.entries({...read("emblems.json").photos,...read("portraits.json")});
const photos = unique(registered.filter(([,photo]) => photo.image && photo.source && photo.license && photo.credit)
  .map(([id]) => id));
// Scope inventory must not queue existing registrations (including manual Best XI).
// A remote reference with unverified rights is not verified photo coverage.
const external = read("portraits-external.json");
const validExternal = unique(Object.entries(external).filter(([,p]) =>
  p.image?.startsWith("https://") && p.source && p.credit && p.license &&
  ["verified","licensed","public-domain"].includes(p.rightsStatus) &&
  p.imageVerification?.status === "verified").map(([id]) => id));
const verifiedLocal = unique(registered.filter(([,p]) => p.image?.startsWith("./") &&
  p.source && p.credit && p.license && !/unverified|unknown|pending/i.test(p.license) &&
  existsSync(new URL("../" + p.image.slice(2),root))).map(([id]) => id));
const verifiedPhotos = new Set([...verifiedLocal,...validExternal]);
const registeredIds = unique(registered.map(([id]) => id));
const eligibleTop = new Set([...groups.competitionTopClass].filter(id => !groups.competitionBestXi.has(id)));
const scope = process.argv.includes("--competition-top-class");
const scopeMissing = new Set([...eligibleTop].filter(id => !verifiedPhotos.has(id)));
const scopeHeld = [...scopeMissing].filter(id => registeredIds.has(id));
const coverage = Object.fromEntries(Object.entries(groups).map(([group,ids]) => [group,{
  total:ids.size,withPhoto:[...ids].filter(id => photos.has(id)).length
}]));
const missing = records.filter(player => scope
  ? scopeMissing.has(player.id) && !registeredIds.has(player.id)
  : !photos.has(player.id)).map(player => ({
  id:player.id,nameOriginal:player.nameOriginal,aliases:player.aliases,born:player.born,
  nationalities:player.nationalities || [],country:player.country,nationalTeams:player.nationalTeams,
  teams:[...new Map(player.records.filter(record => record.competition !== "worldcup")
    .map(record => [record.teamId,record.team])).entries()],
  priority:Object.keys(groups).find(group => groups[group].has(player.id))
}));
const order = Object.keys(groups);
missing.sort((a,b) => order.indexOf(a.priority)-order.indexOf(b.priority) ||
  a.nameOriginal.localeCompare(b.nameOriginal,"en") || a.id.localeCompare(b.id));
const topClassScope = {total:eligibleTop.size,withVerifiedPhoto:eligibleTop.size-scopeMissing.size,
  missing:scopeMissing.size,eligibleForCollection:scopeMissing.size-scopeHeld.length,
  heldRegisteredIds:scopeHeld,excludedBestXi:[...groups.competitionTopClass].filter(id=>groups.competitionBestXi.has(id)).length,
  unverifiedExternalReferences:[...scopeMissing].filter(id=>Object.hasOwn(external,id)).length};
console.log(JSON.stringify({coverage,topClassScope,retiredPhotoIds:registered.map(([id]) => id)
  .filter(id => !Object.hasOwn(profiles,id)),missing},null,2));
