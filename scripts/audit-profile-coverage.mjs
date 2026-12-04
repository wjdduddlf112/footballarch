import {readFileSync,readdirSync} from "node:fs";
import {aggregateWorld} from "../assets/hall-of-fame.mjs";

const data = new URL("../data/",import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name + ".json",data),"utf8"));
const players = Object.assign({},...readdirSync(new URL("players/profiles/",data))
  .filter(name => name.endsWith(".json")).map(name => read("players/profiles/" + name.slice(0,-5))));
const redirects = read("players/redirects");
function canonical(id) {
  const seen = new Set();
  while (Object.hasOwn(redirects,id)) {
    if (seen.has(id)) throw new Error("Cyclic player redirect " + id);
    seen.add(id);
    id = redirects[id];
  }
  return id;
}
const unique = ids => new Set(Array.from(ids,canonical).filter(id => Object.hasOwn(players,id)));
const photos = {...read("emblems").photos,...read("portraits")};
const local = unique(Object.entries(photos)
  .filter(([,row]) => row.image && row.source && row.credit && row.license).map(([id]) => id));
const external = unique(Object.entries(read("portraits-external"))
  .filter(([,row]) => row.image && row.source).map(([id]) => id));
const covered = new Set([...local,...external]);

const world = read("world-index");
const seasons = Object.values(world.seasons);
const profiles = Object.values(players);
const groups = {
  hallOfFame:unique(aggregateWorld(world).inducted.map(row => row.id)),
  worldBestXi:unique(seasons.flatMap(season => season.bestXi.slots.map(row => row.playerId))),
  worldClass:unique(seasons.flatMap(season => season.worldClass.rankings.map(row => row.playerId))),
  competitionBestXi:unique(profiles.filter(row => row.records.some(record => record.xi)).map(row => row.id)),
  competitionTopClass:unique(profiles.filter(row => row.records.some(record => record.top)).map(row => row.id))
};
const managers = Object.values(read("manager-master"));
const careers = read("managers/index").records;
const sum = (rows,predicate) => rows.filter(predicate).length;
const clubSeason = row => row.records.some(record => record.competition !== "worldcup" || record.clubAtTournament);
console.log(JSON.stringify({
  players:{
    total:profiles.length, photo:covered.size, localPhoto:local.size,
    externalPhoto:[...external].filter(id => !local.has(id)).length,
    nationality:sum(profiles,row => row.nationalities?.length),
    displayCountry:sum(profiles,row => row.country),
    birthCountry:sum(profiles,row => row.birthCountry), birthDate:sum(profiles,row => row.born),
    originalName:sum(profiles,row => row.nameOriginal), koreanLabel:sum(profiles,row => row.nameKo && row.nameKo !== row.nameOriginal),
    representativeTeam:sum(profiles,row => row.nationalTeams?.length),
    clubHistory:sum(profiles,row => clubSeason(row) || row.clubCareer?.spells?.length || row.earlyCareer?.spells?.length),
    sourcedClubSpells:sum(profiles,row => row.clubCareer?.spells?.length || row.earlyCareer?.spells?.length)
  },
  managers:{
    total:managers.length, photo:sum(managers,row => row.portrait?.image),
    nationality:sum(managers,row => row.nationalities?.length), birthDate:sum(managers,row => row.born),
    originalName:sum(managers,row => row.nameOriginal), koreanLabel:sum(managers,row => row.nameKo && row.nameKo !== row.nameOriginal),
    coachingHistory:Object.values(careers).filter(rows => rows.length).length,
    playerLink:sum(managers,row => row.playerId && Object.hasOwn(players,canonical(row.playerId)))
  },
  priorityPhotos:Object.fromEntries(Object.entries(groups).map(([group,ids]) => [group,{
    total:ids.size,withPhoto:[...ids].filter(id => covered.has(id)).length
  }]))
},null,2));
