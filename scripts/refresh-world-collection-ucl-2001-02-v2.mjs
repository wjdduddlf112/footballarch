// Targeted edition refresh: does not change World ratings or any other edition.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {eligible,normalizeTier,playerStats} from '../assets/archive.mjs';
import {evaluationPaths} from './evaluation-version.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8')),write=(p,v)=>writeFileSync(p,JSON.stringify(v)+'\n');
const sha=p=>execFileSync('git',['hash-object',p],{encoding:'utf8'}).trim();
const season='2001-02',key='ucl-'+season,path='data/world-collection/'+season+'.json';
const old=JSON.parse(execFileSync('git',['show','916dda7c5cfc80b44991a4f9c5179287e8d6f65b:'+path],{encoding:'utf8',maxBuffer:20*1024*1024})),world=read('data/world-index.json'),redirects=read('data/players/redirects.json'),aliases=Object.assign({},...readdirSync('data/players/aliases').filter(x=>x.endsWith('.json')).map(x=>read('data/players/aliases/'+x))),profiles=Object.assign({},...readdirSync('data/players/profiles').filter(x=>x.endsWith('.json')).map(x=>read('data/players/profiles/'+x)));
function resolve(id){const seen=new Set();while(id&&(redirects[id]||world.playerAliases?.[id]?.playerId)){assert(!seen.has(id));seen.add(id);id=redirects[id]||world.playerAliases[id].playerId;}return id;}
const top=t=>['S','A+','A','A-'].includes(normalizeTier(t));
const all=new Map(),cups=new Map(),sourceVerification={...old.sourceVerification};
const add=(m,id,r)=>{if(!m.has(id))m.set(id,[]);m.get(id).push(r);};
for(const sourceFile of old.sourceFiles){
 const doc=read(sourceFile),name=sourceFile.split('/').pop(),edition=name.slice(0,-5),comp=doc.meta.competitionId||doc.meta.leagueId,editionSeason=String(doc.meta.season);
 const {receipt:receiptPath,verified:verifiedPath}=evaluationPaths(edition,doc),receipt=read(receiptPath);
 const rows=doc.players.filter(eligible),clubMap=new Map(doc.clubs.map(x=>[x.id,x]));
 if(edition===key){const v=read(verifiedPath);assert.equal(rows.length,311);assert.equal(rows.filter(x=>top(x.tier)).length,103);assert.deepEqual(Object.fromEntries(rows.map(x=>[x.id,[x.position,x.tier,x.rank]])),v.players);sourceVerification[name]={...sourceVerification[name],sourcePath:sourceFile,sourceBlobSha:sha(sourceFile),receiptPath,receiptBlobSha:sha(receiptPath),evaluationSourceBlobSha:receipt.sourceBlobSha,evaluationSourceCommitSha:receipt.sourceCommitSha,evaluationSourcePath:receipt.sourcePath,verifiedPath,verifiedCount:311,rawSourceStatus:null,validatedOverrides:[],activeRows:311,activeTop:103,issues:[]};}
 for(const p of rows){
  const mapped=aliases[edition+':'+p.id],id=resolve(mapped);assert(id&&profiles[id],edition+':'+p.id);
  const profile=profiles[id],t=normalizeTier(p.tier),qualified=top(t),stats=playerStats(p,doc,receipt.competition),team=clubMap.get(p.club);
  assert(team,edition+':'+p.club);
  const records=(profiles[mapped]||profile).records.filter(r=>r.competition===receipt.competition&&String(r.season)===String(receipt.season)&&r.sourceId===p.id&&r.teamId===p.club);
  assert(records.some(r=>r.position===p.position&&normalizeTier(r.tier)===t&&r.rank===p.rank),'profile mismatch '+p.id);
  assert.equal(profile.born,p.born,'DOB mismatch '+p.id);
  const r={sourceFile,sourceId:p.id,competition:receipt.competition,season:String(receipt.season),teamId:p.club,team:team.name??p.clubNameOriginal??null,teamKo:team.nameKo??null,clubAtTournament:p.clubAtTournament??null,position:p.position??null,tier:p.tier??null,normalizedTier:t,rank:p.rank??null,stats:Object.fromEntries(['appearances','starts','minutes','goals','assists','goalsConceded','officialMinutesIncludingStoppage'].map(k=>[k,stats[k]??null])),qualified,canonicalPlayerId:id,sourceNameOriginal:p.nameOriginal??p.originalName??p.name??null,sourceNameKo:p.nameKo??null,sourceBorn:p.born??null,receiptPath,evaluationSourceBlobSha:receipt.sourceBlobSha,originalCanonicalPlayerId:mapped,identityStatus:'existing_canonical_binding',identityEvidence:null,sources:p.sources??p.source??null};
  add(receipt.competition==='worldcup'?cups:all,id,r);
 }
}
const previous=new Map();
for(const c of old.candidates)if(c.existingWorldRatings?.length)previous.set(c.canonicalPlayerId,c.existingWorldRatings);
for(const c of old.removedCandidates||[])if(c.previous?.length)previous.set(c.id,c.previous);
const candidates=[];
for(const [id,records] of all){
 const qualified=records.filter(x=>x.qualified);if(!qualified.length)continue;
 const p=profiles[id],clubs=[...new Map(records.map(r=>[r.competition+'\t'+r.teamId,{competition:r.competition,teamId:r.teamId,team:r.team,teamKo:r.teamKo}])).values()];
 candidates.push({canonicalPlayerId:id,nameKo:p.nameKo??null,nameOriginal:p.nameOriginal??null,born:p.born??null,season,aliases:p.aliases||[],identityStatus:'existing_canonical_binding',clubs,clubCareerReference:p.clubCareer??null,positions:[...new Set(records.map(r=>r.position).filter(Boolean))].sort(),qualifiedCompetitions:[...new Set(qualified.map(r=>r.competition))].sort(),records,worldCupEvidence:cups.get(id)||[],existingWorldRatings:previous.get(id)||[],needsIndependentWorldEvaluation:true});
}
candidates.sort((a,b)=>a.canonicalPlayerId.localeCompare(b.canonicalPlayerId));
const ids=new Set(candidates.map(c=>c.canonicalPlayerId));assert.equal(ids.size,candidates.length);
const oldIds=new Set(old.candidates.map(c=>c.canonicalPlayerId));
const addedCandidates=candidates.filter(c=>!previous.has(c.canonicalPlayerId)).map(c=>({id:c.canonicalPlayerId,nameOriginal:c.nameOriginal,qualifiedCompetitions:c.qualifiedCompetitions}));
const removedCandidates=[...previous].filter(([id])=>!ids.has(id)).map(([id,previous])=>({id,nameOriginal:profiles[id]?.nameOriginal??null,previous,existingWorldClass:world.seasons[season].worldClass.rankings.some(x=>resolve(aliases['world:'+x.playerId]||x.playerId)===id)}));
const existingWorldClassOutsideCandidatePool=world.seasons[season].worldClass.rankings.map(x=>({...x,canonicalPlayerId:resolve(aliases['world:'+x.playerId]||x.playerId)})).filter(x=>!ids.has(x.canonicalPlayerId));
const worldCupTopClass=[...cups].flatMap(([id,rs])=>rs.filter(x=>x.qualified).map(x=>({...x,linkedClubCandidate:ids.has(id)})));
const allTop=[...all.values()].flat().filter(r=>r.qualified),covered=candidates.flatMap(c=>c.records.filter(r=>r.qualified));
assert.equal(covered.length,allTop.length);assert.equal(covered.filter(r=>r.competition==='ucl').length,103);
const dupe=new Set();for(const r of covered){const k=r.sourceFile+'|'+r.sourceId+'|'+r.teamId;assert(!dupe.has(k),k);dupe.add(k)}
const updated={...old,candidateCount:candidates.length,candidates,sourceVerification,addedCandidates,removedCandidates,existingWorldClassOutsideCandidatePool,worldCupTopClass,missingQualifiedSourceKeys:[],evaluationStatus:old.identityConflicts?.length||old.unlinkedExistingWorldRatings?.length||Object.values(sourceVerification).some(v=>v.issues?.length)?'PARTIAL':'READY',editionRefresh:{sourceEdition:key,sourceBlobSha:sourceVerification[key+'.json'].evaluationSourceBlobSha,priorCandidateCount:old.candidateCount,newlyEligibleCanonicalIds:[...ids].filter(id=>!oldIds.has(id)),noLongerEligibleCanonicalIds:[...oldIds].filter(id=>!ids.has(id)),worldEvaluationsChanged:false}};
assert.equal(updated.evaluationStatus,'READY');
write(path,updated);
const indexPath='data/world-collection/index.json',index=read(indexPath),i=index.seasons.findIndex(x=>x.season===season);assert(i>=0);const oldSummary=index.seasons[i];
const summary={...oldSummary,final:candidates.length,retained:candidates.length-addedCandidates.length,added:addedCandidates.length,removed:removedCandidates.length,existingWorldClassOutside:existingWorldClassOutsideCandidatePool.length,worldCupTopClass:worldCupTopClass.length,status:updated.evaluationStatus};
index.seasons[i]=summary;for(const k of ['final','retained','added','removed','existingWorldClassOutside','worldCupTopClass'])if(typeof index.totals[k]==='number')index.totals[k]+=summary[k]-oldSummary[k];
const docs=index.seasons.map(s=>s.season===season?updated:read(s.path));index.totals.uniquePlayers=new Set(docs.flatMap(s=>s.candidates.map(c=>c.canonicalPlayerId))).size;
index.totals.eligibleSourceRows=docs.reduce((n,s)=>n+s.candidates.reduce((m,c)=>m+c.records.filter(r=>r.qualified).length,0)+(s.missingQualifiedSourceKeys?.length||0),0);
index.totals.coveredSourceRows=docs.reduce((n,s)=>n+s.candidates.reduce((m,c)=>m+c.records.filter(r=>r.qualified).length,0),0);
index.status=index.seasons.every(s=>s.status==='READY')?'READY':'PARTIAL';
write(indexPath,index);console.log(JSON.stringify({season,old:old.candidateCount,new:updated.candidateCount,top:103,added:updated.editionRefresh.newlyEligibleCanonicalIds,removed:updated.editionRefresh.noLongerEligibleCanonicalIds}));
