import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {aggregateWorld,worldClassTiers,worldTiers} from '../assets/hall-of-fame.mjs';
import {readHistoricalWorld} from './world-history-snapshot.mjs';

const read = p => JSON.parse(readFileSync(p));
const hash = b => createHash('sha256').update(b).digest('hex');
const stable = fields => JSON.stringify(fields);
const key = (file,id,club) => stable([file,id,club]);
const seasons = Array.from({length:27},(_,i)=>`${1999+i}-${String((2000+i)%100).padStart(2,'0')}`);
const competitions = ['premierleague','laliga','seriea','bundesliga','ligue1','ucl','uel','uecl'];
const role = {GK:'GK',LB:'LB',LCB:'CB',RCB:'CB',RB:'RB',LDM:'DM',RDM:'CM',DM:'DM',LCM:'CM',RCM:'CM',CAM:'CAM',LAM:'LW',RAM:'RW',LW:'LW',RW:'RW',ST:'ST',LST:'ST',RST:'ST'};
const normTier = t => t === 'A0' ? 'A' : t;
const ledgerPath = 'audit/world-collection-v3-integration';
const rowFields = r => [r.primaryPosition,r.worldTier,r.worldPositionRank,r.worldClass];
const ixFields = r => [r.slot,r.x,r.y];

export function verifyWorldCollectionV3(w) {
  const m = w.meta.worldCollectionV3;
  const ledger = read(ledgerPath+'/release.json');
  assert.equal(m.version,3);
  assert.equal(m.baseCommit,ledger.baseCommit);
  const baseline = readHistoricalWorld(w);
  assert.deepEqual(Object.keys(ledger.seasonFingerprints).sort(),seasons);
  assert.deepEqual(Object.keys(ledger.historicalAudits).sort(),['audit/world-candidate-evidence-2-1-0.json.gz','audit/world-candidate-evidence-summary-2-1-0.json']);
  // Historical audits are immutable; the live data gets the independent gates below.
  for(const [path,checksum] of Object.entries(ledger.historicalAudits)){
    assert.equal(hash(readFileSync(path)),checksum,path+' historical audit');
  }
  const ratings = JSON.parse(gunzipSync(readFileSync('data/world-candidate-ratings.json.gz')));
  assert.deepEqual(ratings.columns,['playerId','primaryPosition','worldTier','worldPositionRank','estimateConfidence']);
  assert.deepEqual(Object.keys(w.seasons).sort(),seasons);
  assert.deepEqual(Object.keys(ratings.seasons).sort(),seasons);
  const collectionIndex=read('data/world-collection/index.json');
  assert.deepEqual(collectionIndex.seasons.map(s=>s.season).sort(),seasons);
  const counts={candidates:0,worldClass:0,sourceRows:0,bestXi:0};
  for(const season of seasons){
    const h = w.seasons[season];
    const byId=(a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0;
    const digest=hash(JSON.stringify([h.worldClass.status,
      h.candidates.map(x=>[x.playerId,...rowFields(x).slice(0,2),x.worldClass,x.worldPositionRank]).sort(byId),
      h.worldClass.rankings.map(x=>[x.playerId,x.position,x.tier,x.rank,x.club]).sort(byId),
      h.bestXi.status,h.bestXi.formation,h.bestXi.slots.map(x=>[x.slot,x.position,x.playerId,x.primaryPosition,x.club,x.x,x.y])]));
    assert.equal(digest,ledger.seasonFingerprints[season],season+' reviewed results fingerprint');
    const d = w.seasons[season], records = new Map(), expectedSources = new Map();
    const locked = baseline.seasons[season].bestXi;
    const ledgerSeason=read('audit/world-collection-v3-stage2/seasons/'+season+'.json');
    const expectedLedger=new Map(ledgerSeason.candidates.map(r=>[r.canonicalPlayerId,r]));
    const candidateMap=new Map(d.candidates.map(r=>[r.playerId,r]));
    assert.equal(candidateMap.size,d.candidates.length,season);
    assert.equal(candidateMap.size,expectedLedger.size,season+' stage 2');
    const collection=read('data/world-collection/'+season+'.json');
    assert.equal(collection.candidateCount,candidateMap.size);
    assert.equal(collection.candidates.length,candidateMap.size);
    const collectionRows=new Map(collection.candidates.map(r=>[r.canonicalPlayerId,r]));
    assert.equal(collectionRows.size,candidateMap.size);
    const gradeRows=new Map(ratings.seasons[season].map(([id,...fields])=>[id,fields]));
    assert.equal(ratings.seasons[season].length,candidateMap.size);
    assert.equal(gradeRows.size,candidateMap.size);
    const ranks=new Map(d.worldClass.rankings.map(r=>[r.playerId,r]));
    assert.equal(ranks.size,d.worldClass.rankings.length);
    const selectedByPosition=new Map();
    const rankOrder=new Map();
    for(const competition of competitions){
      const file=`data/${competition}-${season}.json`;
      if(competition==='uecl' && season<'2021-22')continue;
      const doc=read(file), clubs=new Set(doc.clubs.map(c=>c.id));
      for(const r of doc.players){
        if(!worldClassTiers.includes(normTier(r.tier)))continue;
        const k=key(file,r.id??r.playerId,r.club);
        assert(!expectedSources.has(k),k);
        assert(clubs.has(r.club),k);
        expectedSources.set(k,[normTier(r.tier),r.position,true]);
      }
    }
    for(const [id,c] of candidateMap){
      const fields=rowFields(c), src=expectedLedger.get(id), col=collectionRows.get(id);
      assert(src?.positions.includes(c.primaryPosition),season+' '+id+' primary position');
      assert(Object.hasOwn(w.players,id) && Object.hasOwn(ratings.players,id),season+' '+id+' identity');
      assert(worldTiers.includes(c.worldTier),season+' '+id+' tier');
      assert.equal(c.worldClass,worldClassTiers.includes(c.worldTier),season+' '+id+' eligibility');
      assert.deepEqual(gradeRows.get(id),[...fields.slice(0,3),null],season+' '+id+' compressed grade');
      const [entry]=col.existingWorldRatings;
      assert.equal(col.existingWorldRatings.length,1);
      assert.deepEqual([entry.id,entry.position,entry.tier,entry.rank],[id,...fields.slice(0,3)],season+' '+id+' collection rating');
      assert.equal(c.worldClass,ranks.has(id),season+' '+id+' worldClass subset');
      const items = rankOrder.get(c.primaryPosition)??[];
      items.push(c);rankOrder.set(c.primaryPosition,items);
      const expectedKeys=new Set(src.eligibleSources.map(r=>key(r.sourceFile,r.sourceId,r.teamId)));
      assert(expectedKeys.size>0 && expectedKeys.size===c.records.length,season+' '+id+' stage 2 links');
      for(const r of c.records){
        const k=key(r.file,r.id,r.teamId);
        assert(expectedKeys.delete(k) && !records.has(k),season+' '+id+' '+k);
        const value=[normTier(r.tier),r.position,r.qualified];
        assert.deepEqual(value,expectedSources.get(k),season+' '+id+' source '+k);
        records.set(k,value);
      }
      if(c.worldClass){
        const rank=ranks.get(id);
        assert.deepEqual([rank.position,rank.tier,rank.rank],fields.slice(0,3));
        const prior=selectedByPosition.get(rank.position)??[];
        prior.push(rank);selectedByPosition.set(rank.position,prior);
      }
    }
    assert.equal(records.size,expectedSources.size,season+' full source coverage');
    assert.equal(rankOrder.size,10);
    for(const group of rankOrder.values()){
      group.sort((a,b)=>a.worldPositionRank-b.worldPositionRank);
      group.forEach((r,i)=>{
        assert.equal(r.worldPositionRank,i+1);
        if(i)assert(worldTiers.indexOf(group[i-1].worldTier)<=worldTiers.indexOf(r.worldTier));
      });
    }
    assert.equal(d.bestXi.formation,locked.formation);
    assert.deepEqual(d.bestXi.slots.map(ixFields).map(stable).sort(),locked.slots.map(ixFields).map(stable).sort());
    const xiByRole=new Map(), xiIds = new Set();
    for(const x of d.bestXi.slots){
      const r=ranks.get(x.playerId);
      assert(r && r.position===role[x.slot] && r.position===x.primaryPosition && r.club===x.club,season+' '+x.slot);
      assert(!xiIds.has(x.playerId));xiIds.add(x.playerId);
      const items=xiByRole.get(r.position)??[];
      items.push(r.rank);xiByRole.set(r.position,items);
    }
    assert.equal(xiIds.size,11);
    for(const [pos,slots] of xiByRole){
      const ordered=selectedByPosition.get(pos).map(r=>r.rank).sort((a,b)=>a-b);
      assert.deepEqual(slots.sort((a,b)=>a-b),ordered.slice(0,slots.length),season+' '+pos+' XI order');
    }
    assert.deepEqual(d.reviewCoverage,{candidateCount:candidateMap.size,gradedCount:candidateMap.size,ungradedCount:0,worldClassCount:ranks.size,estimatedCount:0});
    counts.candidates+=candidateMap.size;counts.worldClass+=ranks.size;counts.sourceRows+=records.size;counts.bestXi+=xiIds.size;
  }
  const hof=aggregateWorld(w);
  const minimum=hof.minimumWorldClassSeasons;
  assert.equal(minimum,ledger.hallOfFamePolicy?.minimumWorldClassSeasons ?? 5);
  assert.deepEqual(hof.issues,[]);
  for(const r of hof.inducted){
    assert(r.entries.length>=minimum && r.induction===r.entries[minimum-1].season);
    assert.equal(new Set(r.entries.map(x=>x.season)).size,r.entries.length);
  }
  assert.equal(hof.inducted.length,hof.records.filter(r=>r.entries.length>=minimum).length);
  assert.equal(w.meta.assessmentCounts.hallOfFamePlayers,hof.inducted.length);
  assert.equal(w.meta.assessmentCounts.candidateRows,counts.candidates);
  assert.equal(w.meta.assessmentCounts.worldClassRows,counts.worldClass);
  assert.equal(w.meta.assessmentCounts.worldClassPlayers,hof.summary.worldClassPlayers);
  assert.equal(collectionIndex.totals.final,counts.candidates);
  assert.equal(collectionIndex.totals.eligibleSourceRows,counts.sourceRows);
  assert.equal(hof.summary.bestXiSelections,counts.bestXi);
  assert.equal(hof.summary.worldClassSelections,counts.worldClass);
  assert.deepEqual({...counts,hallOfFame:hof.inducted.length},ledger.totals);
  assert.equal(hash(JSON.stringify(hof.inducted)),ledger.hallOfFameSha256);
  return {...counts,hallOfFame:hof.inducted.length};
}
