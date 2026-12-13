import assert from "node:assert/strict";
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {verifyFinalSource} from "./verify-final-pl-source.mjs";
const folder="audit/competition-tier-reclassification-v3/";
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const save=(p,d)=>writeFileSync(p,JSON.stringify(d,null,2)+"\n");
const old=read(folder+"premierleague-2005-2008-application.json");
const evidence=read(folder+"premierleague-2005-2008-holds-fresh-research-20261213.json");
const path=folder+"premierleague-2005-2008-holds-applied.json";
assert(!existsSync(path),"Already applied; do not repeat");
assert.equal(old.counts.held,49);
assert.equal(evidence.rows.length,49);assert.equal(evidence.counts.held,0);
assert.equal(evidence.status,"EDITORIAL_DECISIONS_COMPLETE_NOT_APPLIED");
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const top=x=>tiers.slice(0,4).includes(x);
const result={status:"APPLIED_ON_WORK_BRANCH",scope:"Only 49 previous PL holds; other 427 grades immutable",source:"premierleague-2005-2008-holds-fresh-research-20261213.json",originalApplication:"premierleague-2005-2008-application.json",counts:{reviewed:0,held:0,tierChanges:0,rankChanges:0,lowConfidence:0},seasons:{},worldEligibilityChanges:[],worldRatingsModified:false,hallOfFameModified:false,worldSourceSnapshotPolicy:"Historical World source snapshot stays immutable per existing verification contract; current source eligibility delta and rebuilt candidate evidence recorded separately."};
for(const season of ["2005-06","2006-07","2007-08"]){
 verifyFinalSource(season);
 const file="data/premierleague-"+season+".json",d=read(file),before=structuredClone(d);
 const rows=evidence.rows.filter(x=>x.season===season),map=new Map(rows.map(x=>[x.id,x]));
 assert.equal(map.size,rows.length);
 assert.deepEqual([...map.keys()].sort(),old.seasons[season].holds.map(x=>x.id).sort());
 for(const p of d.players){
  const x=map.get(p.id);if(!x)continue;
  assert.equal(x.status,"EDITORIAL_DECISION");assert(x.rationale&&x.externalSources.length>0);assert(tiers.includes(x.recommendedTier));
  assert.deepEqual([p.position,p.tier,p.rank,p.club],[x.position,x.oldTier,x.oldRank,x.club],x.id);
  p.tier=x.recommendedTier;
 }
 for(const pos of new Set(d.players.map(p=>p.position))){const group=d.players.filter(p=>p.position===pos);group.sort((a,b)=>tiers.indexOf(a.tier)-tiers.indexOf(b.tier)||a.rank-b.rank);group.forEach((p,i)=>p.rank=i+1);}
 const changes=[];
 for(const [i,p] of d.players.entries()){
  const q=before.players[i],x=map.get(p.id);
  const {tier,rank,...rest}=p,{tier:oldTier,rank:oldRank,...oldRest}=q;
  assert.deepEqual(rest,oldRest);if(!x)assert.equal(tier,oldTier);
  if(tier!==oldTier||rank!==oldRank)changes.push({id:p.id,name:p.name,position:p.position,oldTier,oldRank,tier,rank,reason:x?.rationale??"Rank alignment after resolved hold tiers"});
  if(top(tier)!==top(oldTier))result.worldEligibilityChanges.push({season,id:p.id,name:p.name,oldTier,tier,qualified:top(tier)});
 }
 assert.deepEqual({...d,players:before.players},before);
 for(const x of d.bestXi){const p=d.players.find(p=>p.id===x.playerId);assert(p&&top(p.tier),x.playerId);}
 const entry={reviewed:rows.length,held:0,tierChanges:changes.filter(x=>x.tier!==x.oldTier).length,rankChanges:changes.filter(x=>x.rank!==x.oldRank).length,lowConfidence:rows.filter(x=>x.confidence==="low").length,topBefore:before.players.filter(p=>top(p.tier)).length,topAfter:d.players.filter(p=>top(p.tier)).length,changes};
 result.seasons[season]=entry;
 for(const k of Object.keys(result.counts))result.counts[k]+=entry[k];
 save(file,d);
}
assert.equal(result.counts.reviewed,49);assert.equal(result.counts.tierChanges,25);assert.equal(result.counts.held,0);
save(path,result);
for(const s of ["2005-06","2006-07","2007-08"])verifyFinalSource(s);
console.log(JSON.stringify(result.counts));
