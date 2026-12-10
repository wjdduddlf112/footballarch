import {readFileSync} from "node:fs";
import {strict as assert} from "node:assert";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
if(hasFinalSource("2017-18")) {
 verifyFinalSource("2017-18");
 const final=JSON.parse(readFileSync("data/laliga-2017-18.json","utf8"));
 const canonical=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
 assert.deepEqual(final.clubs,canonical.clubs);
 assert.deepEqual(final.standings,canonical.seasons["2017-18"].standings);
 assert.deepEqual(Object.fromEntries(final.qualifiers.map(q=>[q.club,q.competition])),canonical.seasons["2017-18"].europeanParticipation);
 assert.equal(final.meta.status,"draft");assert.equal(final.meta.userApproved,false);assert.equal(final.meta.historicalFactVerification,false);assert.equal(final.meta.bestXiStatus,"proposed_unapproved");
 console.log("PASS exact final source, canonical club eligibility, standings and historical approval limits; obsolete draft-specific totals apply only to the draft.");
} else {
const d=JSON.parse(readFileSync("data/laliga-2017-18.json","utf8"));
const archive=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
const P=d.players,positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"],tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-"],caps={GK:2,CB:3,LB:2,RB:2,DM:2,CM:3,CAM:2,LW:2,RW:2,ST:3};
let count=0;function check(n,fn){fn();console.log("PASS "+n);count++}
check("DRAFT season; no user or historical fact signoff",()=>{assert.equal(d.meta.season,"2017-18");assert.equal(d.meta.status,"draft");assert.equal(d.meta.userApproved,false);assert.equal(d.meta.historicalFactVerification,false);assert.equal(d.meta.bestXiStatus,"proposed_unapproved")});
check("Original 20-club standings and crest catalogue preserved",()=>{assert.deepEqual(d.clubs,archive.clubs);assert.deepEqual(d.standings,archive.seasons["2017-18"].standings);assert.equal(d.standings.length,20)});
check("Seven 2018-19 UEFA entrants coincide with canonical archive",()=>{assert.equal(d.qualifiers.length,7);assert.deepEqual(Object.fromEntries(d.qualifiers.map(x=>[x.club,x.competition])),archive.seasons["2017-18"].europeanParticipation)});
check("135 distinct 2017-18 nominees, seven teams",()=>{assert.equal(P.length,135);assert.equal(new Set(P.map(p=>p.id)).size,135);assert.equal(new Set(P.map(p=>p.club)).size,7)});
check("77 tactical starter slots and 58 backing role slots, 11 per club",()=>{assert.equal(P.filter(p=>p.role==="starter").length,77);assert.equal(P.filter(p=>p.role==="backup").length,58);for(const q of d.qualifiers)assert.equal(P.filter(p=>p.club===q.club&&p.role==="starter").length,11,q.club)});
check("At most cap and at most one backup per club-position",()=>{for(const q of d.qualifiers)for(const pos of positions){let a=P.filter(p=>p.club===q.club&&p.position===pos);assert.ok(a.length<=caps[pos],q.club+pos);assert.ok(a.filter(p=>p.role==="backup").length<=1,q.club+pos)}});
check("135 ISO DOB present but just two officially double-source confirmed",()=>{for(const p of P){assert.match(p.born,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(p.born+"T00:00:00Z").toISOString().slice(0,10),p.born);assert.ok(p.birthAuditStatus)}assert.equal(P.filter(p=>p.birthAuditStatus==="two_independent_official_sources_agree").length,2);assert.equal(d.meta.candidateAudit.independentTwoSourceDOBComplete,false)});
check("2017-18 starts, appearances and GK zero goals plausible",()=>{for(const p of P){assert.ok(Number.isInteger(p.leagueAppearances)&&p.leagueAppearances>=0&&p.leagueAppearances<=38,p.name);assert.ok(Number.isInteger(p.leagueStarts)&&p.leagueStarts>=0&&p.leagueStarts<=p.leagueAppearances,p.name);assert.ok(Number.isInteger(p.leagueGoals)&&p.leagueGoals>=0,p.name);if(p.position==="GK"){assert.equal(p.leagueGoals,0);assert.ok(Number.isInteger(p.leagueGoalsConceded)&&p.leagueGoalsConceded>=0);}assert.ok(p.evidence.seasonPrimarySource,p.name)}});
check("3-season rating and position independent historical review explicitly incomplete",()=>{for(const p of P){assert.ok(tiers.includes(p.tier));assert.equal(p.review,"draft_unapproved");assert.deepEqual(p.threeSeasonReview.seasons,["2015-16","2016-17","2017-18"]);assert.equal(p.threeSeasonReview.olderSeasonsSourceAudit,"not_independently_completed");assert.match(p.positionVerification,/not_checked/)}});
check("Position-specific ranks contiguous and tier monotone",()=>{for(const pos of positions){const a=P.filter(p=>p.position===pos).sort((x,y)=>x.rank-y.rank);a.forEach((p,i)=>{assert.equal(p.rank,i+1,pos);if(i)assert.ok(tiers.indexOf(a[i-1].tier)<=tiers.indexOf(p.tier))})}});
check("Proposed XI unique 11 and matches 4-3-3 positional slots",()=>{assert.equal(d.meta.formation,"4-3-3");assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);const slot={GK:1,CB:2,LB:1,RB:1,DM:1,CM:2,CAM:0,LW:1,RW:1,ST:1};for(const pos of positions)assert.equal(d.bestXi.filter(x=>x.position===pos).length,slot[pos]);for(const x of d.bestXi){const p=P.find(p=>p.id===x.playerId);assert.ok(p);assert.equal(p.position,x.position)}});
check("World 16 and top 48 are provisional only",()=>{assert.equal(P.filter(p=>["S","A+"].includes(p.tier)).length,16);assert.equal(P.filter(p=>["S","A+","A","A-"].includes(p.tier)).length,48)});
check("No false all-player DOB or modal 380-game formation certification",()=>{assert.match(d.meta.candidateAudit.formationStatus,/not done/);assert.match(d.meta.candidateAudit.primaryPositionAudit,/not independently verified/);assert.equal(d.meta.userApproved,false)});
console.log(JSON.stringify({result:"PASS",checks:count,players:P.length,warning:"STRUCTURAL ONLY - independent 3-year individual, DOB and matchwise position verification not completed"},null,2));

}
