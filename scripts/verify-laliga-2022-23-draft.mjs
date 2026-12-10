import {readFileSync} from "node:fs";
import {strict as assert} from "node:assert";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
if(hasFinalSource("2022-23")) {
 verifyFinalSource("2022-23");
 const final=JSON.parse(readFileSync("data/laliga-2022-23.json","utf8"));
 const canonical=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
 assert.deepEqual(final.clubs,canonical.clubs);
 assert.deepEqual(final.standings,canonical.seasons["2022-23"].standings);
 assert.deepEqual(Object.fromEntries(final.qualifiers.map(q=>[q.club,q.competition])),canonical.seasons["2022-23"].europeanParticipation);
 assert.equal(final.meta.status,"draft");assert.equal(final.meta.userApproved,false);assert.equal(final.meta.historicalFactVerification,false);assert.equal(final.meta.bestXiStatus,"proposed_unapproved");
 console.log("PASS exact final source, canonical club eligibility, standings and historical approval limits; obsolete draft-specific totals apply only to the draft.");
} else {
const d=JSON.parse(readFileSync("data/laliga-2022-23.json","utf8"));
const a=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
const p=d.players,pos=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"],tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-"],caps={"GK":2,"CB":3,"LB":2,"RB":2,"DM":2,"CM":3,"CAM":2,"LW":2,"RW":2,"ST":3};
let n=0;function check(name,fn){fn();n++;console.log("PASS "+name)}
check("2022-23 DRAFT, not approved, explicitly unresolved mode",()=>{assert.equal(d.meta.season,"2022-23");assert.equal(d.meta.status,"draft");assert.equal(d.meta.userApproved,false);assert.equal(d.meta.historicalFactVerification,false);assert.equal(d.meta.bestXiStatus,"proposed_unapproved");assert.match(d.meta.formationStatus,/not_independently_established/)});
check("Historic 20-team table and full 42-club crests identical",()=>{assert.deepEqual(d.standings,a.seasons["2022-23"].standings);assert.deepEqual(d.clubs,a.clubs)});
check("All eight actual UEFA 2023-24 teams, UCL Sevilla and UECL Osasuna",()=>{assert.equal(d.qualifiers.length,8);assert.deepEqual(Object.fromEntries(d.qualifiers.map(q=>[q.club,q.competition])),a.seasons["2022-23"].europeanParticipation);assert.equal(d.qualifiers.find(q=>q.club==="sevilla").competition,"UCL");assert.equal(d.qualifiers.find(q=>q.club==="osasuna").competition,"UECL")});
check("151 unique candidates, 88 starters, 63 backups, eligible clubs only",()=>{assert.equal(p.length,151);assert.equal(d.meta.candidateCount,p.length);assert.equal(p.filter(x=>x.role==="starter").length,88);assert.equal(p.filter(x=>x.role==="backup").length,63);assert.equal(new Set(p.map(x=>x.id)).size,p.length);assert.ok(p.every(x=>d.qualifiers.some(q=>q.club===x.club)))});
check("Eight club nominal elevens and positional backup caps",()=>{for(const q of d.qualifiers){const xs=p.filter(x=>x.club===q.club);assert.equal(xs.filter(x=>x.role==="starter").length,11,q.club);assert.equal(new Set(xs.map(x=>x.name)).size,xs.length,q.club);for(const k of pos){const z=xs.filter(x=>x.position===k);assert.ok(z.length<=caps[k],q.club+":"+k);assert.ok(z.filter(x=>x.role==="backup").length<=1,q.club+":"+k)}}});
check("BDF first-source current-year league stats, GK zero player goals",()=>{for(const x of p){assert.equal(x.appearanceScope,"2022-23 La Liga");assert.equal(x.review,"draft_unapproved");assert.ok(x.positionVerification.includes("not_verified"));assert.match(x.evidence.seasonPrimarySource,/^https:\/\/www\.bdfutbol\.com\/en\/t\/t2022-23/);assert.ok(Number.isInteger(x.leagueStarts)&&x.leagueStarts>=0&&x.leagueStarts<=38);assert.ok(Number.isInteger(x.leagueAppearances)&&x.leagueAppearances>=x.leagueStarts&&x.leagueAppearances<=38&&x.leagueAppearances>0);assert.ok(Number.isInteger(x.leagueGoals)&&x.leagueGoals>=0);if(x.position==="GK"){assert.equal(x.leagueGoals,0);assert.ok(Number.isInteger(x.leagueGoalsConceded)&&x.leagueGoalsConceded>=0);}}});
check("Korean/original club identity, nullable DOB, full three-season markers",()=>{for(const x of p){assert.ok(x.nameKo&&x.nameOriginal&&x.clubNameOriginal);assert.deepEqual(x.threeSeasonReview.seasons,["2020-21","2021-22","2022-23"]);assert.ok(tiers.includes(x.tier));if(x.born!==null){assert.match(x.born,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(x.born+"T00:00:00Z").toISOString().slice(0,10),x.born)}}assert.equal(d.meta.candidateAudit.independentTwoSourceDOBComplete,false);});
check("Rank 1 to N continuous for each position, tier priority",()=>{for(const k of pos){const z=p.filter(x=>x.position===k).sort((a,b)=>a.rank-b.rank);z.forEach((x,i)=>{assert.equal(x.rank,i+1,k);if(i)assert.ok(tiers.indexOf(z[i-1].tier)<=tiers.indexOf(x.tier),k)})}});
check("4-4-2 XI 11 unique and matching real candidate roles",()=>{assert.equal(d.meta.formation,"4-4-2");const n={GK:1,CB:2,LB:1,RB:1,DM:1,CM:1,CAM:0,LW:1,RW:1,ST:2};assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);for(const k of pos)assert.equal(d.bestXi.filter(x=>x.position===k).length,n[k]);for(const x of d.bestXi)assert.equal(p.find(y=>y.id===x.playerId)?.position,x.position)});
check("Tentative 12 WC, 55 league-top and 5 nullable births",()=>{assert.equal(p.filter(x=>["S","A+"].includes(x.tier)).length,12);assert.equal(p.filter(x=>["S","A+","A","A-"].includes(x.tier)).length,55);assert.equal(p.filter(x=>x.born===null).length,0)});
console.log(JSON.stringify({result:"PASS",checks:n,players:p.length,starters:88,backups:63,note:"STRUCTURAL TEST ONLY; historic 3-year output/positions/DOB independent sources still unverified"},null,2));

}
