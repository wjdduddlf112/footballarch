import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {playerStats} from "../assets/archive.mjs";

const ledger = JSON.parse(readFileSync("audit/task03-player-playing-time.json"));
const fields = new Set(["minutes", "goalsConceded"]);
const domestic = new Set(["premierleague", "laliga", "seriea", "bundesliga", "ligue1"]);
const base = process.argv[2] || ledger.baseline;
const git = (...args) => execFileSync("git", args, {encoding: "utf8", maxBuffer: 32 * 1024 * 1024});
const known = new Map();
const scopes = new Map();

function scope(edition) {
  if (!scopes.has(edition)) {
    const file = "data/" + edition + ".json";
    const before = JSON.parse(git("show", base + ":" + file));
    const actual = JSON.parse(readFileSync(file));
    scopes.set(edition, {
      before,
      actual,
      expectedPlayers: new Map(before.players.map(player => [player.id, player])),
      players: new Map(actual.players.map(player => [player.id, player]))
    });
  }
  return scopes.get(edition);
}

const history = data => data.audit?.uclHistoricalPatch || data.audit?.uelHistoricalPatch || data.audit?.ueclHistoricalPatch;
const normalizedField = key => key.replace(/^league([A-Z])/, (_, initial) => initial.toLowerCase());
const count = (rows, key) => rows.filter(row => Object.hasOwn(row.fields, key)).length;

for (const row of ledger.changes) {
  const {before, actual, expectedPlayers, players} = scope(row.edition);
  const expected = expectedPlayers.get(row.id);
  const player = players.get(row.id);
  const competition = row.edition.split("-")[0];
  assert.equal(expected?.club, row.club);
  assert.equal(player?.club, row.club);
  const originalStats = playerStats(expected, before, competition);
  const shown = playerStats(player, actual, competition);
  const held = new Set((history(before)?.held || []).filter(entry =>
    entry.entity?.type === "player" && entry.entity.id === row.id).flatMap(entry => entry.fields));
  const sources = new Set();
  for (const [key, value] of Object.entries(row.fields)) {
    const marker = [row.edition, row.id, key].join("|");
    assert(!known.has(marker), "Duplicate field " + marker);
    assert(fields.has(key) && Number.isInteger(value) && value >= 0, marker);
    assert.equal(originalStats[key], undefined, "Existing public value " + marker);
    assert.equal(shown[key], value, "Public value " + marker);
    if (key === "goalsConceded") assert.equal(player.position, "GK", marker);
    if (key === "minutes" && originalStats.appearances != null) {
      assert(value <= originalStats.appearances * (domestic.has(competition) ? 90 : 120), marker);
    }
    if (originalStats.appearances === 0) assert.equal(value, 0, marker);
    const storage = domestic.has(competition) ? "league" + key[0].toUpperCase() + key.slice(1) : key;
    expected[storage] = value;
    known.set(marker, value);
    const proofs = Object.values(row.provenance).filter(proof => proof.values[key] === value);
    assert(proofs.length > 0, "No proof " + marker);
    for (const proof of proofs) {
      assert.match(proof.source, /^https:\/\//);
      sources.add(proof.source);
    }
    if (held.has(key)) {
      before.audit.playerStatisticsBackfill ??= {};
      before.audit.playerStatisticsBackfill.resolvedHeld ??= {};
      before.audit.playerStatisticsBackfill.resolvedHeld[row.id] ??= {};
      before.audit.playerStatisticsBackfill.resolvedHeld[row.id][key] = value;
    }
  }
  if (!Array.isArray(expected.sources)) {
    expected.sources = Array.isArray(expected.source) ? [...expected.source] : expected.source ? [expected.source] : [];
  }
  for (const source of sources) if (!expected.sources.includes(source)) expected.sources.push(source);
}

for (const row of ledger.priorReferences) {
  const {expectedPlayers} = scope(row.edition);
  const player = expectedPlayers.get(row.id);
  const reference = row.path.replace(/^player\./, "").split(".").reduce((value, key) => value[key], player);
  assert.equal(row.referenceEdition.split("-").slice(1).join("-"), row.season);
  for (const [key, value] of Object.entries(row.fields)) {
    const source = [row.referenceEdition, row.referenceId, normalizedField(key)].join("|");
    assert.equal(reference[key] ?? undefined, undefined);
    assert.equal(known.get(source), value);
    reference[key] = value;
  }
}

const remaining = new Set();
for (const row of ledger.held) {
  const {actual, players} = scope(row.edition);
  const stats = playerStats(players.get(row.id), actual, row.edition.split("-")[0]);
  for (const field of row.fields) {
    const marker = [row.edition, row.id, field].join("|");
    assert(!remaining.has(marker) && !known.has(marker), marker);
    assert.equal(stats[field], undefined, "Held field became visible " + marker);
    remaining.add(marker);
  }
}

for (const [edition, {before, actual}] of scopes) assert.deepEqual(actual, before, edition);
for (const field of fields) {
  const added = count(ledger.changes, field);
  const held = ledger.held.filter(row => row.fields.includes(field)).length;
  assert.equal(added, ledger.added[field]);
  assert.equal(held, ledger.remaining[field]);
  assert.equal(added + held, ledger.baselineMissing[field]);
}
assert.equal(ledger.priorReferences.length, ledger.priorReferencesUpdated);
console.log(`Verified ${known.size} values and ${ledger.priorReferences.length} prior references across ${scopes.size} editions`);
