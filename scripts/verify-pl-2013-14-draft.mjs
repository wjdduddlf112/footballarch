import {readHistoricalWorld} from "./world-history-snapshot.mjs";
import {hasFinalSource,verifyFinalSource} from "./verify-final-pl-source.mjs";
// Premier League 2013-14 DRAFT structural validator — does not independently audit personal 3-year stats.
import assert from "node:assert/strict";
import {assertAuditedLeagueStats,assertAuditedSnapshot} from "./verify-pl-external-audit.mjs";
import {readFileSync} from "node:fs";
if(hasFinalSource("2013-14")){verifyFinalSource("2013-14");process.exit(0);}
const d=JSON.parse(readFileSync("data/premierleague-2013-14.json","utf8"));
const eligible=["mancity","liverpool","chelsea","arsenal","everton","tottenham","hull"];
const order=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const tier=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const cap={GK:2,CB:4,LB:2,RB:2,DM:2,CM:3,CAM:2,LW:2,RW:2,ST:2};
const capsByClub={mancity:{ST:4},liverpool:{ST:4},hull:{CB:6,ST:4}};
assert.equal(d.meta.season,"2013-14");
assert.equal(d.meta.qualifyingSeason,"2014-15");
assert.equal(d.meta.status,"draft");
assert.equal(d.meta.standingsVerified,true);
assert.equal(d.meta.europeanQualificationVerified,true);
assert.equal(d.standings.length,20);
assert.deepEqual(d.standings.map(x=>x.rank).sort((a,b)=>a-b),Array.from({length:20},(_,i)=>i+1));
assert.equal(d.standings.reduce((a,r)=>a+r.played,0),760);
assert.equal(d.standings.find(x=>x.rank===1).club,"mancity");
assert.deepEqual(d.qualifiers.map(x=>x.club).sort(),[...eligible].sort());
assert.equal(d.qualifiers.filter(x=>x.competition==="UCL").length,4);
assert.equal(d.qualifiers.filter(x=>x.competition==="UEL").length,3);
assert.equal(d.qualifiers.find(x=>x.club==="hull").competition,"UEL");
assert(!d.qualifiers.some(x=>x.club==="manutd"),"7th place United not eligible");
const ids=new Set(d.players.map(x=>x.id));
assert.equal(d.players.length,132);
assert.equal(d.meta.candidateCount,132);
assert.equal(d.meta.formationCoverage.status,'sample_only');
assert.equal(ids.size,d.players.length);
for(const p of d.players){
 if(p.independentReview201314?.status==="new_candidate_partial_review"){
  for(const k of ["leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes"])assert(Number.isInteger(p[k])&&p[k]>=0,p.id+" "+k);
  assert(p.leagueAppearances>0&&p.leagueStarts<=p.leagueAppearances);
  assert.equal(p.starts,p.leagueStarts);
  assert.equal(p.currentSeasonStatsStatus,"independent_reassessment_new_candidate_2026_12_09");
 } else assertAuditedLeagueStats(p);
 assert(eligible.includes(p.club),"ineligible team "+p.id);
 assert(order.includes(p.position),"bad position "+p.id);
 assert(tier.includes(p.tier),"bad tier "+p.id);
 assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born),"bad DOB format "+p.id);
 assert(p.nameKo&&p.nameOriginal&&p.assessmentRationale&&p.sources.length,"missing fields "+p.id);
 assert(["starter","backup"].includes(p.role),"role "+p.id);
 assert.equal(p.review,"draft_unapproved");
 
 assert(p.previousSeasons?.["2011-12"]&&p.previousSeasons?.["2012-13"],"3-season status absent "+p.id);
 assert(Number.isInteger(p.rank)&&p.rank>0);
}
for(const club of eligible){
 let ps=d.players.filter(x=>x.club===club);
 assert.equal(ps.filter(x=>x.role==="starter").length,11,"11 representative starters "+club);
 assert(ps.length<=22,"club cap "+club);
 for(const [p,n] of Object.entries({...cap,...capsByClub[club]}))assert(ps.filter(x=>x.position===p).length<=n,"cap "+club+" "+p);
 assert.equal(ps.length,{mancity:20,liverpool:16,chelsea:19,arsenal:21,everton:18,tottenham:20,hull:18}[club]);
}
for(const pos of order){
 const ps=d.players.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);
 ps.forEach((p,i)=>assert.equal(p.rank,i+1,"rank gap "+pos));
 ps.slice(1).forEach((p,i)=>assert(tier.indexOf(ps[i].tier)<=tier.indexOf(p.tier),"tier-order inversion "+pos));
}
assert.equal(d.meta.formation,"4-2-3-1");
assert.equal(d.meta.bestXiReview.status,"proposed_unapproved");
assert.equal(d.bestXi.length,11);
assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
for(const [pos,count] of Object.entries({GK:1,CB:2,LB:1,RB:1,DM:1,CM:1,CAM:1,LW:1,RW:1,ST:1}))assert.equal(d.bestXi.filter(x=>x.position===pos).length,count,"formation XI "+pos);
for(const slot of d.bestXi){
 const p=d.players.find(p=>p.id===slot.playerId);
 assert(p,"unknown best XI player "+slot.playerId);
 assert.equal(slot.actualPosition,p.position,"actual position "+p.name);
 assert.equal(slot.position,slot.displayPosition,"display slot "+p.name);
 if(slot.playerId==="pl-2013-14-mancity-16"){
   assert.equal(slot.position,"RW");assert.equal(p.position,"CAM");assert(p.rank===1&&slot.reason);
 }else{
   assert.equal(slot.position,p.position);
   assert(p.rank<=(p.position==="CB"||p.id==="pl-2013-14-arsenal-14"?2:1));
 }
}
assert.equal(d.players.filter(x=>Number.isInteger(x.leagueGoals)).length,d.players.length);
assert.equal(d.players.filter(x=>Number.isInteger(x.leagueAssists)).length,d.players.length);
const audit=JSON.parse(readFileSync("audit/PL_2013_14_INDEPENDENT_REASSESSMENT.json","utf8"));
const additional=audit.additionalReview20261209;
const overlay=new Map([...additional.goalkeepers,...additional.cascade].map(c=>[c.id,c]));
for(const c of audit.directChanges){const p=d.players.find(p=>p.id===c.id);assert.deepEqual({tier:p.tier,rank:p.rank},overlay.get(c.id)?.after??c.after);}
for(const c of overlay.values()){const p=d.players.find(p=>p.id===c.id);assert.deepEqual({tier:p.tier,rank:p.rank},c.after);}
assert.equal(additional.goalkeepers.length,13);
assert.equal(additional.coverage.notIndependentlyCompleted,118);
assert.equal(d.meta.independentReview20261209.allCandidatesIndependentlyReviewed,false);
assert.equal(d.meta.additionalReview20261209.allCandidatesIndependentlyReviewed,false);
for(const p of additional.added)assert.deepEqual(d.players.find(x=>x.id===p.id),p);
for(const c of additional.statChanges)assert.equal(d.players.find(x=>x.id===c.id)[c.field],c.after);
assert.deepEqual(d.meta.formationCoverage.eligibleTeamSample,additional.formation);
const sourceFormations=JSON.parse(readFileSync("data/managers/premierleague-2013-14.json","utf8"));
const counts={};for(const match of sourceFormations.matches)for(const side of [match.home,match.away])if(sourceFormations.eligibleTeams.includes(side.team))counts[side.formation]=(counts[side.formation]||0)+1;
assert.deepEqual(Object.fromEntries(additional.formation.rankedKnown),counts);
assert.equal(Object.values(counts).reduce((a,b)=>a+b,0),266);
assert.equal(counts["4-2-3-1"],126);
assert.equal(d.players.filter(p=>["S","A+","A","A-"].includes(p.tier)).length,52);
assert(!ids.has("pl-2013-14-chelsea-19"));
assert.equal(audit.worldTopClassNew.length,7);
assert(audit.worldTopClassNew.every(id=>["S","A+","A","A-"].includes(d.players.find(p=>p.id===id)?.tier)));
assert.deepEqual(d.bestXi,audit.bestXiAfter);
const ed=JSON.parse(readFileSync("data/manager-assessments.json","utf8")).editions["premierleague-2013-14"];
assert.deepEqual(ed.seasonWeights,[60,30,10]);assert.deepEqual(ed,additional.manager.after);
assert.equal(ed.rankings.length,8);assert.equal(ed.rankings.filter(x=>x.bestManager).length,1);assert.equal(ed.rankings[0].id,"m-club-b58012053fbca744");
const world=readHistoricalWorld();
const eligibility=world.seasons["2013-14"].sourceEligibilityByCompetition.premierleague;
assert.equal(eligibility.candidateCount,52);
assert.equal(eligibility.candidates.length,52);
assert.equal(new Set(eligibility.candidates.map(x=>x.sourceId)).size,52);
for(const row of eligibility.candidates){
 const p=d.players.find(x=>x.id===row.sourceId);
 assert(p && ["S","A+","A","A-"].includes(p.tier));
 assert.deepEqual([row.position,row.tier,row.rank,row.clubId,row.qualified],[p.position,p.tier,p.rank,p.club,true]);
}
console.log("PASS 2013-14: 7 UEFA clubs, 132 candidates, ranks, tactical XI, 8 managers (STRUCTURAL ONLY)");
