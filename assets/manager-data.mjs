import {createJsonCache} from "./json-data.mjs?v=20261205-perf";
import {normalizeName} from "./archive.mjs?v=20261205-stability";

const readIndex = createJsonCache(5);
const readEdition = createJsonCache(3);
const load = path => readIndex("./data/" + path + ".json");

export const loadManagerDirectory = () => load("managers/index");
export const loadManagerEdition = (competition,season) => readEdition("./data/managers/" + competition + "-" + season + ".json");
export const loadManagerMaster = () => load("manager-master");

export function managerCompetitionRecords(edition) {
  const teams = new Map(), eligibleTeams = new Set(edition.eligibleTeams);
  const count = (match,side,teamType) => {
    const own = match[side];
    const i = side === "home" ? 0 : 1;
    const gf = match.score[i], ga = match.score[1-i], points = gf > ga ? 3 : gf === ga ? 1 : 0;
    for (const id of own.managers) {
      const key = own.team + ":" + id;
      if (!teams.has(key)) teams.set(key,{
        id,team:own.team,matches:0,w:0,d:0,l:0,gf:0,ga:0,points:0,
        shootoutWins:0,shootoutLosses:0,firstMatch:match.date,lastMatch:match.date,formations:new Map(),
        eligible:eligibleTeams.has(own.team),teamType
      });
      const record = teams.get(key);
      record.matches++;
      record[points === 3 ? "w" : points === 1 ? "d" : "l"]++;
      record.gf += gf;
      record.ga += ga;
      record.points += points;
      if (match.penalties) record[match.penalties[i] > match.penalties[1-i] ? "shootoutWins" : "shootoutLosses"]++;
      if (match.date < record.firstMatch) record.firstMatch = match.date;
      if (match.date > record.lastMatch) record.lastMatch = match.date;
      if (own.formation) record.formations.set(own.formation,(record.formations.get(own.formation) || 0) + 1);
    }
  };
  for (const match of edition.matches) {
    count(match,"home",edition.teamType);
    count(match,"away",edition.teamType);
  }
  return [...teams.values()].map(record => ({
    ...record, winRate:record.w/record.matches, pointsPerGame:record.points/record.matches,
    formations:[...record.formations].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]))
  }));
}

export const managerLink = id => "./managers.html?id=" + encodeURIComponent(id);

const nameCache = new WeakMap();
export function managerNameMatches(manager, query) {
  if (!nameCache.has(manager)) nameCache.set(manager,
    [manager.nameOriginal,manager.nameKo,...(manager.aliases || [])].map(normalizeName));
  return nameCache.get(manager).some(name => name.includes(query));
}

export function managerSearchRows(master,records) {
  return Object.entries(master).filter(([id]) => records[id]?.length).map(([id,manager]) => ({
    id,...manager,records:records[id]
  })).sort((a,b) => a.nameOriginal.localeCompare(b.nameOriginal,"en"));
}
export const loadManagerCoverage = () => load("managers/coverage");


export const loadManagerAssessments = () => load("manager-assessments");

export function managerHonors(world,{includeDrafts = false} = {}) {
  const accepted = status => status === "approved" || (includeDrafts && status === "draft_unapproved");
  const entries = new Map();
  for (const [season,edition] of Object.entries(world)) {
    if (!accepted(edition.status)) continue;
    for (const row of edition.rankings) {
      if (!["S","A+","A0","A","A-"].includes(row.tier) || row.status !== edition.status) continue;
      if (!entries.has(row.id)) entries.set(row.id,new Map());
      entries.get(row.id).set(season,{...row,season});
    }
  }
  const honors = [];
  for (const [id,seasons] of entries) {
    if (seasons.size < 5) continue;
    const tiers = {"S":0,"A+":0,"A":0,"A-":0};
    let bestManager = 0;
    for (const row of seasons.values()) {
      tiers[row.tier === "A0" ? "A" : row.tier]++;
      if (row.bestManager) bestManager++;
    }
    honors.push({id,seasons:[...seasons.values()].sort((a,b) => b.season.localeCompare(a.season)),bestManager,tiers});
  }
  return honors.sort((a,b) => b.seasons.length - a.seasons.length || b.bestManager - a.bestManager || a.id.localeCompare(b.id));
}
