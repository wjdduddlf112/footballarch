import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {aggregateWorld, worldClassTiers} from '../assets/hall-of-fame.mjs';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const expected = Array.from({length: 27}, (_, index) => {
  const year = 1999 + index;
  return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
});
const base = read('data/world-index.json');
const range = db => Object.keys(db.seasons).filter(s => expected.includes(s)).sort();
assert.deepEqual(range(base), expected);

function verifyTotals(result) {
  assert.equal(new Set(result.inducted.map(r => r.id)).size, result.inducted.length);
  assert.equal(result.inducted.length, result.records.filter(r => r.worldClassCount >= 5).length);
  for (const record of result.records) {
    assert.equal(Object.values(record.tiers).reduce((a, b) => a + b, 0), record.worldClassCount);
    assert.equal(new Set(record.entries.map(row => row.season)).size, record.worldClassCount);
    assert.equal(new Set(record.bestXi.map(row => row.season)).size, record.bestXiCount);
    assert.equal(record.first, record.entries[0]?.season ?? null);
    assert.equal(record.last, record.entries.at(-1)?.season ?? null);
    assert.equal(record.induction, record.entries[4]?.season ?? null);
  }
  assert.equal(result.summary.bestXiSelections, result.summary.bestXiSeasons * 11);
  assert.equal(result.summary.worldClassSelections, result.records.reduce((sum, r) => sum + r.worldClassCount, 0));
}

function report(result) {
  const top = (which, count) => result[which].map(r => ({id: r.id, name: r.nameOriginal, count: r[count]}));
  return {
    ...result.summary,
    worldClassTop: top('worldClassTop', 'worldClassCount'),
    bestXiTop: top('bestXiTop', 'bestXiCount'),
    unavailable: result.seasonStatus.filter(s => s.worldClass !== 'approved' || s.bestXi !== 'approved'),
    issues: result.issues,
  };
}

const competitions = ['premierleague', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'ucl', 'uel', 'uecl'];
const competitionTiers = new Set(['S', 'A+', 'A', 'A0', 'A-']);
function verifySourceReferences(season, candidates) {
  assert.ok(Array.isArray(candidates) && candidates.length, season + ' candidates required');
  const source = new Map();
  const expectedQualified = new Map();
  const seen = new Set();
  const baseKey = (file, row) => [file, row.id ?? row.playerId, row.clubId ?? row.club].join('\t');
  for (const competition of competitions) {
    if (competition === 'uecl' && season < '2021-22') continue;
    const file = `data/${competition}-${season}.json`;
    const doc = read(file);
    const clubs = new Set(doc.clubs.map(row => row.id));
    for (const row of doc.players) {
      const key = baseKey(file, row);
      source.set(key, {tier: row.tier, club: row.club, clubKnown: clubs.has(row.club)});
      if (competitionTiers.has(row.tier)) expectedQualified.set(key, row);
    }
  }
  for (const entry of candidates) {
    assert.ok(Array.isArray(entry.records) && entry.records.some(r => r.qualified), entry.playerId + ' missing source tiers');
    for (const row of entry.records) {
      const key = baseKey(row.file, row);
      const original = source.get(key);
      assert.ok(original?.clubKnown, key + ' missing source player/club');
      assert.equal(row.tier, original.tier, key + ' source tier changed');
      assert.equal(row.qualified, competitionTiers.has(row.tier), key + ' eligibility flag');
      assert.ok(!seen.has(key), key + ' repeated candidate source row');
      seen.add(key);
    }
  }
  assert.ok([...expectedQualified.keys()].every(key => seen.has(key)), season + ' missing eligible source rows');
  return expectedQualified.size;
}

const result = aggregateWorld(base);
verifyTotals(result);
assert.deepEqual(result.issues, [], 'Approved WORLD structure');
for (const s of result.seasonStatus) if (s.worldClass === 'approved') verifySourceReferences(s.season, base.seasons[s.season].candidates);
console.log(JSON.stringify({approvedSource: report(result)}, null, 2));

const paths = process.argv.slice(2);
if (paths.length) {
  assert.equal(paths.length, 3, 'Supply all three draft exports');
  const drafts = {schemaVersion: 1, players: {}, seasons: {}};
  const identityConflicts = [];
  let sourceRows = 0, pending = 0, rawWorldClass = 0;
  for (const path of paths) {
    const segment = read(path);
    assert.equal(segment.status, 'draft_partial');
    for (const [id, bio] of Object.entries(segment.players)) {
      const prior = drafts.players[id];
      if (prior?.born && bio.born && prior.born !== bio.born) identityConflicts.push({id, dates: [prior.born, bio.born]});
      drafts.players[id] = bio.born || !prior ? bio : prior;
    }
    for (const [season, entry] of Object.entries(segment.seasons)) {
      assert.ok(!Object.hasOwn(drafts.seasons, season), season + ' repeated');
      assert.equal(entry.worldClass.status, 'draft_unapproved');
      assert.equal(entry.bestXi.status, 'draft_unapproved');
      const selected = new Set(entry.worldClass.rankings.map(row => row.playerId));
      const ids = new Set();
      assert.equal(selected.size, entry.worldClass.rankings.length, season + ' repeated selection ID');
      for (const row of entry.candidates) {
        assert.ok(!ids.has(row.playerId), season + ' repeated candidate ID');
        ids.add(row.playerId);
        if (row.worldTier === null) {
          pending++;
          assert.equal(row.worldClass, null);
        } else assert.equal(row.worldClass, worldClassTiers.includes(row.worldTier));
        assert.equal(selected.has(row.playerId), row.worldClass === true);
      }
      assert.ok([...selected].every(id => ids.has(id)), season + ' unknown selection ID');
      rawWorldClass += selected.size;
      sourceRows += verifySourceReferences(season, entry.candidates);
      drafts.seasons[season] = entry;
    }
  }
  assert.deepEqual(range(drafts), expected);
  assert.deepEqual(identityConflicts, [], 'Canonical ID birth-date conflicts');
  const provisional = aggregateWorld(drafts, {includeDrafts: true});
  verifyTotals(provisional);
  assert.equal(provisional.summary.bestXiSelections, 297);
  assert.equal(aggregateWorld(drafts).summary.inducted, 0);
  console.log(JSON.stringify({
    draftAudit: {
      sourceRows, pending, rawWorldClass, validatedDraftWC: provisional.summary.worldClassSelections,
      draftBestXiSlots: provisional.summary.bestXiSelections, provisionalIssues: provisional.issues,
      heldWorldClassSeasons: provisional.seasonStatus.filter(s => s.worldClass === 'held').map(s => s.season),
      approvedHallOfFamePromotions: 0,
    },
  }, null, 2));
}
