import {readFileSync,readdirSync} from "node:fs";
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
const coverage = Object.fromEntries(Object.entries(groups).map(([group,ids]) => [group,{
  total:ids.size,withPhoto:[...ids].filter(id => photos.has(id)).length
}]));
const missing = records.filter(player => !photos.has(player.id)).map(player => ({
  id:player.id,nameOriginal:player.nameOriginal,aliases:player.aliases,born:player.born,
  nationalities:player.nationalities || [],country:player.country,nationalTeams:player.nationalTeams,
  teams:[...new Map(player.records.filter(record => record.competition !== "worldcup")
    .map(record => [record.teamId,record.team])).entries()],
  priority:Object.keys(groups).find(group => groups[group].has(player.id))
}));
const order = Object.keys(groups);
missing.sort((a,b) => order.indexOf(a.priority)-order.indexOf(b.priority) ||
  a.nameOriginal.localeCompare(b.nameOriginal,"en") || a.id.localeCompare(b.id));
console.log(JSON.stringify({coverage,retiredPhotoIds:registered.map(([id]) => id)
  .filter(id => !Object.hasOwn(profiles,id)),missing},null,2));
