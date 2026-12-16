import assert from 'node:assert/strict';
import {test} from 'node:test';
import {aggregateWorld, rankHallRecords, compareHallTierCounts, hallTierCount, bindHallDialog} from '../assets/hall-of-fame.mjs';

const bio = (nameOriginal, born = '1988-01-20') => ({nameOriginal, nameKo: nameOriginal, born});
const season = year => `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
const slots = ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LCM', 'DM', 'RCM', 'LW', 'ST', 'RW'];
const slotPosition = ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'DM', 'CM', 'LW', 'ST', 'RW'];

export function fixture() {
  const players = {
    a: bio('Álex'),
    old: bio('Alejandro Álex'),
    b: bio('Bruno'),
    c: bio('Álex', '1989-01-20'),
    ...Object.fromEntries(slots.map((_, i) => ['p' + i, bio('Fixture ' + i)])),
  };
  const seasons = {};
  for (let year = 2017; year <= 2024; year++) {
    const entries = [];
    if (year !== 2019) entries.push([year < 2020 ? 'old' : 'a', year < 2020 ? 'CB' : 'DM', year >= 2022 ? 'S' : 'A-', year < 2020 ? 'Club A' : 'Club B']);
    if (year >= 2020) entries.push(['b', 'CM', year < 2023 ? 'A0' : 'A+', 'Club C']);
    entries.push(['c', 'CM', 'B+', 'Club C']);
    const selected = entries.filter(([, , tier]) => tier !== 'B+');
    const active = year === 2018 || year === 2024;
    seasons[season(year)] = {
      candidates: entries.map(([playerId, primaryPosition, worldTier]) => ({
        playerId, primaryPosition, worldTier, worldClass: worldTier !== 'B+',
      })),
      worldClass: {status: 'approved', rankings: selected.map(([playerId, position, tier, club]) => ({playerId, position, tier, club, rank: 1}))},
      bestXi: active ? {status: 'approved', formation: '4-3-3', slots: slots.map((slot, i) => ({
        playerId: i === 6 ? (year === 2018 ? 'old' : 'a') : 'p' + i,
        slot, position: slot, primaryPosition: slotPosition[i],
        club: i === 6 && year === 2018 ? 'Club A' : 'Club B',
        x: [50, 15, 38, 62, 85, 24, 50, 76, 24, 50, 76][i],
        y: [89, 71, 71, 71, 71, 45, 51, 45, 15, 12, 15][i],
      }))} : {status: 'not_started', formation: null, slots: []},
    };
  }
  return {schemaVersion: 1, players, seasons, playerAliases: {old: {playerId: 'a', evidence: 'Verified prior registration'}}};
}

test('counts five distinct seasons across a gap and keeps XI independent', () => {
  const result = aggregateWorld(fixture());
  const [alex, bruno] = result.inducted;
  assert.deepEqual(result.issues, []);
  assert.equal(alex.id, 'a');
  assert.equal(alex.worldClassCount, 7);
  assert.equal(alex.bestXiCount, 2);
  assert.deepEqual(alex.tiers, {S: 3, 'A+': 0, A: 0, 'A-': 4});
  assert.equal(alex.first, '2017-18');
  assert.equal(alex.last, '2024-25');
  assert.equal(alex.induction, '2022-23');
  assert.equal(alex.afterInduction, 2);
  assert.equal(alex.longestStreak, 5);
  assert.deepEqual(alex.byPosition, {CB: 2, DM: 5});
  assert.deepEqual(alex.clubs, ['Club A', 'Club B']);
  assert.equal(alex.position, 'DM');
  assert.equal(alex.bestTier, 'S');
  assert.equal(bruno.induction, '2024-25');
  assert.equal(bruno.bestXiCount, 0);
  assert.equal(result.summary.worldClassPlayers, 2);
  assert.equal(result.summary.bestXiSelections, 22);
  assert.ok(result.bestXiTop.some(record => record.worldClassCount === 0));
  assert.ok(!result.records.some(record => record.id === 'c'));
  assert.deepEqual(aggregateWorld(fixture()), result);
});

test('further seasons and source corrections update qualifications automatically', () => {
  const db = fixture();
  db.seasons['2024-25'].worldClass.status = 'draft_unapproved';
  assert.deepEqual(aggregateWorld(db).inducted.map(record => record.id), ['a']);
  assert.deepEqual(aggregateWorld(db, {includeDrafts: true}).inducted.map(record => record.id), ['a', 'b']);
  db.seasons['2025-26'] = structuredClone(fixture().seasons['2024-25']);
  assert.equal(aggregateWorld(db).inducted.find(record => record.id === 'b').induction, '2025-26');
});

test('holds unreconciled identities, duplicates and malformed slots', () => {
  const db = fixture();
  db.seasons['2024-25'].worldClass.rankings.push({...db.seasons['2024-25'].worldClass.rankings[0], playerId: 'old'});
  db.seasons['2024-25'].bestXi.slots[1].x = 95;
  const result = aggregateWorld(db);
  assert.deepEqual(result.issues.map(issue => issue.code), ['duplicate_world_class_selection', 'invalid_xi_pitch_layout']);
  assert.equal(result.seasonStatus.at(-1).worldClass, 'held');
  assert.equal(result.seasonStatus.at(-1).bestXi, 'held');
  delete db.playerAliases.old;
  db.players.old.nameOriginal = 'Alex';
  assert.ok(aggregateWorld(db).issues.some(issue => issue.code === 'identity_needs_reconciliation'));
  db.playerAliases.old = {playerId: 'c', evidence: 'Same given name'};
  assert.ok(aggregateWorld(db).issues.some(issue => issue.code === 'unverified_alias'));
});

test('separates selected tiers, excluded tiers and unresolved grades', () => {
  const db = fixture();
  db.seasons['2024-25'].candidates[0].worldTier = 'B+';
  assert.ok(aggregateWorld(db).issues.some(issue => issue.code === 'invalid_candidate_evaluation'));
  db.seasons['2024-25'].candidates[0].worldTier = 'S';
  db.seasons['2024-25'].worldClass.rankings.shift();
  assert.ok(aggregateWorld(db).issues.some(issue => issue.code === 'missing_world_class_selection'));
});

test('default order uses S, A+, A, A- then XI and original name', () => {
  const entry = (id, nameOriginal, wc, tiers, bestXiCount) => ({
    id, nameOriginal, worldClassCount: wc, tiers: {S: tiers[0], 'A+': tiers[1], A: tiers[2], 'A-': wc - tiers[0] - tiers[1] - tiers[2]}, bestXiCount,
  });
  const entries = [
    entry('wc', 'Z', 7, [0, 0, 0], 0), entry('s', 'Z', 5, [1, 0, 0], 0),
    entry('a+', 'Z', 5, [0, 1, 0], 0), entry('a0', 'Z', 5, [0, 0, 1], 0),
    entry('xi', 'Z', 5, [0, 0, 0], 3), entry('z', 'Zulu', 5, [0, 0, 0], 0),
    entry('alex', 'Álex', 5, [0, 0, 0], 0),
  ];
  assert.deepEqual(entries.reverse().sort(rankHallRecords).map(r => r.id), ['s', 'a+', 'a0', 'wc', 'xi', 'alex', 'z']);
});

test('one S plus four A- outranks five A0, regardless of XI count', () => {
  const a = {id:'a',nameOriginal:'A',worldClassCount:5,tiers:{S:1,'A+':0,A0:0,'A-':4},bestXiCount:0};
  const b = {id:'b',nameOriginal:'B',worldClassCount:5,tiers:{S:0,'A+':0,A0:5,'A-':0},bestXiCount:5};
  assert.ok(rankHallRecords(a,b)<0);
  assert.ok(compareHallTierCounts({tiers:{S:0,'A+':0,A:2,'A-':3}},{tiers:{S:0,'A+':0,A:1,'A-':4}})<0);
  assert.match(hallTierCount('S',2),/tier-grade-s">2</);
  assert.match(hallTierCount('A0',2),/tier-grade-a">2</);
  assert.match(hallTierCount('A-',0),/hof-tier-zero">0</);
});
test('backdrop tap closes, inside click and drag do not', () => {
  const events = {};
  const dialog = {open:true, getBoundingClientRect:()=>({left:20,right:300,top:20,bottom:400}),
    addEventListener:(name,fn)=>events[name]=fn, close(){this.open=false;}};
  bindHallDialog(dialog);
  const inside={target:dialog,clientX:50,clientY:50}, outside={target:dialog,clientX:5,clientY:5};
  events.pointerdown(inside); events.click(inside); assert.equal(dialog.open,true);
  events.pointerdown(inside); events.click(outside); assert.equal(dialog.open,true);
  events.pointerdown(outside); events.click(outside); assert.equal(dialog.open,false);
});

test('six-season policy excludes a five-season player and credits the actual sixth selection', () => {
  const db = fixture();
  const legacy = aggregateWorld(db);
  db.meta = {hallOfFame:{minimumWorldClassSeasons:6}};
  const result = aggregateWorld(db);
  assert.equal(result.minimumWorldClassSeasons,6);
  assert.deepEqual(result.inducted.map(r=>r.id),['a']);
  assert.equal(result.inducted[0].induction,'2023-24');
  assert.equal(result.inducted[0].afterInduction,1);
  assert.equal(result.records.find(r=>r.id==='b').induction,null);
  assert.equal(result.summary.worldClassSelections,legacy.summary.worldClassSelections);
  assert.equal(result.summary.bestXiSelections,legacy.summary.bestXiSelections);
  db.meta.hallOfFame.minimumWorldClassSeasons = 0;
  assert.throws(()=>aggregateWorld(db),/threshold/);
});
