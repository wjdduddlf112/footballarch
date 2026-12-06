import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import path from "node:path";
import {task04AssistLedgerNames} from "./read-task04-assist-ledgers.mjs";

const ledgerFields = new Map([
  ["audit/task02-player-statistics.json", new Set(["appearances", "starts", "goals"])],
  ["audit/task03-player-playing-time.json", new Set(["minutes", "goalsConceded"])]
]);

function parseLedger(text) {
  const data = JSON.parse(text);
  return {...data, changes: data.assistsChanges ?? data.changes, priorReferences: data.priorReferences ?? []};
}

export function readPlayerStatisticsDelta(base, current) {
  const assistFields = task04AssistLedgerNames(path.join(current, "audit"))
    .map(file => [path.join("audit", file), new Set(["assists"])]);
  return [...ledgerFields, ...assistFields].flatMap(([filename, fields]) => {
    const active = path.join(current, filename);
    if (!existsSync(active)) return [];
    const recorded = readFileSync(active, "utf8");
    const previous = path.join(base, filename);
    const next = parseLedger(recorded);
    if (existsSync(previous)) {
      const previousText = readFileSync(previous, "utf8");
      if (previousText === recorded) return [];
      const prior = parseLedger(previousText);
      // A cumulative ledger retains the original baseline and appends new rows.
      // Verify its exact prefix before replaying only the new delta against PR base.
      if (prior.baseline === next.baseline &&
          Array.isArray(prior.changes) && Array.isArray(next.changes) &&
          Array.isArray(prior.priorReferences) && Array.isArray(next.priorReferences)) {
        assert.deepEqual(next.changes.slice(0, prior.changes.length), prior.changes,
          filename + " modified already applied changes");
        assert.deepEqual(next.priorReferences.slice(0, prior.priorReferences.length), prior.priorReferences,
          filename + " modified already applied prior references");
        return [{...next, fields, changes: next.changes.slice(prior.changes.length),
          priorReferences: next.priorReferences.slice(prior.priorReferences.length)}];
      }
    }
    return [{...next, fields}];
  });
}

export function withPlayerStatisticsDelta(edition, data, ledgers) {
  return ledgers.reduce((current, ledger) => applyLedger(edition, current, ledger), data);
}

function applyLedger(edition, data, ledger) {
  const {fields} = ledger;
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
      assert(player[key] == null || held.has(key) || (key === "assists" && player[key] === value), edition + " replaces an existing " + key);
      player[key] = value;
      const evidence = Object.values(row.provenance).filter(source => source.values[key] === value);
      assert(evidence.length, edition + " lacks " + key + " evidence");
      for (const source of evidence) {
        assert.match(source.source, /^https:\/\//);
        sources.add(source.source);
      }
      if (held.has(key) || (key === "assists" && row.overlay)) {
        expected.audit ??= {};
        expected.audit.playerStatisticsBackfill ??= {resolvedHeld: {}};
        expected.audit.playerStatisticsBackfill.resolvedHeld[row.id] ??= {};
        expected.audit.playerStatisticsBackfill.resolvedHeld[row.id][key] = value;
      }
    }
    if (row.assistsProvider) {
      assert(fields.has("assists") && row.overlay);
      assert(player.assistsProvider == null || player.assistsProvider === row.assistsProvider);
      player.assistsProvider = row.assistsProvider;
    }
    if (row.ueclSources) {
      assert(fields.has("assists") && edition.startsWith("uecl-"));
      const patch = expected.audit.ueclHistoricalPatch;
      Object.assign(patch.sources, row.ueclSources);
      const fieldsForPlayer = patch.fieldSources["player:" + row.id] ??= {};
      assert.equal(fieldsForPlayer["/assists"], undefined);
      fieldsForPlayer["/assists"] = Object.keys(row.ueclSources);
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
