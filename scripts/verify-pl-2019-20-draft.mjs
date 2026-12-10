import {hasFinalSource,verifyFinalSource} from "./verify-final-pl-source.mjs";
// Premier League 2019-20 STRUCTURAL DRAFT test; individual historical match starts and roles are NOT verified.
import assert from "node:assert/strict";
import {assertAuditedLeagueStats,assertAuditedSnapshot,assertAuditedFormation} from "./verify-pl-segment3-audit.mjs";
import {readFileSync} from "node:fs";
if(hasFinalSource("2019-20")){verifyFinalSource("2019-20");process.exit(0);}
const d=JSON.parse(readFileSync("data/premierleague-2019-20.json","utf8"));
const clubs=["liverpool","mancity","manutd","chelsea","leicester","tottenham","arsenal"];
const roles=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const grades=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const caps={GK:2,CB:4,LB:2,RB:2,DM:2,CM:4,CAM:2,LW:2,RW:2,ST:3};
const audit=JSON.parse(readFileSync("audit/PL_2019_20_INDEPENDENT_REASSESSMENT.json","utf8"));
const changes=new Map(audit.directChanges.map(c=>[c.id,c])); const added=new Map(audit.added.map(p=>[p.id,p]));
const xiSlots={GK:1,CB:2,LB:1,RB:1,DM:1,CM:1,CAM:1,LW:1,RW:1,ST:1};
assert.equal(d.meta.season,"2019-20");assert.equal(d.meta.qualifyingSeason,"2020-21");
assert.equal(d.meta.status,"draft");assert.equal(d.meta.standingsOnly,false);
assert.equal(d.meta.standingsVerified,true);assert.equal(d.meta.europeanQualificationVerified,true);
assert.equal(d.standings.length,20);assert.equal(d.standings.reduce((n,x)=>n+x.played,0),760);
assert.deepEqual(d.standings.map(s=>s.rank).sort((a,b)=>a-b),Array.from({length:20},(_,i)=>i+1));
assert.equal(d.standings.find(x=>x.rank===1).club,"liverpool");
assert.deepEqual(d.qualifiers.map(q=>q.club).sort(),[...clubs].sort());
assert.equal(d.qualifiers.filter(q=>q.competition==="UCL").length,4);
assert.equal(d.qualifiers.filter(q=>q.competition==="UEL").length,3);
assert.equal(d.qualifiers.find(q=>q.club==="arsenal").competition,"UEL");
assert(!d.qualifiers.some(q=>q.club==="wolves"),"Wolves did not qualify 2020/21");
assert.deepEqual(d.standings.filter(s=>s.competition).map(s=>s.club).sort(),[...clubs].sort());
assert.equal(d.meta.formation,"4-2-3-1");
assertAuditedFormation(d);assert(d.meta.formationNote.includes("186"));
assert.equal(d.meta.bestXiReview.status,"proposed_unapproved");
assert.equal(d.players.length,d.meta.candidateCount);
assert.equal(new Set(d.players.map(p=>p.id)).size,d.players.length);
assert.equal(new Set(d.players.map(p=>p.nameOriginal.normalize("NFKC").toLowerCase())).size,d.players.length,"duplicate player");
for(const p of d.players){
 if(added.has(p.id)){assert.deepEqual(p,added.get(p.id));for(const k of ["leagueAppearances","leagueStarts","leagueMinutes","leagueGoals","leagueAssists"])assert(Number.isInteger(p[k])&&p[k]>=0);assert(p.leagueStarts<=p.leagueAppearances&&p.leagueMinutes<=90*p.leagueAppearances);}
 else {const c=changes.get(p.id);if(c)assert.deepEqual({tier:p.tier,rank:p.rank,position:p.position},c.after);assertAuditedLeagueStats(c?{...p,...c.before}:p);}
 assert(clubs.includes(p.club)&&roles.includes(p.position)&&grades.includes(p.tier),p.id);
 assert(["starter","backup"].includes(p.role),p.id);
 assert.equal(p.review,"draft_unapproved");
 assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal&&p.assessmentRationale&&p.sources?.length,p.id);
 assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born),p.id);
 
 assert.equal(p.positionMajorityVerified,false);
 assert(p.previousSeasons?.["2017-18"]&&p.previousSeasons?.["2018-19"],p.id);
 
 
 assert(Number.isInteger(p.rank)&&p.rank>0,p.id);
}
for(const c of clubs){
 const ps=d.players.filter(p=>p.club===c);
 assert.equal(ps.filter(p=>p.role==="starter").length,11,c+" starter XI");
 assert(ps.length<=22,c+" total cap");
 for(const [pos,max] of Object.entries(caps)){
  assert(ps.filter(p=>p.position===pos).length<=max,c+" cap "+pos);
  assert(ps.filter(p=>p.position===pos&&p.role==="backup").length<=Math.floor(max/2),c+" backup "+pos);
 }
 const r=JSON.parse(readFileSync("audit/player-research/premierleague-2019-20-"+c+"-fresh-draft.json","utf8"));
 const baseline=ps.filter(p=>!added.has(p.id)).map(p=>changes.has(p.id)?{...p,...changes.get(p.id).before}:p);assertAuditedSnapshot(d,r.players,baseline,c);
}
assert.equal(d.players.find(p=>p.nameOriginal==="James Justin").born,"1998-02-23","conflicting FootballSquads DOB corrected");
assert.equal(d.players.find(p=>p.nameOriginal==="Kevin De Bruyne").leagueAssists,20);
for(const pos of roles){
 const ps=d.players.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);
 ps.forEach((p,i)=>{assert.equal(p.rank,i+1,pos+" continuous");if(i)assert(grades.indexOf(ps[i-1].tier)<=grades.indexOf(p.tier),pos+" grade inversion")});
}
assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
for(const [pos,n] of Object.entries(xiSlots))assert.equal(d.bestXi.filter(x=>x.position===pos).length,n,pos+" XI");
for(const x of d.bestXi){
 const p=d.players.find(p=>p.id===x.playerId);assert(p,x.playerId);
 assert.equal(x.actualPosition,p.position);assert.equal(x.displayPosition,x.position);
 if(p.id==="pl-2019-20-mancity-11"){assert.equal(p.position,"CM");assert.equal(x.position,"CAM");assert.equal(p.rank,1);assert(x.reason);}else if(p.id==="pl-2019-20-liverpool-09"){assert.equal(x.position,"CM");assert.equal(p.rank,2);assert(x.reason);}else{assert.equal(p.position,x.position);assert(p.rank<=(x.position==="CB"?2:1),p.id+" rank");}
}
assert.deepEqual(d.bestXi,audit.bestXiAfter);assert.equal(d.players.length,133);assert.equal(audit.worldTopClassNew.length,15);assert(audit.worldTopClassNew.every(id=>["S","A+","A","A-"].includes(d.players.find(p=>p.id===id)?.tier)));assert.equal(d.meta.independentReassessment.fullReviewComplete,false);
const ed=JSON.parse(readFileSync("data/manager-assessments.json","utf8")).editions["premierleague-2019-20"];assert.deepEqual(ed,audit.manager.after);assert.equal(ed.rankings.length,9);assert.equal(ed.rankings.filter(x=>x.bestManager).length,1);assert.equal(ed.rankings[0].id,"m-club-a2e5ad4310bd6613");
const report=readFileSync("audit/PLAYER_PREMIERLEAGUE_2019-20_DRAFT_REVIEW.md","utf8");
assert(report.includes("2020-21")&&report.includes("186/760")&&report.includes("James Justin")&&report.includes("proposed_unapproved"));
console.log("PASS PL 2019-20 STRUCTURAL ONLY: 7 actual UEFA entrant clubs, "+d.players.length+" tiered draft athletes, 77 club starter slots, caps, continuous ranks, 11-position Best XI; actual individual starts & historical ratings not verified.");
