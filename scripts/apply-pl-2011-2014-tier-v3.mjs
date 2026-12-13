import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {playerBucket} from "../assets/player-data.mjs";

const base="6dcef2324bb37ff2c8edfb5945f4bbb3ba37de47";
const syncBase="32df53f0f85d7463d16988d5a0987843f57827be";
const folder="audit/competition-tier-reclassification-v3/";
const seasons=["2011-12","2012-13","2013-14"];
const sourcePins={"2011-12":"17bfd21957352027feed52b3f532b8c4910c94bc","2012-13":"bac4debe33c5f3c15bd707c45a0dc2d1da21afa9","2013-14":"d3368570ae5ef8253d3d0d1e035e7919e135eb0c"};
const checkpointPins={ledger:"afdb3482ffae27f71e13f62105e27f5dbc27befb",holds:"e27ec327933aaf6d8d62b6e8e32168143ce26ee8"};
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const top=t=>tiers.slice(0,4).includes(t);
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+"\n");
const original=p=>execFileSync("git",["show",base+":"+p],{maxBuffer:64*1024*1024});
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const protect=({tier,rank,...rest})=>rest;
const profileFor=(eid,p)=>{
 const key=eid+":"+p.id;
 const id=read("data/players/aliases/"+playerBucket(key)+".json")[key];
 assert.ok(id,key+" missing profile alias");
 const profile=read("data/players/profiles/"+playerBucket(id)+".json")[id];
 assert.ok(profile&&profile.born===p.born,key+" profile identity");
 const rec=profile.records.find(x=>x.competition==="premierleague"&&x.season===p.season&&x.sourceId===p.id);
 assert.ok(rec,key+" missing current source record");
 assert.deepEqual([rec.position,rec.tier,rec.rank,rec.top],[p.position,p.tier,p.rank,top(p.tier)],key+" generated record");
 return profile;
};
const report={schema:"football-archive-competition-tier-v3-application",status:"APPLIED_ON_WORK_BRANCH",base,scope:"Premier League 2011-12 through 2013-14",sourcePins,checkpointPins,seasons:{},worldEligibilityChanges:[],worldRatingsModified:false,worldSelectionsModified:false,hallOfFameModified:false};
const originals={},docs={},cps={};
const matrix={},distributionBefore={},distributionAfter={};
const counts={candidates:0,reviewed:0,held:0,unprocessed:0,unchangedTier:0,up:0,down:0,tierChanges:0,rankChanges:0,groupChanges:0,withinGroupChanges:0,topBefore:0,topAfter:0};

const ledgerPath=folder+"premierleague-2011-2014-consolidated-ledger.json",holdPath=folder+"premierleague-2011-2014-holds-fresh-research.json";
assert.equal(blob(readFileSync(ledgerPath)),checkpointPins.ledger);
assert.equal(blob(readFileSync(holdPath)),checkpointPins.holds);
const ledger=read(ledgerPath),follow=read(holdPath);
assert.equal(ledger.baseSha,base);assert.equal(follow.remainingHolds,0);assert.equal(follow.rows.length,10);
const wpath="data/world-index.json",oldWorld=read(wpath),world=structuredClone(oldWorld);
assert.deepEqual(oldWorld,JSON.parse(execFileSync("git",["show",syncBase+":"+wpath],{maxBuffer:64*1024*1024})));
for(const season of seasons){
 const eid="premierleague-"+season,path="data/"+eid+".json",raw=original(path),old=JSON.parse(raw),doc=read(path);
 assert.equal(blob(raw),sourcePins[season]);
 assert.deepEqual({...doc,players:old.players},old);
 const pin=read("audit/evaluation-verified-source/"+eid+".json");
 const rows=ledger.seasons[season].rows, map=new Map(rows.map(x=>[x.id,x]));
 const holds=new Map(follow.rows.filter(x=>x.season===season).map(x=>[x.id,x]));
 assert.equal(rows.length,map.size);assert.equal(map.size,old.players.length);assert.equal(doc.players.length,old.players.length);
 assert.equal(holds.size,rows.filter(x=>x.status==="hold").length);
 const c=Object.fromEntries(Object.keys(counts).map(k=>[k,0])),before={},after={},transitions={},changes=[],protectedPlayers={},gained=[],lost=[];
 const oldMap=new Map(old.players.map(p=>[p.id,p]));assert.equal(new Set(doc.players.map(p=>p.id)).size,doc.players.length);
 for(const p of doc.players){
  const q=map.get(p.id),prior=oldMap.get(p.id),h=holds.get(p.id);
  assert(q&&prior&&q.reason,p.id);assert.deepEqual(protect(p),protect(prior));
  assert.deepEqual([q.position,q.before.tier,q.before.rank],[prior.position,prior.tier,prior.rank]);assert.deepEqual([prior.position,prior.tier,prior.rank],pin.players[p.id]);
  if(h){assert.equal(q.status,"hold");assert.equal(h.status,"EDITORIAL_DECISION");assert(h.rationale&&h.sources.length);assert.equal(h.oldTier,prior.tier);assert.equal(h.oldRank,q.projectedRank);}
  else assert.equal(q.status,"individual_tier_judgment");
  const t=prior.tier,n=h?.newTier??q.after.tier,r=follow.changes.find(x=>x.id===p.id&&x.season===season)?.rank??q.projectedRank;
  assert.deepEqual([p.tier,p.rank],[n,r]);assert(tiers.includes(n));
  protectedPlayers[p.id]=hash(protect(p));c.candidates++;c.reviewed++;c.topBefore+=Number(top(t));c.topAfter+=Number(top(n));
  before[t]=(before[t]||0)+1;after[n]=(after[n]||0)+1;const key=t+"→"+n;transitions[key]=(transitions[key]||0)+1;
  if(t!==n){c.tierChanges++;c[tiers.indexOf(n)<tiers.indexOf(t)?"up":"down"]++;c[t[0]===n[0]?"withinGroupChanges":"groupChanges"]++;}else c.unchangedTier++;
  if(p.rank!==prior.rank)c.rankChanges++;
  if(t!==n||p.rank!==prior.rank)changes.push({id:p.id,position:p.position,before:q.before,after:{tier:n,rank:r},reason:h?.rationale??q.reason,baseSha:base});
  if(top(n)&&!top(t))gained.push(p.id);if(top(t)&&!top(n))lost.push(p.id);
 }
 for(const pos of new Set(doc.players.map(p=>p.position))){const a=doc.players.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);a.forEach((p,i)=>{assert.equal(p.rank,i+1);if(i)assert(tiers.indexOf(a[i-1].tier)<=tiers.indexOf(p.tier));});}
 assert.deepEqual(doc.bestXi,old.bestXi);
 report.seasons[season]={sourceFile:path,counts:c,before,after,transitions,changes,protectedPlayers,protectedSeason:hash({...old,players:undefined}),bestXiUnchanged:true};
 for(const k of Object.keys(counts))counts[k]+=c[k];
 for(const [k,v] of Object.entries(before))distributionBefore[k]=(distributionBefore[k]||0)+v;
 for(const [k,v] of Object.entries(after))distributionAfter[k]=(distributionAfter[k]||0)+v;
 for(const [k,v] of Object.entries(transitions))matrix[k]=(matrix[k]||0)+v;
 originals[season]=old;docs[season]=doc;cps[season]={summary:{topGained:gained,topLost:lost}};
}
assert.deepEqual([counts.candidates,counts.reviewed,counts.held,counts.tierChanges,counts.up,counts.down,counts.topBefore,counts.topAfter],[401,401,0,34,7,27,167,162]);
execFileSync("node",["scripts/build-player-directory.mjs"],{stdio:"inherit"});
world.meta.competitionCandidateSourceSnapshots ??= {};
for(const season of seasons){
 const eid="premierleague-"+season, old=originals[season],doc=docs[season],cp=cps[season];
 const oldById=new Map(old.players.map(p=>[p.id,p]));
 const source=oldWorld.meta.pendingCompetitionCandidateSync[eid];
 assert.equal(source.eligibleSourcePlayers,old.players.filter(p=>top(p.tier)).length);
 assert.ok(!world.meta.competitionCandidateSourceSnapshots[eid],"existing v3 snapshot");
 const oldLinked=new Map(source.linked.map(x=>[x.sourceId,x])),oldPending=new Map(source.pending.map(x=>[x.sourceId,x]));
 assert.equal(oldLinked.size+oldPending.size,source.eligibleSourcePlayers);
 const snapshot=oldWorld.seasons[season].candidates;
 const snapshotBySource=new Map();
 for(const candidate of snapshot)for(const r of candidate.records.filter(r=>r.competition==="premierleague")){
  const oldP=oldById.get(r.id);
  assert.ok(oldP&&oldP.club===(r.club??r.teamId)&&r.tier===oldP.tier&&r.qualified===top(oldP.tier),r.id+" frozen source");
  assert.ok(!snapshotBySource.has(r.id),r.id+" duplicate snapshot source");
  snapshotBySource.set(r.id,candidate.playerId);
 }
 for(const p of old.players.filter(p=>top(p.tier)))assert.ok(snapshotBySource.has(p.id),p.id+" snapshot coverage");
 const linked=[],pending=[],removed=[],added=[],candidates=[];
 for(const p of doc.players){
  const before=oldById.get(p.id), prior=oldLinked.get(p.id)??oldPending.get(p.id);
  if(top(before.tier)){
   assert.ok(prior,p.id+" prior source eligibility");
   assert.deepEqual([prior.club,prior.position,prior.competitionTier,prior.competitionRank,prior.qualified],[before.club,before.position,before.tier,before.rank,true]);
  }
  if(!top(before.tier)&&!top(p.tier))continue;
  const profile=profileFor(eid,p),worldId=snapshotBySource.get(p.id)??null;
  if(top(p.tier)){
   const isNew=!top(before.tier);
   if(isNew){
     assert.ok(!prior&&worldId&&snapshotBySource.get(p.id)===worldId,p.id+" new source has existing World identity");
     const other=profile.records.filter(r=>r.season===season&&r.competition!=="premierleague"&&r.competition!=="worldcup"&&top(r.tier)).map(r=>({competition:r.competition,sourceId:r.sourceId,clubId:r.teamId,tier:r.tier,rank:r.rank}));
     assert.ok(other.length,p.id+" existing qualified alternative source");
     const frozen=snapshot.find(x=>x.playerId===worldId);
     assert.ok(frozen.records.some(r=>r.competition!=="premierleague"&&r.qualified),p.id+" other frozen qualification");
     added.push(p.id);
     report.worldEligibilityChanges.push({season,id:p.id,name:p.name,club:p.club,profileId:profile.id,worldSnapshotId:worldId,before:{tier:before.tier,rank:before.rank,qualified:false},after:{tier:p.tier,rank:p.rank,qualified:true},otherQualifiedCompetitionSources:other,retainsOtherCompetitionEligibility:true,independentWorldEvaluation:"preserved_for_separate_integration"});
   }else assert.ok(prior,p.id+" missing prior qualification");
   const row={...(prior??{sourceId:p.id,nameOriginal:p.nameOriginal,born:p.born,club:p.club,position:p.position,worldId,status:"linked_existing_world_rating_unchanged"}),competitionTier:p.tier,competitionRank:p.rank,qualified:true,newlyEligible:isNew,profileId:profile.id,worldSnapshotId:worldId};
   (isNew||oldLinked.has(p.id)?linked:pending).push(row);
   candidates.push({profileId:profile.id,sourceId:p.id,clubId:p.club,position:p.position,tier:p.tier,rank:p.rank,qualified:true});
  }else{
   const other=profile.records.filter(r=>r.season===season&&r.competition!=="premierleague"&&r.competition!=="worldcup"&&top(r.tier)).map(r=>({competition:r.competition,sourceId:r.sourceId,clubId:r.teamId,tier:r.tier,rank:r.rank}));
   const item={sourceId:p.id,nameOriginal:p.nameOriginal,born:p.born,club:p.club,position:p.position,competitionTier:p.tier,competitionRank:p.rank,qualified:false,profileId:profile.id,worldSnapshotId:worldId,otherQualifiedCompetitionSources:other,retainsOtherCompetitionEligibility:other.length>0};
   removed.push(item);
   report.worldEligibilityChanges.push({season,id:p.id,name:p.name,club:p.club,profileId:profile.id,worldSnapshotId:worldId,before:{tier:before.tier,rank:before.rank,qualified:true},after:{tier:p.tier,rank:p.rank,qualified:false},otherQualifiedCompetitionSources:other,retainsOtherCompetitionEligibility:other.length>0,independentWorldEvaluation:"preserved_for_separate_integration"});
  }
 }
 assert.equal(candidates.length,doc.players.filter(p=>top(p.tier)).length);
 assert.deepEqual([...added].sort(),[...cp.summary.topGained].sort());assert.equal(removed.length,cp.summary.topLost.length);assert.deepEqual(removed.map(x=>x.sourceId).sort(),[...cp.summary.topLost].sort());
 world.meta.competitionCandidateSourceSnapshots[eid]={snapshotSourceCommit:oldWorld.meta.baselineCommit,preV3SourceCommit:base,previousSync:source,previousEligibility:oldWorld.seasons[season].sourceEligibilityByCompetition?.premierleague??null,independentEvaluationStatus:"frozen_until_separate_world_integration"};
 world.meta.pendingCompetitionCandidateSync[eid]={...source,baselineCommit:base,sourceVersion:"competition-tier-v3",sourceApplicationLedger:folder+"premierleague-2011-2014-application.json",sourceSnapshotCommit:oldWorld.meta.baselineCommit,eligibleSourcePlayers:candidates.length,newlyEligibleSourcePlayers:added.length,removedEligibleSourcePlayers:removed.length,existingCandidateIdentityMatches:linked.length,linked,pending,removed,note:"Current PL source eligibility and rank; historical independent World ratings, candidate records, World Class, XI and Hall of Fame remain frozen. Separate snapshot metadata preserves their source version."};
 world.seasons[season].sourceEligibilityByCompetition??={};
 world.seasons[season].sourceEligibilityByCompetition.premierleague={sourceFile:"data/"+eid+".json",status:"competition_tier_v3_current_source_eligibility",sourceBaseCommit:base,sourceApplicationLedger:folder+"premierleague-2011-2014-application.json",snapshotSourceCommit:oldWorld.meta.baselineCommit,candidateCount:candidates.length,newlyQualifiedSourceIds:added,removedQualifiedSourceIds:removed.map(x=>x.sourceId),candidates};
 assert.deepEqual(world.seasons[season].candidates,oldWorld.seasons[season].candidates);
 assert.deepEqual(world.seasons[season].worldClass,oldWorld.seasons[season].worldClass);assert.deepEqual(world.seasons[season].bestXi,oldWorld.seasons[season].bestXi);
 report.seasons[season].worldSync={eligible:candidates.length,linked:linked.length,pending:pending.length,removed:removed.length,added:added.length,sourceSnapshotCommit:oldWorld.meta.baselineCommit};
}
assert.deepEqual(world.players,oldWorld.players);
for(const s of Object.keys(oldWorld.seasons))if(!seasons.includes(s))assert.deepEqual(world.seasons[s],oldWorld.seasons[s],s+" out-of-scope World data");
const sanitized=structuredClone(world);if(oldWorld.meta.competitionCandidateSourceSnapshots)sanitized.meta.competitionCandidateSourceSnapshots=oldWorld.meta.competitionCandidateSourceSnapshots;else delete sanitized.meta.competitionCandidateSourceSnapshots;
for(const s of seasons){const eid="premierleague-"+s;sanitized.meta.pendingCompetitionCandidateSync[eid]=oldWorld.meta.pendingCompetitionCandidateSync[eid];if(oldWorld.seasons[s].sourceEligibilityByCompetition?.premierleague)sanitized.seasons[s].sourceEligibilityByCompetition.premierleague=oldWorld.seasons[s].sourceEligibilityByCompetition.premierleague;else if(oldWorld.seasons[s].sourceEligibilityByCompetition)delete sanitized.seasons[s].sourceEligibilityByCompetition.premierleague;else delete sanitized.seasons[s].sourceEligibilityByCompetition;}
assert.deepEqual(sanitized,oldWorld,"unapproved World snapshot mutation");
save(wpath,world);
report.counts=counts;report.distributionBefore=distributionBefore;report.distributionAfter=distributionAfter;report.transitionMatrix=matrix;report.worldSnapshotCommit=oldWorld.meta.baselineCommit;
save(folder+"premierleague-2011-2014-application.json",report);
console.log(JSON.stringify({counts,worldEligibilityChanges:report.worldEligibilityChanges.length}));
