import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {playerBucket} from "../assets/player-data.mjs";

const base="32df53f0f85d7463d16988d5a0987843f57827be";
const folder="audit/competition-tier-v3/";
const seasons=["2020-21","2021-22","2022-23"];
const sourcePins={"2020-21":"6896fbb6b9f5c79ef365b078db6eac9d86917ed1","2021-22":"76cb900a47ba3d96f6b7578f66bf6cff624c181d","2022-23":"f63d235a2d7dbed60a81581ffa43f00e466aa101"};
const checkpointPins={"2020-21":"f534c1e0b85337dbd6d1f6b865a183aae50fb4a0","2021-22":"efbde720cd802c62f6d9ef889fe0c97eeee03b32","2022-23":"add1376f7f3cdaee60589c7ffdda342ad82f2f88"};
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const top=t=>tiers.slice(0,4).includes(t);
function normalizeCheckpoint(raw){
 const j=JSON.parse(raw);assert.equal(j.status,"JUDGMENTS_COMPLETE_NOT_APPLIED");
 assert.equal(j.counts.held,0);assert.equal(j.counts.decided,j.rows.length);
 const decisions=j.rows.map(q=>({id:q.playerId,position:q.position,before:q.before,after:{tier:q.after.tier,group:q.after.major,rank:q.after.rank},reason:q.reason,status:q.status}));
 const season=j.rows[0].season;assert.ok(j.rows.every(q=>q.season===season));
 return {...j,season,decisions,summary:{topGained:decisions.filter(q=>!top(q.before.tier)&&top(q.after.tier)).map(q=>q.id),topLost:decisions.filter(q=>top(q.before.tier)&&!top(q.after.tier)).map(q=>q.id)}};
}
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
const report={schema:"football-archive-competition-tier-v3-application",status:"APPLIED_ON_WORK_BRANCH",base,scope:"Premier League 2020-21 through 2022-23",sourcePins,checkpointPins,seasons:{},worldEligibilityChanges:[],worldRatingsModified:false,worldSelectionsModified:false,hallOfFameModified:false};
const originals={},docs={},cps={};
const matrix={},distributionBefore={},distributionAfter={};
const counts={candidates:0,reviewed:0,held:0,unprocessed:0,unchangedTier:0,up:0,down:0,tierChanges:0,rankChanges:0,groupChanges:0,withinGroupChanges:0,topBefore:0,topAfter:0};
const wpath="data/world-index.json",oldWorld=read(wpath),world=structuredClone(oldWorld);
assert.deepEqual(oldWorld,JSON.parse(execFileSync("git",["show","origin/main:"+wpath],{maxBuffer:64*1024*1024})),"World baseline must match fetched main");
for(const season of seasons){
 const eid="premierleague-"+season,path="data/"+eid+".json", cpPath=folder+"pl-2020-21-2022-23/"+season+"-judgments.json";
 const raw=original(path),cpRaw=readFileSync(cpPath);
 assert.equal(blob(raw),sourcePins[season],path+" original blob");
 assert.equal(blob(cpRaw),checkpointPins[season],cpPath+" decision pin");
 const old=JSON.parse(raw),doc=read(path),cp=normalizeCheckpoint(cpRaw),pin=read("audit/evaluation-verified-source/"+eid+".json");
 assert.deepEqual(doc,old,path+" changed since evaluation");
 assert.equal(cp.status,"JUDGMENTS_COMPLETE_NOT_APPLIED");
 assert.equal(cp.baseSha,base);assert.equal(cp.sourceBlob,sourcePins[season]);assert.equal(cp.season,season);
 const decisions=new Map(cp.decisions.map(x=>[x.id,x]));
 assert.equal(decisions.size,cp.decisions.length);assert.equal(decisions.size,doc.players.length);
 const c=Object.fromEntries(Object.keys(counts).map(k=>[k,0]));
 const before={},after={},transitions={},changes=[],protectedPlayers={};
 for(const p of doc.players){
   const q=decisions.get(p.id);assert.ok(q&&q.reason&&q.status==="reviewed",p.id);
   assert.deepEqual([p.position,p.tier,p.rank],pin.players[p.id],p.id+" historical pin");
   assert.deepEqual([q.position,q.before.tier,q.before.rank],[p.position,p.tier,p.rank],p.id+" decision before");
   assert.equal(typeof p.assessmentRationale,"string",p.id+" original rationale");
   assert.ok(tiers.includes(q.after.tier)&&q.after.group===q.after.tier[0]&&Number.isInteger(q.after.rank),p.id);
   protectedPlayers[p.id]=hash(protect(p));
   c.candidates++;c.reviewed++;
   const t=p.tier,n=q.after.tier;
   c.topBefore+=Number(top(t));c.topAfter+=Number(top(n));
   before[t]=(before[t]||0)+1;after[n]=(after[n]||0)+1;const key=t+"→"+n;transitions[key]=(transitions[key]||0)+1;
   if(t!==n){c.tierChanges++;c[tiers.indexOf(n)<tiers.indexOf(t)?"up":"down"]++;c[t[0]===n[0]?"withinGroupChanges":"groupChanges"]++;}
   else c.unchangedTier++;
   if(p.rank!==q.after.rank)c.rankChanges++;
   if(t!==n||p.rank!==q.after.rank)changes.push({id:p.id,name:p.name,club:p.club,position:p.position,before:q.before,after:q.after,reason:q.reason,baseSha:base});
   p.tier=n;p.rank=q.after.rank;
   assert.equal(hash(protect(p)),protectedPlayers[p.id],p.id+" protected data");
 }
 for(const pos of new Set(doc.players.map(p=>p.position))){
  const rows=doc.players.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);
  rows.forEach((p,i)=>{assert.equal(p.rank,i+1);if(i)assert.ok(tiers.indexOf(rows[i-1].tier)<=tiers.indexOf(p.tier),p.id+" rank order");});
 }
 assert.deepEqual({...doc,players:old.players},old,"protected season fields");
 assert.equal(doc.bestXi.length,11);assert.equal(new Set(doc.bestXi.map(x=>x.playerId)).size,11);
 for(const x of doc.bestXi){const p=doc.players.find(p=>p.id===x.playerId),prior=old.players.find(p=>p.id===x.playerId);assert.ok(p&&top(p.tier));assert.equal(p.rank,prior.rank,x.playerId+" XI comparative rank changed");assert.equal(x.actualPosition,p.position);}
 const protectedSeason=hash({...old,players:undefined});
 report.seasons[season]={sourceFile:path,checkpoint:cpPath,counts:c,before,after,transitions,changes,protectedPlayers,protectedSeason,bestXiUnchanged:true};
 for(const k of Object.keys(counts))counts[k]+=c[k];
 for(const [k,v] of Object.entries(before))distributionBefore[k]=(distributionBefore[k]||0)+v;
 for(const [k,v] of Object.entries(after))distributionAfter[k]=(distributionAfter[k]||0)+v;
 for(const [k,v] of Object.entries(transitions))matrix[k]=(matrix[k]||0)+v;
 originals[season]=old;docs[season]=doc;cps[season]=cp;
 save(path,doc);
}
assert.deepEqual([counts.candidates,counts.reviewed,counts.tierChanges,counts.rankChanges,counts.up,counts.down,counts.groupChanges,counts.topBefore,counts.topAfter],[401,401,107,51,5,102,51,171,153]);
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
 world.meta.pendingCompetitionCandidateSync[eid]={...source,baselineCommit:base,sourceVersion:"competition-tier-v3",sourceApplicationLedger:folder+"premierleague-2020-2023-application.json",sourceSnapshotCommit:oldWorld.meta.baselineCommit,eligibleSourcePlayers:candidates.length,newlyEligibleSourcePlayers:added.length,removedEligibleSourcePlayers:removed.length,existingCandidateIdentityMatches:linked.length,linked,pending,removed,note:"Current PL source eligibility and rank; historical independent World ratings, candidate records, World Class, XI and Hall of Fame remain frozen. Separate snapshot metadata preserves their source version."};
 world.seasons[season].sourceEligibilityByCompetition??={};
 world.seasons[season].sourceEligibilityByCompetition.premierleague={sourceFile:"data/"+eid+".json",status:"competition_tier_v3_current_source_eligibility",sourceBaseCommit:base,sourceApplicationLedger:folder+"premierleague-2020-2023-application.json",snapshotSourceCommit:oldWorld.meta.baselineCommit,candidateCount:candidates.length,newlyQualifiedSourceIds:added,removedQualifiedSourceIds:removed.map(x=>x.sourceId),candidates};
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
save(folder+"premierleague-2020-2023-application.json",report);
console.log(JSON.stringify({counts,worldEligibilityChanges:report.worldEligibilityChanges.length}));
