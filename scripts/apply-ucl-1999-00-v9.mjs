import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {normalizeName} from '../assets/archive.mjs';
import {playerBucket} from '../assets/player-data.mjs';
const read=f=>JSON.parse(readFileSync(f,'utf8')),write=(f,v)=>writeFileSync(f,JSON.stringify(v,null,2)+'\n');
const season='1999-00',key='ucl-'+season,path='data/'+key+'.json',sourcePath='audit/evaluation-inbox/ucl-1999-00-v9.json',sourceCommit='0369cb83679415f854295653c50afdc4c3e4e017',sourceBlob='6fda9ed71cdaeae3fdc0b516f5d63b6ed2c5708f',base='53816c54d5724efdbbf7707f1bd123fd1b7dc05b';
const source='https://github.com/wjdduddlf112/footballarch/blob/'+sourceCommit+'/audit/evaluation-inbox/ucl-1999-00.json';
const raw=readFileSync(sourcePath,'utf8'),outer=JSON.parse(raw),p=JSON.parse(outer.patch.slice(outer.patch.indexOf('\n')+1));
assert.equal(execFileSync('git',['hash-object',sourcePath],{encoding:'utf8'}).trim(),sourceBlob);
assert.equal(outer.status,'COMPLETE');assert.equal(p.version,'V9');assert.equal(p.players.length,324);assert.equal(p.managers.length,18);
const d=read(path),oldPlayers=new Map(d.players.map(v=>[v.id,v])),clubs=new Map(d.clubs.map(v=>[v.id,v])),oldXi=new Map(d.bestXi.map(v=>[v.playerId,v]));
assert.equal(oldPlayers.size,70);assert(oldPlayers.size===p.players.filter(v=>oldPlayers.has(v.id)).length);
const profiles=new Map(),names=new Map(),master=read('data/player-master.json');
const ident=(n,b)=>normalizeName(n)+'|'+b;
for(const f of readdirSync('data/players/profiles').filter(f=>f.endsWith('.json')))for(const [id,x] of Object.entries(read('data/players/profiles/'+f))){profiles.set(id,x);for(const n of [x.nameOriginal,x.nameKo,...(x.aliases||[])].filter(Boolean)){let k=ident(n,x.born);if(!names.has(k))names.set(k,new Set());names.get(k).add(id)}}
const oldAlias=id=>{let k=key+':'+id;return read('data/players/aliases/'+playerBucket(k)+'.json')[k]};
const tiers=['S','A+','A','A-','B+','B','B-','C+','C','C-','D'];
const counts={},slotCounts={},identityAudit=[];
d.players=p.players.map(v=>{
 const old=oldPlayers.get(v.id),matches=names.get(ident(v.name,v.born))||new Set();
 assert(d.evaluatedClubs.includes(v.club));assert(tiers.includes(v.tier));assert(Number.isInteger(v.rank));assert(/^\d{4}-\d{2}-\d{2}$/.test(v.born),'Invalid DOB '+v.name);
 if(old)assert.equal(old.born,v.born,v.name+' existing DOB');
 if(old)assert.equal(old.club,v.club,v.name+' existing club');
 const priorId=old?oldAlias(v.id):null;
 const verifiedChoices={'ucl-1999-00-sparta-vladimir-labant':'p-45d56d70f24500bbfef7'};
 const explicit=verifiedChoices[v.id];
 if(explicit)assert(matches.has(explicit)&&master[explicit]?.born===v.born,'Verified identity choice no longer valid');
 const existingId=priorId||explicit||(matches.size===1?[...matches][0]:null);
 if(matches.size>1&&!priorId&&!explicit)throw Error('Ambiguous exact identity: '+v.name);
 const person=profiles.get(existingId);
 if(person)assert.equal(person.born,v.born,v.name+' profile DOB');
 const row={...(old||{}),id:v.id,name:old?.name||person?.nameOriginal||v.name,nameOriginal:old?.nameOriginal||person?.nameOriginal||v.name,nameKo:old?.nameKo||person?.nameKo||v.name,born:v.born,club:v.club,clubId:v.club,clubNameOriginal:old?.clubNameOriginal||clubs.get(v.club)?.nameOriginal||clubs.get(v.club)?.name||v.club,position:v.position,tacticalSlot:v.slot,season,role:old?.role||'candidate_verified_appearance',tier:v.tier,displayTier:v.tier,proposedTier:v.tier,rank:v.rank,review:'approved',candidateStatus:'approved',evaluationStatus:'approved',rankStatus:'independent_final_editorial_order',tierReview:'V9 bounded editorial reassessment',tierReason:v.editorialReview.basis,tierRationale:v.editorialReview.basis,finalEvaluationSource:source,threeSeasonAssessment:{seasons:['1997-98','1998-99','1999-00'],weighting:[10,30,60],review:'bounded_editorial_reassessment',independentUCLThreeSeasonAuditComplete:false,records:v.history,limitations:v.evidenceLimitations},sources:[...new Set([...(old?.sources||[]),source,...p.sources.slice(0,3).map(x=>x.url)])],currentSeasonStatsStatus:'existing verified facts preserved; V9 source data estimates where missing',statsScope:'UEFA Champions League main competition only',verificationStatus:'partially_verified'};
 for(const f of ['appearances','starts','minutes','goals'])if(row[f]==null)row[f]=f==='goals'?(v.current.officialGoals??null):(v.current[f]??null);
 row.assists=old?.assists??null;
 if(existingId&&person&&(!old||!priorId)){
  // Reuse canonical names for normalized exact identity. Existing master bindings are never rewritten.
  row.verifiedAliases=[...new Set([...(row.verifiedAliases||[]),v.name])];
  if(!old&&existingId.startsWith('p-')){
   const entry=master[existingId]??={nameKo:person.nameKo,nameOriginal:person.nameOriginal,born:person.born,previousIds:[]};
   assert.equal(entry.born,v.born,'Master binding date mismatch');
   entry.sourceKeys=[...new Set([...(entry.sourceKeys||[]),key+':'+v.id])];
  }
 }
 identityAudit.push({id:v.id,existingId:existingId??null,match:priorId?'prior_source_alias':explicit?'verified_master_choice_existing_same_name_dob_profiles':existingId?'exact_name_dob':'new_source_identity'});
 counts[v.club]=(counts[v.club]||0)+1;const sk=v.club+'/'+v.slot;slotCounts[sk]=(slotCounts[sk]||0)+1;
 return row;
});
assert.equal(new Set(d.players.map(v=>v.id)).size,324);assert.equal(Object.keys(counts).length,16);assert(Object.values(counts).every(n=>n<=22));assert(Object.values(slotCounts).every(n=>n<=2));
for(const pos of new Set(d.players.map(v=>v.position))){const rows=d.players.filter(v=>v.position===pos).sort((a,b)=>a.rank-b.rank);assert(rows.every((v,i)=>v.rank===i+1&&(!i||tiers.indexOf(rows[i-1].tier)<=tiers.indexOf(v.tier))))}
d.bestXi=p.summary.xi.map(v=>({...oldXi.get(v.id),playerId:v.id,tacticalSlot:v.slot,position:oldXi.get(v.id)?.position||v.position,displayPosition:oldXi.get(v.id)?.displayPosition||v.position,actualPosition:v.position,seasonPrimaryPosition:v.position,status:'approved',sources:[source],reason:'V9 final editorial Best XI; exact source selection retained.'}));
assert.equal(new Set(d.bestXi.map(v=>v.playerId)).size,11);
const tierCounts=p.summary.tierCounts;d.meta={...d.meta,candidateCount:324,label:'1999-00 UEFA Champions League · 324명 V9 최종 평가 반영',playerSelectionStatus:'16 clubs; 324 selected candidates, V9 editorial evaluation complete; historical evidence limitations retained',tierProposal:{status:'independent_final_evaluation',candidateCount:324,tierAssigned:324,rankAssigned:324},provisionalTierCounts:tierCounts,independentFinalEvaluation:{status:'complete_bounded_editorial_review',sourceBlobSha:sourceBlob,sourceCommitSha:sourceCommit,evaluated:324,added:254,excluded:0,source},bestXiReview:{...d.meta.bestXiReview,status:'approved',source,sourceBasis:'V9 editorial relative evaluation',caveat:'Historical match-level evidence and exact tactical role limitations retained.',size:11},verification:{...d.meta.verification,playerRosterComplete:false,playerTierValidated:324,playerHistoricalValidationPending:true,playerCandidateCount:324,finalEvaluatedCandidates:324,rankedFinalCandidates:324,provisionalTiers:324,unratedCandidates:0,rankedProvisionalCandidates:324,birthDatesPresent:324,birthDatesMissing:0,bestXiStatus:'approved_V9_editorial'}};
d.audit={...d.audit,v9:{source,sourceBlob,scope:p.method.completion,boundaryReview:p.candidateBoundaryReview,limitations:p.method.limitations,identityAudit}};
write(path,d);write('data/player-master.json',master);
const mp='data/managers/'+key+'.json',ap='data/manager-assessments.json',m=read(mp),a=read(ap);const prior=new Map(m.evaluations.map(v=>[v.id,v]));assert.equal(prior.size,18);const managers=p.managers.map(v=>{const old=prior.get(v.id);assert(old&&old.team===v.team);return {...old,tier:v.tier,rank:v.rank,reason:v.reason,bestManager:v.bestManager,status:'approved',finalDecision:true,sources:[...new Set([...(old.sources||[]),source])]}});m.evaluations=managers;a.editions[key]={...a.editions[key],rankings:managers,context:'V9 bounded editorial evaluation; current UCL campaign only, tenure limitations retained.'};write(mp,m);write(ap,a);
const vp='audit/evaluation-verified-source/'+key+'.json',vf=read(vp),rawHash=createHash('sha256').update(raw).digest('hex');
for(const [k,v] of Object.entries(vf.fixtures))assert.deepEqual(d[k],v,'Historical fixture drift '+k);
vf.sourceBlobSha=sourceBlob;vf.sourceCommitSha=sourceCommit;vf.sourceAudit=sourcePath;vf.auditSha256=rawHash;vf.rawAuditSha256=rawHash;vf.players=Object.fromEntries(p.players.map(v=>[v.id,[v.position,v.tier,v.rank]]));vf.xi=p.summary.xi.map(v=>[v.slot,v.id]);vf.xiDisplay=Object.fromEntries(d.bestXi.map(v=>[v.playerId,v.position]));vf.managers=managers.map(v=>[v.id,v.team,v.tier,v.rank,v.bestManager]);
const managerCompetitions=['premierleague','laliga','seriea','bundesliga','ligue1','ucl','uel','uecl'];
const top=new Set(tiers.slice(0,4));
const uelManifest='audit/evaluation-verified-source/uel-'+season+'.json';
const historicalUel=existsSync(uelManifest)?read(uelManifest).historicalManagerRankings:undefined;
const historicalUcl=[...prior.values()].map(({id,team,tier,rank})=>({id,team,tier,rank}));
const candidateSet=overrides=>new Set(managerCompetitions.flatMap(c=>(overrides[c]||a.editions[c+'-'+season]?.rankings||[]).filter(v=>top.has(v.tier)).map(v=>v.id)));
const uelOverride=historicalUel?{uel:historicalUel}:{};
const before=candidateSet({...uelOverride,ucl:historicalUcl}),after=candidateSet(uelOverride);
vf.historicalManagerRankings=historicalUcl;
vf.managerSourceEligibility={newlyQualified:[...after].filter(id=>!before.has(id)).sort(),formerlyQualified:[...before].filter(id=>!after.has(id)).sort(),note:'Independent World Manager evaluation unchanged; new source-qualified manager pending independent World review.'};vf.added=p.players.filter(v=>!oldPlayers.has(v.id)).map(v=>v.id);vf.removed=[];write(vp,vf);
execFileSync('node',['scripts/build-player-directory.mjs'],{stdio:'inherit'});
const wi='data/world-index.json',w=read(wi),ws=w.seasons[season],oldEligibility=ws.sourceEligibilityByCompetition.ucl,oldQualified=new Set(oldEligibility.candidates.map(v=>v.sourceId));
const worldIds=new Set(ws.candidates.map(v=>v.playerId));const qualified=d.players.filter(v=>tiers.indexOf(v.tier)<=3).map(v=>{const alias=key+':'+v.id;const profileId=read('data/players/aliases/'+playerBucket(alias)+'.json')[alias];assert(profileId,'Missing derived profile '+v.id);return {profileId,sourceId:v.id,clubId:v.club,position:v.position,tier:v.tier,rank:v.rank,qualified:true}});
assert.equal(qualified.length,126);
for(const item of identityAudit.filter(x=>x.existingId)){const alias=key+':'+item.id;const actual=read('data/players/aliases/'+playerBucket(alias)+'.json')[alias];assert.equal(actual,item.existingId,'Existing identity split '+item.id)}
ws.sourceEligibilityByCompetition.ucl={...oldEligibility,updated:'2026-12-11',status:'independent_final_source_eligibility',sourceBlobSha:sourceBlob,candidateCount:qualified.length,newlyQualifiedSourceIds:qualified.filter(v=>!oldQualified.has(v.sourceId)).map(v=>v.sourceId),candidates:qualified};write(wi,w);
execFileSync('node',['scripts/build-player-directory.mjs'],{stdio:'inherit'});execFileSync('node',['scripts/build-manager-directory.mjs'],{stdio:'inherit'});execFileSync('node',['scripts/audit-world-candidate-evidence.mjs'],{stdio:'inherit'});
const receipt='audit/evaluation-applied/ucl-1999-00-v9.json';
write(receipt,{schema:'football-archive-applied-v1',competition:'ucl',season,sourceBranch:'archive-eval/ucl-1999-00-v2',sourcePath:'audit/evaluation-inbox/ucl-1999-00.json',sourceBlobSha:sourceBlob,sourceCommitSha:sourceCommit,baseCommitSha:outer.baseCommitSha,applicationBaseCommitSha:base,status:'STAGED',supersedes:'audit/evaluation-applied/ucl-1999-00.json',verificationSummary:{players:324,added:254,excluded:0,managers:18,bestXi:11,bestManager:managers[0].id,topClass:126,sourceValues:'exact tiers/ranks/positions; existing verified historical facts preserved',worldIndependentRatings:'unchanged',worldLinked:qualified.filter(v=>worldIds.has(v.profileId)).length,worldPending:qualified.filter(v=>!worldIds.has(v.profileId)).length,deployment:'not asserted',existingTests:'pending stage CI'}});
console.log('UCL V9 stage generated 324 players; 18 managers; 126 source-qualified; World independent ratings unchanged.');
