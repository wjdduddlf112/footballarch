import{readFileSync}from"node:fs";import{strict as assert}from"node:assert";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
if(hasFinalSource("2018-19")) {
 verifyFinalSource("2018-19");
 const final=JSON.parse(readFileSync("data/laliga-2018-19.json","utf8"));
 const canonical=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
 assert.deepEqual(final.clubs,canonical.clubs);
 assert.deepEqual(final.standings,canonical.seasons["2018-19"].standings);
 assert.deepEqual(Object.fromEntries(final.qualifiers.map(q=>[q.club,q.competition])),canonical.seasons["2018-19"].europeanParticipation);
 assert.equal(final.meta.status,"draft");assert.equal(final.meta.userApproved,false);assert.equal(final.meta.historicalFactVerification,false);assert.equal(final.meta.bestXiStatus,"proposed_unapproved");
 console.log("PASS exact final source, canonical club eligibility, standings and historical approval limits; obsolete draft-specific totals apply only to the draft.");
} else {
const d=JSON.parse(readFileSync("data/laliga-2018-19.json","utf8")),a=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
const P=d.players,pos=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"],tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-"],caps={GK:2,CB:3,LB:2,RB:2,DM:2,CM:3,CAM:2,LW:2,RW:2,ST:3};
let checks=0;function check(label,fn){fn();checks++;console.log("PASS "+label)}
check("2018-19 DRAFT; no historic/user approval",()=>{assert.equal(d.meta.season,"2018-19");assert.equal(d.meta.status,"draft");assert.equal(d.meta.userApproved,false);assert.equal(d.meta.historicalFactVerification,false);assert.equal(d.meta.bestXiStatus,"proposed_unapproved")});
check("20-club historic standings, crests intact",()=>{assert.deepEqual(d.standings,a.seasons["2018-19"].standings);assert.deepEqual(d.clubs,a.clubs)});
check("7 actual 2019-20 UEFA participants",()=>{assert.equal(d.qualifiers.length,7);assert.deepEqual(Object.fromEntries(d.qualifiers.map(x=>[x.club,x.competition])),a.seasons["2018-19"].europeanParticipation)});
check("128 distinct candidates and qualifying clubs only",()=>{assert.equal(P.length,128);assert.equal(new Set(P.map(x=>x.id)).size,128);assert.equal(new Set(P.map(x=>x.club)).size,7);for(const p of P)assert.ok(d.qualifiers.some(q=>q.club===p.club))});
check("77 tactical starter places and 51 alternate candidates",()=>{assert.equal(P.filter(x=>x.role==="starter").length,77);assert.equal(P.filter(x=>x.role==="backup").length,51);for(const q of d.qualifiers)assert.equal(P.filter(p=>p.club===q.club&&p.role==="starter").length,11,q.club)});
check("No duplicate player in same club or position overfills",()=>{for(const q of d.qualifiers){const g=P.filter(p=>p.club===q.club);assert.equal(new Set(g.map(p=>p.name)).size,g.length,q.club);for(const po of pos){const xs=g.filter(p=>p.position===po);assert.ok(xs.length<=caps[po],q.club+po);assert.ok(xs.filter(p=>p.role==="backup").length<=1,q.club+po)}}});
check("All DOB fields ISO populated but 2-source verification not falsified",()=>{for(const p of P){assert.match(p.born,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(p.born+"T00:00:00Z").toISOString().slice(0,10),p.born)}assert.equal(P.filter(p=>p.birthAuditStatus.startsWith("two_independent")).length,1);assert.equal(d.meta.candidateAudit.independentTwoSourceDOBComplete,false)});
check("SM <= PM <=38 and GK zero player goals",()=>{for(const p of P){assert.ok(Number.isInteger(p.leagueAppearances)&&p.leagueAppearances>=0&&p.leagueAppearances<=38,p.name);assert.ok(Number.isInteger(p.leagueStarts)&&p.leagueStarts>=0&&p.leagueStarts<=p.leagueAppearances,p.name);assert.ok(Number.isInteger(p.leagueGoals)&&p.leagueGoals>=0,p.name);if(p.position==="GK"){assert.equal(p.leagueGoals,0);assert.ok(Number.isInteger(p.leagueGoalsConceded)&&p.leagueGoalsConceded>=0);}assert.ok(p.evidence.seasonPrimarySource)}});
check("All players have 2016-17 and 2017-18 reference slots with independent unverified flags",()=>{for(const p of P){assert.deepEqual(p.threeSeasonReview.seasons,["2016-17","2017-18","2018-19"]);assert.equal(p.threeSeasonReview.olderSeasonsSourceAudit,"not_independently_completed");assert.equal(p.review,"draft_unapproved");assert.match(p.positionVerification,/not_verified/);assert.ok(tiers.includes(p.tier))}});
check("All per-position rank continuous and tier-order monotonic",()=>{for(const po of pos){const xs=P.filter(p=>p.position===po).sort((a,b)=>a.rank-b.rank);xs.forEach((p,i)=>{assert.equal(p.rank,i+1,po);if(i)assert.ok(tiers.indexOf(xs[i-1].tier)<=tiers.indexOf(p.tier))})}});
check("4-3-3 proposed unique, positional eleven",()=>{const xi=d.bestXi;assert.equal(xi.length,11);assert.equal(new Set(xi.map(x=>x.playerId)).size,11);const need={GK:1,CB:2,LB:1,RB:1,DM:1,CM:2,CAM:0,LW:1,RW:1,ST:1};for(const po of pos)assert.equal(xi.filter(x=>x.position===po).length,need[po]);for(const x of xi)assert.equal(P.find(p=>p.id===x.playerId)?.position,x.position)});
check("World Class 11 and league top 44 draft counts",()=>{assert.equal(P.filter(p=>["S","A+"].includes(p.tier)).length,11);assert.equal(P.filter(p=>["S","A+","A","A-"].includes(p.tier)).length,44)});
check("Explicit unverified formation, position, DOB and prior 2 seasons",()=>{assert.match(d.meta.candidateAudit.formationStatus,/not independently verified/);assert.match(d.meta.candidateAudit.primaryPositionAudit,/unverified/);assert.match(d.meta.candidateAudit.priorTwoSeasonAudit,/unverified/);assert.equal(d.meta.historicalFactVerification,false)});
console.log(JSON.stringify({result:"PASS",checks,nominees:P.length,starters:77,backups:51,note:"STRUCTURAL VALIDATION ONLY; independent historic truth and gamewise roles remain unchecked"},null,2));

}
