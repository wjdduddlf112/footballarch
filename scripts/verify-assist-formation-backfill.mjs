import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {domestic, playerStats} from "../assets/archive.mjs";

const path = process.argv[2] || "audit/task04-assists-formations.json";
const ledger = JSON.parse(readFileSync(path));
const base = ledger.baseline;
const git = (...args) => execFileSync("git", args, {encoding:"utf8", maxBuffer:32*1024*1024});
const scopes = new Map();
function pair(file) {
  if (!scopes.has(file)) scopes.set(file, [
    JSON.parse(git("show", base + ":" + file)), JSON.parse(readFileSync(file))
  ]);
  return scopes.get(file);
}

const roster = new Set();
const lineup = new Set();
for (const change of ledger.assistsChanges) {
  const {id, edition, club, fields} = change;
  const [prior, after] = pair("data/" + edition + ".json");
  const player = prior.players.find(entry => entry.id === id);
  const updated = after.players.find(entry => entry.id === id);
  assert.equal(player?.club, club);
  const competition = edition.split("-")[0];
  const key = competition in domestic ? "leagueAssists" : "assists";
  const value = fields.assists;
  const unique = edition + "|" + id;
  const proofs = Object.entries(change.provenance);
  assert(proofs.length > 0, unique);
  const tables = proofs.filter(([method]) => method.endsWith("-table"));
  if (tables.length) {
    assert(value > 0, unique);
    assert.deepEqual(tables.map(([method]) => method).sort(), ["11footy-table", "transfermarkt-table"]);
  }
  assert(!roster.has(unique), unique);
  roster.add(unique);
  assert(Number.isInteger(value) && value >= 0, unique);
  assert.equal(playerStats(player, prior, competition).assists, undefined, unique);
  assert.equal(playerStats(updated, after, competition).assists, value, unique);
  if (Object.hasOwn(change, "prev")) assert.equal(player[key], change.prev, unique);
  player[key] = value;
  for (const [method, evidence] of proofs) {
    assert.equal(evidence.source, ledger.sources[method].source, unique);
    assert.equal(evidence.club, club, unique);
    assert.equal(evidence.values.assists, value, unique);
    assert(evidence.totals.appearances > 0 && evidence.totals.appearances <= evidence.clubGames, unique);
    assert(evidence.totals.starts <= evidence.totals.appearances, unique);
  }
  if (change.leagueAssistProvider) {
    assert(competition in domestic);
    player.leagueAssistProvider = change.leagueAssistProvider;
    player.leagueAssistSource = change.leagueAssistSource;
    assert(Object.values(change.provenance).some(proof => proof.source === player.leagueAssistSource));
  }
  if (change.currentReview) {
    const record = player.threeSeasonReview.records[prior.meta.season];
    assert.equal(record.assists ?? null, null);
    record.assists = value;
  }
  if (change.ueclSources) {
    const patch = prior.audit.ueclHistoricalPatch;
    const entity = patch.fieldSources["player:" + id] ??= {};
    assert.equal(entity["/assists"], undefined);
    const ids = Object.keys(change.ueclSources);
    assert(ids.every(sourceId => sourceId.startsWith("task04-")));
    Object.assign(patch.sources, change.ueclSources);
    entity["/assists"] = ids;
  }
  if (change.overlay) {
    prior.audit ??= {};
    prior.audit.playerStatisticsBackfill ??= {};
    const resolved = prior.audit.playerStatisticsBackfill.resolvedHeld ??= {};
    resolved[id] ??= {};
    resolved[id].assists = value;
    player.assistsProvider = change.assistsProvider;
  }
  if (!Array.isArray(player.sources)) {
    player.sources = Array.isArray(player.source) ? [...player.source] : player.source ? [player.source] : [];
  }
  for (const proof of Object.values(change.provenance)) {
    if (!player.sources.includes(proof.source)) player.sources.push(proof.source);
  }
}

for (const change of ledger.formationChanges) {
  const {edition, id, side, formation, provenance} = change;
  const [prior] = pair("data/managers/" + edition + ".json");
  const fixture = prior.matches.find(match => match.id === id);
  const unique = [edition, id, side].join("|");
  assert(!lineup.has(unique), unique);
  lineup.add(unique);
  assert(["home", "away"].includes(side), unique);
  assert.equal(fixture[side].team, change.team, unique);
  assert(prior.eligibleTeams.includes(change.team), unique);
  assert.equal(fixture.date, change.date, unique);
  assert.deepEqual(fixture.score, change.score, unique);
  assert(!fixture[side].formation, unique);
  assert.match(formation, /^\d(?:-\d){1,5}$/);
  assert.equal(formation.split("-").reduce((sum, n) => sum + Number(n), 0), 10);
  assert(ledger.sources[change.source].license);
  assert(Object.values(provenance).every(item => item.formation === formation && item.match));
  assert(provenance[change.source]?.match);
  Object.assign(fixture[side], {formation, formationSource: ledger.sources[change.source].source,
    formationSourceId: provenance[change.source].match});
}

for (const [file, [prior, after]] of scopes) assert.deepEqual(after, prior, file);
assert.equal(ledger.totals.assists.added, roster.size);
assert.equal(ledger.totals.startingFormation.added, lineup.size);
for (const field of ["assists", "startingFormation"]) {
  const values = ledger.totals[field];
  for (const name of Object.keys(values)) {
    assert.equal(Object.values(ledger.progress).reduce((sum, row) => sum + row[field][name], 0), values[name]);
  }
  assert.equal(values.missingBefore - values.added, values.missing);
}
console.log(`Verified ${roster.size} assists and ${lineup.size} starting formations in ${scopes.size} edition files.`);
