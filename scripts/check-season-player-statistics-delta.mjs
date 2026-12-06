import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import path from "node:path";

const ledgerPath = "audit/task02-player-statistics.json";
const fields = new Set(["appearances", "starts", "goals"]);

export function readPlayerStatisticsDelta(base, current) {
  function changedLedger(name) {
    const filename = path.join(current, name);
    if (!existsSync(filename)) return;
    const recorded = readFileSync(filename, "utf8");
    const previous = path.join(base, name);
    if (existsSync(previous) && readFileSync(previous, "utf8") === recorded) return;
    return JSON.parse(recorded);
  }
  const original = changedLedger(ledgerPath);
  const residual = changedLedger("audit/task02-r-player-statistics.json");
  if (!residual) return original;
  const initial = JSON.parse(readFileSync(path.join(current, ledgerPath), "utf8"));
  const held = new Map(initial.held.map(row => [row.edition + "|" + row.club + "|" + row.id, new Set(row.fields)]));
  const seen = new Set();
  for (const row of residual.changes) {
    const key = row.edition + "|" + row.club + "|" + row.id;
    assert(!seen.has(key), "duplicate TASK02-R change " + key);
    seen.add(key);
    for (const field of Object.keys(row.fields)) assert(held.get(key)?.has(field), "TASK02-R field was not originally held " + key + " " + field);
  }
  return {...(original || {changes: [], priorReferences: []}), residual};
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
  if (ledger.residual) {
    const changes = new Map();
    for (const row of ledger.residual.changes.filter(row => row.edition === edition)) {
      const player = players.get(row.id);
      assert.equal(player?.club, row.club, edition + " " + row.id);
      const key = row.id;
      changes.set(key, row.fields);
      const sources = new Set();
      for (const [field, value] of Object.entries(row.fields)) {
        assert(fields.has(field) && Number.isInteger(value) && value >= 0);
        assert.equal(player[field], row.before[field], edition + " TASK02-R baseline mismatch " + row.id + " " + field);
        assert(player[field] == null, "TASK02-R must not overwrite an existing value");
        const evidence = Object.values(row.provenance).filter(source => source.values[field] === value);
        assert(evidence.length, "TASK02-R missing field evidence");
        for (const source of evidence) {
          assert.match(source.source, /^https:\/\//);
          for (const url of source.sources || [source.source]) {
            assert.match(url, /^https:\/\//);
            sources.add(url);
          }
        }
        player[field] = value;
        expected.audit ??= {};
        expected.audit.playerStatisticsBackfill ??= {resolvedHeld: {}};
        expected.audit.playerStatisticsBackfill.resolvedHeld ??= {};
        expected.audit.playerStatisticsBackfill.resolvedHeld[row.id] ??= {};
        expected.audit.playerStatisticsBackfill.resolvedHeld[row.id][field] = value;
      }
      assert(player.starts == null || player.appearances == null || player.starts <= player.appearances);
      assert(player.appearances !== 0 || player.goals == null || player.goals === 0);
      if (!Array.isArray(player.sources)) player.sources = Array.isArray(player.source) ? [...player.source] : player.source ? [player.source] : [];
      for (const url of sources) if (!player.sources.includes(url)) player.sources.push(url);
    }
    for (const row of ledger.residual.currentAndLegacyReferences.filter(row => row.edition === edition)) {
      const player = players.get(row.id), values = changes.get(row.id);
      assert.equal(player?.club, row.club);
      assert(Number.isInteger(values?.appearances) && Number.isInteger(values?.starts));
      assert(["tierReason", "threeSeasonAssessment.rationale"].includes(row.path));
      const parts = row.path.split(".");
      const parent = parts.length === 1 ? player : player[parts[0]];
      const key = parts.at(-1);
      assert.equal(parent[key], row.before);
      const replacement = "본선 " + values.appearances + "경기 출전·" + values.starts + "회 선발 확인";
      const corrected = row.before.replace(/해당 시즌 전체 출전·선발량 별도 확인 필요|시즌 전체 선발량은 미확정/, replacement);
      assert.notEqual(corrected, row.before);
      assert.equal(row.after, corrected);
      parent[key] = corrected;
    }
    assert.equal(ledger.residual.priorReferences.length, 0, "TASK02-R prior-reference validation must be implemented before applying new prior references");
  }
  return expected;
}
