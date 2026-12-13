import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const read=p=>JSON.parse(readFileSync(p,'utf8')), save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n');
const folder='audit/competition-tier-v3/', handoff=read(folder+'premierleague-2002-05-integration-handoff.json');
const w=read('data/world-index.json'), top=t=>['S','A+','A','A-','A0'].includes(t);
const seasons=['2002-03','2003-04','2004-05'];
const results=[];
for(const s of seasons){
 const eid='premierleague-'+s,path='data/'+eid+'.json',d=read(path);
 const old=JSON.parse(execFileSync('git',['show','origin/main:'+path],{encoding:'utf8',maxBuffer:32*1024*1024}));
 const cp=read(folder+eid+'-checkpoint.json'), rows=new Map(cp.rows.map(x=>[x.id,x])), prior=new Map(old.players.map(x=>[x.id,x])), cur=new Map(d.players.map(x=>[x.id,x]));
 assert.equal(rows.size,d.players.length);assert.equal(prior.size,cur.size);
 assert.deepEqual({...d,players:old.players},old);
 for(const p of d.players){
  const q=prior.get(p.id),x=rows.get(p.id);assert(q&&x&&x.reason,p.id);
  assert.deepEqual([x.position,x.oldTier,x.oldRank,x.newTier,x.proposedRank],[p.position,q.tier,q.rank,p.tier,p.rank],p.id);
  const {tier,rank,...a}=p,{tier:ot,rank:or,...b}=q;assert.deepEqual(a,b,p.id);
 }
 const entry=w.seasons[s], sync=w.meta.pendingCompetitionCandidateSync[eid];
 assert(sync);const oldEligible=old.players.filter(p=>top(p.tier)), eligible=d.players.filter(p=>top(p.tier));
 assert.equal(sync.eligibleSourcePlayers,oldEligible.length);
 const existing=new Map([...sync.linked,...sync.pending].map(x=>[x.sourceId,x]));
 assert.equal(existing.size,oldEligible.length);
 const make=(p,qualified)=>({sourceId:p.id,nameOriginal:p.nameOriginal,born:p.born,club:p.club,position:p.position,competitionTier:p.tier,competitionRank:p.rank,qualified});
 const linked=[],pending=[],removed=new Map(sync.removed.map(x=>[x.sourceId,x]));
 for(const p of eligible){
  const x=existing.get(p.id);
  if(x){assert.equal(x.competitionTier,prior.get(p.id).tier); const y={...x,...make(p,true)};(x.worldId?linked:pending).push(y);}
  else{pending.push({...make(p,true),newlyEligible:true,status:'pending_world_identity_or_rating_review'});}
  removed.delete(p.id);
 }
 for(const p of d.players.filter(p=>!top(p.tier))){
  if(top(prior.get(p.id).tier)||removed.has(p.id))removed.set(p.id,make(p,false));
 }
 Object.assign(sync,{eligibleSourcePlayers:eligible.length,newlyEligibleSourcePlayers:[...linked,...pending].filter(x=>x.newlyEligible).length,removedEligibleSourcePlayers:removed.size,existingCandidateIdentityMatches:linked.length,linked,pending,removed:[...removed.values()],note:'Current competition source qualification synchronized; independent World ratings, selections and Hall of Fame preserved. Newly eligible without existing season rating awaits separate World review.'});
 const recordsBefore=entry.candidates.map(c=>[c.playerId,c.worldTier,c.worldClass,c.worldPositionRank]);
 let changes=0;
 for(const c of entry.candidates)for(const x of c.records.filter(x=>x.file===path)){
  const p=cur.get(x.id??x.playerId);assert(p,x.id);
  if(x.tier!==p.tier||x.qualified!==top(p.tier))changes++;
  x.tier=p.tier;x.qualified=top(p.tier);
 }
 assert.deepEqual(entry.candidates.map(c=>[c.playerId,c.worldTier,c.worldClass,c.worldPositionRank]),recordsBefore);
 const el=entry.sourceEligibilityByCompetition?.premierleague;
 if(el){
  const map=new Map(el.candidates.map(x=>[x.sourceId,x]));
  el.candidates=eligible.map(p=>({...map.get(p.id),sourceId:p.id,position:p.position,tier:p.tier,rank:p.rank,clubId:p.club,qualified:true}));el.candidateCount=eligible.length;
 }
 assert.equal(eligible.length,handoff.summaries.find(x=>x.season===s).topAfter);
 results.push({season:s,players:d.players.length,eligibleBefore:oldEligible.length,eligibleAfter:eligible.length,entered:eligible.filter(p=>!top(prior.get(p.id).tier)).map(p=>p.id),exited:d.players.filter(p=>top(prior.get(p.id).tier)&&!top(p.tier)).map(p=>p.id),updatedWorldSourceRecords:changes});
}
assert.equal(results.reduce((n,x)=>n+x.players,0),398);
assert.equal(results.reduce((n,x)=>n+x.entered.length,0),1);assert.equal(results.reduce((n,x)=>n+x.exited.length,0),6);
save('data/world-index.json',w);
const verifier='scripts/verify-final-pl-source.mjs';
let v=readFileSync(verifier,'utf8');
const needle='if(hasTierV3(s))verifiedTierV3(s,m,d);else assert.deepEqual(Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]])),m.players);';
assert(v.includes(needle));
v=v.replace(needle,`if(s==='2004-05'&&existsSync('audit/competition-tier-v3/premierleague-2004-05-checkpoint.json')){
 const cp=read('audit/competition-tier-v3/premierleague-2004-05-checkpoint.json');
 const rows=new Map(cp.rows.map(x=>[x.id,x]));assert.equal(rows.size,d.players.length);
 for(const p of d.players){const x=rows.get(p.id);assert(x&&x.reason,p.id);
 assert.deepEqual([x.position,x.oldTier,x.oldRank],m.players[p.id],p.id+' pinned historical decision');
 assert.deepEqual([p.position,p.tier,p.rank],[x.position,x.newTier,x.proposedRank],p.id+' audited v3 decision');}
 }else `+needle);
writeFileSync(verifier,v);
save(folder+'premierleague-2002-05-integration-result.json',{status:'SOURCE_SYNC_APPLIED',results,worldRatingsChanged:false,bestXiChanged:false,hallOfFameChanged:false,originalReceiptsPreserved:true});
console.log(JSON.stringify(results));
