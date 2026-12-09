import fs from 'node:fs';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {playerBucket} from '../assets/player-data.mjs';
import {normalizeName} from '../assets/archive.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const write=(p,o)=>{const s=fs.readFileSync(p,'utf8');fs.writeFileSync(p,JSON.stringify(o,null,s.startsWith('{\n  ')?2:undefined)+(s.endsWith('\n')?'\n':''));};
const d=read('data/worldcup-2022.json'),m=read('data/player-master.json'),w=read('data/world-index.json');
const spec=fs.readFileSync('audit/worldcup-2022-final-evaluation-20261210.txt','utf8');
const search=read('data/players/search.json')[0];
const alias=k=>read('data/players/aliases/'+playerBucket(k)+'.json')[k];
const getProfile=id=>read('data/players/profiles/'+playerBucket(id)+'.json')[id];
const by=new Map(d.players.map(p=>[p.id,p]));
const originalExcluded=d.audit.independentFinalEvaluation.excludedOriginalRows;
for(const p of originalExcluded){
 const key='worldcup-2022:'+p.id,id=alias(key);
 assert.ok(id,'excluded original profile '+p.id);
 const prof=getProfile(id),record=prof.records.find(r=>r.competition==='worldcup'&&r.season==='2022'&&r.sourceId===p.id);
 assert.ok(record,'excluded historical row '+p.id);
 const e=m[id]??={nameKo:prof.nameKo,nameOriginal:prof.nameOriginal,born:prof.born,previousIds:[]};
 assert.equal(e.born,p.born);
 if(e.sourceKeys)e.sourceKeys=e.sourceKeys.filter(k=>k!==key);
 e.archivedRecords??=[];
 if(!e.archivedRecords.some(r=>r.sourceId===p.id))e.archivedRecords.push({...record,archiveStatus:'excluded_from_active_candidate_pool',archiveReason:'2022 World Cup same-position backup replacement; original match data retained in independent evaluation audit.'});
}
for(const [sourceId,id] of [['wc22-fra-26','p-3ab378639fb61fd70cdd'],['wc22-por-15','p-67ed7cf5667f067f6163']]){
 const p=by.get(sourceId),prof=getProfile(id);assert.equal(prof.born,p.born);
 const e=m[id]??={nameKo:prof.nameKo,nameOriginal:prof.nameOriginal,born:prof.born,previousIds:[]};
 assert.equal(e.born,p.born);e.sourceKeys??=[];
 const key='worldcup-2022:'+sourceId;
 if(!e.sourceKeys.includes(key))e.sourceKeys.push(key);
}
const gradeFile='data/'+w.meta.candidateRatingsFile;
const grades=JSON.parse(gunzipSync(fs.readFileSync(gradeFile)));
assert.deepEqual(grades.columns,['playerId','primaryPosition','worldTier','worldPositionRank','estimateConfidence']);
const rows=grades.seasons['2022-23'];const ratingIds=new Set(rows.map(r=>r[0]));
const norm=x=>normalizeName(x||'');
function matchingGrade(p,profileId){
 const prof=getProfile(profileId), names=new Set([p.nameOriginal,p.nameKo,prof?.nameOriginal,prof?.nameKo,...(prof?.aliases||[])].filter(Boolean).map(norm));
 const same=Object.entries(grades.players).filter(([id,q])=>ratingIds.has(id)&&(grades.identityEvidence?.[id]?.born||q.born||q[2])===p.born&&(
 id===profileId||names.has(norm(q.nameOriginal||q.name||q[1]))||names.has(norm(q.nameKo||q[0]))));
 if(same.length===1)return same[0][0];if(same.length>1)throw Error('ambiguous rating '+p.id);
 if(ratingIds.has(profileId))return profileId;return null;
}
const eligible=p=>['S','A+','A','A-'].includes(p.tier);
const entered=spec.match(/^TOPCLASS_ENTER: (.+)$/m)[1].match(/wc22-[a-z]+-\d+/g),removed=spec.match(/^TOPCLASS_EXIT: (.+)$/m)[1].match(/wc22-[a-z]+-\d+/g);
assert.equal(entered.length,9);assert.equal(removed.length,2);
const eligibleRows=d.players.filter(eligible).map(p=>{
 const profileId=alias('worldcup-2022:'+p.id);assert.ok(profileId,'eligible alias '+p.id);
 const worldPlayerId=matchingGrade(p,profileId);
 return {sourceId:p.id,fifaPlayerId:p.fifaPlayerId,nameOriginal:p.nameOriginal,born:p.born,profileId,position:p.position,competitionTier:p.tier,competitionRank:p.rank,...(worldPlayerId?{worldPlayerId}:{} )};
});
assert.equal(eligibleRows.length,123);
const linked=[],pending=[];
for(const id of entered){const r=eligibleRows.find(x=>x.sourceId===id);assert.ok(r);(r.worldPlayerId?linked:pending).push({...r,status:r.worldPlayerId?'existing_world_rating_linked_unchanged':'pending_independent_world_rating_or_existing_rating_confirmation'});}
const excludedSources=removed.map(id=>{const p=by.get(id),profileId=alias('worldcup-2022:'+id),worldPlayerId=matchingGrade(p,profileId);return{sourceId:id,fifaPlayerId:p.fifaPlayerId,nameOriginal:p.nameOriginal,born:p.born,profileId,position:p.position,competitionTier:p.tier,competitionRank:p.rank,...(worldPlayerId?{worldPlayerId}:{}),status:'worldcup_source_eligibility_removed_other_sources_and_world_ratings_unchanged'};});
w.meta.pendingCompetitionCandidateSync??={};
w.meta.pendingCompetitionCandidateSync['worldcup-2022']={source:'data/worldcup-2022.json',season:'2022-23',baselineCommit:'f951b61606a83fae2ea28d6e2214771501ca98a3',eligibleSourcePlayers:123,newlyEligibleSourcePlayers:9,linked,pending,removed:excludedSources,eligibleSourceRows:eligibleRows,note:'Competition source references only. Compressed grade file has no source-reference columns; its existing grade rows and all independent World evaluations are preserved, including any pending independent grade.'};
write('data/player-master.json',m);write('data/world-index.json',w);
console.log(JSON.stringify({linked:linked.map(x=>[x.sourceId,x.worldPlayerId]),pending:pending.map(x=>x.sourceId),removed:excludedSources.map(x=>x.sourceId),eligible:eligibleRows.length}));
