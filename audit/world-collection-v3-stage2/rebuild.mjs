import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {eligible,normalizeTier,normalizeName,validDate,playerStats} from '../../assets/archive.mjs';
import {evaluationPaths} from '../../scripts/evaluation-version.mjs';

const BASE='545b02f34771deb3e1e577f89a438848dc2632ec', STAGE1='b0423b736b2d87bcc8d11b9d8a23a58317b4d523', OUT='audit/world-collection-v3-stage2';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')), save=(p,x)=>{fs.mkdirSync(p.slice(0,p.lastIndexOf('/')),{recursive:true});fs.writeFileSync(p,JSON.stringify(x)+'\n');};
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:128*1024*1024}).trim();
const at=(ref,path)=>JSON.parse(execFileSync('git',['show',ref+':'+path],{maxBuffer:128*1024*1024}));
const blob=p=>{const b=fs.readFileSync(p);return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b), top=t=>['S','A+','A','A-'].includes(normalizeTier(t));
const season=y=>y+'-'+String((y+1)%100).padStart(2,'0'), seasons=Array.from({length:27},(_,i)=>season(1999+i));
const comps=['premierleague','laliga','seriea','bundesliga','ligue1','ucl','uel','uecl'], sc=(s)=>comps.filter(c=>c!=='uecl'||s>='2021-22');
const refKey=r=>[r.sourceFile,r.sourceId,r.teamId].join('\t'), scope=(c,s)=>c+'-'+s;
const issues=[], identity=[], sourceChecks=[], allBySeason=new Map(), cupsBySeason=new Map(), sourceManifest={};
const add=(kind,detail)=>issues.push({kind,...detail});
assert.equal(git('rev-parse','HEAD'),BASE===git('rev-parse','HEAD')?BASE:git('rev-parse','HEAD'));
const finalAuditPath='audit/competition-tier-v3/final-integration-audit-20261214.json', audit=read(finalAuditPath);
assert.equal(audit.rows.length,194);for(const k of ['exactSources','rankChecks','xiChecks','worldCandidateSync'])assert.equal(audit.summary[k],194,k);
const auditRows=new Map(audit.rows.map(r=>[scope(r.competition,r.season),r]));assert.equal(auditRows.size,194);
const previousIndex=at(STAGE1,'audit/world-collection-v3/index.json');
const priorValidation=at(STAGE1,'audit/world-collection-v3/validation.json');
const oldIndex=read('data/world-collection/index.json'), world=read('data/world-index.json');
const loadShards=dir=>Object.assign({},...fs.readdirSync(dir).filter(x=>x.endsWith('.json')).map(x=>read(dir+'/'+x)));
const aliases=loadShards('data/players/aliases'), profiles=loadShards('data/players/profiles'), redirects=read('data/players/redirects.json');
const overrides={'p-ed8e6136e88f9845b9d9':'world-joaocancelo-1994-05-27'};
function resolve(id){const seen=new Set();while(id&&(overrides[id]||redirects[id]||world.playerAliases?.[id]?.playerId)){assert(!seen.has(id),'redirect cycle '+id);seen.add(id);id=overrides[id]||redirects[id]||world.playerAliases[id].playerId;}return id;}
const bio=new Map(), bk=(n,d)=>validDate(d)&&normalizeName(n)?normalizeName(n)+'|'+d:null;
for(const [id,p] of Object.entries(profiles))for(const n of [p.nameOriginal,p.nameKo,...(p.aliases||[])]){const k=bk(n,p.born);if(k){if(!bio.has(k))bio.set(k,new Set());bio.get(k).add(resolve(id));}}
const profileOf=id=>profiles[id]??null;
function identify(c,s,p,stageMap){
 const key=scope(c,s)+':'+p.id, direct=resolve(aliases[key]), stage=stageMap?.get(key);
 const matches=[...new Set([p.nameOriginal,p.name,p.nameKo].flatMap(n=>[...(bio.get(bk(n,p.born))??[])]))].filter(x=>profileOf(x));
 const id=profileOf(direct)?direct:profileOf(stage)?stage:matches.length===1?matches[0]:null;
 if(!id)return {id:null,method:'unresolved',matches};
 const pr=profileOf(id), mismatch=validDate(p.born)&&validDate(pr.born)&&pr.born!==p.born;
 const known=p.id==='ucl-2004-05-inter-cristiano-zanetti'&&id==='p-2e21ea5f378423f569ff';
 if(mismatch&&!known)return {id,method:'dob_conflict',matches,sourceBorn:p.born,profileBorn:pr.born};
 if(stage&&stage!==id)return {id,method:'stage_identity_conflict',matches,stage};
 return {id,method:known?'stage1_documented_dob_exception':profileOf(direct)?'existing_alias':profileOf(stage)?'stage1_verified_alias':'unique_name_and_dob',matches};
}
const oldStage=new Map(), oldDocs=new Map();
for(const s of seasons){const old=read('data/world-collection/'+s+'.json'), stage=at(STAGE1,'audit/world-collection-v3/seasons/'+s+'.json');oldDocs.set(s,old);oldStage.set(s,stage);}
const stageMap=new Map();for(const [s,d] of oldStage)for(const p of d.candidates)for(const r of p.eligibleSources)stageMap.set(scope(r.competition,s)+':'+r.sourceId,resolve(p.canonicalPlayerId));
const statsKeys=['appearances','starts','minutes','goals','assists','goalsConceded','officialMinutesIncludingStoppage'];
function stats(p,d,c){const v=playerStats(p,d,c);return Object.fromEntries(statsKeys.map(k=>[k,v[k]??null]));}
function rationale(p){return Object.fromEntries(['assessmentRationale','rankRationale','threeSeasonReview','threeSeasonContext','historicalReviewPeriod','historicalWeights','seasonEvidenceStatus','evaluationStatus','positionMajorityVerified','positionSource','verification','finalEvaluationSource','previousAssessmentRationale','externalAuditCorrections','evidence','source','sources','assistsProvider','assistsSource','goalsConcededSource','uclAssistProvider','ratingScore','averageRating','saves','cleanSheets','defensiveActions','chancesCreated','duelsWon','playerOfMatchCount','eligibilityStatus','evaluationReference','transferRecords','clubAtTournament'].filter(k=>Object.hasOwn(p,k)).map(k=>[k,p[k]]));}
function manifest(path,doc,ledger,sourceCommit){const e=scope(doc.meta.leagueId??doc.meta.competitionId??path.split('/').at(-1).split('-')[0],doc.meta.year??doc.meta.season);let receipt=null;try{const ep=evaluationPaths(path.slice(5,-5),doc),r=read(ep.receipt);receipt={path:ep.receipt,blobSha:blob(ep.receipt),status:r.status,sourceCommitSha:r.sourceCommitSha,sourceBlobSha:r.sourceBlobSha,sourcePath:r.sourcePath};if(r.status!=='APPLIED')add('historical_receipt_not_applied',{scope:e,receipt});}catch(error){add('historical_receipt_unverified',{scope:e,error:String(error)});}
 const m={path,sourceCommit:BASE,blobSha:blob(path),evaluationSourceCommit:sourceCommit??null,ledger,ledgerBlobSha:ledger&&fs.existsSync(ledger)?blob(ledger):null,receipt,season:doc.meta.season,metaSources:doc.meta.source??null};
 sourceManifest[path]=m;return m;
}
function collect(c,s,d,path,m,stageMap,year=null){const by=new Map(), clubs=new Map((d.clubs??[]).map(x=>[x.id,x])), keys=new Set(), qualifiedKeys=new Set();
 for(const p of d.players){const k=[path,p.id,p.club].join('\t');if(keys.has(k)){add('duplicate_source_record',{scope:scope(c,s),key:k});continue;}keys.add(k);const q=eligible(p)&&top(p.tier);if(q)qualifiedKeys.add(k);
  const ident=identify(c,year??s,p,stageMap);if(!ident.id||ident.method.includes('conflict')){identity.push({scope:scope(c,s),key:k,qualified:q,...ident,name:p.nameOriginal??p.name,born:p.born??null});if(q&&c!=='worldcup')add('qualified_identity_unresolved',{scope:scope(c,s),key:k,...ident});if(!ident.id)continue;}
  if(ident.method==='stage1_documented_dob_exception'||ident.method==='unique_name_and_dob'||ident.method==='stage1_verified_alias')identity.push({scope:scope(c,s),key:k,qualified:q,...ident});
  const st=stats(p,d,c), record={sourceFile:path,sourceId:p.id,competition:c,season:s,teamId:p.club,team:clubs.get(p.club)?.name??p.clubNameOriginal??p.club,clubAtTournament:p.clubAtTournament??null,position:p.position??null,tier:normalizeTier(p.tier),rank:p.rank??null,active:eligible(p),qualified:q&&c!=='worldcup',tournamentTopClass:q&&c==='worldcup',stats:st,recordStatus:st.appearances===0?'confirmed_zero_appearances':st.appearances==null?'appearance_record_missing':'appearance_record_available',sourceName:p.nameOriginal??p.name??null,sourceBorn:p.born??null,identityMethod:ident.method,sourceRef:m.sourceCommit,sourceBlobSha:m.blobSha,ledger:m.ledger,receiptPath:m.receipt?.path??null,evaluationSourceBlobSha:m.receipt?.sourceBlobSha??null,evidence:rationale(p),role:p.role??null};
  if(!by.has(ident.id))by.set(ident.id,[]);by.get(ident.id).push(record);
 }
 return {by,qualifiedKeys};
}
function mergeRecords(dest,src){for(const [id,r] of src){if(!dest.has(id))dest.set(id,[]);dest.get(id).push(...r);}}
for(const s of seasons){const records=new Map();for(const c of sc(s)){const row=auditRows.get(scope(c,s));assert(row);const path=row.mainDataPath,d=read(path),m=manifest(path,d,row.ledger,row.sourceCommit),actual=m.blobSha;
 const exact=actual===row.stagedBlob&&row.ledgerDataExact&&row.rankChecks&&row.bestXiChecks&&row.worldCandidateSyncExact;
 const r=collect(c,s,d,path,m,stageMap);
 const countExact=r.qualifiedKeys.size===row.competitionTopClass;
 if(!exact||!countExact)add('source_exactness_failed',{scope:scope(c,s),expected:row.stagedBlob,actual,count:r.qualifiedKeys.size,expectedCount:row.competitionTopClass});
 sourceChecks.push({...row,actualMainBlob:actual,mainApplied:exact&&countExact,sourceRef:BASE,qualifiedRecords:r.qualifiedKeys.size});
 mergeRecords(records,r.by);
 }allBySeason.set(s,records);}
const cupChecks=[];
for(const y of [2002,2006,2010,2014,2018,2022,2026]){const path='data/worldcup-'+y+'.json',d=read(path),s=d.meta.season,m=manifest(path,d,null,d.meta.independentFinalEvaluation?.sourceCommitSha),r=collect('worldcup',s,d,path,m,null,String(y));
 assert(seasons.includes(s));cupsBySeason.set(s,r.by);cupChecks.push({year:y,linkedSeason:s,sourceFile:path,sourceBlobSha:m.blobSha,receipt:m.receipt,topClass:r.qualifiedKeys.size,policy:'separate tournament evidence; no automatic World qualification; no retroactive club performance'});
}
const criteriaPath='audit/world-tier-calibration-v2/criteria-v2-approved.json',criteria=read(criteriaPath),v2SeasonOnly=/Season-only 100%/i.test(criteria.scope??'');
const oldStage19Path='audit/world-tier-calibration-v2/stage19-application-final.json', oldStage19=read(oldStage19Path);
const baselineRatingsPath='data/world-candidate-ratings.json.gz';
const sourceRefFields=r=>({sourceFile:r.sourceFile,sourceId:r.sourceId,teamId:r.teamId,tier:normalizeTier(r.tier),rank:r.rank??null,position:r.position??null,qualified:!!r.qualified,stats:Object.fromEntries(statsKeys.map(k=>[k,r.stats?.[k]??null]))});
const diffKey=r=>JSON.stringify(sourceRefFields(r));
const report=[], allLists={reusable:[],review:[],newEvaluation:[],excluded:[]};
const allProtected=['data/world-index.json','data/world-candidate-ratings.json.gz','data/world-collection/index.json',...seasons.map(s=>'data/world-collection/'+s+'.json')];
let totalSourceCount=0;
for(const s of seasons){
 const oldDoc=oldDocs.get(s), stage=oldStage.get(s), prior=new Map(oldDoc.candidates.map(p=>[resolve(p.canonicalPlayerId),p])), stagePrior=new Map(stage.candidates.map(p=>[resolve(p.canonicalPlayerId),p]));
 if(prior.size!==oldDoc.candidates.length)add('old_candidate_duplicate',{scope:s});
 const ratings=new Map();
 for(const r of world.seasons[s].candidates){const p=world.players[r.playerId],direct=resolve(aliases['world:'+r.playerId]||r.playerId),ids=profileOf(direct)?[direct]:[...(bio.get(bk(p?.nameOriginal,p?.born))??[])].filter(profileOf);if(ids.length!==1){add('unlinked_existing_rating',{scope:s,id:r.playerId,ids});continue;}const id=ids[0];if(!ratings.has(id))ratings.set(id,[]);ratings.get(id).push({playerId:r.playerId,position:r.primaryPosition,tier:r.worldTier,rank:r.worldPositionRank,confidence:r.confidence,worldClass:r.worldClass,sourcePath:'data/world-index.json',season:s,sourceBlobSha:blob('data/world-index.json')});}
 const calPath='audit/world-tier-calibration-v2/'+s+'-final-v2.json',cal=read(calPath),calBlob=blob(calPath),calRows=new Map();
 for(const r of cal.rows??[]){const id=resolve(aliases['world:'+r.playerId]||r.playerId);if(!calRows.has(id))calRows.set(id,[]);calRows.get(id).push(r);}
 const cur=allBySeason.get(s), final=[], removed=[], lists={reusable:[],review:[],newEvaluation:[],excluded:[]}, counts={sourceChanged:0,statsChanged:0,positionConflict:0,missingStatsCandidates:0,missingHistoryCandidates:0,missingNationality:0,criteriaMismatch:0,eligibleSources:0,allRelatedSources:0,stage1Added:0,stage1Removed:0};
 for(const [id,all] of cur){
  const qualified=all.filter(r=>r.qualified);if(!qualified.length)continue;
  const profile=profileOf(id), prev=prior.get(id), provisional=stagePrior.get(id), oldRating=ratings.get(id)??[], evidenceRows=calRows.get(id)??oldRating.flatMap(x=>(cal.rows??[]).filter(r=>r.playerId===x.playerId));
  const oldRecords=(prev?.records??[]).filter(r=>r.competition!=='worldcup'), bm=new Map(oldRecords.map(r=>[refKey(r),r])), am=new Map(all.map(r=>[refKey(r),r]));
  const added=[...am].filter(([k])=>!bm.has(k)).map(([,r])=>sourceRefFields(r)), deleted=[...bm].filter(([k])=>!am.has(k)).map(([,r])=>sourceRefFields(r)), changed=[...am].filter(([k,r])=>bm.has(k)&&diffKey(r)!==diffKey(bm.get(k))).map(([k,r])=>({before:sourceRefFields(bm.get(k)),after:sourceRefFields(r)}));
  const reasons=[];if(added.length||deleted.length||changed.length){reasons.push('competition_record_or_eligibility_changed');counts.sourceChanged++;}
  if(changed.some(x=>!eq(x.before.stats,x.after.stats))){reasons.push('statistics_changed');counts.statsChanged++;}
  const positions=[...new Set(all.filter(r=>r.active).map(r=>r.position).filter(Boolean))], domestic=all.filter(r=>r.active&&comps.slice(0,5).includes(r.competition)), domPos=[...new Set(domestic.map(r=>r.position).filter(Boolean))];
  let primary=positions.length===1?positions[0]:domPos.length===1?domPos[0]:null;
  const positionStatus=positions.length===1?'unanimous_archive_positions':primary?'domestic_primary_position_evidence':'unresolved_competition_position_conflict';
  if(positions.length!==1){reasons.push('competition_position_conflict');counts.positionConflict++;}
  if(primary&&oldRating.some(r=>r.position!==primary))reasons.push('world_primary_position_differs');
  if(prev&&(prev.born!==profile.born||prev.nameOriginal!==profile.nameOriginal))reasons.push('identity_profile_changed');
  const history=[0,1,2].map((offset)=>{const h=season(Number(s.slice(0,4))-offset), records=allBySeason.get(h)?.get(id)??[], cup=cupsBySeason.get(h)?.get(id)??[], embedded=all.flatMap(r=>{const x=r.evidence?.threeSeasonReview?.records?.[h];return x?[{sourceFile:r.sourceFile,sourceId:r.sourceId,record:x,sourceRef:r.sourceRef,sourceBlobSha:r.sourceBlobSha}]:[]});return {season:h,weight:[60,30,10][offset],records,worldCupEvidence:cup,embeddedHistoricalRecords:embedded,status:records.length?'archive_records_linked':embedded.length?'embedded_historical_records_only':h<'1999-00'?'outside_archive_range_no_season_record':'no_linked_archive_record'};});
  if(history.some(h=>h.status.includes('no_'))){counts.missingHistoryCandidates++;reasons.push('historical_record_gap');}
  const gaps=[];if(all.some(r=>statsKeys.filter(k=>!['goalsConceded','officialMinutesIncludingStoppage'].includes(k)).some(k=>r.stats[k]===null))){gaps.push('current_competition_statistics_missing');counts.missingStatsCandidates++;}
  if(!profile.country&&!profile.nationalities?.length){gaps.push('nationality_missing');counts.missingNationality++;}
  if(!primary)gaps.push('primary_position_needs_resolution');
  if(oldRating.length&&(!evidenceRows.length||evidenceRows.some(r=>!r.assessment&&!r.evidence)))reasons.push('existing_world_evaluation_evidence_incomplete');
  if(oldRating.length!==1&&oldRating.length)reasons.push('multiple_existing_world_ratings');
  if(oldRating.length&&v2SeasonOnly){reasons.push('v2_single_season_100_vs_v3_60_30_10');counts.criteriaMismatch++;}
  const stage1Change=!provisional?'added_since_stage1':provisional.eligibleSources.length!==qualified.length||!eq(provisional.eligibleSources.map(r=>[refKey(r),r.tier,r.rank,r.position]).sort(),qualified.map(r=>[refKey(r),r.tier,r.rank,r.position]).sort())?'changed_since_stage1':'unchanged_eligible_tuples';
  if(!provisional)counts.stage1Added++;
  const category=!oldRating.length?'newEvaluation':reasons.length?'review':'reusable';
  const out={canonicalPlayerId:id,season:s,nameOriginal:profile.nameOriginal??null,nameKo:profile.nameKo??null,born:profile.born??null,country:profile.country??null,nationalities:profile.nationalities??[],nationalitySource:profile.nationalitySource??null,primaryPosition:primary,primaryPositionStatus:positionStatus,positions,clubs:[...new Map(all.map(r=>[r.competition+'|'+r.teamId,{competition:r.competition,teamId:r.teamId,team:r.team}])).values()],qualifiedCompetitions:[...new Set(qualified.map(r=>r.competition))],eligibleSources:qualified,allRelatedCompetitionRecords:all,threeSeasonEvidence:history,existingWorldEvaluation:oldRating,existingV2Evidence:evidenceRows,existingV2Ledger:{path:calPath,blobSha:calBlob,criteriaPath,criteriaBlobSha:blob(criteriaPath)},worldRatingArchive:{path:baselineRatingsPath,blobSha:blob(baselineRatingsPath)},existingHistoricalCareerReferences:{earlyCareer:profile.earlyCareer??null,clubCareer:profile.clubCareer??null,sourcePolicy:'career spans are not assigned season-specific statistics'},changeStatus:prev?'RETAINED':'NEW',sourceChanges:{added,removed:deleted,changed},stage1Change,classification:category,reviewReasons:[...new Set(reasons)],missingEvidence:gaps,newWorldEvaluationRequired:category==='newEvaluation',existingEvaluationReusable:category==='reusable',reviewRequired:category==='review',existingEvidenceReusable:!!evidenceRows.length};
  lists[category].push(id);counts.eligibleSources+=qualified.length;counts.allRelatedSources+=all.length;final.push(out);
 }
 for(const [id,p] of prior)if(!final.some(r=>r.canonicalPlayerId===id)){removed.push({canonicalPlayerId:id,season:s,nameOriginal:p.nameOriginal,born:p.born,previousRecords:p.records,existingWorldEvaluation:ratings.get(id)??[],existingV2Evidence:calRows.get(id)??[],reason:'no_active_S_Aplus_A_Aminus_club_competition_record',classification:'excluded'});lists.excluded.push(id);}
 counts.stage1Removed=[...stagePrior.keys()].filter(id=>!final.some(r=>r.canonicalPlayerId===id)).length;
 const retained=final.filter(p=>p.changeStatus==='RETAINED').length, added=final.length-retained;
 assert.equal(prior.size,retained+removed.length);assert.equal(final.length,retained+added);assert.equal(new Set(final.map(r=>r.canonicalPlayerId)).size,final.length);
 assert.equal(final.length,lists.reusable.length+lists.review.length+lists.newEvaluation.length);
 const expected=sourceChecks.filter(r=>r.season===s).reduce((n,r)=>n+r.qualifiedRecords,0);
 if(counts.eligibleSources!==expected)add('candidate_source_coverage_mismatch',{scope:s,expected,covered:counts.eligibleSources});
 const keys=final.flatMap(p=>p.eligibleSources.map(refKey));assert.equal(new Set(keys).size,keys.length);
 totalSourceCount+=keys.length;
 const held=issues.filter(x=>x.scope===s||x.scope?.endsWith('-'+s));
 const summary={season:s,old:prior.size,retained,added,removed:removed.length,final:final.length,reusable:lists.reusable.length,review:lists.review.length,newEvaluation:lists.newEvaluation.length,...counts,status:held.length?'PARTIAL':'READY'};
 final.sort((a,b)=>a.canonicalPlayerId.localeCompare(b.canonicalPlayerId));
 save(OUT+'/seasons/'+s+'.json',{schemaVersion:2,base:BASE,stage1:STAGE1,summary,candidates:final,removed,lists,held,sourcePaths:sc(s).map(c=>'data/'+c+'-'+s+'.json'),worldCupPolicy:oldIndex.policy.worldCup});
 for(const k of Object.keys(lists))allLists[k].push(...lists[k].map(id=>({season:s,canonicalPlayerId:id})));
 report.push(summary);console.log(JSON.stringify(summary));
}
assert.equal(report.length,27);assert.equal(sourceChecks.length,194);
const totals=Object.fromEntries(Object.keys(report[0]).filter(k=>typeof report[0][k]==='number').map(k=>[k,report.reduce((n,r)=>n+r[k],0)]));
assert.equal(totals.old,oldIndex.totals.final);assert.equal(totals.old+totals.added-totals.removed,totals.final);
const protectedPaths=allProtected.map(path=>({path,blob:blob(path),baseline:git('rev-parse',BASE+':'+path)}));assert(protectedPaths.every(x=>x.blob===x.baseline));
const status=issues.length||sourceChecks.some(x=>!x.mainApplied)||report.some(x=>x.status!=='READY')?'INCOMPLETE':'COMPLETE';
const index={schemaVersion:2,status,baselineMain:BASE,stage1Commit:STAGE1,stage1Totals:previousIndex.totals,stage1PriorIssues:priorValidation.issues,confirmed:report.filter(r=>r.status==='READY').length,totals,seasons:report.map(r=>({...r,path:'seasons/'+r.season+'.json'})),sourceManifest:'source-manifest.json',validation:'validation.json',classification:'classification.json',policy:{candidateTiers:['S','A+','A','A-'],timeWeights:[60,30,10],domesticEuropean:[60,40],europeCoefficients:{ucl:1,uel:.8,uecl:.6},individualWeights:[30,25,20,15,10],worldCup:oldIndex.policy.worldCup,v2CriteriaMismatch:v2SeasonOnly,noNewWorldRatings:true}};
save(OUT+'/index.json',index);save(OUT+'/classification.json',allLists);
save(OUT+'/source-manifest.json',{baselineMain:BASE,finalAudit:{path:finalAuditPath,blobSha:blob(finalAuditPath)},competitionRows:sourceChecks,worldCupRows:cupChecks,sourceManifest});
save(OUT+'/identity-validation.json',{identity,unresolved:issues.filter(x=>x.kind.includes('identity')||x.kind.includes('rating'))});
save(OUT+'/validation.json',{status,baselineMain:BASE,stage1:STAGE1,totals,checks:{sourceCount:sourceChecks.length,exactMainSources:sourceChecks.filter(r=>r.mainApplied).length,eligibleSourceCoverage:totalSourceCount,expectedSourceCoverage:sourceChecks.reduce((n,r)=>n+r.qualifiedRecords,0),seasonCount:report.length,worldCupCount:cupChecks.length,protectedWorld:protectedPaths,existingV2Application:oldStage19.status,criteriaMismatch:v2SeasonOnly,uniqueCandidateSeason:true,balancedCounts:true},issues});
for(const s of seasons)assert.equal(read(OUT+'/seasons/'+s+'.json').summary.season,s);
console.log(JSON.stringify({status,totals,issues:issues.length}));if(status!=='COMPLETE')process.exitCode=2;
