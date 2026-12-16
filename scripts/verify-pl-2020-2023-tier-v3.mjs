import {readHistoricalWorld} from "./world-history-snapshot.mjs";
import {recordsAt,sourceAt} from "./historical-competition-source.mjs";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {playerBucket} from "../assets/player-data.mjs";
function normalizeCheckpoint(raw){
 const j=JSON.parse(raw);assert.equal(j.status,"JUDGMENTS_COMPLETE_NOT_APPLIED");
 assert.equal(j.counts.held,0);assert.equal(j.counts.decided,j.rows.length);
 const decisions=j.rows.map(q=>({id:q.playerId,position:q.position,before:q.before,after:{tier:q.after.tier,group:q.after.major,rank:q.after.rank},reason:q.reason,status:q.status}));
 const season=j.rows[0].season;assert.ok(j.rows.every(q=>q.season===season));
 return {...j,season,decisions,summary:{topGained:decisions.filter(q=>!top(q.before.tier)&&top(q.after.tier)).map(q=>q.id),topLost:decisions.filter(q=>top(q.before.tier)&&!top(q.after.tier)).map(q=>q.id)}};
}
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const folder="audit/competition-tier-v3/";
const reportPath=folder+"premierleague-2020-2023-application.json";
const seasons=["2020-21","2021-22","2022-23"];
const base="32df53f0f85d7463d16988d5a0987843f57827be";
const sourcePins={"2020-21":"6896fbb6b9f5c79ef365b078db6eac9d86917ed1","2021-22":"76cb900a47ba3d96f6b7578f66bf6cff624c181d","2022-23":"f63d235a2d7dbed60a81581ffa43f00e466aa101"};
const checkpointPins={"2020-21":"f534c1e0b85337dbd6d1f6b865a183aae50fb4a0","2021-22":"efbde720cd802c62f6d9ef889fe0c97eeee03b32","2022-23":"add1376f7f3cdaee60589c7ffdda342ad82f2f88"};
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"],top=t=>tiers.slice(0,4).includes(t);
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const gitBlob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const protect=({tier,rank,...rest})=>rest;
export const hasPL2020V3=s=>seasons.includes(s)&&existsSync(reportPath);
function verify(s,manifest,doc,world){
 assert(hasPL2020V3(s));
 const eid="premierleague-"+s,cpPath=folder+"pl-2020-21-2022-23/"+s+"-judgments.json",raw=readFileSync(cpPath),cp=normalizeCheckpoint(raw),report=read(reportPath),a=report.seasons[s];
 assert.equal(gitBlob(raw),checkpointPins[s],eid+" checkpoint pin");
 assert.equal(report.schema,"football-archive-competition-tier-v3-application");assert.equal(report.status,"APPLIED_ON_WORK_BRANCH");
 assert.equal(report.base,base);assert.deepEqual(report.sourcePins,sourcePins);assert.deepEqual(report.checkpointPins,checkpointPins);
 assert.equal(report.worldRatingsModified,false);assert.equal(report.worldSelectionsModified,false);assert.equal(report.hallOfFameModified,false);
 assert.equal(cp.baseSha,base);assert.equal(cp.sourceBlob,sourcePins[s]);assert.equal(cp.season,s);
 const map=new Map(cp.decisions.map(r=>[r.id,r]));
 assert.equal(map.size,cp.decisions.length);assert.equal(map.size,doc.players.length);assert.equal(map.size,Object.keys(manifest.players).length);
 assert.equal(a.checkpoint,cpPath);assert.equal(a.sourceFile,"data/"+eid+".json");
 assert.equal(a.protectedSeason,hash({...doc,players:undefined}),eid+" protected season");
 assert.equal(Object.keys(a.protectedPlayers).length,doc.players.length);
 const counts={candidates:0,reviewed:0,held:0,unprocessed:0,unchangedTier:0,up:0,down:0,tierChanges:0,rankChanges:0,groupChanges:0,withinGroupChanges:0,topBefore:0,topAfter:0},before={},after={},transitions={},changes=[],lost=[],gained=[];
 const snapshotTiers=new Map();
 for(const p of doc.players){
  const q=map.get(p.id);assert.ok(q&&q.reason&&q.status==="reviewed",p.id);
  assert.deepEqual([q.position,q.before.tier,q.before.rank],manifest.players[p.id],p.id+" historical decision pin");
  assert.deepEqual([p.position,p.tier,p.rank],[q.position,q.after.tier,q.after.rank],p.id+" exact v3 decision");
  assert.ok(tiers.includes(q.before.tier)&&tiers.includes(p.tier)&&q.after.group===p.tier[0],p.id);
  assert.equal(a.protectedPlayers[p.id],hash(protect(p)),p.id+" protected source facts/evidence");
  assert.equal(typeof p.assessmentRationale,"string");
  const t=q.before.tier,n=p.tier;counts.candidates++;counts.reviewed++;counts.topBefore+=Number(top(t));counts.topAfter+=Number(top(n));
  before[t]=(before[t]||0)+1;after[n]=(after[n]||0)+1;const key=t+"→"+n;transitions[key]=(transitions[key]||0)+1;
  if(t!==n){counts.tierChanges++;counts[tiers.indexOf(n)<tiers.indexOf(t)?"up":"down"]++;counts[t[0]===n[0]?"withinGroupChanges":"groupChanges"]++;snapshotTiers.set(["data/"+eid+".json",p.id,p.club].join("\t"),t);}
  else counts.unchangedTier++;
  if(p.rank!==q.before.rank)counts.rankChanges++;
  if(t!==n||p.rank!==q.before.rank)changes.push({id:p.id,name:p.name,club:p.club,position:p.position,before:q.before,after:q.after,reason:q.reason,baseSha:base});
  if(top(t)&&!top(n))lost.push(p.id);
  if(!top(t)&&top(n))gained.push(p.id);
 }
 assert.deepEqual(a.counts,counts);assert.deepEqual(a.before,before);assert.deepEqual(a.after,after);assert.deepEqual(a.transitions,transitions);assert.deepEqual(a.changes,changes);
 for(const pos of new Set(doc.players.map(p=>p.position))){const rows=doc.players.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);rows.forEach((p,i)=>{assert.equal(p.rank,i+1);if(i)assert.ok(tiers.indexOf(rows[i-1].tier)<=tiers.indexOf(p.tier));});}
 assert.equal(a.bestXiUnchanged,true);assert.deepEqual(doc.bestXi.map(x=>[x.tacticalSlot,x.playerId]),manifest.xi);
 for(const x of doc.bestXi){const p=doc.players.find(p=>p.id===x.playerId);assert.ok(p&&top(p.tier));assert.equal(p.rank,map.get(p.id).before.rank);}
 // Validate separate current source qualification and frozen World assessment source records.
 const sync=world.meta.pendingCompetitionCandidateSync[eid],hist=world.meta.competitionCandidateSourceSnapshots[eid],elig=world.seasons[s].sourceEligibilityByCompetition.premierleague;
 assert.equal(sync.sourceVersion,"competition-tier-v3");assert.equal(sync.sourceApplicationLedger,reportPath);assert.equal(sync.baselineCommit,base);
 assert.equal(sync.sourceSnapshotCommit,world.meta.baselineCommit);assert.equal(hist.snapshotSourceCommit,world.meta.baselineCommit);assert.equal(hist.preV3SourceCommit,base);assert.equal(report.worldSnapshotCommit,world.meta.baselineCommit);
 const prev=[...hist.previousSync.linked,...hist.previousSync.pending],current=[...sync.linked,...sync.pending];
 assert.equal(prev.length,counts.topBefore);assert.equal(new Set(prev.map(x=>x.sourceId)).size,prev.length);
 assert.equal(current.length,counts.topAfter);assert.equal(new Set(current.map(x=>x.sourceId)).size,current.length);
 assert.equal(sync.eligibleSourcePlayers,current.length);assert.equal(sync.newlyEligibleSourcePlayers,gained.length);assert.equal(sync.existingCandidateIdentityMatches,sync.linked.length);
 assert.equal(elig.sourceBaseCommit,base);assert.equal(elig.snapshotSourceCommit,world.meta.baselineCommit);assert.equal(elig.sourceApplicationLedger,reportPath);assert.equal(elig.status,"competition_tier_v3_current_source_eligibility");
 assert.equal(elig.candidateCount,current.length);assert.equal(elig.candidates.length,current.length);assert.equal(new Set(elig.candidates.map(x=>x.sourceId)).size,current.length);
 assert.deepEqual([...elig.newlyQualifiedSourceIds].sort(),[...gained].sort());assert.deepEqual([...elig.removedQualifiedSourceIds].sort(),[...lost].sort());
 assert.equal(sync.removedEligibleSourcePlayers,lost.length);assert.deepEqual(sync.removed.map(x=>x.sourceId).sort(),[...lost].sort());
 const frozen=new Map();for(const entry of world.seasons[s].candidates)for(const r of entry.records.filter(r=>r.competition==="premierleague")){assert.ok(!frozen.has(r.id));frozen.set(r.id,{row:r,worldId:entry.playerId});}
 for(const p of doc.players){
  const q=map.get(p.id),old=prev.find(x=>x.sourceId===p.id),fr=frozen.get(p.id);
  if(top(q.before.tier)){assert.ok(old&&fr,p.id);assert.deepEqual([old.competitionTier,old.competitionRank,old.position,old.club,old.qualified],[q.before.tier,q.before.rank,p.position,p.club,true]);}
  if(fr)assert.deepEqual([fr.row.tier,fr.row.position,fr.row.club??fr.row.teamId,fr.row.qualified],[q.before.tier,p.position,p.club,top(q.before.tier)],p.id+" historical World source");
  if(!top(q.before.tier)&&!top(p.tier))continue;
  const key=eid+":"+p.id,profileId=read("data/players/aliases/"+playerBucket(key)+".json")[key],profile=read("data/players/profiles/"+playerBucket(profileId)+".json")[profileId];
  assert.ok(profile&&profile.born===p.born,p.id+" identity");
  const rec=profile.records.find(r=>r.competition==="premierleague"&&r.season===s&&r.sourceId===p.id);
  assert.deepEqual([rec?.tier,rec?.rank,rec?.position,rec?.top],[p.tier,p.rank,p.position,top(p.tier)],p.id+" current profile");
  if(top(p.tier)){
   const x=current.find(r=>r.sourceId===p.id),z=elig.candidates.find(r=>r.sourceId===p.id);
   assert.ok(x&&z,p.id);assert.deepEqual([x.competitionTier,x.competitionRank,x.position,x.club,x.qualified,x.profileId,x.worldSnapshotId],[p.tier,p.rank,p.position,p.club,true,profileId,fr.worldId]);
   assert.deepEqual([z.tier,z.rank,z.position,z.clubId,z.qualified,z.profileId],[p.tier,p.rank,p.position,p.club,true,profileId]);
   if(!top(q.before.tier)){
     assert.ok(fr&&!old&&x.newlyEligible&&sync.linked.some(r=>r.sourceId===p.id),p.id+" new qualification");
     const d=report.worldEligibilityChanges.find(r=>r.season===s&&r.id===p.id);
     const other=recordsAt("362e340ab79d3ce6c076a62422d5a930c67152c2",profile).filter(r=>r.season===s&&r.competition!=="premierleague"&&r.competition!=="worldcup"&&top(r.tier)).map(r=>({competition:r.competition,sourceId:r.sourceId,clubId:r.teamId,tier:r.tier,rank:r.rank}));
     assert.ok(other.length&&d,p.id+" existing alternative qualification");
     assert.deepEqual(d.before,{tier:q.before.tier,rank:q.before.rank,qualified:false});assert.deepEqual(d.after,{tier:p.tier,rank:p.rank,qualified:true});assert.deepEqual(d.otherQualifiedCompetitionSources,other);assert.equal(d.independentWorldEvaluation,"preserved_for_separate_integration");
   }
  }else{
   const x=sync.removed.find(r=>r.sourceId===p.id),d=report.worldEligibilityChanges.find(r=>r.season===s&&r.id===p.id);
   const other=recordsAt("362e340ab79d3ce6c076a62422d5a930c67152c2",profile).filter(r=>r.season===s&&r.competition!=="premierleague"&&r.competition!=="worldcup"&&top(r.tier)).map(r=>({competition:r.competition,sourceId:r.sourceId,clubId:r.teamId,tier:r.tier,rank:r.rank}));
   assert.ok(x&&d,p.id);assert.deepEqual([x.competitionTier,x.competitionRank,x.qualified,x.profileId,x.worldSnapshotId],[p.tier,p.rank,false,profileId,fr.worldId]);assert.deepEqual(x.otherQualifiedCompetitionSources,other);assert.equal(x.retainsOtherCompetitionEligibility,other.length>0);
   assert.deepEqual(d.before,{tier:q.before.tier,rank:q.before.rank,qualified:true});assert.deepEqual(d.after,{tier:p.tier,rank:p.rank,qualified:false});assert.deepEqual(d.otherQualifiedCompetitionSources,other);assert.equal(d.independentWorldEvaluation,"preserved_for_separate_integration");
  }
 }
 assert.equal(report.worldEligibilityChanges.filter(x=>x.season===s).length,lost.length+gained.length);
 assert.deepEqual(a.worldSync,{eligible:current.length,linked:sync.linked.length,pending:sync.pending.length,removed:lost.length,added:gained.length,sourceSnapshotCommit:world.meta.baselineCommit});
 return snapshotTiers;
}
export function verifyPL2020V3(s,manifest,doc){return verify(s,manifest,doc,readHistoricalWorld());}
export function verifiedPL2020WorldSnapshotTiers(){
 const out=new Map();if(!existsSync(reportPath))return out;
 const world=readHistoricalWorld();
 for(const s of seasons){const eid="premierleague-"+s;for(const [key,tier] of verify(s,read("audit/evaluation-verified-source/"+eid+".json"),read("data/"+eid+".json"),world)){assert.ok(!out.has(key));out.set(key,tier);}}
 return out;
}
