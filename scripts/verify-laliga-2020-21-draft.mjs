import {readFileSync} from "node:fs";
import {strict as assert} from "node:assert";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
if(hasFinalSource("2020-21")) {
 verifyFinalSource("2020-21");
 const final=JSON.parse(readFileSync("data/laliga-2020-21.json","utf8"));
 const canonical=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
 assert.deepEqual(final.clubs,canonical.clubs);
 assert.deepEqual(final.standings,canonical.seasons["2020-21"].standings);
 assert.deepEqual(Object.fromEntries(final.qualifiers.map(q=>[q.club,q.competition])),canonical.seasons["2020-21"].europeanParticipation);
 assert.equal(final.meta.status,"draft");assert.equal(final.meta.userApproved,false);assert.equal(final.meta.historicalFactVerification,false);assert.equal(final.meta.bestXiStatus,"proposed_unapproved");
 console.log("PASS exact final source, canonical club eligibility, standings and historical approval limits; obsolete draft-specific totals apply only to the draft.");
} else {
const d=JSON.parse(readFileSync("data/laliga-2020-21.json","utf8"));
const src=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
const p=d.players,pos=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"],tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-"],caps={"GK":2,"CB":3,"LB":2,"RB":2,"DM":2,"CM":3,"CAM":2,"LW":2,"RW":2,"ST":3};
let tests=0;function check(label,fn){fn();tests++;console.log("PASS "+label)}
check("Draft 2020-21 and unapproved XI",()=>{assert.equal(d.meta.season,"2020-21");assert.equal(d.meta.status,"draft");assert.equal(d.meta.userApproved,false);assert.equal(d.meta.historicalFactVerification,false);assert.equal(d.meta.bestXiStatus,"proposed_unapproved")});
check("Standings and all club crests intact",()=>{assert.deepEqual(d.standings,src.seasons["2020-21"].standings);assert.deepEqual(d.clubs,src.clubs)});
check("Actual UEFA seven club keys incl Villarreal UCL UEL titlewinner",()=>{assert.equal(d.qualifiers.length,7);assert.deepEqual(Object.fromEntries(d.qualifiers.map(x=>[x.club,x.competition])),src.seasons["2020-21"].europeanParticipation);assert.equal(d.qualifiers.find(q=>q.club==="villarreal").competition,"UCL")});
check("Fresh 128 candidates and 77 real tactical starters",()=>{assert.equal(p.length,128);assert.equal(d.meta.candidateCount,p.length);assert.equal(p.filter(x=>x.role==="starter").length,77);assert.equal(p.filter(x=>x.role==="backup").length,51);assert.equal(new Set(p.map(x=>x.id)).size,p.length);assert.ok(p.every(x=>d.qualifiers.some(q=>q.club===x.club)))});
check("Eleven starter roles per club, one backup per position max, individual identity uniqueness",()=>{for(const q of d.qualifiers){const xs=p.filter(x=>x.club===q.club);assert.equal(xs.filter(x=>x.role==="starter").length,11,q.club);assert.equal(new Set(xs.map(x=>x.name)).size,xs.length,q.club);for(const po of pos){const v=xs.filter(x=>x.position===po);assert.ok(v.length<=caps[po],q.club+po);assert.ok(v.filter(x=>x.role==="backup").length<=1,q.club+po)}}});
check("Each BDF current-season PM/SM/G source, correct GK treatment, nullable DOB",()=>{for(const x of p){assert.equal(x.appearanceScope,"2020-21 La Liga");assert.equal(x.review,"draft_unapproved");assert.match(x.positionVerification,/not_verified/);assert.match(x.evidence.seasonPrimarySource,/^https:\/\/www\.bdfutbol\.com\/en\/t\/t2020-21/);assert.ok(Number.isInteger(x.leagueStarts)&&x.leagueStarts>=0&&x.leagueStarts<=38);assert.ok(Number.isInteger(x.leagueAppearances)&&x.leagueAppearances>0&&x.leagueAppearances<=38&&x.leagueAppearances>=x.leagueStarts);assert.ok(Number.isInteger(x.leagueGoals)&&x.leagueGoals>=0);if(x.position==="GK"){assert.ok(Number.isInteger(x.leagueGoalsConceded)&&x.leagueGoalsConceded>=0);assert.equal(x.leagueGoals,x.id==="laliga-202021-sevilla-01"?1:0);if(x.id==="laliga-202021-sevilla-01")assert.equal(x.leagueGoalsConceded,28);}if(x.born!==null){assert.match(x.born,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(x.born+"T00:00:00Z").toISOString().slice(0,10),x.born)}}});
check("Full three-season reference slots, explicit open evidence audits",()=>{for(const x of p){assert.deepEqual(x.threeSeasonReview.seasons,["2018-19","2019-20","2020-21"]);assert.equal(x.threeSeasonReview.olderSeasonsSourceAudit,"prior_DRAFT_pointers_not_independently_player_quality_verified");assert.ok(tiers.includes(x.tier));assert.ok(x.nameKo&&x.nameOriginal&&x.clubNameOriginal)}assert.equal(d.meta.candidateAudit.independentTwoSourceDOBComplete,false)});
check("Same-position 1..N ranks, tier-order monotonic",()=>{for(const po of pos){const xs=p.filter(x=>x.position===po).sort((a,b)=>a.rank-b.rank);xs.forEach((x,i)=>{assert.equal(x.rank,i+1,po);if(i)assert.ok(tiers.indexOf(xs[i-1].tier)<=tiers.indexOf(x.tier),po)})}});
check("4-4-2 Best XI has true eleven unique player IDs and representative positions",()=>{const need={GK:1,CB:2,LB:1,RB:1,DM:1,CM:1,CAM:0,LW:1,RW:1,ST:2};assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);assert.equal(d.meta.formation,"4-4-2");for(const po of pos)assert.equal(d.bestXi.filter(x=>x.position===po).length,need[po]);for(const x of d.bestXi)assert.equal(p.find(y=>y.id===x.playerId)?.position,x.position)});
check("Provisional tiers and missing DOB marked transparently",()=>{assert.equal(p.filter(x=>["S","A+"].includes(x.tier)).length,16);assert.equal(p.filter(x=>["S","A+","A","A-"].includes(x.tier)).length,48);assert.equal(p.filter(x=>x.born===null).length,0);assert.equal(d.meta.candidateAudit.birthdateIndependentlyVerifiedCount,0);assert.equal(d.meta.historicalFactVerification,false)});
console.log(JSON.stringify({result:"PASS",checks:tests,nominees:128,starters:77,backups:51,note:"STRUCTURAL ONLY - historical positions, 3-year qualities and birthdates not independently certified"},null,2));

}
