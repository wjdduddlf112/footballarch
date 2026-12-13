import {preV3} from "./ucl-tier-v3.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";

// DRAFT data structural verification, NOT proof of historical completion.
const d=preV3(JSON.parse(fs.readFileSync("data/ucl-2006-07.json","utf8")));
const positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const clubIds=new Set(d.clubs.map(x=>x.id));
assert.equal(d.meta.season,"2006-07");
assert.equal(d.meta.competitionId,"ucl");
if(d.meta.status==="approved"){
 const f=JSON.parse(fs.readFileSync("audit/evaluation-verified-source/ucl-"+d.meta.season+".json","utf8")); // final source manifest
 assert.equal(d.players.length,Object.keys(f.players).length);
 assert.equal(new Set(d.players.map(p=>p.id)).size,d.players.length);
 for(const p of d.players){assert.deepEqual([p.position,p.tier,p.rank],f.players[p.id]);assert.equal(p.review,"approved");assert.equal(p.displayTier,p.tier);assert(d.evaluatedClubs.includes(p.club));if(p.starts!=null&&p.appearances!=null)assert(p.starts<=p.appearances);}
 for(const [k,v] of Object.entries(f.fixtures))assert.deepEqual(d[k],v,k);
 assert.deepEqual(d.bestXi.map(p=>[p.tacticalSlot,p.playerId]),f.xi);assert.equal(d.meta.formation,f.formation);assert.equal(new Set(d.bestXi.map(p=>p.playerId)).size,11);
 const m=JSON.parse(fs.readFileSync("data/managers/ucl-"+d.meta.season+".json","utf8"));assert.deepEqual(m.evaluations.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]),f.managers);
 console.log("PASS exact final source and original historical fixtures",d.meta.season);
}else{
assert.equal(d.meta.status,"draft_unapproved");
assert.equal(d.clubs.length,32);
assert.equal(clubIds.size,32);
assert.equal(d.participants.length,32);
assert.equal(d.groups.length,8);
assert.equal(d.evaluatedClubs.length,16);
assert.equal(new Set(d.evaluatedClubs).size,16);
assert.equal(d.matches.length,125);
assert.equal(d.matches.filter(x=>x.round==="group_stage").length,96);
assert.equal(d.matches.filter(x=>x.round!=="group_stage").length,29);
assert.equal(d.matches.reduce((n,x)=>n+x.homeGoals+x.awayGoals,0),309);
assert.equal(new Set(d.matches.map(x=>x.id)).size,125);
assert.equal(d.players.length,278);
assert.equal(new Set(d.players.map(x=>x.id)).size,278);
assert.equal(d.players.filter(x=>x.role==="starter").length,176);
assert.equal(d.players.filter(x=>x.role==="backup").length,102);
const isIneligible=p=>String(p.eligibilityStatus||"").startsWith("not_eligible");
const eligible=d.players.filter(p=>!isIneligible(p));
const excluded=d.players.filter(isIneligible);
assert.equal(excluded.length,1);
assert.equal(excluded[0].id,"ucl-2006-07-bayern-bixentelizarazu");
assert.equal(excluded[0].tier,null);assert.equal(excluded[0].rank,null);
assert.equal(eligible.length,277);
const rated=eligible.filter(p=>p.tier!=null).length;
const unrated=eligible.length-rated;
assert.equal(rated,277);assert.equal(unrated,0);
assert.equal(d.meta.verification.rankedProvisionalCandidates,rated);
assert.equal(d.meta.verification.unratedCandidates,d.players.length-rated);
const slotReview=[];
for(const group of d.groups){
 assert.equal(group.stage,1);
 assert.equal(group.table.length,4);
 const inGroup=new Set(group.table.map(x=>x.club));
 const groupMatches=d.matches.filter(m=>m.round==="group_stage"&&m.group===group.code);
 assert.equal(groupMatches.length,12);
 for(const t of group.table){
  assert(inGroup.has(t.club)&&clubIds.has(t.club));
  const ms=groupMatches.filter(m=>m.home===t.club||m.away===t.club);
  assert.equal(ms.length,6);
  const w=ms.filter(m=>m.home===t.club?m.homeGoals>m.awayGoals:m.awayGoals>m.homeGoals).length;
  const draws=ms.filter(m=>m.homeGoals===m.awayGoals).length;
  const loss=6-w-draws;
  const gf=ms.reduce((a,m)=>a+(m.home===t.club?m.homeGoals:m.awayGoals),0);
  const ga=ms.reduce((a,m)=>a+(m.home===t.club?m.awayGoals:m.homeGoals),0);
  assert.deepEqual([t.wins,t.draws,t.losses,t.goalsFor,t.goalsAgainst,t.points,t.gd],[w,draws,loss,gf,ga,3*w+draws,gf-ga],group.code+" "+t.club);
 }
 assert.deepEqual(group.table.map(x=>x.rank),[1,2,3,4]);
}
for(const c of d.evaluatedClubs){
 assert(clubIds.has(c));
 const ps=eligible.filter(x=>x.club===c);
 assert.equal(ps.filter(x=>x.role==="starter").length,11,"club XI "+c);
 assert(ps.length<=22,"club candidate cap "+c);
 for(const pos of positions){
  const starters=ps.filter(x=>x.position===pos&&x.role==="starter").length;
  const backups=ps.filter(x=>x.position===pos&&x.role==="backup").length;
  assert(backups<=Math.max(1,starters),"provisional slot backup cap "+c+" "+pos);
  if(backups>starters)slotReview.push(c+" "+pos+" (actual tactical slot pending)");
 }
}
for(const p of d.players){
 assert(d.evaluatedClubs.includes(p.club));
 assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal);
 assert.match(p.born,/^\d{4}-\d{2}-\d{2}$/,"DOB "+p.name);
 assert(positions.includes(p.position));
 assert(["starter","backup"].includes(p.role));
 if(p.starts!=null&&p.appearances!=null)assert(p.starts<=p.appearances,"starts<=appearances "+p.id);
 if(isIneligible(p))continue;
 if(p.tier===null){
  assert.equal(p.review,"evidence_pending","unrated review "+p.name);
  assert.equal(p.rank,null);
 }else{
  assert(tiers.includes(p.tier));
  assert.equal(p.review,"draft_unapproved");
  assert(Number.isInteger(p.rank)&&p.rank>0);
  assert((p.tierRationale||p.tierReason)?.length>10,"provisional rationale "+p.id);
  assert.deepEqual(p.threeSeasonAssessment?.seasons,["2004-05","2005-06","2006-07"]);
 }
}
for(const pos of positions){
 const a=eligible.filter(p=>p.position===pos&&p.tier!==null).sort((x,y)=>x.rank-y.rank);
 assert.deepEqual(a.map(p=>p.rank),Array.from({length:a.length},(_,i)=>i+1),"rank sequence "+pos);
 for(let i=1;i<a.length;i++) assert(tiers.indexOf(a[i-1].tier)<=tiers.indexOf(a[i].tier),"tier rank inversion "+pos);
}
assert.equal(d.bestXi.length,11);
assert.equal(d.meta.formation,"4-4-1-1");
assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
for(const pick of d.bestXi){
 const p=d.players.find(x=>x.id===pick.playerId);
 assert(p&&!isIneligible(p)&&p.position===(pick.seasonPrimaryPosition||pick.position));
 assert.equal(pick.status,"proposed_unapproved");
}
const distribution={};
for(const t of tiers)distribution[t]=d.players.filter(p=>p.tier===t).length;
console.log(JSON.stringify({result:"PASS",scope:"DRAFT structure only, not full historical individual verification",season:"2006-07",clubs:d.clubs.length,groups:d.groups.length,matches:d.matches.length,goals:309,candidates:d.players.length,rated,unrated,ineligible:excluded.length,slotReview,bestXi:11,tiers:distribution},null,2));

}
