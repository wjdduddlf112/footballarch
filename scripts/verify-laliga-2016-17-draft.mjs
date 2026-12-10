import {readFileSync} from "node:fs";
import {strict as assert} from "node:assert";
import {isFinalLaLiga,verifyFinalLaLigaGate} from "./verify-laliga-final-gate.mjs";
if(isFinalLaLiga("2016-17")) {
 verifyFinalLaLigaGate("2016-17");
} else {
const d=JSON.parse(readFileSync("data/laliga-2016-17.json","utf8"));
const archive=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
const P=d.players,positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-"], caps={GK:2,CB:3,LB:2,RB:2,DM:2,CM:3,CAM:2,LW:2,RW:2,ST:3};
let checks=0;function check(n,fn){fn();checks++;console.log("PASS "+n)}
check("2016-17 DRAFT, unapproved, historical truth audit not falsely certified",()=>{assert.equal(d.meta.season,"2016-17");assert.equal(d.meta.status,"draft");assert.equal(d.meta.userApproved,false);assert.equal(d.meta.bestXiStatus,"proposed_unapproved");assert.equal(d.meta.historicalFactVerification,false)});
check("Unmodified standings and 20-club badge catalogue",()=>{assert.deepEqual(d.standings,archive.seasons["2016-17"].standings);assert.deepEqual(d.clubs,archive.clubs);assert.equal(d.standings.length,20)});
check("Exactly seven verified 2017-18 UEFA entrant club IDs",()=>{assert.equal(d.qualifiers.length,7);assert.deepEqual(Object.fromEntries(d.qualifiers.map(q=>[q.club,q.competition])),archive.seasons["2016-17"].europeanParticipation)});
check("Distinct 135 nominees; exactly seven clubs",()=>{assert.equal(P.length,135);assert.equal(new Set(P.map(p=>p.id)).size,135);assert.equal(new Set(P.map(p=>p.club)).size,7)});
check("77 intended tactical XI roles, 58 nominal reserves, 11 each eligible club",()=>{assert.equal(P.filter(p=>p.role==="starter").length,77);assert.equal(P.filter(p=>p.role==="backup").length,58);for(const q of d.qualifiers)assert.equal(P.filter(p=>p.club===q.club&&p.role==="starter").length,11,q.club)});
check("Max position caps and at most one backup per position per club",()=>{for(const q of d.qualifiers)for(const pos of positions){const xs=P.filter(p=>p.club===q.club&&p.position===pos);assert.ok(xs.length<=caps[pos],q.club+" "+pos);assert.ok(xs.filter(p=>p.role==="backup").length<=1,q.club+" "+pos)}});
check("All 135 DOB ISO fields entered but no all-player independent two-source certification",()=>{for(const p of P){assert.ok(p.name&&p.nameKo&&p.nameOriginal&&p.clubNameOriginal);assert.match(p.born,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(p.born+"T00:00:00Z").toISOString().slice(0,10),p.born);assert.ok(p.birthAuditStatus)}assert.equal(d.meta.candidateAudit.dobMissingCount,0);assert.equal(d.meta.candidateAudit.independentTwoSourceDOBComplete,false)});
check("League starts <= appearances <=38, goals nonnegative and GK goals zero",()=>{for(const p of P){assert.ok(Number.isInteger(p.leagueAppearances)&&p.leagueAppearances<=38&&p.leagueAppearances>=0,p.name);assert.ok(Number.isInteger(p.leagueStarts)&&p.leagueStarts<=p.leagueAppearances&&p.leagueStarts>=0,p.name);assert.ok(Number.isInteger(p.leagueGoals)&&p.leagueGoals>=0,p.name);if(p.position==="GK")assert.equal(p.leagueGoals,0);assert.ok(p.evidence.seasonPrimarySource)}});
check("Historical 3-year evidence and gamewise positions remain explicitly provisional",()=>{for(const p of P){assert.ok(tiers.includes(p.tier),p.name);assert.equal(p.review,"draft_unapproved");assert.deepEqual(p.threeSeasonReview.seasons,["2014-15","2015-16","2016-17"]);assert.equal(p.threeSeasonReview.olderSeasonsSourceAudit,"not_independently_completed");assert.match(p.positionVerification,/not_game_by_game_verified/)}});
check("Consecutive unique per-position rank, tier-order monotonic",()=>{for(const pos of positions){const xs=P.filter(p=>p.position===pos).sort((x,y)=>x.rank-y.rank);xs.forEach((x,i)=>{assert.equal(x.rank,i+1,pos);if(i)assert.ok(tiers.indexOf(xs[i-1].tier)<=tiers.indexOf(x.tier))})}});
check("A real CB not forced into left-back backup to fill cap",()=>{assert.equal(P.filter(p=>p.club==="sevilla"&&p.position==="LB").length,1);assert.ok(!P.some(p=>p.club==="sevilla"&&p.name==="Clément Lenglet"))});
check("4-3-3 proposed XI precisely 11 unique in-position IDs",()=>{assert.equal(d.meta.formation,"4-3-3");assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);const target={GK:1,CB:2,LB:1,RB:1,DM:1,CM:2,CAM:0,LW:1,RW:1,ST:1};for(const pos of positions)assert.equal(d.bestXi.filter(x=>x.position===pos).length,target[pos]);for(const slot of d.bestXi){const p=P.find(p=>p.id===slot.playerId);assert.ok(p);assert.equal(p.position,slot.position)}});
check("World and league top provisional counts",()=>{assert.equal(P.filter(p=>["S","A+"].includes(p.tier)).length,17);assert.equal(P.filter(p=>["S","A+","A","A-"].includes(p.tier)).length,50)});
check("Formation frequency is NOT historic-certified",()=>{assert.match(d.meta.candidateAudit.formationStatus,/not_done/);assert.match(d.meta.candidateAudit.primaryPositionAudit,/not_verified/)});
console.log(JSON.stringify({checks,nominees:P.length,starters:77,backups:58,world:17,top:50,warning:"SCHEMA/TACTICAL CONSISTENCY ONLY: no independent certification of every historic league record, birthday, prior two years, position shares, or 380-match most common formation"},null,2));

}
