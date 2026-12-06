import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import path from "node:path";

const ledgerPath = "audit/task02-player-statistics.json";
const fields = new Set(["appearances", "starts", "goals"]);

export function readPlayerStatisticsDelta(base, current) {
  const filename = path.join(current, ledgerPath);
  if (!existsSync(filename)) return;
  const recorded = readFileSync(filename, "utf8");
  const previous = path.join(base, ledgerPath);
  if (existsSync(previous) && readFileSync(previous, "utf8") === recorded) return;
  return JSON.parse(recorded);
}

export function withPlayerStatisticsDelta(edition, data, ledger) {
  if (!ledger) return data;
  const expected = structuredClone(data);
  const players = new Map((expected.players || []).map(player => [player.id, player]));
  const previousAudit = expected.audit?.uclHistoricalPatch || expected.audit?.uelHistoricalPatch ||
    expected.audit?.ueclHistoricalPatch;
  for (const row of ledger.changes.filter(row => row.edition === edition)) {
    const player = players.get(row.id);
    assert.equal(player?.club, row.club, edition + " " + row.id);
    const held = new Set((previousAudit?.held || []).filter(entry =>
      entry.entity?.type === "player" && entry.entity.id === row.id).flatMap(entry => entry.fields));
    const sources = new Set();
    for (const [key, value] of Object.entries(row.fields)) {
      assert(fields.has(key) && Number.isInteger(value) && value >= 0);
      assert(player[key] == null || held.has(key), edition + " replaces an existing " + key);
      player[key] = value;
      const evidence = Object.values(row.provenance).filter(source => source.values[key] === value);
      assert(evidence.length, edition + " lacks " + key + " evidence");
      for (const source of evidence) {
        assert.match(source.source, /^https:\/\//);
        sources.add(source.source);
      }
      if (held.has(key)) {
        expected.audit ??= {};
        expected.audit.playerStatisticsBackfill ??= {resolvedHeld: {}};
        expected.audit.playerStatisticsBackfill.resolvedHeld[row.id] ??= {};
        expected.audit.playerStatisticsBackfill.resolvedHeld[row.id][key] = value;
      }
    }
    if (!Array.isArray(player.sources)) {
      player.sources = Array.isArray(player.source) ? [...player.source] : player.source ? [player.source] : [];
    }
    for (const source of sources) if (!player.sources.includes(source)) player.sources.push(source);
  }
  for (const row of ledger.priorReferences.filter(row => row.edition === edition)) {
    const player = players.get(row.id);
    const referencePath = row.path.replace(/^player\./, "").split(".");
    const record = referencePath.reduce((value, part) => {
      assert(Object.hasOwn(value, part), edition + " invalid season reference");
      return value[part];
    }, player);
    const original = ledger.changes.find(change =>
      change.edition === row.referenceEdition && change.id === row.referenceId && change.club === row.club);
    for (const [key, value] of Object.entries(row.fields)) {
      const field = key.replace(/^league([A-Z])/, (_, initial) => initial.toLowerCase());
      assert(fields.has(field) && original?.fields[field] === value);
      assert(record[key] == null || (field === "goals" && record[key] < 0));
      record[key] = value;
    }
  }
  return expected;
}
