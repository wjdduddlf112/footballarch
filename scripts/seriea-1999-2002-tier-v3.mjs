import {recordsAt,sourceAt} from "./historical-competition-source.mjs";
import {atPriorUcl,preV3} from "./ucl-tier-v3.mjs";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {playerBucket} from "../assets/player-data.mjs";
const base="928371b94a2cedb448372e703a4d4bf56b6397af";
const seasons=["1999-00","2000-01","2001-02"],folder="audit/competition-tier-v3/";
const reportPath=folder+"seriea-1999-2002-application.json";
const sourcePins={"1999-00":"d1acc525765a46b0937fe3426ca8c513eb28f0d7","2000-01":"c380745649423923811ea1806f5c4c136d044b0d","2001-02":"4e37d023b8f6c1974d7e8f289168378eda57f171"};
const checkpointPins=Object.fromEntries(seasons.map(s=>[s,"81ca728100d0e3c68cd622c954371acaab9cfd66"]));
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"],top=t=>tiers.slice(0,4).includes(t);
const read=p=>JSON.parse(readFileSync(p,"utf8")),save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+"\n");
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex"),blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const gitRead=(ref,p)=>execFileSync("git",["show",ref+":"+p],{maxBuffer:128*1024*1024});
const protect=({tier,rank,proposedTier,...rest})=>rest;
const protectedSeason=d=>{const {players,meta,...rest}=d;const {worldClassCount,leagueTopClassCount,...other}=meta;return {...rest,meta:other};};
const profileFor=(eid,p)=>{const key=eid+":"+p.id;const id=read("data/players/aliases/"+playerBucket(key)+".json")[key];assert(id,key+" missing alias");const profile=read("data/players/profiles/"+playerBucket(id)+".json")[id];assert(profile,key+" missing profile");const rec=profile.records.find(r=>r.competition==="seriea"&&r.season===p.season&&r.sourceId===p.id)||profile.records.find(r=>r.competition==="seriea"&&r.sourceId===p.id);assert.deepEqual([rec?.tier,rec?.rank,rec?.position,rec?.top],[p.tier,p.rank,p.position,top(p.tier)],key+" profile record");return profile;};
const checkpointPath=s=>"audit/seriea-tier-v3-1999-2002-partial.json";
const checkpoint=s=>{
 const p=checkpointPath(s),raw=readFileSync(p);assert.equal(blob(raw),checkpointPins[s],p+" exact individual checkpoint");
 const cp=JSON.parse(raw);assert.equal(cp.status,"ALL_INDIVIDUAL_DECISIONS_RECORDED_PENDING_APPLICATION");assert.equal(cp.baseCommitSha,base);const ss=cp.seasons[s];assert.equal(ss.summary.unreviewed,0);assert.equal(ss.summary.reviewed,ss.rows.length);
 const rows=ss.rows.map(q=>{assert(q.id&&q.rationale&&q.status==="DECIDED"&&q.source?.path===sourceFile(s)&&q.source?.blobSha===sourcePins[s]&&q.source?.audit,q.id+" provenance");assert(tiers.includes(q.before.tier)&&tiers.includes(q.after.tier)&&q.after.majorGroup===q.after.tier[0]);assert(Number.isInteger(q.before.rank)&&q.before.rank>0&&Number.isInteger(q.after.rank)&&q.after.rank>0);return {playerId:q.id,club:q.club,position:q.position,before:q.before.tier,beforeRank:q.before.rank,after:q.after.tier,afterRank:q.after.rank,majorGroup:q.after.majorGroup,reason:q.rationale,evidenceRefs:[q.source.path,q.source.audit,...(q.source.additionalEvidence??[])],baseCommitSha:base,status:"DECIDED"};});
 // Preserve the historical comparative order within each new tier, adjusting only rank order required by the individual tier judgments.
 for(const pos of new Set(rows.map(q=>q.position))){const a=rows.filter(q=>q.position===pos).sort((a,b)=>tiers.indexOf(a.after)-tiers.indexOf(b.after)||a.beforeRank-b.beforeRank);a.forEach((q,i)=>assert.equal(q.afterRank,i+1,q.playerId+" pinned rank"));}
 const stats={total:0,decided:0,hold:0,unchanged:0,changed:0,up:0,down:0,groupChanges:0,withinGroupChanges:0,rankChanges:0,topBefore:0,topAfter:0},beforeDistribution={},afterDistribution={},transitions={},topGained=[],topLost=[];
 for(const q of rows){stats.total++;stats.decided++;stats.topBefore+=+top(q.before);stats.topAfter+=+top(q.after);stats.rankChanges+=+(q.beforeRank!==q.afterRank);beforeDistribution[q.before]=(beforeDistribution[q.before]||0)+1;afterDistribution[q.after]=(afterDistribution[q.after]||0)+1;const k=q.before+"→"+q.after;transitions[k]=(transitions[k]||0)+1;if(q.before===q.after)stats.unchanged++;else{stats.changed++;stats[tiers.indexOf(q.after)<tiers.indexOf(q.before)?"up":"down"]++;stats[q.before[0]===q.after[0]?"withinGroupChanges":"groupChanges"]++;}if(!top(q.before)&&top(q.after))topGained.push(q.playerId);if(top(q.before)&&!top(q.after))topLost.push(q.playerId);}
 assert.deepEqual([stats.total,stats.decided,stats.hold,stats.changed,stats.up,stats.down,stats.unchanged,stats.groupChanges,stats.withinGroupChanges,stats.rankChanges],[ss.summary.candidates,ss.summary.reviewed,ss.summary.unreviewed,ss.summary.changed,ss.summary.up,ss.summary.down,ss.summary.maintained,ss.summary.majorChanges,ss.summary.subgroupChanges,ss.summary.rankChanges]);
 return {rows,stats,beforeDistribution,afterDistribution,transitions,topGained,topLost,bestXiReview:{unchanged:true}};
};
const mapRows=cp=>new Map(cp.rows.map(r=>[r.playerId,r]));
function summarize(cp,doc,manifest,phase){
 const by=mapRows(cp);assert.equal(by.size,cp.rows.length);assert.equal(by.size,doc.players.length);assert.equal(by.size,Object.keys(manifest.players).length);
 const counts={total:0,decided:0,hold:0,unchanged:0,changed:0,up:0,down:0,groupChanges:0,withinGroupChanges:0,rankChanges:0,topBefore:0,topAfter:0},before={},after={},transitions={},changes=[],gained=[],lost=[];
 for(const p of doc.players){const q=by.get(p.id);assert(q&&q.reason&&q.evidenceRefs.length&&q.status==="DECIDED",p.id);assert.deepEqual([q.position,q.before,q.beforeRank],manifest.players[p.id],p.id+" historical receipt");assert.equal(q.club,p.club);assert.equal(q.baseCommitSha,base);assert(tiers.includes(q.before)&&tiers.includes(q.after)&&q.majorGroup===q.after[0]&&Number.isInteger(q.afterRank),p.id);
 const expected=phase==="before"?[q.before,q.beforeRank]:[q.after,q.afterRank];assert.deepEqual([p.tier,p.rank],expected,p.id+" exact tier/rank");assert.equal(p.proposedTier,p.tier,p.id+" proposedTier consistency");
 counts.total++;counts.decided++;counts.topBefore+=+top(q.before);counts.topAfter+=+top(q.after);counts.rankChanges+=+(q.beforeRank!==q.afterRank);
 before[q.before]=(before[q.before]||0)+1;after[q.after]=(after[q.after]||0)+1;const k=q.before+"→"+q.after;transitions[k]=(transitions[k]||0)+1;
 if(q.before===q.after)counts.unchanged++;else{counts.changed++;counts[tiers.indexOf(q.after)<tiers.indexOf(q.before)?"up":"down"]++;counts[q.before[0]===q.after[0]?"withinGroupChanges":"groupChanges"]++;}
 if(q.before!==q.after||q.beforeRank!==q.afterRank)changes.push({id:p.id,name:p.nameOriginal,club:p.club,position:p.position,before:{tier:q.before,rank:q.beforeRank},after:{tier:q.after,rank:q.afterRank},reason:q.reason,baseSha:base});
 if(!top(q.before)&&top(q.after))gained.push(p.id);if(top(q.before)&&!top(q.after))lost.push(p.id);
 }
 assert.deepEqual(counts,cp.stats);assert.deepEqual(before,cp.beforeDistribution);assert.deepEqual(after,cp.afterDistribution);assert.deepEqual(transitions,cp.transitions);
 assert.deepEqual(gained.slice().sort(),cp.topGained.slice().sort());assert.deepEqual(lost.slice().sort(),cp.topLost.slice().sort());
 for(const pos of new Set(doc.players.map(p=>p.position))){const a=doc.players.filter(p=>p.position===pos).map(p=>by.get(p.id)).sort((a,b)=>a.afterRank-b.afterRank);a.forEach((r,i)=>{assert.equal(r.afterRank,i+1);if(i)assert(tiers.indexOf(a[i-1].after)<=tiers.indexOf(r.after));});}
 assert.deepEqual(doc.bestXi.map(x=>[x.tacticalSlot,x.playerId]),manifest.xi);assert.equal(doc.bestXi.length,11);assert(cp.bestXiReview.unchanged);
 for(const x of doc.bestXi){const q=by.get(x.playerId);assert(q&&top(q.after)&&q.beforeRank===q.afterRank&&q.position===x.actualPosition,x.playerId+" XI review");}
 return {counts,before,after,transitions,changes,gained,lost};
}
const sourceFile=s=>"data/seriea-"+s+".json", manifestFor=s=>read("audit/evaluation-verified-source/seriea-"+s+".json");
function frozenSources(w,s){const out=new Map();for(const c of w.seasons[s].candidates)for(const r of c.records.filter(r=>r.competition==="seriea")){assert(!out.has(r.id),r.id+" duplicate frozen source");out.set(r.id,{row:r,worldId:c.playerId,candidate:c});}return out;}
const recordCache=new Map();
function otherSources(profile,s,fr){const out=new Map();for(const r of recordsAt("4b19b227516b13f6460ebe4258b6a66817d3d70a",profile).map(atPriorUcl).filter(r=>r.season===s&&r.competition!=="seriea"&&r.competition!=="worldcup"&&top(r.tier))){out.set(r.competition+":"+r.sourceId,{competition:r.competition,sourceId:r.sourceId,clubId:r.teamId,tier:r.tier,rank:r.rank});}
 // Frozen identity matches are checked against the current other competition source, not frozen tier.
 if(fr)for(const r of fr.candidate.records.filter(r=>r.competition!=="seriea"&&r.competition!=="worldcup")){if(!recordCache.has(r.file))recordCache.set(r.file,r.competition==="ucl"?preV3(sourceAt("4b19b227516b13f6460ebe4258b6a66817d3d70a",r.file)):sourceAt("4b19b227516b13f6460ebe4258b6a66817d3d70a",r.file));const p=recordCache.get(r.file).players.find(x=>x.id===r.id&&x.club===(r.club??r.teamId));assert(p,r.id+" other source missing");if(top(p.tier))out.set(r.competition+":"+p.id,{competition:r.competition,sourceId:p.id,clubId:p.club,tier:p.tier,rank:p.rank});}
 return [...out.values()].sort((a,b)=>(a.competition+":"+a.sourceId).localeCompare(b.competition+":"+b.sourceId));}
export const hasSerieA9902V3=s=>seasons.includes(s)&&existsSync(reportPath);
function apply(){
 const integrationBase=execFileSync("git",["rev-parse","origin/main"],{encoding:"utf8"}).trim(),w=read("data/world-index.json"),oldWorld=structuredClone(w);
 assert.deepEqual(w,JSON.parse(gitRead(integrationBase,"data/world-index.json")),"World must match latest integrated main");
 const report={schema:"football-archive-competition-tier-v3-seriea-application",status:"APPLIED_ON_WORK_BRANCH",base,sourcePins,checkpointPins,integrationBase,worldSnapshotCommit:w.meta.baselineCommit,seasons:{},worldEligibilityChanges:[],worldRatingsModified:false,worldSelectionsModified:false,hallOfFameModified:false};
 const docs={},cps={};
 for(const s of seasons){const path=sourceFile(s),raw=gitRead(base,path);assert.equal(blob(raw),sourcePins[s]);const old=JSON.parse(raw),d=read(path),cp=checkpoint(s),m=manifestFor(s);assert.deepEqual(d,old,path+" base changed");const summary=summarize(cp,d,m,"before"),by=mapRows(cp),protectedPlayers=Object.fromEntries(d.players.map(p=>[p.id,hash(protect(p))]));
 for(const p of d.players){const q=by.get(p.id);assert.equal(p.proposedTier,p.tier);p.tier=q.after;p.proposedTier=q.after;p.rank=q.afterRank;assert.equal(hash(protect(p)),protectedPlayers[p.id]);}
 if("leagueTopClassCount" in d.meta)d.meta.leagueTopClassCount=d.players.filter(p=>top(p.tier)).length;
 if("worldClassCount" in d.meta)d.meta.worldClassCount=d.players.filter(p=>tiers.slice(0,2).includes(p.tier)).length;
 assert.deepEqual(protectedSeason(d),protectedSeason(old));assert.deepEqual(summarize(cp,d,m,"after"),summary);save(path,d);docs[s]=d;cps[s]=cp;
 report.seasons[s]={sourceFile:path,checkpoint:checkpointPath(s),...summary,protectedPlayers,protectedSeason:hash(protectedSeason(old)),bestXiUnchanged:true};
 }
 execFileSync("node",["scripts/build-player-directory.mjs"],{stdio:"inherit"});
 w.meta.competitionCandidateSourceSnapshots??={};
 for(const s of seasons){const eid="seriea-"+s,d=docs[s],cp=cps[s],by=mapRows(cp),prev=oldWorld.meta.pendingCompetitionCandidateSync[eid],fr=frozenSources(oldWorld,s),oldLinked=new Map(prev.linked.map(x=>[x.sourceId,x])),oldPending=new Map(prev.pending.map(x=>[x.sourceId,x])),linked=[],pending=[],removed=[],added=[],candidates=[];
 assert(!w.meta.competitionCandidateSourceSnapshots[eid],eid+" existing snapshot");assert.equal(prev.eligibleSourcePlayers,cp.stats.topBefore);assert.equal(oldLinked.size+oldPending.size,cp.stats.topBefore);
 for(const p of d.players){const q=by.get(p.id),f=fr.get(p.id),prior=oldLinked.get(p.id)??oldPending.get(p.id);
 if(f)assert.deepEqual([f.row.tier,f.row.position,f.row.club??f.row.teamId,f.row.qualified],[q.before,p.position,p.club,top(q.before)],p.id+" frozen source");
 if(top(q.before)){assert(prior&&f,p.id+" missing historical source");assert.deepEqual([prior.competitionTier,prior.competitionRank,prior.position,prior.club,prior.qualified],[q.before,q.beforeRank,p.position,p.club,true]);}else assert(!prior,p.id+" incorrect historical qualification");
 if(!top(q.before)&&!top(p.tier))continue;
 const profile=profileFor(eid,p),worldSnapshotId=f?.worldId??null,others=otherSources(profile,s,f);
 const common={sourceId:p.id,nameOriginal:p.nameOriginal,born:p.born,club:p.club,position:p.position,competitionTier:p.tier,competitionRank:p.rank,qualified:top(p.tier),profileId:profile.id,worldSnapshotId};
 if(top(p.tier)){
 const isNew=!top(q.before);if(isNew)added.push(p.id);
 const item={...(prior??{}),...common,newlyEligible:isNew,status:prior?.status??"pending_world_identity_or_rating_review"};
 if(oldLinked.has(p.id))linked.push(item);else pending.push(item);
 candidates.push({profileId:profile.id,sourceId:p.id,clubId:p.club,position:p.position,tier:p.tier,rank:p.rank,qualified:true});
 }else removed.push({...common,otherQualifiedCompetitionSources:others,retainsOtherCompetitionEligibility:others.length>0});
 if(top(q.before)!==top(p.tier))report.worldEligibilityChanges.push({season:s,id:p.id,name:p.nameOriginal,club:p.club,profileId:profile.id,worldSnapshotId,before:{tier:q.before,rank:q.beforeRank,qualified:top(q.before)},after:{tier:p.tier,rank:p.rank,qualified:top(p.tier)},otherQualifiedCompetitionSources:others,retainsOtherCompetitionEligibility:others.length>0,independentWorldEvaluation:worldSnapshotId?"preserved_for_separate_integration":"pending_new_source_evaluation"});
 }
 assert.equal(candidates.length,cp.stats.topAfter);assert.deepEqual(added.slice().sort(),cp.topGained.slice().sort());assert.deepEqual(removed.map(x=>x.sourceId).sort(),cp.topLost.slice().sort());
 w.meta.competitionCandidateSourceSnapshots[eid]={snapshotSourceCommit:w.meta.baselineCommit,preV3SourceCommit:base,previousSync:prev,previousEligibility:oldWorld.seasons[s].sourceEligibilityByCompetition?.seriea??null,independentEvaluationStatus:"frozen_until_separate_world_integration"};
 w.meta.pendingCompetitionCandidateSync[eid]={...prev,baselineCommit:base,sourceVersion:"competition-tier-v3",sourceApplicationLedger:reportPath,sourceSnapshotCommit:w.meta.baselineCommit,eligibleSourcePlayers:candidates.length,newlyEligibleSourcePlayers:added.length,removedEligibleSourcePlayers:removed.length,existingCandidateIdentityMatches:linked.length,linked,pending,removed,note:"Current Serie A eligibility and ranks; historical World ratings, source records, World Class, XI and Hall of Fame remain frozen. New unassessed sources are pending."};
 w.seasons[s].sourceEligibilityByCompetition??={};w.seasons[s].sourceEligibilityByCompetition.seriea={sourceFile:sourceFile(s),status:"competition_tier_v3_current_source_eligibility",sourceBaseCommit:base,sourceApplicationLedger:reportPath,snapshotSourceCommit:w.meta.baselineCommit,candidateCount:candidates.length,newlyQualifiedSourceIds:added,removedQualifiedSourceIds:removed.map(x=>x.sourceId),candidates};
 report.seasons[s].worldSync={eligible:candidates.length,linked:linked.length,pending:pending.length,removed:removed.length,added:added.length,sourceSnapshotCommit:w.meta.baselineCommit};
 }
 // Exact scope: only these current eligibility and snapshot metadata entries may change.
 const copy=structuredClone(w);copy.meta.competitionCandidateSourceSnapshots=oldWorld.meta.competitionCandidateSourceSnapshots;
 for(const s of seasons){const eid="seriea-"+s;copy.meta.pendingCompetitionCandidateSync[eid]=oldWorld.meta.pendingCompetitionCandidateSync[eid];if(oldWorld.seasons[s].sourceEligibilityByCompetition?.seriea)copy.seasons[s].sourceEligibilityByCompetition.seriea=oldWorld.seasons[s].sourceEligibilityByCompetition.seriea;else if(oldWorld.seasons[s].sourceEligibilityByCompetition)delete copy.seasons[s].sourceEligibilityByCompetition.seriea;else delete copy.seasons[s].sourceEligibilityByCompetition;}
 assert.deepEqual(copy,oldWorld,"independent World snapshot and other competitions must remain unchanged");
 const counts={},distributionBefore={},distributionAfter={},transitionMatrix={};
 for(const a of Object.values(report.seasons))for(const [src,dst] of [[a.counts,counts],[a.before,distributionBefore],[a.after,distributionAfter],[a.transitions,transitionMatrix]])for(const [k,v] of Object.entries(src))dst[k]=(dst[k]||0)+v;
 Object.assign(report,{counts,distributionBefore,distributionAfter,transitionMatrix});assert.deepEqual([counts.total,counts.decided,counts.hold,counts.changed,counts.rankChanges,counts.topBefore,counts.topAfter],[427,427,0,66,73,157,142]);save("data/world-index.json",w);save(reportPath,report);console.log(JSON.stringify({counts,worldEligibilityChanges:report.worldEligibilityChanges.length}));
}
export function verifySerieA9902V3(s,manifest,d,world=read("data/world-index.json")){
 assert(hasSerieA9902V3(s));const cp=checkpoint(s),by=mapRows(cp),r=read(reportPath),a=r.seasons[s],eid="seriea-"+s,summary=summarize(cp,d,manifest,"after");
 assert.equal(r.schema,"football-archive-competition-tier-v3-seriea-application");assert.equal(r.status,"APPLIED_ON_WORK_BRANCH");assert.equal(r.base,base);assert.deepEqual(r.sourcePins,sourcePins);assert.deepEqual(r.checkpointPins,checkpointPins);assert.equal(r.worldSnapshotCommit,world.meta.baselineCommit);assert.equal(r.worldRatingsModified,false);assert.equal(r.worldSelectionsModified,false);assert.equal(r.hallOfFameModified,false);
 for(const k of Object.keys(summary))assert.deepEqual(a[k],summary[k],eid+" "+k);assert.equal(a.sourceFile,sourceFile(s));assert.equal(a.checkpoint,checkpointPath(s));assert.equal(a.protectedSeason,hash(protectedSeason(d)));assert.equal(Object.keys(a.protectedPlayers).length,d.players.length);assert(a.bestXiUnchanged);
 const sync=world.meta.pendingCompetitionCandidateSync[eid],hist=world.meta.competitionCandidateSourceSnapshots[eid],elig=world.seasons[s].sourceEligibilityByCompetition.seriea,prev=[...hist.previousSync.linked,...hist.previousSync.pending],cur=[...sync.linked,...sync.pending],frozen=frozenSources(world,s),out=new Map();
 assert.equal(sync.sourceVersion,"competition-tier-v3");assert.equal(sync.sourceApplicationLedger,reportPath);assert.equal(sync.baselineCommit,base);assert.equal(sync.sourceSnapshotCommit,world.meta.baselineCommit);assert.equal(hist.preV3SourceCommit,base);assert.equal(hist.snapshotSourceCommit,world.meta.baselineCommit);assert.equal(hist.independentEvaluationStatus,"frozen_until_separate_world_integration");
 assert.equal(prev.length,summary.counts.topBefore);assert.equal(new Set(prev.map(x=>x.sourceId)).size,prev.length);assert.equal(cur.length,summary.counts.topAfter);assert.equal(new Set(cur.map(x=>x.sourceId)).size,cur.length);assert.equal(sync.eligibleSourcePlayers,cur.length);assert.equal(sync.existingCandidateIdentityMatches,sync.linked.length);assert.equal(sync.newlyEligibleSourcePlayers,summary.gained.length);assert.equal(sync.removedEligibleSourcePlayers,summary.lost.length);assert.deepEqual(sync.removed.map(x=>x.sourceId).sort(),summary.lost.slice().sort());
 assert.equal(elig.status,"competition_tier_v3_current_source_eligibility");assert.equal(elig.sourceBaseCommit,base);assert.equal(elig.sourceApplicationLedger,reportPath);assert.equal(elig.snapshotSourceCommit,world.meta.baselineCommit);assert.equal(elig.candidateCount,cur.length);assert.equal(elig.candidates.length,cur.length);assert.equal(new Set(elig.candidates.map(x=>x.sourceId)).size,cur.length);assert.deepEqual(elig.newlyQualifiedSourceIds.slice().sort(),summary.gained.slice().sort());assert.deepEqual(elig.removedQualifiedSourceIds.slice().sort(),summary.lost.slice().sort());
 for(const p of d.players){const q=by.get(p.id),old=prev.find(x=>x.sourceId===p.id),f=frozen.get(p.id);assert.equal(a.protectedPlayers[p.id],hash(protect(p)),p.id+" protected facts/evidence");if(q.before!==q.after)out.set([sourceFile(s),p.id,p.club].join("\t"),q.before);
 if(f)assert.deepEqual([f.row.tier,f.row.position,f.row.club??f.row.teamId,f.row.qualified],[q.before,p.position,p.club,top(q.before)],p.id+" frozen source");
 if(top(q.before)){assert(old&&f,p.id);assert.deepEqual([old.competitionTier,old.competitionRank,old.position,old.club,old.qualified],[q.before,q.beforeRank,p.position,p.club,true]);}else assert(!old);
 if(!top(q.before)&&!top(p.tier))continue;
 const profile=profileFor(eid,p),worldSnapshotId=f?.worldId??null;
 if(top(p.tier)){const x=cur.find(z=>z.sourceId===p.id),z=elig.candidates.find(z=>z.sourceId===p.id);assert(x&&z,p.id);assert.deepEqual([x.competitionTier,x.competitionRank,x.position,x.club,x.qualified,x.profileId,x.worldSnapshotId],[p.tier,p.rank,p.position,p.club,true,profile.id,worldSnapshotId]);assert.deepEqual([z.tier,z.rank,z.position,z.clubId,z.qualified,z.profileId],[p.tier,p.rank,p.position,p.club,true,profile.id]);if(!top(q.before)){assert(x.newlyEligible&&!old);assert(sync.pending.some(y=>y.sourceId===p.id));assert.equal(x.status,"pending_world_identity_or_rating_review");if(!f)assert.equal(x.worldSnapshotId,null);}}
 else{const x=sync.removed.find(z=>z.sourceId===p.id);assert(x);assert.deepEqual([x.competitionTier,x.competitionRank,x.qualified,x.profileId,x.worldSnapshotId],[p.tier,p.rank,false,profile.id,worldSnapshotId]);const others=otherSources(profile,s,f);assert.deepEqual(x.otherQualifiedCompetitionSources,others);assert.equal(x.retainsOtherCompetitionEligibility,others.length>0);}
 if(top(q.before)!==top(p.tier)){const delta=r.worldEligibilityChanges.find(z=>z.season===s&&z.id===p.id),others=otherSources(profile,s,f);assert(delta,p.id+" missing eligibility delta");assert.deepEqual(delta.before,{tier:q.before,rank:q.beforeRank,qualified:top(q.before)});assert.deepEqual(delta.after,{tier:p.tier,rank:p.rank,qualified:top(p.tier)});assert.equal(delta.profileId,profile.id);assert.equal(delta.worldSnapshotId,worldSnapshotId);assert.deepEqual(delta.otherQualifiedCompetitionSources,others);assert.equal(delta.retainsOtherCompetitionEligibility,others.length>0);assert.equal(delta.independentWorldEvaluation,worldSnapshotId?"preserved_for_separate_integration":"pending_new_source_evaluation");}
 }
 assert.equal(r.worldEligibilityChanges.filter(x=>x.season===s).length,summary.gained.length+summary.lost.length);assert.deepEqual(a.worldSync,{eligible:cur.length,linked:sync.linked.length,pending:sync.pending.length,removed:summary.lost.length,added:summary.gained.length,sourceSnapshotCommit:world.meta.baselineCommit});return out;
}
export function verifiedSerieA9902WorldSnapshotTiers(){const out=new Map();if(!existsSync(reportPath))return out;const world=read("data/world-index.json");for(const s of seasons)for(const [k,v] of verifySerieA9902V3(s,manifestFor(s),read(sourceFile(s)),world)){assert(!out.has(k));out.set(k,v);}return out;}
function wire(){
 function add(p,needle,replacement){const old=readFileSync(p,"utf8");assert.equal(old.split(needle).length,2,p+" unique insertion");assert(!old.includes(replacement),p+" already wired");writeFileSync(p,old.replace(needle,replacement));}
 add("scripts/verify-seriea-final-source.mjs","import {strict as assert} from 'node:assert';","import {strict as assert} from 'node:assert';\nimport {hasSerieA9902V3,verifySerieA9902V3} from './seriea-1999-2002-tier-v3.mjs';");
 add("scripts/verify-seriea-final-source.mjs"," assert.deepEqual(ordered(Object.fromEntries(p.map(x=>[x.id,[x.position,x.tier,x.rank]]))),ordered(m.players),'exact player positions/tiers/ranks');"," if(hasSerieA9902V3(season))verifySerieA9902V3(season,m,d);else assert.deepEqual(ordered(Object.fromEntries(p.map(x=>[x.id,[x.position,x.tier,x.rank]]))),ordered(m.players),'exact player positions/tiers/ranks');");
 // Eight historical 1999-00 rows have a null Korean display name in the immutable verified manifest.
 // This is not an identity correction: verify exact pinned original name/date/club and missing translation only.
 add("scripts/verify-seriea-final-source.mjs","  assert(x.nameOriginal&&x.nameKo&&/^\\d{4}-\\d{2}-\\d{2}$/.test(x.born),x.id+' identity');","  const pinnedMissingKo = hasSerieA9902V3(season) && season==='1999-00' && ['seriea-1999-00-udinese-mohammed-gargo','seriea-1999-00-perugia-hilario-leal','seriea-1999-00-fiorentina-fabio-rossitto','seriea-1999-00-udinese-henry-van-der-vegt','seriea-1999-00-parma-ousmane-dabo','seriea-1999-00-perugia-dmitri-alenichev','seriea-1999-00-perugia-ibrahim-ba','seriea-1999-00-parma-marcio-amoroso'].includes(x.id) && (m.newFacts[x.id]??m.oldFacts[x.id])?.nameKo===null && x.nameKo==null;\n  assert(x.nameOriginal&&(x.nameKo||pinnedMissingKo)&&/^\\d{4}-\\d{2}-\\d{2}$/.test(x.born),x.id+' identity');");
 add("scripts/deferred-pl-v3-world-source.mjs",'import {readFileSync} from "node:fs";','import {readFileSync} from "node:fs";\nimport {verifiedSerieA9902WorldSnapshotTiers} from "./seriea-1999-2002-tier-v3.mjs";');
 add("scripts/deferred-pl-v3-world-source.mjs",'  return out;','  for(const [key,tier] of verifiedSerieA9902WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}\n  return out;');
}
if(process.argv[1]?.endsWith("seriea-1999-2002-tier-v3.mjs")&&process.argv[2]==="--apply"){wire();apply();}
