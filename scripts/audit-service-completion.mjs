import {execFileSync} from "node:child_process";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {archivedSelection,domestic,playerStats} from "../assets/archive.mjs";
import {managerHonors} from "../assets/manager-data.mjs";
import {aggregateWorld} from "../assets/hall-of-fame.mjs";

const read = path => JSON.parse(readFileSync("data/" + path + ".json"));
const run = script => JSON.parse(execFileSync(process.execPath,["scripts/" + script + ".mjs"]));
const profiles = run("audit-profile-coverage");
const coaches = read("manager-master");
const assessments = read("manager-assessments");
const totals = {}, states = {}, issues = [], editions = {};
function count(name,present) {
  const row = totals[name] ||= {total:0,registered:0};
  row.total++;
  if (present) row.registered++;
}
function status(field,value) {
  const values = states[field] ||= {};
  const key = typeof value === "string" && value ? value : "unspecified";
  values[key] = (values[key] || 0) + 1;
}
function check(value,type,edition,id,field) {
  if (!value) issues.push({type,edition,id,field});
}
for (const path of readdirSync("data").filter(p => /^(?:[a-z0-9]+-\d{4}-\d{2}|worldcup-\d{4})\.json$/.test(p)).sort()) {
  const key = path.slice(0,-5), competition = key.split("-")[0], data = read(key);
  const players = data.players || [], matches = data.matches || [];
  editions[key] = {players:players.length,matches:matches.length,status:data.meta.status || null};
  if (players.length) {
    const slots = archivedSelection(data);
    check(slots.length === 11 && new Set(slots.map(x => x.id)).size === 11,"best_xi_reference_or_size",key,null,"bestXi");
    count("bestXiEditions",slots.length === 11);
    if (Object.hasOwn(domestic,competition)) {
      const table = data.standings || [];
      count("domesticStandings",table.length > 0 && new Set(table.map(r=>r.club)).size === table.length);
    }
  }
  const seasonIds = new Set();
  for (const p of players) {
    check(!seasonIds.has(p.id),"duplicate_source_id",key,p.id,"id");
    seasonIds.add(p.id);
    status("playerReview",p.review);
    count("ratedPlayerRows",Boolean(p.tier && p.rank));
    count("playerRowsWithSources",Boolean(p.sources?.length || p.source));
    const stats = playerStats(p,data,competition);
    for (const field of ["appearances","starts","minutes","goals","assists","goalsConceded"]) {
      if (field !== "goalsConceded" || p.position === "GK") count(field,stats[field] != null);
    }
    check(!(stats.starts > stats.appearances),"starts_exceed_appearances",key,p.id,"starts");
    for (const field of ["appearances","starts","minutes","goals","assists","goalsConceded","leagueAppearances","leagueStarts","leagueMinutes","leagueGoals","leagueAssists","leagueGoalsConceded"])
      if (Number.isFinite(p[field])) check(p[field] >= 0,"negative_statistic",key,p.id,field);
  }
  const supplements = existsSync("data/scorers/" + path) ? read("scorers/" + key) : {};
  for (const game of matches) {
    const id = [game.date,game.home,game.away].join("|");
    const row = supplements[id];
    if (game.played === false || game.cancelled || !Number.isInteger(game.homeGoals) || !Number.isInteger(game.awayGoals)) continue;
    count("matchScorers",Boolean(row || game.goals?.length));
    if (row) {
      for (const side of ["home","away"]) check(row.goals.filter(goal => goal.team === game[side]).length === game[side+"Goals"],"scorer_score_conflict",key,id,side);
    }
  }
  if (existsSync("data/managers/" + path)) {
    const edition = read("managers/" + key);
    const eligible = new Set(edition.eligibleTeams);
    for (const game of edition.matches) for (const side of [game.home,game.away]) {
      if (!eligible.has(side.team)) continue;
      count("eligibleManagerTeamMatches",Boolean(side.managers.length));
      count("startingFormation",Boolean(side.formation));
      status("managerAssignment",side.verificationStatus || side.managerEvidence);
      for (const id of side.managers) check(Object.hasOwn(coaches,id),"unknown_manager",key,id,"managers");
    }
  }
}
const managerGroups = {hallOfFame:new Set(managerHonors(assessments.world).map(row=>row.id)),worldBestManager:new Set(),worldClassManager:new Set(),competitionBestManager:new Set()};
for (const [level,collection] of Object.entries({editions:assessments.editions,world:assessments.world})) {
  for (const [key,edition] of Object.entries(collection)) for (const row of edition.rankings || []) {
    status(level+"ManagerReview",row.status);
    check(Object.hasOwn(coaches,row.id),"unknown_assessed_manager",key,row.id,"rankings");
    count("managerRowsWithSources",Boolean(row.sources?.length));
    if (level === "world" && row.status === "approved" && edition.status === "approved") {
      if (row.bestManager) managerGroups.worldBestManager.add(row.id);
      if (["S","A+","A","A0","A-"].includes(row.tier)) managerGroups.worldClassManager.add(row.id);
    }
    if (level === "editions" && row.bestManager) managerGroups.competitionBestManager.add(row.id);
  }
}
for (const [key,row] of Object.entries(totals)) Object.assign(row,{missing:row.total-row.registered,percent:row.total ? +(100*row.registered/row.total).toFixed(2) : null});
const world = read("world-index");
const worldReviews = {};
for (const edition of Object.values(world.seasons)) for (const [key,n] of Object.entries(edition.reviewCoverage)) worldReviews[key] = (worldReviews[key] || 0)+n;
console.log(JSON.stringify({sourceCommit:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),profiles,
  managerPriorityPhotos:Object.fromEntries(Object.entries(managerGroups).map(([k,ids])=>[k,{total:ids.size,registered:[...ids].filter(id=>coaches[id]?.portrait?.image).length}])),
  totals,states,editions,worldReviews,inductedPlayers:aggregateWorld(world).inducted.length,
  emblems:run("audit-club-emblems"),issues},null,2));
