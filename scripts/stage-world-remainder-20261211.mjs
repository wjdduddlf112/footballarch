import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {gunzipSync,gzipSync} from 'node:zlib';
import {aggregateWorld} from '../assets/hall-of-fame.mjs';
import {managerHonors} from '../assets/manager-data.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const write=(p,v)=>{fs.mkdirSync(p.substring(0,p.lastIndexOf('/')),{recursive:true});fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n');};
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:100*1024*1024}).trim();
const pin=read('audit/world-source-staging-20261211.json');
const world=read('data/world-index.json'), managers=read('data/manager-assessments.json'), master=read('data/manager-master.json');
const ratings=JSON.parse(gunzipSync(fs.readFileSync('data/world-candidate-ratings.json.gz')));
const prior=JSON.parse(git('show','98247bf3078b9a4d5bd85def583b9846a24de69b:data/world-index.json'));
const tiers=['S','A+','A','A-','B+','B','B-','C+','C','C-','D'];
const top=new Set(tiers.slice(0,4)), positions=['GK','CB','LB','RB','DM','CM','CAM','LW','RW','ST'];
const normalize=t=>({A0:'A',B0:'B',C0:'C'}[t]??t);
const id=x=>x.canonicalPlayerId??x.playerId??x.id;
const mid=x=>x.managerId??x.canonicalManagerId??x.id;
const sorted=x=>[...x].sort();
const same=(a,b,msg)=>assert.deepEqual(sorted(a),sorted(b),msg);
const comps=['premierleague','laliga','seriea','bundesliga','ligue1','ucl','uel','uecl'];
const current=aggregateWorld(world);assert.deepEqual(current.issues,[],'current World integrity');
const snap=world.meta.hallOfFameSnapshot?.result??current;
assert.deepEqual(snap.issues,[],'baseline World integrity');
world.meta.hallOfFameSnapshot??={status:'preserved_pending_full_independent_reselection',baseCommitSha:pin.baselineCommit,result:snap};
managers.hallOfFameSnapshot??={status:'preserved_pending_full_independent_reselection',baseCommitSha:pin.baselineCommit,records:managerHonors(managers.world,{includeDrafts:true})};
world.meta.legacyAssessmentCounts??=structuredClone(world.meta.assessmentCounts);
const already=world.meta.independentWorldEvaluation.applied.slice();
const oldPending=world.meta.independentWorldEvaluation.pending.slice();
const plans=[],held=[];
for(const x of pin.sources){
 const s=x.season;
 if(!['2004-05','2006-07','2007-08','2008-09','2010-11','2014-15'].includes(s))continue;
 try{
  const v=read(x.sourcePath), path='data/world-collection/'+s+'.json', c=read(path);
  assert.equal(git('hash-object',x.sourcePath),x.sourceBlobSha);
  assert.equal(v.schema,'football-archive-world-evaluation-v1');assert.equal(v.competition,'world');assert.equal(v.season,s);assert.equal(v.status,'COMPLETE');assert.equal(v.unevaluatedCount,0);
  const origin='refs/remotes/origin/'+x.sourceBranch, commit=git('rev-parse',origin);
  assert.equal(git('rev-parse',commit+':'+x.sourcePath),x.sourceBlobSha,'source branch moved');
  assert.equal(git('hash-object',path),v.collectionBlobSha,'current collection SHA differs');
  const cand=new Map(c.candidates.map(q=>[q.canonicalPlayerId,q])), p=v.playerEvaluations, pm=new Map(p.map(q=>[id(q),q]));
  assert.equal(p.length,pm.size);assert.equal(p.length,v.candidateCount);assert.equal(p.length,v.evaluatedCount);same(pm.keys(),cand.keys(),'candidate IDs');
  for(const q of p){assert(positions.includes(q.position),'position '+id(q));assert(tiers.includes(normalize(q.tier)),'tier '+id(q));assert.equal(q.worldClass,top.has(normalize(q.tier)),'WC '+id(q));assert(q.reason,'reason '+id(q));}
  const selected=p.filter(q=>q.worldClass);assert.equal(selected.length,v.worldClassCount);
  const raw=Array.isArray(v.worldClassRankings)?v.worldClassRankings:Object.entries(v.worldClassRankings).flatMap(([position,list])=>list.map(q=>({...q,position:q.position??position})));
  same(raw.map(id),selected.map(id),'rankings IDs');
  for(const q of raw){const a=pm.get(id(q));assert.equal(normalize(q.tier),normalize(a.tier));assert.equal(q.rank,a.rank);if(q.position)assert.equal(q.position,a.position);}
  for(const pos of positions){const r=selected.filter(q=>q.position===pos).sort((a,b)=>a.rank-b.rank);r.forEach((q,i)=>{assert.equal(q.rank,i+1,'world rank '+pos);if(i)assert(tiers.indexOf(normalize(r[i-1].tier))<=tiers.indexOf(normalize(q.tier)),'tier order');});}
  const xi=v.bestXi.players??v.bestXi.slots, formation=v.bestXi.formation;
  assert.equal(xi.length,11);assert.equal(new Set(xi.map(id)).size,11);assert.equal(xi.filter(q=>pm.get(id(q))?.position==='GK').length,1);assert(xi.every(q=>pm.get(id(q))?.worldClass));
  const ed=comps.flatMap(comp=>(managers.editions[comp+'-'+s]?.rankings??[]).map(q=>({...q,comp})));
  const expected=new Set(ed.map(q=>q.id)), m=v.managerEvaluations, mids=m.map(mid);
  assert.equal(new Set(mids).size,mids.length,'duplicate managers');
  const merged={};
  for(const q of m)for(const a of [...(q.mergedSourceIds??[]),...(q.aliasIds??[])])if(a!==mid(q)){
    assert.equal(mid(q),'m-club-dc08e845475c3ef0');assert.equal(a,'m-club-4693f3c5138ebd5d');assert(['2021-22','2023-24'].includes(s));assert.equal(master[a].born,master[mid(q)].born);assert.equal(master[a].nameOriginal,master[mid(q)].nameOriginal);merged[a]=mid(q);
  }
  const sourceManagerIds=new Set([...mids,...Object.keys(merged)]);
  const missing=[...expected].filter(i=>!sourceManagerIds.has(i)).sort();
  const extra=[...sourceManagerIds].filter(i=>!expected.has(i)).sort();
  const ordered=[...m].sort((a,b)=>a.rank-b.rank);
  ordered.forEach((q,i)=>{assert(master[mid(q)]&&q.reason&&tiers.includes(normalize(q.tier)),'manager record');assert.equal(q.rank,i+1,'manager rank');if(i)assert(tiers.indexOf(normalize(ordered[i-1].tier))<=tiers.indexOf(normalize(q.tier)),'manager tier order');});
  assert.equal(mid(v.bestManager),mid(ordered[0]));assert(top.has(normalize(ordered[0].tier)));
  const managerComplete=missing.length===0;
  const ms=managerComplete?ordered.filter(q=>expected.has(mid(q))).map((q,i)=>({...q,originalSourceRank:q.rank,rank:i+1})): [];
  if(managerComplete){same(new Set([...ms.map(mid),...Object.keys(merged)]),expected,'eligible manager IDs after exclusion');assert.equal(mid(ms[0]),mid(v.bestManager),'best manager must be retained');}
  const managerCoverage={status:managerComplete?'COMPLETE_AFTER_ELIGIBILITY_FILTER':'HELD_MISSING_EVALUATIONS',missing,excluded:extra,sourceCount:m.length,eligibleCount:expected.size,appliedCount:ms.length,rankChanges:ms.filter(q=>q.rank!==q.originalSourceRank).map(q=>({id:mid(q),from:q.originalSourceRank,to:q.rank})),policy:'Keep source tier and reason; remove only IDs absent from current competition manager rankings, compress ranks in original order; if any eligible ID is missing, do not replace World Manager data.'};
  const club=q=>{const rows=cand.get(id(q)).records??[];const best=rows.find(r=>r.qualified&&['premierleague','laliga','seriea','bundesliga','ligue1'].includes(r.competition))??rows.find(r=>r.qualified)??rows[0];assert(best?.team,'club '+id(q));return best.team;};
  const ranks=selected.slice().sort((a,b)=>positions.indexOf(a.position)-positions.indexOf(b.position)||a.rank-b.rank).map(q=>({playerId:id(q),position:q.position,rank:q.rank,club:club(q),tier:normalize(q.tier)}));
  let slots;
  const older=prior.seasons[s]?.independentEvaluation?.sourceBlobSha===x.sourceBlobSha;
  if(older){
    slots=structuredClone(prior.seasons[s].bestXi.slots);
    same(slots.map(q=>q.playerId),xi.map(id),'prior normalized XI IDs');
  }else{
    const formations={'4-3-3':['LB LCB RCB RB','LCM DM RCM','LW ST RW'],'4-2-3-1':['LB LCB RCB RB','LDM RDM','LAM CAM RAM','ST'],'4-3-1-2':['LB LCB RCB RB','LCM DM RCM','CAM','LST RST']};
    const lines=formations[formation];assert(lines,'unsupported new XI formation');
    let cb=0;
    const mapped=xi.map(q=>{
      const raw=q.slot??q.displayPosition??q.position;let slot=raw;
      if(raw==='CB')slot=['RCB','LCB'][cb++];
      if(formation==='4-2-3-1')slot=({DM:'LDM',CM:'RDM',LW:'LAM',RW:'RAM'}[slot]??slot);
      if(formation==='4-3-1-2')slot=({LS:'LST',RS:'RST'}[slot]??slot);
      const a=pm.get(id(q));return {playerId:id(q),sourceSlot:raw,slot,position:slot,primaryPosition:a.position,club:club(a)};
    });
    const layout=new Map([['GK',{x:50,y:89}]]);
    lines.forEach((l,i)=>{const line=l.split(' ');const y=65-i* (lines.length===3?24:16);line.forEach((k,j)=>layout.set(k,{x:line.length===1?50:12+76*j/(line.length-1),y}));});
    same(mapped.map(q=>q.slot),layout.keys(),'XI display slots');slots=[...layout].map(([k,xy])=>({...mapped.find(q=>q.slot===k),...xy}));
  }
  const source={sourceStatus:v.status,sourceBlobSha:x.sourceBlobSha,sourceCommitSha:commit,collectionBlobSha:v.collectionBlobSha,limitations:v.limitations??[],integrationScope:managerComplete?'players_xi_managers':'players_xi_only',managerCoverage};
  const managerRows=ms.map(q=>{
    const key=mid(q), available=ed.filter(r=>r.id===key||merged[r.id]===key);
    assert(available.length,'manager source '+key);
    const chosen=available.find(r=>r.team===q.team||r.team===q.club)??available.find(r=>['premierleague','laliga','seriea','bundesliga','ligue1'].includes(r.comp))??available[0];
    const row={id:key,team:chosen.team,rank:q.rank,tier:normalize(q.tier),status:'approved',reason:q.reason,tactic:q.tactic??'원본 정성 평가 근거 참조',sources:['https://github.com/wjdduddlf112/footballarch/blob/'+commit+'/'+x.sourcePath],competitions:[...new Set(available.map(r=>r.comp))],sourceEvaluation:m.find(original=>mid(original)===key),sourceRank:q.originalSourceRank};
    if(q.rank===1)row.bestManager=true;return row;
  });
  const newEntry={...world.seasons[s],reviewCoverage:{candidateCount:p.length,gradedCount:p.length,ungradedCount:0,worldClassCount:selected.length,estimatedCount:0},candidates:p.map(q=>({playerId:id(q),primaryPosition:q.position,worldTier:normalize(q.tier),worldPositionRank:q.rank??null,worldClass:q.worldClass})),worldClass:{status:'published_review',rankings:ranks},bestXi:{status:'published_review',formation,slots},independentEvaluation:source};
  const newManager={status:'approved',context:'독립 최종 원본 반영. 원본 상태 COMPLETE. 적격 클럽 대회 감독 전수 평가.',independentEvaluation:source,rankings:managerRows.filter(q=>top.has(q.tier)),notSelected:managerRows.filter(q=>!top.has(q.tier)),held:[],...(Object.keys(merged).length?{verifiedSourceAliases:merged}:{})};
  plans.push({x,v,c,p,cand,source,newEntry,newManager:managerComplete?newManager:null,managerCoverage,commit,selected});
 }catch(e){held.push({season:s,reason:String(e.message).slice(0,5000)});}
}
assert(plans.length,'no applicable seasons');
for(const a of plans){
 const {x,v,c,p,cand,source,newEntry,newManager,managerCoverage,commit,selected}=a,s=x.season;
 for(const q of p){
  const key=id(q), bio=cand.get(key);
  assert(bio.born&&bio.nameOriginal,'candidate identity '+key);
  const value={nameKo:bio.nameKo??bio.nameOriginal,nameOriginal:bio.nameOriginal,born:bio.born};
  if(world.players[key])assert.equal(world.players[key].born,value.born,'birth mismatch '+key);
  else world.players[key]=value;
  if(!ratings.players[key])ratings.players[key]=value;
 }
 world.seasons[s]=newEntry;if(newManager)managers.world[s]=newManager;
 ratings.seasons[s]=p.map(q=>[id(q),q.position,normalize(q.tier),q.rank??null,null]);
 fs.mkdirSync('audit/evaluation-verified-source',{recursive:true});fs.copyFileSync(x.sourcePath,'audit/evaluation-verified-source/world-'+s+'.json');
 const receipt={schema:'football-archive-applied-v1',sourceSchema:v.schema,sourceStatus:v.status,competition:'world',season:s,sourceBranch:x.sourceBranch,sourcePath:x.sourcePath,sourceBlobSha:x.sourceBlobSha,sourceCommitSha:commit,baseCommitSha:v.baseCommitSha,collectionBlobSha:v.collectionBlobSha,status:newManager?'APPLIED':'PARTIAL_APPLIED',limitations:v.limitations??[],managerCoverage,verificationSummary:{players:p.length,worldClass:selected.length,managers:managerCoverage.appliedCount,bestXi:11,bestManager:newManager?mid(v.bestManager):null,sourceValues:'player tier/rank exact; XI display normalized; manager ineligible IDs removed with order preserved, or manager data untouched if missing',hallOfFame:'preserved pending full re-selection',deployment:'not asserted'}};
 write('audit/evaluation-applied/world-'+s+'.json',receipt);
}
const allRows=Object.values(ratings.seasons).flat(), est=allRows.filter(q=>q[4]!=null).length, wc=allRows.filter(q=>top.has(normalize(q[2]))).length;
const full=plans.filter(a=>a.newManager).map(a=>a.x.season),playerOnly=plans.filter(a=>!a.newManager).map(a=>a.x.season);
world.meta.independentWorldEvaluation={status:'partial_integration',applied:[...new Set([...already,...full])].sort(),playerApplied:[...new Set([...already,...plans.map(a=>a.x.season)])].sort(),playerOnly:playerOnly.sort(),pending:oldPending.filter(s=>!full.includes(s)).sort()};
world.meta.assessmentCounts={...world.meta.assessmentCounts,candidateRows:allRows.length,directlyReviewed:allRows.length-est,comparativeEstimates:est,worldClassRows:wc,worldClassPlayers:new Set(allRows.filter(q=>top.has(normalize(q[2]))).map(q=>q[0])).size,hallOfFamePlayers:snap.inducted.length,ungraded:0};
const final=aggregateWorld(world);assert.deepEqual(final.issues,[],'World integrity after staging');
write('data/world-index.json',world);write('data/manager-assessments.json',managers);
fs.writeFileSync('data/world-candidate-ratings.json.gz',gzipSync(JSON.stringify(ratings)+'\n',{level:9}));
write('audit/world-evaluation-integration-20261211-followup.json',{status:'STAGED_PENDING_TESTS',baseCommitSha:pin.baselineCommit,staged:plans.map(a=>({season:a.x.season,players:a.p.length,worldClass:a.selected.length,managerCoverage:a.managerCoverage})),held});
console.log(JSON.stringify({staged:plans.map(a=>a.x.season),held},null,2));
