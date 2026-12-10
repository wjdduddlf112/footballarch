import {readFileSync} from "node:fs";
import {strict as assert} from "node:assert";
import {isFinalLaLiga,verifyFinalLaLigaGate} from "./verify-laliga-final-gate.mjs";
if(isFinalLaLiga("2015-16")) {
 verifyFinalLaLigaGate("2015-16");
} else {
const d=JSON.parse(readFileSync("data/laliga-2015-16.json","utf8"));
const archive=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
const positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"], tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-"];
const caps={GK:2,CB:3,LB:2,RB:2,DM:2,CM:3,CAM:2,LW:2,RW:2,ST:3};
const expected={barca:"UCL",madrid:"UCL",atleti:"UCL",villarreal:"UCL",athletic:"UEL",celta:"UEL",sevilla:"UCL"};
const P=d.players;let checks=0;
function check(label,fn){fn();checks++;console.log("PASS "+label)}
check("correct season, DRAFT, user-unapproved",()=>{assert.equal(d.meta.season,"2015-16");assert.equal(d.meta.status,"draft");assert.equal(d.meta.userApproved,false);assert.equal(d.meta.bestXiStatus,"proposed_unapproved")});
check("canonical 20-club league table and full crest catalogue unchanged",()=>{assert.deepEqual(d.standings,archive.seasons["2015-16"].standings);assert.deepEqual(d.clubs,archive.clubs);assert.equal(d.standings.length,20)});
check("seven actual 2016-17 UEFA entrants, Villarreal prelims and Sevilla trophy route",()=>{assert.equal(d.qualifiers.length,7);assert.deepEqual(Object.fromEntries(d.qualifiers.map(q=>[q.club,q.competition])),expected);assert.deepEqual(Object.fromEntries(d.qualifiers.map(q=>[q.club,q.competition])),archive.seasons["2015-16"].europeanParticipation);assert.match(d.qualifiers.find(q=>q.club==="villarreal").route,/play-off/i);assert.match(d.qualifiers.find(q=>q.club==="sevilla").route,/Europa League winner/)});
check("unique 135 nominees seven teams",()=>{assert.equal(P.length,135);assert.equal(new Set(P.map(p=>p.id)).size,135);assert.equal(new Set(P.map(p=>p.club)).size,7)});
check("77 tactical starter slots (11 per club), 58 backups",()=>{assert.equal(P.filter(p=>p.role==="starter").length,77);assert.equal(P.filter(p=>p.role==="backup").length,58);for(const club of Object.keys(expected))assert.equal(P.filter(p=>p.club===club&&p.role==="starter").length,11,club)});
check("no overfilling per-position starter and single-backup caps",()=>{for(const club of Object.keys(expected))for(const pos of positions){const a=P.filter(p=>p.club===club&&p.position===pos);assert.ok(a.length<=caps[pos],club+" "+pos);assert.ok(a.filter(p=>p.role==="backup").length<=1,club+" "+pos)}});
check("ISO date present for 135; presence is NOT independent verification",()=>{for(const p of P){assert.match(p.born,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(p.born+"T00:00:00Z").toISOString().slice(0,10),p.born);assert.ok(p.birthAuditStatus)}assert.equal(d.meta.candidateAudit.dobMissingCount,0);assert.equal(d.meta.candidateAudit.independentTwoSourceDOBComplete,false)});
check("record one Gameiro historical DOB discrepancy",()=>{assert.equal(d.meta.candidateAudit.knownDOBConflicts.length,1);const p=P.find(p=>p.name==="Kévin Gameiro");assert.equal(p.born,"1987-05-09");assert.ok(p.birthConflict?.other)});
check("league stats integers, GK goals zero",()=>{for(const p of P){assert.ok(Number.isInteger(p.leagueStarts)&&p.leagueStarts>=0&&p.leagueStarts<=38,p.name);assert.ok(Number.isInteger(p.leagueAppearances)&&p.leagueAppearances>=p.leagueStarts&&p.leagueAppearances<=38,p.name);assert.ok(Number.isInteger(p.leagueGoals)&&p.leagueGoals>=0,p.name);if(p.position==="GK")assert.equal(p.leagueGoals,0);assert.ok(p.evidence.seasonPrimarySource)}});
check("all users see provisional ratings with 3 season audit flagged incomplete",()=>{for(const p of P){assert.ok(tiers.includes(p.tier),p.name);assert.equal(p.review,"draft_unapproved");assert.deepEqual(p.threeSeasonReview.seasons,["2013-14","2014-15","2015-16"]);assert.equal(p.threeSeasonReview.olderSeasonsSourceAudit,"not_independently_completed");assert.match(p.positionVerification,/not_checked/)}});
check("position ranking complete, unique and tier-order consistent",()=>{for(const pos of positions){const a=P.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);for(let i=0;i<a.length;i++){assert.equal(a[i].rank,i+1,pos);if(i)assert.ok(tiers.indexOf(a[i-1].tier)<=tiers.indexOf(a[i].tier))}}});
check("4-3-3 XI eleven unique players and exact actual positions",()=>{assert.equal(d.meta.formation,"4-3-3");assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);const expectedSlots={GK:1,CB:2,LB:1,RB:1,DM:1,CM:2,CAM:0,LW:1,RW:1,ST:1};assert.deepEqual(Object.fromEntries(positions.map(pos=>[pos,d.bestXi.filter(x=>x.position===pos).length])),expectedSlots);for(const slot of d.bestXi){const p=P.find(p=>p.id===slot.playerId);assert.ok(p);assert.equal(p.position,slot.position)}});
check("16 world class and 45 league top provisional labels",()=>{assert.equal(P.filter(p=>["S","A+"].includes(p.tier)).length,16);assert.equal(P.filter(p=>["S","A+","A","A-"].includes(p.tier)).length,45)});
check("no false claims of historic all-player or 380-match certification",()=>{assert.match(d.meta.candidateAudit.formationStatus,/not_done/);assert.match(d.meta.candidateAudit.primaryPositionAudit,/not_verified/);assert.equal(d.meta.browserValidation,true);assert.equal(d.meta.historicalFactVerification,false);assert.equal(d.meta.userApproved,false)});
console.log(JSON.stringify({checks,players:P.length,starters:77,backups:58,warning:"STRUCTURAL TEST ONLY: no independent proof of all original BDFutbol transcriptions, historic DOB cross-checks, tactical primary positions, three-season performance, or 380-match modal formation"},null,2));

}
