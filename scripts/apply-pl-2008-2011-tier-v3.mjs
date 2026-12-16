import {readHistoricalWorld} from "./world-history-snapshot.mjs";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {playerBucket} from "../assets/player-data.mjs";
const dir="audit/competition-tier-reclassification-v3/",prefix="premierleague-",seasons=["2008-09","2009-10","2010-11"],base="6dcef2324bb37ff2c8edfb5945f4bbb3ba37de47";
const pins={"2008-09":"03bec91457df7d1d3f87bf6922008ae7a4e140c5","2009-10":"04e1908f44ae39ce4f32792922d6356a77f53769","2010-11":"75a6546492df4742efcd59d500de2e4364b87942"};
const reportPath=dir+prefix+"2008-2011-application.json";
const read=p=>JSON.parse(readFileSync(p,"utf8")),save=(p,d)=>writeFileSync(p,JSON.stringify(d,null,2)+"\n"),audit=s=>read(dir+prefix+s+".json");
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"],top=t=>tiers.slice(0,4).includes(t);
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex"), protect=({tier,rank,...p})=>p;
function decisions(s){
 const g=audit("2008-2011-gk-checkpoint").seasons.find(x=>x.season===s);
 assert.equal(g.sourceBlob,pins[s]);
 const rows=[...g.decisions,...audit(s+"-defensive-checkpoint").decisions,...audit(s+"-attacking-checkpoint").decisions],m=new Map(rows.map(x=>[x.id,x]));
 assert.equal(m.size,rows.length);
 for(const x of [...audit("2008-2011-hold-reconciliation").decisions,...audit("2008-2011-holds-fresh-research-20261214").rows])if(m.has(x.id)){assert.equal(m.get(x.id).status,"HOLD");m.set(x.id,x);}
 for(const x of m.values()){assert(["PROVISIONAL_DECISION","EDITORIAL_DECISION"].includes(x.status)&&x.reason&&tiers.includes(x.newTier)&&x.newTier[0]===x.newMajor,x.id);}
 return m;
}
function expected(s){
 const m=decisions(s),rows=[...m.values()].map(x=>({id:x.id,position:x.position,tier:x.newTier,rank:x.oldRank}));
 for(const pos of new Set(rows.map(p=>p.position)))rows.filter(p=>p.position===pos).sort((a,b)=>tiers.indexOf(a.tier)-tiers.indexOf(b.tier)||a.rank-b.rank).forEach((p,i)=>p.rank=i+1);
 return {m,rows:new Map(rows.map(x=>[x.id,x]))};
}
export const hasPL2008V3=s=>seasons.includes(s)&&existsSync(reportPath);
export function verifyPL2008V3(s,manifest,doc=read("data/"+prefix+s+".json"),world=readHistoricalWorld()){
 const r=read(reportPath),a=r.seasons[s],{m,rows}=expected(s),eid=prefix+s;
 assert.equal(r.status,"APPLIED_ON_WORK_BRANCH");assert.equal(r.base,base);assert.equal(r.sourcePins[s],pins[s]);
 assert.equal(rows.size,doc.players.length);assert.equal(hash({...doc,players:undefined}),a.protectedSeason);
 const current=[...world.meta.pendingCompetitionCandidateSync[eid].linked,...world.meta.pendingCompetitionCandidateSync[eid].pending];
 const sync=world.meta.pendingCompetitionCandidateSync[eid],elig=world.seasons[s].sourceEligibilityByCompetition.premierleague,hist=world.meta.competitionCandidateSourceSnapshots[eid];
 assert.equal(sync.sourceApplicationLedger,reportPath);assert.equal(hist.preV3SourceCommit,base);assert.equal(elig.sourceApplicationLedger,reportPath);
 assert.equal(current.length,doc.players.filter(p=>top(p.tier)).length);assert.equal(sync.eligibleSourcePlayers,current.length);assert.equal(elig.candidateCount,current.length);assert.equal(elig.candidates.length,current.length);assert.equal(new Set(current.map(x=>x.sourceId)).size,current.length);
 const out=new Map(),removed=[];
 for(const p of doc.players){const x=m.get(p.id),q=rows.get(p.id);assert(x&&q);if(manifest)assert.deepEqual([x.position,x.oldTier,x.oldRank],manifest.players[p.id],p.id+" original receipt");assert.deepEqual([p.position,p.tier,p.rank],[q.position,q.tier,q.rank],p.id);assert.equal(hash(protect(p)),a.protectedPlayers[p.id],p.id);
 if(x.oldTier!==p.tier)out.set(["data/"+eid+".json",p.id,p.club].join("\t"),x.oldTier);
 if(top(p.tier)){const c=current.find(y=>y.sourceId===p.id),z=elig.candidates.find(y=>y.sourceId===p.id);assert(c&&z,p.id);assert.deepEqual([c.competitionTier,c.competitionRank,c.position,c.club,c.qualified],[p.tier,p.rank,p.position,p.club,true]);assert.deepEqual([z.tier,z.rank,z.position,z.clubId,z.qualified],[p.tier,p.rank,p.position,p.club,true]);}
 if(top(x.oldTier)&&!top(p.tier))removed.push(p.id);
 }
 assert.deepEqual(sync.removed.map(x=>x.sourceId).sort(),removed.sort());assert.deepEqual(elig.removedQualifiedSourceIds.slice().sort(),removed);
 assert.equal(hash(world.seasons[s].candidates),a.frozenCandidatesHash);assert.equal(hash(world.seasons[s].worldClass),a.frozenWorldClassHash);assert.equal(hash(world.seasons[s].bestXi),a.frozenWorldXiHash);
 return out;
}
export function verifiedPL2008WorldSnapshotTiers(){const out=new Map();if(!existsSync(reportPath))return out;for(const s of seasons)for(const [k,t] of verifyPL2008V3(s,null)){assert(!out.has(k));out.set(k,t);}return out;}
function apply(){
 assert(!existsSync(reportPath));
 const summary=audit("2008-2011-resolved-summary"),wpath="data/world-index.json",world=read(wpath),oldWorld=structuredClone(world),docs={},originals={};
 assert.equal(summary.holds.length,0);
 const report={status:"APPLIED_ON_WORK_BRANCH",base,sourcePins:pins,scope:"PL 2008-09–2010-11 only",rankPolicy:"Final tier order; retain existing comparative order inside equal tier. Best XI and formation preserved.",seasons:{},worldRatingsModified:false,worldSelectionsModified:false,hallOfFameModified:false};
 for(const s of seasons){const path="data/"+prefix+s+".json",raw=execFileSync("git",["show",base+":"+path],{maxBuffer:64*1024*1024}),old=JSON.parse(raw),doc=read(path),{m,rows}=expected(s);
 assert.equal(createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex"),pins[s]);assert.deepEqual(doc,old,path+" source drift");assert.equal(m.size,doc.players.length);
 const protectedPlayers={},changes=[];let up=0,down=0,rankChanges=0;
 for(const p of doc.players){const x=m.get(p.id),q=rows.get(p.id);assert(x&&q&&x.reason);assert.deepEqual([p.position,p.tier,p.rank,p.club],[x.position,x.oldTier,x.oldRank,x.club],p.id);protectedPlayers[p.id]=hash(protect(p));if(p.tier!==q.tier){if(tiers.indexOf(q.tier)<tiers.indexOf(p.tier))up++;else down++;}if(p.rank!==q.rank)rankChanges++;if(p.tier!==q.tier||p.rank!==q.rank)changes.push({id:p.id,name:p.name,position:p.position,oldTier:p.tier,oldRank:p.rank,tier:q.tier,rank:q.rank,reason:x.reason});p.tier=q.tier;p.rank=q.rank;}
 for(const x of doc.bestXi){const p=doc.players.find(p=>p.id===x.playerId);assert(p&&top(p.tier),x.playerId);}
 assert.equal(doc.bestXi.length,11);assert.deepEqual({...doc,players:old.players},old);assert.deepEqual([doc.players.length,up,down],[summary.stats[s].total,summary.stats[s].up,summary.stats[s].down]);
 report.seasons[s]={candidates:doc.players.length,up,down,rankChanges,changes,protectedPlayers,protectedSeason:hash({...doc,players:undefined}),bestXiUnchanged:true,frozenCandidatesHash:hash(world.seasons[s].candidates),frozenWorldClassHash:hash(world.seasons[s].worldClass),frozenWorldXiHash:hash(world.seasons[s].bestXi)};
 docs[s]=doc;originals[s]=old;save(path,doc);
 }
 execFileSync("node",["scripts/build-player-directory.mjs"],{stdio:"inherit"});
 world.meta.competitionCandidateSourceSnapshots??={};
 for(const s of seasons){const eid=prefix+s,doc=docs[s],old=originals[s],prior=new Map(old.players.map(p=>[p.id,p])),sync=world.meta.pendingCompetitionCandidateSync[eid],oldSync=structuredClone(sync);
 assert(!world.meta.competitionCandidateSourceSnapshots[eid],eid+" existing snapshot");assert.equal(sync.eligibleSourcePlayers,old.players.filter(p=>top(p.tier)).length);
 const oldLinked=new Map(sync.linked.map(x=>[x.sourceId,x])),oldPending=new Map(sync.pending.map(x=>[x.sourceId,x])),frozen=new Map();
 for(const c of world.seasons[s].candidates)for(const q of c.records.filter(q=>q.file==="data/"+eid+".json")){const p=prior.get(q.id);assert(p&&q.tier===p.tier&&q.qualified===top(p.tier),q.id);frozen.set(q.id,c.playerId);}
 const linked=[],pending=[],removed=[],candidates=[];
 for(const p of doc.players){const q=prior.get(p.id);if(!top(q.tier)&&!top(p.tier))continue;assert(top(q.tier),"unexpected entry");const prev=oldLinked.get(p.id)??oldPending.get(p.id);assert(prev&&prev.competitionTier===q.tier&&prev.competitionRank===q.rank,p.id);
 const key=eid+":"+p.id,profileId=read("data/players/aliases/"+playerBucket(key)+".json")[key],profile=read("data/players/profiles/"+playerBucket(profileId)+".json")[profileId];assert(profile&&profile.born===p.born,p.id);
 const rec=profile.records.find(x=>x.sourceId===p.id&&x.season===s&&x.competition==="premierleague");assert.deepEqual([rec.tier,rec.rank,rec.position,rec.top],[p.tier,p.rank,p.position,top(p.tier)]);
 const item={...prev,competitionTier:p.tier,competitionRank:p.rank,qualified:top(p.tier),profileId,worldSnapshotId:frozen.get(p.id)??null};
 if(top(p.tier)){(oldLinked.has(p.id)?linked:pending).push(item);candidates.push({profileId,sourceId:p.id,clubId:p.club,position:p.position,tier:p.tier,rank:p.rank,qualified:true});}else{const other=profile.records.filter(r=>r.season===s&&r.competition!=="premierleague"&&r.competition!=="worldcup"&&top(r.tier)).map(r=>({competition:r.competition,sourceId:r.sourceId,clubId:r.teamId,tier:r.tier,rank:r.rank}));removed.push({...item,otherQualifiedCompetitionSources:other,retainsOtherCompetitionEligibility:other.length>0});}
 }
 assert.equal(candidates.length,summary.stats[s].decidedTop);assert.equal(removed.length,summary.stats[s].topRemoved.length);
 world.meta.competitionCandidateSourceSnapshots[eid]={snapshotSourceCommit:world.meta.baselineCommit,preV3SourceCommit:base,previousSync:oldSync,previousEligibility:world.seasons[s].sourceEligibilityByCompetition?.premierleague??null,independentEvaluationStatus:"frozen_until_separate_world_integration"};
 world.meta.pendingCompetitionCandidateSync[eid]={...sync,baselineCommit:base,sourceVersion:"competition-tier-v3",sourceApplicationLedger:reportPath,sourceSnapshotCommit:world.meta.baselineCommit,eligibleSourcePlayers:candidates.length,newlyEligibleSourcePlayers:0,removedEligibleSourcePlayers:removed.length,existingCandidateIdentityMatches:linked.length,linked,pending,removed,note:"Current PL eligibility; independent World snapshot preserved."};
 world.seasons[s].sourceEligibilityByCompetition??={};world.seasons[s].sourceEligibilityByCompetition.premierleague={sourceFile:"data/"+eid+".json",status:"competition_tier_v3_current_source_eligibility",sourceBaseCommit:base,sourceApplicationLedger:reportPath,snapshotSourceCommit:world.meta.baselineCommit,candidateCount:candidates.length,newlyQualifiedSourceIds:[],removedQualifiedSourceIds:removed.map(x=>x.sourceId),candidates};
 report.seasons[s].worldSync={eligible:candidates.length,removed:removed.map(x=>x.sourceId),linked:linked.length,pending:pending.length};
 }
 const sanitized=structuredClone(world);
 for(const s of seasons){const eid=prefix+s;delete sanitized.meta.competitionCandidateSourceSnapshots[eid];sanitized.meta.pendingCompetitionCandidateSync[eid]=oldWorld.meta.pendingCompetitionCandidateSync[eid];if(oldWorld.seasons[s].sourceEligibilityByCompetition?.premierleague)sanitized.seasons[s].sourceEligibilityByCompetition.premierleague=oldWorld.seasons[s].sourceEligibilityByCompetition.premierleague;else delete sanitized.seasons[s].sourceEligibilityByCompetition.premierleague;}
 if(!oldWorld.meta.competitionCandidateSourceSnapshots)delete sanitized.meta.competitionCandidateSourceSnapshots;
 assert.deepEqual(sanitized,oldWorld,"Protected World snapshot changed");
 save(wpath,world);save(reportPath,report);
 for(const s of seasons)verifyPL2008V3(s,null);
 // Extend existing immutable-receipt and frozen-world checks, without weakening other season validations.
 const p="scripts/verify-final-pl-source.mjs";let v=readFileSync(p,"utf8");const needle="else if(hasPL2014V3(s))verifyPL2014V3(s,m,d);";assert(v.includes(needle));v='import {hasPL2008V3,verifyPL2008V3} from "./apply-pl-2008-2011-tier-v3.mjs";\n'+v.replace(needle,"else if(hasPL2008V3(s))verifyPL2008V3(s,m,d);"+needle);writeFileSync(p,v);
 const bridge="scripts/deferred-pl-v3-world-source.mjs";let z=readFileSync(bridge,"utf8");const n="  for(const [key,tier] of verifiedPL2014WorldSnapshotTiers())";assert(z.includes(n));z='import {verifiedPL2008WorldSnapshotTiers} from "./apply-pl-2008-2011-tier-v3.mjs";\n'+z.replace(n,'  for(const [key,tier] of verifiedPL2008WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}\n'+n);writeFileSync(bridge,z);
 console.log(JSON.stringify(Object.fromEntries(seasons.map(s=>[s,{up:report.seasons[s].up,down:report.seasons[s].down,rankChanges:report.seasons[s].rankChanges,worldSync:report.seasons[s].worldSync}]))));
}
if(process.argv[1]?.endsWith("apply-pl-2008-2011-tier-v3.mjs"))apply();
