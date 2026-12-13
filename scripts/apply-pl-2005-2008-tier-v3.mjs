import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
// Rebuild on latest integrated main; preserve original season pins and test v3 overlay.
const branch="archive-eval/pl-2005-2008-tier-v3";
const base="3eb6f7e926ff82310c88c7ba3b89d2cf6cfd7232";
const folder="audit/competition-tier-reclassification-v3/";
const prefix="premierleague-";
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const original=p=>JSON.parse(execFileSync("git",["show",base+":"+p],{encoding:"utf8",maxBuffer:32*1024*1024}));
const save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+"\n");
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const top=t=>["S","A+","A","A-"].includes(t);
const readAudit=x=>read(folder+prefix+x+".json");
const gk=readAudit("2005-2008-checkpoint");
const overlays=["hold-reconciliation","prior-season-reconciliation","targeted-reconciliation"].map(x=>readAudit("2005-2008-"+x).decisions);
const report={status:"APPLIED_ON_WORK_BRANCH_WITH_EXPLICIT_HOLDS",base,branch,scope:"Premier League 2005-06 to 2007-08 only",method:"Existing individual editorial judgments; no score, quota or automatic tier assignment. Rank repair by final tier and existing within-tier comparative order. Holds retain original tier, not a new judgment.",counts:{candidates:0,decided:0,held:0,tierChanges:0,rankChanges:0,topBefore:0,topAfter:0},seasons:{},worldEligibilityChanges:[],worldRatingsModified:false,hallOfFameModified:false};
for(const season of ["2005-06","2006-07","2007-08"]){
  const path="data/"+prefix+season+".json", old=original(path), data=read(path);
  assert.deepEqual(data,old,"base season changed; rebase/reconcile first: "+path);
  const all=[...gk.seasons[season].decisions,...readAudit(season+"-defensive-checkpoint").decisions,...readAudit(season+"-attacking-checkpoint").decisions];
  const map=new Map(all.map(x=>[x.id,x]));
  assert.equal(map.size,all.length);
  assert.equal(map.size,data.players.length);
  for(const rows of overlays)for(const x of rows.filter(x=>x.season===season)){
    assert.equal(map.get(x.id)?.status,"HOLD");map.set(x.id,x);
  }
  for(const p of data.players){
    const d=map.get(p.id);
    assert.ok(d&&d.reason&&d.oldTier===p.tier&&d.oldRank===p.rank&&d.position===p.position,p.id);
    assert.ok(tiers.includes(p.tier),p.id);
    if(d.status==="HOLD"){assert.equal(d.newTier,null);continue;}
    assert.equal(d.status,"PROVISIONAL_DECISION");
    assert.ok(tiers.includes(d.newTier)&&d.newMajor===d.newTier[0],p.id);
    p.tier=d.newTier;
  }
  for(const pos of new Set(data.players.map(p=>p.position))){
    const rows=data.players.filter(p=>p.position===pos);
    assert.equal(new Set(rows.map(p=>p.rank)).size,rows.length);
    const sorted=rows.slice().sort((a,b)=>tiers.indexOf(a.tier)-tiers.indexOf(b.tier)||a.rank-b.rank);
    sorted.forEach((p,i)=>{p.rank=i+1});
  }
  const prior=new Map(old.players.map(p=>[p.id,p]));
  const counts={candidates:data.players.length,decided:0,held:0,tierChanges:0,rankChanges:0,topBefore:0,topAfter:0};
  const changes=[],holds=[],matrix={},distributionBefore={},distributionAfter={};
  for(const p of data.players){
    const q=prior.get(p.id),d=map.get(p.id);
    const {tier,rank,...rest}=p,{tier:oldTier,rank:oldRank,...oldRest}=q;
    assert.deepEqual(rest,oldRest,"protected player data changed "+p.id);
    assert.ok(tiers.includes(tier));
    if(d.status==="HOLD"){assert.equal(tier,oldTier);counts.held++;holds.push({...d,retainedTier:tier,finalRank:rank});}
    else counts.decided++;
    if(tier!==oldTier)counts.tierChanges++;
    if(rank!==oldRank)counts.rankChanges++;
    counts.topBefore+=Number(top(oldTier));counts.topAfter+=Number(top(tier));
    distributionBefore[oldTier]=(distributionBefore[oldTier]||0)+1;distributionAfter[tier]=(distributionAfter[tier]||0)+1;
    const key=oldTier+"→"+tier;matrix[key]=(matrix[key]||0)+1;
    if(tier!==oldTier||rank!==oldRank)changes.push({id:p.id,name:p.name,position:p.position,oldTier,tier,oldRank,rank,reason:d.reason,status:d.status});
    if(top(oldTier)!==top(tier))report.worldEligibilityChanges.push({season,id:p.id,name:p.name,club:p.club,oldTier,tier,oldRank,rank,qualified:top(tier),status:"pending_separate_world_review"});
  }
  assert.equal(counts.decided+counts.held,counts.candidates);
  assert.equal(data.bestXi.length,11);
  assert.equal(new Set(data.bestXi.map(x=>x.playerId)).size,11);
  const xi=data.bestXi.map(x=>{
    const p=data.players.find(p=>p.id===x.playerId);assert.ok(p&&top(p.tier)&&map.get(p.id).status!=="HOLD",x.playerId);
    return {name:p.name,playerId:p.id,position:p.position,rank:p.rank,tier:p.tier,slot:x.tacticalSlot};
  });
  assert.deepEqual({...data,players:old.players},old,"protected season data changed");
  for(const k of Object.keys(counts))report.counts[k]+=counts[k];
  report.seasons[season]={counts,distributionBefore,distributionAfter,matrix,changes,holds,xi,xiDecision:"Retain all 11 existing editorial selections and tactical slots; no tier change invalidates a selection. Evra 2006-07 now LB rank 1; Clichy 2007-08 retains explicitly documented current-season XI exception."};
  save(path,data);
}
assert.equal(report.counts.candidates,476);
assert.equal(report.counts.held,49);
assert.equal(report.counts.decided,427);
assert.equal(report.counts.tierChanges,95);
assert.equal(report.counts.rankChanges,63);
save(folder+prefix+"2005-2008-application.json",report);
console.log(JSON.stringify(report.counts));
