import fs from 'node:fs';
import assert from 'node:assert/strict';
import {playerBucket} from '../assets/player-data.mjs';
import {preV3} from './ucl-tier-v3.mjs';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8')),top=t=>['S','A+','A','A-'].includes(t);
const w=read('data/world-index.json'),reportPath='audit/ucl-tier-v3/UCL_TIER_RECLASSIFICATION_V3_COMPLETED_1999_2026.json',ledger=read(reportPath),base=ledger.baseSha;
const cache=new Map();
function bucket(dir,k){const f='data/players/'+dir+'/'+playerBucket(k)+'.json';if(!cache.has(f))cache.set(f,read(f));return cache.get(f)[k]}
function frozenSources(w,s){const out=new Map();for(const c of w.seasons[s].candidates)for(const r of c.records.filter(r=>r.competition==="ucl")){assert(!out.has(r.id),r.id+" duplicate frozen source");out.set(r.id,{row:r,worldId:c.playerId,candidate:c});}return out;}
const recordCache=new Map();
function otherSources(profile,s,fr){const out=new Map();for(const r of profile.records.filter(r=>r.season===s&&r.competition!=="ucl"&&r.competition!=="worldcup"&&top(r.tier))){out.set(r.competition+":"+r.sourceId,{competition:r.competition,sourceId:r.sourceId,clubId:r.teamId,tier:r.tier,rank:r.rank});}
 // Frozen identity matches are checked against the current other competition source, not frozen tier.
 if(fr)for(const r of fr.candidate.records.filter(r=>r.competition!=="ucl"&&r.competition!=="worldcup")){if(!recordCache.has(r.file))recordCache.set(r.file,read(r.file));const p=recordCache.get(r.file).players.find(x=>x.id===r.id&&x.club===(r.club??r.teamId));assert(p,r.id+" other source missing");if(top(p.tier))out.set(r.competition+":"+p.id,{competition:r.competition,sourceId:p.id,clubId:p.club,tier:p.tier,rank:p.rank});}
 return [...out.values()].sort((a,b)=>(a.competition+":"+a.sourceId).localeCompare(b.competition+":"+b.sourceId));}
const snapshots=w.meta.competitionCandidateSourceSnapshots??={};
let count=0,retained=0;
for(const cp of ledger.seasonResults){
 const s=cp.season,eid='ucl-'+s,d=read(cp.targetPath),fr=frozenSources(w,s);
 preV3(d);
 const prev=snapshots[eid]?.previousSync??w.meta.pendingCompetitionCandidateSync[eid];
 snapshots[eid]??={snapshotSourceCommit:w.meta.baselineCommit,preV3SourceCommit:base,previousSync:prev,previousEligibility:w.seasons[s].sourceEligibilityByCompetition?.ucl??null,independentEvaluationStatus:'frozen_until_separate_world_integration'};
 const linked=[],pending=[],removed=[],added=[],candidates=[];
 for(const p of d.players){
  const q=cp.players.find(x=>x.playerId===p.id),key=eid+':'+p.id,id=bucket('aliases',key),profile=bucket('profiles',id),rec=profile.records.find(r=>r.competition==='ucl'&&r.sourceId===p.id&&r.season===s);
  assert.deepEqual([rec.tier,rec.rank,rec.top,rec.position,!!rec.xi],[p.tier,p.rank,top(p.tier),p.position,d.bestXi.some(x=>x.playerId===p.id)],key);
  count++;
  if(!top(q.oldTier)&&!top(p.tier))continue;
  const prior=[...prev.linked,...prev.pending].find(x=>x.sourceId===p.id),f=fr.get(p.id);
  const common={sourceId:p.id,nameOriginal:p.nameOriginal,born:p.born,club:p.club,position:p.position,competitionTier:p.tier,competitionRank:p.rank,qualified:top(p.tier),profileId:id,worldSnapshotId:f?.worldId??null};
  if(top(p.tier)){
   const isNew=!top(q.oldTier);
   if(isNew)added.push(p.id);
   const item={...prior,...common,newlyEligible:isNew,status:prior?.status??'pending_world_identity_or_rating_review'};
   (prev.linked.includes(prior)?linked:pending).push(item);
   candidates.push({profileId:id,sourceId:p.id,clubId:p.club,position:p.position,tier:p.tier,rank:p.rank,qualified:true});
  }else{
   const others=otherSources(profile,s,f);if(others.length)retained++;
   removed.push({...common,otherQualifiedCompetitionSources:others,retainsOtherCompetitionEligibility:others.length>0});
  }
 }
 w.meta.pendingCompetitionCandidateSync[eid]={...prev,baselineCommit:base,sourceVersion:"competition-tier-v3",sourceApplicationLedger:reportPath,sourceSnapshotCommit:w.meta.baselineCommit,eligibleSourcePlayers:candidates.length,newlyEligibleSourcePlayers:added.length,removedEligibleSourcePlayers:removed.length,existingCandidateIdentityMatches:linked.length,linked,pending,removed,note:"Current UCL eligibility and ranks; historical World ratings, source records, World Class, XI and Hall of Fame remain frozen. New unassessed sources are pending."};
 w.seasons[s].sourceEligibilityByCompetition??={};w.seasons[s].sourceEligibilityByCompetition.ucl={sourceFile:cp.targetPath,status:"competition_tier_v3_current_source_eligibility",sourceBaseCommit:base,sourceApplicationLedger:reportPath,snapshotSourceCommit:w.meta.baselineCommit,candidateCount:candidates.length,newlyQualifiedSourceIds:added,removedQualifiedSourceIds:removed.map(x=>x.sourceId),candidates};
 assert.equal(linked.length+pending.length,candidates.length);
}
const output=JSON.stringify(w,null,2)+'\n';
if(process.argv.includes('--apply'))fs.writeFileSync('data/world-index.json',output);
else assert(output===fs.readFileSync('data/world-index.json','utf8'),'World source drift');
console.log({count,retained});
