import assert from 'node:assert/strict';
import {readFileSync as rf,writeFileSync as wf,readdirSync as ls,mkdirSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {eligible,normalizeTier,normalizeName,validDate} from '../../assets/archive.mjs';
import {evaluationPaths} from '../../scripts/evaluation-version.mjs';
const BASE='c69c7f80cbadbb52c6256a96d71832e5ea728bb5', OUT='audit/world-collection-v3', seasons=Array.from({length:27},(_,i)=>String(1999+i)+'-'+String((2000+i)%100).padStart(2,'0')), comps=['premierleague','laliga','seriea','bundesliga','ligue1','ucl','uel','uecl'];
const cupYears=[2002,2006,2010,2014,2018,2022,2026], top=t=>['S','A+','A','A-'].includes(normalizeTier(t)), read=p=>JSON.parse(rf(p,'utf8')), save=(p,x)=>{mkdirSync(p.slice(0,p.lastIndexOf('/')),{recursive:true});wf(p,JSON.stringify(x)+'\n');}, git=(...a)=>execFileSync('git',a,{maxBuffer:128*1024*1024,encoding:'utf8'}).trim(), blob=b=>createHash('sha1').update('blob '+Buffer.byteLength(b)+'\0').update(b).digest('hex');
const fetched=new Set(), fetchRef=ref=>{if(!fetched.has(ref)){try{git('cat-file','-e',ref+'^{tree}')}catch{git('fetch','--no-tags','--depth=1','origin',ref)}fetched.add(ref)}}, raw=(ref,p)=>{fetchRef(ref);return execFileSync('git',['show',ref+':'+p],{maxBuffer:128*1024*1024})}, at=(ref,p)=>JSON.parse(raw(ref,p)), eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b), key=(p)=>[p.id,p.club].join('\t'), tuple=p=>[p.position,normalizeTier(p.tier),p.rank??null,eligible(p)], sk=r=>[r.sourceFile,r.sourceId,r.teamId].join('\t');
const world=read('data/world-index.json'), oldIndex=read('data/world-collection/index.json'), alias=Object.assign({},...ls('data/players/aliases').filter(x=>x.endsWith('.json')).map(x=>read('data/players/aliases/'+x))), profiles=Object.assign({},...ls('data/players/profiles').filter(x=>x.endsWith('.json')).map(x=>read('data/players/profiles/'+x))), redirects=read('data/players/redirects.json'), master=read('data/player-master.json');
const overrides={'p-ed8e6136e88f9845b9d9':'world-joaocancelo-1994-05-27'};
function resolve(id){const seen=new Set();while(id&&(overrides[id]||redirects[id]||world.playerAliases?.[id]?.playerId)){assert(!seen.has(id));seen.add(id);id=overrides[id]||redirects[id]||world.playerAliases[id].playerId}return id}
const bio=new Map(), biok=(n,d)=>validDate(d)&&normalizeName(n)?normalizeName(n)+'|'+d:null;
for(const [id,p] of Object.entries(profiles))for(const n of [p.nameOriginal,p.nameKo,...(p.aliases||[])]){const k=biok(n,p.born);if(k){if(!bio.has(k))bio.set(k,new Set());bio.get(k).add(resolve(id))}}
const issues=[], compRows=[], summary=[], expectedKeys=new Set(), covered=new Set(), protectedPaths=['data/world-index.json','data/world-candidate-ratings.json.gz','data/world-collection/index.json'];
const add=(scope,kind,detail={})=>issues.push({scope,kind,...detail});
const sourceMap={
 'ligue1':[{ref:'3d083d9985f2a3c12fa00da9bdcb0f4a8ed951d5',range:seasons,ledger:'audit/competition-tier-v3/ligue1-all-application.json'}],
 'premierleague':[{ref:'f00d2cb2092f578d1edfe4db6a1a928327333c55',range:seasons.slice(9,12),ledger:'audit/competition-tier-reclassification-v3/premierleague-2008-2011-application.json'},{ref:'362e340ab79d3ce6c076a62422d5a930c67152c2',range:seasons.slice(21,24),ledger:'audit/competition-tier-v3/premierleague-2020-2023-application.json'}],
 'laliga':[{ref:'f09a031d6302b1882c88ab2ef82cab4d99873a1e',range:seasons.slice(18,21),ledger:'audit/competition-tier-v3/laliga-2017-2020-application.json'}],
 'seriea':[{ref:'6ea5be3c0801fc05a500e68fa22bc0ce19511c42',range:seasons.slice(3,6),ledger:'audit/competition-tier-v3/seriea-2002-2005-application.json'},{ref:'50741c832b31b691e34f3e1d08015100ed8eb959',range:seasons.slice(15,18),ledger:'audit/competition-tier-v3/seriea-2014-2017-application.json'},{ref:'71480def594c5c7b31bd1ee9956c53f204ebe417',range:seasons.slice(18,21),ledger:'audit/competition-tier-v3/seriea-2017-2020-application.json'}]
};
const UEL='820135f41960bce4052b5521743bb545fdb92b73', uel=new Map(), uelPatchRefs=new Map();
try{
  const groups=Array.from({length:9},(_,i)=>seasons[i*3]+'-'+seasons[i*3+2]);
  for(const g of groups){const r='archive-eval/competition-tier-v3-parallel-uel-'+g;git('fetch','--no-tags','--depth=1','origin',r);const commit=git('rev-parse','FETCH_HEAD');uelPatchRefs.set(g,commit);const dir='audit/competition-tier-v3/parallel/uel-'+g;mkdirSync(dir,{recursive:true});for(const n of ['manifest.json','patch.json'])wf(dir+'/'+n,raw(commit,dir+'/'+n));}
  const script=raw(UEL,'scripts/uel-all-27-tier-v3.mjs').toString()+'\nexport {plans,expected};\n';wf('scripts/world-v3-uel-replay-tmp.mjs',script);
  const mod=await import('../../scripts/world-v3-uel-replay-tmp.mjs');
  for(const [s,plan] of mod.plans()){try{const result=mod.expected(s,plan);uel.set(s,{...result,plan});}catch(e){add('uel-'+s,'pinned_patch_replay_failed',{error:String(e)})}}
}catch(e){add('uel','pinned_patch_setup_failed',{error:String(e)})}
const localPL=[{range:seasons.slice(3,6),ledger:'audit/competition-tier-v3/premierleague-2002-05-integration-result.json'},{range:seasons.slice(6,9),ledger:'audit/competition-tier-reclassification-v3/premierleague-2005-2008-holds-applied.json'}];
const priorUECL='51338d93ef87aaaf587c2bb9b5b4f6352f2ec754', priorUECLMerge='736632c591ce3e7fdf4d71b5b26e9da14efcf36f', laligaPending='22f390e49019f218801b5ba024dc7e4b2b76174a';
const localVerifications=[], deferredReview=[];
function checkLocalPL(s,main,local){
 const l=read(local.ledger), by=new Map(main.players.map(p=>[p.id,p]));assert.equal(by.size,main.players.length);
 if(s<='2004-05'){
  const handoff=read('audit/competition-tier-v3/premierleague-2002-05-integration-handoff.json'), summary=handoff.summaries.find(x=>x.season===s), r=l.results.find(x=>x.season===s), file='audit/competition-tier-v3/premierleague-'+s+'-checkpoint.json', cp=at(handoff.checkpointHead,file), map=new Map(cp.rows.map(x=>[x.id,x]));
  assert.equal(l.status,'SOURCE_SYNC_APPLIED');assert.equal(r.players,main.players.length);assert.equal(map.size,main.players.length);assert.equal(summary.total,main.players.length);
  for(const [id,p] of by){const x=map.get(id);assert(x,id);assert.deepEqual([p.position,p.tier,p.rank],[x.position,x.newTier,x.proposedRank],id);}
  assert.equal(r.eligibleAfter,main.players.filter(p=>eligible(p)&&top(p.tier)).length);assert.equal(summary.topAfter,r.eligibleAfter);
  return {method:'all_final_tuples_match_applied_checkpoint',records:main.players.length,checkpoint:file,checkpointRef:handoff.checkpointHead,checkpointBlobSha:blob(raw(handoff.checkpointHead,file)),application:local.ledger};
 }
 const appPath='audit/competition-tier-reclassification-v3/premierleague-2005-2008-application.json', app=read(appPath), h=l.seasons[s], a=app.seasons[s];assert.equal(l.status,'APPLIED_ON_WORK_BRANCH');assert.equal(h.held,0);assert.equal(l.counts.held,0);assert.equal(a.counts.candidates,main.players.length);
 const original=at(app.base,'data/premierleague-'+s+'.json'), expected=new Map(original.players.map(p=>[p.id,{...p}]));assert.equal(expected.size,by.size);
 for(const x of [...a.changes,...h.changes]){const p=expected.get(x.id);assert(p,x.id);assert.equal(p.position,x.position);p.tier=x.tier;p.rank=x.rank}
 for(const [id,p] of by){const x=expected.get(id);assert(x,id);assert.deepEqual([p.position,p.tier,p.rank],[x.position,x.tier,x.rank],id);}
 assert.equal(h.topAfter,main.players.filter(p=>eligible(p)&&top(p.tier)).length);
 return {method:'original_source_plus_application_plus_resolved_hold_tuples_exact',records:by.size,originalSourceRef:app.base,application:appPath,holdResolution:local.ledger,holds:0};
}
const allSources=new Map(), scopeIssues=new Set();
function source(c,s){
 const id=c+'-'+s,path='data/'+id+'.json', main=read(path), data=structuredClone(main);let doc=data, ref=BASE, ledger=null, sync=world.seasons[s].sourceEligibilityByCompetition?.[c], status='unverified_v3', baseReceipt=null, checks=[];
 try{const pp=evaluationPaths(id,main);baseReceipt=read(pp.receipt);assert.equal(baseReceipt.status,'APPLIED');checks.push('historical_receipt_APPLIED');}catch(e){add(id,'historical_receipt_error',{error:String(e)})}
 const mainMarker=main.meta?.competitionTierReclassificationV3;
 if(/v3/.test(sync?.status??'')){
  const actual=main.players.filter(p=>eligible(p)&&top(p.tier)).map(p=>[p.id,p.club,p.position,normalizeTier(p.tier),p.rank??null].join('\t')).sort(), snapshot=(sync.candidates??[]).map(p=>[p.sourceId,p.clubId,p.position,normalizeTier(p.tier),p.rank??null].join('\t')).sort();
  if(eq(actual,snapshot)){status='main_v3_snapshot_exact';ledger=sync.sourceApplicationLedger??mainMarker?.source??null;checks.push('main_source_snapshot_exact')}else add(id,'main_v3_snapshot_mismatch',{actual:actual.length,snapshot:snapshot.length});
 }else if(mainMarker?.source&&existsSync(mainMarker.source)){
  const l=read(mainMarker.source), map=new Map((l.rows??[]).map(p=>[p.id,p]));
  if(map.size===main.players.length&&main.players.every(p=>{const r=map.get(p.id);return r&&eq([p.position,p.tier,p.rank],[r.position,r.newTier,r.proposedRank])})&&(l.stats?.hold??0)===0){status='main_v3_ledger_exact';ledger=mainMarker.source;checks.push('all_final_tuples_exact')}
 }
 if(status==='unverified_v3'&&c==='premierleague'){const local=localPL.find(x=>x.range.includes(s));if(local&&existsSync(local.ledger)){ledger=local.ledger;try{const v=checkLocalPL(s,main,local);localVerifications.push({scope:id,...v});status='main_v3_ledger_exact';checks.push(v.method)}catch(e){const l=read(ledger);status='main_v3_application_present_pending_tuple_verification';add(id,'local_v3_ledger_requires_tuple_verification',{ledger,status:l.status??null,error:String(e)})}}}
 if(status==='unverified_v3'&&c==='uecl'){try{const prior=at(priorUECL,path);const a=main.players.map(p=>[p.id,p.club,p.position,p.tier,p.rank??null,p.eligibilityStatus??null]).sort(),b=prior.players.map(p=>[p.id,p.club,p.position,p.tier,p.rank??null,p.eligibilityStatus??null]).sort();assert.deepEqual(a,b);const v={scope:id,method:'merged_PR_383_all_player_tuples_exact',records:a.length,sourceRef:priorUECL,sourceBlobSha:blob(raw(priorUECL,path)),mergeCommit:priorUECLMerge,pullRequest:383};localVerifications.push(v);status='main_v3_ledger_exact';ledger='PR #383';checks.push(v.method)}catch(e){add(id,'uecl_merged_patch_mismatch',{error:String(e)})}}
 if(status==='unverified_v3'&&c==='laliga'&&s>='2005-06'&&s<='2007-08'){try{const p='audit/competition-tier-v3/laliga-2005-2008-consolidated-checkpoint.json',j=at(laligaPending,p);assert.equal(j.status,'INCOMPLETE');deferredReview.push({scope:id,sourceRef:laligaPending,path:p,sourceBlobSha:blob(raw(laligaPending,p)),status:j.status,totals:j.totals,rankFinalized:j.checks.rankFinalized,reason:j.caveat});ledger=p;}catch(e){add(id,'incomplete_checkpoint_read_failed',{error:String(e)})}}
 const overlay=sourceMap[c]?.find(x=>x.range.includes(s));
 if(status==='unverified_v3'&&overlay){try{
  const l=at(overlay.ref,overlay.ledger), branch=at(overlay.ref,path), sourceWorld=at(overlay.ref,'data/world-index.json'), snap=sourceWorld.seasons[s].sourceEligibilityByCompetition?.[c];const a=new Map(main.players.map(p=>[key(p),p])),b=new Map(branch.players.map(p=>[key(p),p]));assert.equal(a.size,main.players.length);assert.equal(b.size,branch.players.length);assert.deepEqual([...a.keys()].sort(),[...b.keys()].sort());
  for(const [k,p] of a){const q=b.get(k);assert.equal(p.position,q.position);assert.equal(p.born,q.born);assert.equal(eligible(p),eligible(q));}
  const actual=branch.players.filter(p=>eligible(p)&&top(p.tier)).map(p=>[p.id,p.club,p.position,normalizeTier(p.tier),p.rank??null].join('\t')).sort(),snapshot=(snap?.candidates??[]).map(p=>[p.sourceId,p.clubId,p.position,normalizeTier(p.tier),p.rank??null].join('\t')).sort();
  assert.deepEqual(actual,snapshot);assert(snap?.sourceApplicationLedger||l.status);doc=branch;ref=overlay.ref;ledger=overlay.ledger;status='pinned_applied_branch_snapshot_exact';checks.push('same_player_keys_position_dob','branch_eligible_tuples_exact');
 }catch(e){add(id,'applied_branch_verification_failed',{ref:overlay.ref,error:String(e)})}}
 if(c==='uel'&&uel.has(s)){try{const u=uel.get(s);assert.deepEqual(main,u.old);doc=u.next;ref=BASE;ledger=u.plan.dir+'patch.json';status='pinned_final_patch_replayed';checks.push('exact_base_and_pinned_patch','rank_tier_xi_validated')}catch(e){add(id,'uel_base_conflict',{error:String(e)})}}
 if(status==='unverified_v3'){add(id,'v3_final_source_not_verified',{historicalReceipt:baseReceipt?.sourceCommitSha??null});}
 const unresolved=!['main_v3_snapshot_exact','main_v3_ledger_exact','pinned_applied_branch_snapshot_exact','pinned_final_patch_replayed'].includes(status);
 if(unresolved)scopeIssues.add(id);
 const patchInfo=c==='uel'&&status==='pinned_final_patch_replayed'?{patchRef:uelPatchRefs.get(uel.get(s).plan.dir.match(/uel-(\d{4}-\d{2}-\d{4}-\d{2})/)[1]),patchPath:ledger,patchBlobSha:blob(rf(ledger)),replayScriptRef:UEL,originalSourceBlobSha:blob(rf(path))}:null;
 const row={competition:c,season:s,status,patchInfo,mainBlobSha:blob(rf(path)),sourceRef:ref,sourceBlobSha:ref===BASE?blob(rf(path)):c==='uel'?null:blob(raw(ref,path)),ledger,checks,historicalReceipt:baseReceipt?{status:baseReceipt.status,sourcePath:baseReceipt.sourcePath,sourceCommitSha:baseReceipt.sourceCommitSha,sourceBlobSha:baseReceipt.sourceBlobSha}:null,active:doc.players.filter(eligible).length,qualified:doc.players.filter(p=>eligible(p)&&top(p.tier)).length,mainQualified:main.players.filter(p=>eligible(p)&&top(p.tier)).length};
 compRows.push(row);allSources.set(id,{doc,row,path});return {doc,row,path};
}
for(const s of seasons)for(const c of comps.filter(c=>c!=='uecl'||s>='2021-22')){try{source(c,s)}catch(e){add(c+'-'+s,'source_read_failed',{error:String(e)});scopeIssues.add(c+'-'+s)}}
assert.equal(comps.length,8);
const cups=[];for(const y of cupYears){try{const p='data/worldcup-'+y+'.json',d=read(p),ep=evaluationPaths('worldcup-'+y,d),r=read(ep.receipt);cups.push({year:y,status:r.status,sourcePath:p,sourceCommitSha:r.sourceCommitSha,sourceBlobSha:r.sourceBlobSha,eligible:d.players.filter(p=>eligible(p)&&top(p.tier)).length,policy:'separate evidence; no automatic World qualification'});if(r.status!=='APPLIED')add('worldcup-'+y,'worldcup_not_applied')}catch(e){add('worldcup-'+y,'worldcup_check_failed',{error:String(e)})}}
save(OUT+'/competition-status.json',{base:BASE,rows:compRows,worldCups:cups,scopeIssues:[...scopeIssues],localVerifications,deferredReview});
const counts=['old','final','retained','added','removed','sourceChanged','existingEvaluation','newEvaluation','review','eligibleSources','coveredSources'];
for(const s of seasons){
 const oldDoc=read('data/world-collection/'+s+'.json'), old=new Map(oldDoc.candidates.map(p=>[resolve(p.canonicalPlayerId),p])), ratings=new Map(), missingOld=[];
 for(const r of world.seasons[s].candidates){const p=world.players[r.playerId],direct=resolve(alias['world:'+r.playerId]||r.playerId);const match=profiles[direct]?[direct]:[...(bio.get(biok(p?.nameOriginal,p?.born))??[])].filter(x=>profiles[x]);const id=match.length===1?match[0]:null;if(!id){missingOld.push(r.playerId);continue}if(!ratings.has(id))ratings.set(id,[]);ratings.get(id).push({playerId:r.playerId,position:r.primaryPosition,tier:r.worldTier,rank:r.worldPositionRank,confidence:r.confidence,worldClass:r.worldClass,sourcePath:'data/world-index.json',season:s});}
 if(missingOld.length)add(s,'unlinked_world_ratings',{ids:missingOld});
 if(old.size!==oldDoc.candidates.length)add(s,'old_canonical_duplicates',{old:oldDoc.candidates.length,unique:old.size});
 const cur=new Map(), all=new Map(), unresolved=[], seasonExpected=new Set(), seasonCovered=new Set();
 for(const c of comps.filter(c=>c!=='uecl'||s>='2021-22')){
  const x=allSources.get(c+'-'+s);if(!x)continue;const {doc,row,path}=x,clubs=new Map((doc.clubs??[]).map(p=>[p.id,p]));
  for(const p of doc.players.filter(eligible)){
   const src=[path,p.id,p.club].join('\t');if(!top(p.tier))continue;
   if(seasonExpected.has(src)){add(c+'-'+s,'duplicate_qualified_source',{src});continue}
   seasonExpected.add(src);expectedKeys.add(src);
   const mapped=alias[c+'-'+s+':'+p.id],id=resolve(mapped),profile=profiles[id];
   if(!profile){unresolved.push({src,id:id??null,name:p.nameOriginal??p.name,born:p.born,tier:p.tier});continue}
   const r={sourceFile:path,sourceId:p.id,competition:c,season:s,teamId:p.club,team:clubs.get(p.club)?.name??p.clubNameOriginal??p.club,position:p.position,tier:normalizeTier(p.tier),rank:p.rank??null,sourceRef:row.sourceRef,sourceBlobSha:row.sourceBlobSha,ledger:row.ledger,patchInfo:row.patchInfo,sourceStatus:row.status,sourceName:p.nameOriginal??p.name,sourceBorn:p.born??null,evidence:p.sources??p.evidence??p.source??null};
   if(validDate(p.born)&&profile.born!==p.born&&!(p.id==='ucl-2004-05-inter-cristiano-zanetti'&&id==='p-2e21ea5f378423f569ff'))add(c+'-'+s,'qualified_dob_mismatch',{id,src,sourceBorn:p.born,profileBorn:profile.born});
   if(!cur.has(id))cur.set(id,[]);cur.get(id).push(r);seasonCovered.add(src);covered.add(src);
  }
 }
 const out=[], removed=[], sourceChanges=[], added=[], retained=[], evaluated=[], newly=[], review=[];
 function oldSources(p){return new Map((p?.records??[]).filter(r=>r.qualified&&r.competition!=='worldcup').map(r=>[sk(r),{...r,tier:normalizeTier(r.tier)}]))}
 for(const [id,rs] of cur){
  const p=profiles[id],prev=old.get(id),before=oldSources(prev),after=new Map(rs.map(r=>[sk(r),r])),addSources=[...after].filter(([k])=>!before.has(k)).map(([,r])=>r),removeSources=[...before].filter(([k])=>!after.has(k)).map(([,r])=>r),changed=[...after].filter(([k,r])=>before.has(k)&&!eq([r.tier,r.rank,r.position],[before.get(k).tier,before.get(k).rank,before.get(k).position])).map(([k,r])=>({before:before.get(k),after:r}));
  const oldRating=ratings.get(id)??[], change=addSources.length+removeSources.length+changed.length>0, isNew=!prev, distinctPositions=[...new Set(rs.map(r=>r.position).filter(Boolean))], needReview=!!oldRating.length&&(change||oldRating.length!==1)||rs.some(r=>scopeIssues.has(r.competition+'-'+s))||(!oldRating.length&&distinctPositions.length!==1);
  const item={canonicalPlayerId:id,season:s,nameOriginal:p.nameOriginal??null,nameKo:p.nameKo??null,born:p.born??null,clubs:[...new Set(rs.map(r=>r.team))],positions:[...new Set(rs.map(r=>r.position))],primaryPosition:oldRating.length===1?oldRating[0].position:distinctPositions.length===1?distinctPositions[0]:null,primaryPositionStatus:oldRating.length===1?'existing_world_evaluation_preserved':distinctPositions.length===1?'unanimous_qualified_source_position':'source_positions_conflict_requires_review',existingWorldEvaluation:oldRating,eligibleSources:rs,changeStatus:isNew?'NEW':'RETAINED',sourceChanges:{added:addSources,removed:removeSources,changed},newWorldEvaluationRequired:oldRating.length===0,existingEvaluationReusable:oldRating.length===1&&!needReview,reviewRequired:needReview};
  assert(rs.every(r=>top(r.tier)&&seasonCovered.has(sk(r))));assert(rs.length>0);out.push(item);(isNew?added:retained).push(id);if(change)sourceChanges.push(id);if(oldRating.length)evaluated.push(id);else newly.push(id);if(needReview)review.push(id);
 }
 for(const [id,p] of old)if(!cur.has(id))removed.push({canonicalPlayerId:id,season:s,nameOriginal:p.nameOriginal,born:p.born,previousSources:[...oldSources(p).values()],existingWorldEvaluation:ratings.get(id)??[],status:'EXCLUDED_FROM_CANDIDATE_POOL_ONLY'});
 if(unresolved.length)add(s,'unresolved_eligible_source',{rows:unresolved});
 assert.equal(old.size,retained.length+removed.length);assert.equal(out.length,retained.length+added.length);assert.equal(new Set(out.map(x=>x.canonicalPlayerId)).size,out.length);assert.equal(seasonExpected.size,seasonCovered.size+unresolved.length);assert.equal(out.length,evaluated.length+newly.length);
 out.sort((a,b)=>a.canonicalPlayerId.localeCompare(b.canonicalPlayerId));const row={season:s,old:old.size,final:out.length,retained:retained.length,added:added.length,removed:removed.length,sourceChanged:sourceChanges.length,existingEvaluation:evaluated.length,newEvaluation:newly.length,review:review.length,eligibleSources:seasonExpected.size,coveredSources:seasonCovered.size,status:scopeIssues.size&&comps.some(c=>scopeIssues.has(c+'-'+s))||unresolved.length||missingOld.length||issues.some(x=>x.scope===s||x.scope.endsWith('-'+s))?'PARTIAL':'READY'};
 summary.push(row);save(OUT+'/seasons/'+s+'.json',{schemaVersion:1,base:BASE,summary:row,candidates:out,removed,lists:{added,retained,sourceChanged:sourceChanges,existingEvaluation:evaluated,newEvaluation:newly,review},unresolved,unlinkedOldRatings:missingOld});
 console.log(JSON.stringify(row));
}
assert.equal(summary.length,27);assert.equal(compRows.length,194);assert.equal(oldIndex.totals.final,summary.reduce((n,x)=>n+x.old,0));
for(const p of protectedPaths)assert.equal(blob(rf(p)),git('rev-parse',BASE+':'+p),'protected '+p);
const totals=Object.fromEntries(counts.map(k=>[k,summary.reduce((n,x)=>n+x[k],0)])), status=summary.every(s=>s.status==='READY')&&!issues.length&&expectedKeys.size===covered.size?'COMPLETE':'INCOMPLETE';
assert.equal(totals.old,totals.retained+totals.removed);assert.equal(totals.final,totals.retained+totals.added);
save(OUT+'/validation.json',{base:BASE,status,counts:totals,checks:{seasonCount:27,competitionSeasonCount:compRows.length,worldCupCount:cups.length,uniqueCandidateSeason:true,eligibleSources:expectedKeys.size,coveredSources:covered.size,oldAndFinalBalance:true,protectedWorldBlobsUnchanged:true,allJsonRoundTrip:true},issues,deferredReview,localVerifications});
save(OUT+'/index.json',{base:BASE,status,totals,confirmed:summary.filter(x=>x.status==='READY').length,seasons:summary.map(x=>({...x,path:'seasons/'+x.season+'.json'})),competitionStatus:'competition-status.json',validation:'validation.json',policy:{weights:[60,30,10],domesticEuropean:[60,40],europeCoefficients:{ucl:1,uel:.8,uecl:.6},noNewWorldRatings:true}});
for(const s of seasons)assert.equal(read(OUT+'/seasons/'+s+'.json').summary.season,s);
console.log(JSON.stringify({status,totals,confirmed:summary.filter(s=>s.status==='READY').length,issues:issues.length}));
