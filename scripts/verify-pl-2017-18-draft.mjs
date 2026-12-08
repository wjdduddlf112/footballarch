// PL 2017-18: structural DRAFT validator only, not a historical audit of 3-year individual performance.
import assert from "node:assert/strict";
import {assertAuditedLeagueStats,assertAuditedSnapshot,assertAuditedFormation} from "./verify-pl-segment3-audit.mjs";
import {readFileSync} from "node:fs";
const d=JSON.parse(readFileSync("data/premierleague-2017-18.json","utf8"));
const eligible=["mancity","manutd","tottenham","liverpool","chelsea","arsenal","burnley"];
const order=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
// Candidate caps follow the actual club starter slots; one reserve per slot.
const reassessment=d.meta.independentReassessment201718;
assert.equal(reassessment.status,"partial_provisional");
assert.equal(reassessment.before,118);assert.equal(reassessment.after,123);
const additions=new Map([
 ["pl-2017-18-chelsea-16",[27,24,2086,0,0,"CB","B+",18]],
 ["pl-2017-18-chelsea-17",[10,9,840,1,0,"CB","B",23]],
 ["pl-2017-18-manutd-19",[17,13,1285,0,0,"CB","B",24]],
 ["pl-2017-18-mancity-17",[9,9,806,0,0,"CB","B+",19]],
 ["pl-2017-18-liverpool-19",[14,13,1109,7,6,"CM","A",5]]
]);
assert.deepEqual(new Set(reassessment.added),new Set(additions.keys()));
const reassessed=new Map(reassessment.changes.map(x=>[x.id,x]));
assert.equal(reassessed.size,reassessment.changes.length);
assert.equal(reassessed.size,58);
const slots={"GK":1,"CB":2,"LB":1,"RB":1,"DM":1,"CM":1,"CAM":1,"LW":1,"RW":1,"ST":1};
assert.equal(d.meta.season,"2017-18");assert.equal(d.meta.qualifyingSeason,"2018-19");assert.equal(d.meta.status,"draft");
assert.equal(d.meta.standingsOnly,false);assert.equal(d.meta.standingsVerified,true);assert.equal(d.meta.europeanQualificationVerified,true);
assert.equal(d.standings.length,20);assert.deepEqual(d.standings.map(s=>s.rank).sort((a,b)=>a-b),Array.from({length:20},(_,i)=>i+1));assert.equal(d.standings.reduce((n,s)=>n+s.played,0),760);
assert.equal(d.standings.find(s=>s.rank===1).club,"mancity");
assert.deepEqual(d.qualifiers.map(x=>x.club).sort(),[...eligible].sort());
assert.equal(d.qualifiers.filter(x=>x.competition==="UCL").length,4);assert.equal(d.qualifiers.filter(x=>x.competition==="UEL").length,3);
assert.equal(d.qualifiers.find(x=>x.club==="burnley").competition,"UEL");
assert.deepEqual(d.standings.filter(s=>s.competition).map(x=>x.club).sort(),[...eligible].sort());
assert.equal(d.meta.formation,"4-2-3-1");
assertAuditedFormation(d);assert.equal(d.meta.bestXiReview.status,"proposed_unapproved");
assert.equal(new Set(d.players.map(x=>x.id)).size,d.players.length);assert.equal(d.meta.candidateCount,d.players.length);
for(const p of d.players){
 if(additions.has(p.id)){
  assert.deepEqual([p.leagueAppearances,p.leagueStarts,p.leagueMinutes,p.leagueGoals,p.leagueAssists,p.position,p.tier,p.rank],additions.get(p.id));
  assert(p.leagueStarts<=p.leagueAppearances&&p.leagueMinutes<=90*p.leagueAppearances,p.id);
  assert.equal(p.role,"backup");assert.equal(p.currentSeasonStatsStatus,"independent_reassessment_supplied_stats_pending_full_crosscheck");
 }else{
  // Historical audit deltas are evaluated against the audited prior snapshot;
  // the newer rating/rank delta is checked separately below.
  const change=reassessed.get(p.id);
  assertAuditedLeagueStats(change?{...p,tier:change.before[0],rank:change.before[1]}:p);
 }
 if(reassessed.has(p.id))assert.deepEqual([p.tier,p.rank],reassessed.get(p.id).after,p.id+" reassessment delta");
 assert(eligible.includes(p.club),p.id);assert(order.includes(p.position),p.id);assert(tiers.includes(p.tier),p.id);
 assert(["starter","backup"].includes(p.role),p.id);assert.equal(p.review,"draft_unapproved");
 assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal&&p.assessmentRationale&&p.sources?.length,p.id);
 assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born),p.id);
 assert.equal(p.positionMajorityVerified,false,p.id);
 assert(p.previousSeasons?.["2015-16"]&&p.previousSeasons?.["2016-17"],p.id);assert(Number.isInteger(p.rank)&&p.rank>0);
 
 
}
for(const club of eligible){
 const ps=d.players.filter(x=>x.club===club);assert.equal(ps.filter(x=>x.role==="starter").length,11,"XI "+club);
 assert(ps.length<=22,club+" total cap");
 for(const pos of order){
  const starters=ps.filter(x=>x.position===pos&&x.role==="starter").length;
  const backups=ps.filter(x=>x.position===pos&&x.role==="backup").length;
  assert(starters<=(pos==="CB"?(club==="chelsea"?3:2):pos==="CM"?(["mancity","liverpool"].includes(club)?2:1):1),club+" "+pos+" starter slots");
  assert(backups<=starters,club+" "+pos+" reserve per starter slot");
 }
 const research=JSON.parse(readFileSync("audit/player-research/premierleague-2017-18-"+club+"-fresh-draft.json","utf8"));
 // Keep validating the frozen segment-3 snapshot. Undo only explicitly recorded
 // rating/rank deltas in memory, and omit the five documented new candidates.
 const prior=ps.filter(p=>!additions.has(p.id)).map(p=>{
  const change=reassessed.get(p.id);
  return change?{...p,tier:change.before[0],rank:change.before[1]}:p;
 });
 assertAuditedSnapshot(d,research.players,prior,club);
}
for(const pos of order){
 const a=d.players.filter(x=>x.position===pos).sort((a,b)=>a.rank-b.rank);
 a.forEach((x,i)=>{assert.equal(x.rank,i+1,pos+" rank");if(i)assert(tiers.indexOf(a[i-1].tier)<=tiers.indexOf(x.tier),pos+" tier inversion")});
}
assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
for(const [pos,n] of Object.entries(slots))assert.equal(d.bestXi.filter(x=>x.position===pos).length,n,pos+" XI");
for(const x of d.bestXi){
 const p=d.players.find(p=>p.id===x.playerId);assert(p,x.playerId);
 assert.equal(p.position,x.actualPosition);assert.equal(x.position,x.displayPosition);
 if(x.displayPosition==="CAM"){
  assert.equal(p.id,"pl-2017-18-tottenham-16");assert.equal(p.position,"RW");assert.equal(p.rank,2);assert.equal(p.tier,"A+");assert(x.reason);
 }else{
  assert.equal(p.position,x.position);assert(p.rank<=(p.position==="CB"?2:1),p.id);
 }
}
assert.equal(d.players.length,123);
assert.equal(d.players.filter(p=>p.position==="CB").length,25);
assert.equal(d.players.filter(p=>p.position==="CM").length,17);
assert.equal(d.players.filter(p=>p.club==="chelsea"&&p.position==="CB").length,5);
assert.equal(d.players.filter(p=>p.club==="liverpool"&&p.position==="CM").length,4);
assert.equal(d.players.filter(p=>p.tier==="S").length,6);
assert.equal(reassessment.newTopClassCandidates.length,8);
assert.equal(new Set(d.players.map(p=>p.nameOriginal.normalize("NFKC").toLowerCase())).size,d.players.length,"duplicate physical player across mid-season transfer");
const report=readFileSync("audit/PLAYER_PREMIERLEAGUE_2017-18_DRAFT_REVIEW.md","utf8");assert(report.includes("2015-16")&&report.includes("Burnley")&&report.includes("184")&&report.includes("proposed_unapproved"));
console.log("PASS: PL 2017-18 STRUCTURAL ONLY: 7 actual 2018-19 UEFA entrants incl Burnley Q2, "+d.players.length+" candidate DRAFT ratings and ranks, 11 starters/team, per-slot backup caps, valid XI; partial independent historical audits pending.");
