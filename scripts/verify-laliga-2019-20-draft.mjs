import {readFileSync} from "node:fs";
import {strict as assert} from "node:assert";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
if(hasFinalSource("2019-20")) {
 verifyFinalSource("2019-20");
 const final=JSON.parse(readFileSync("data/laliga-2019-20.json","utf8"));
 const canonical=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
 assert.deepEqual(final.clubs,canonical.clubs);
 assert.deepEqual(final.standings,canonical.seasons["2019-20"].standings);
 assert.deepEqual(Object.fromEntries(final.qualifiers.map(q=>[q.club,q.competition])),canonical.seasons["2019-20"].europeanParticipation);
 assert.equal(final.meta.status,"draft");assert.equal(final.meta.userApproved,false);assert.equal(final.meta.historicalFactVerification,false);assert.equal(final.meta.bestXiStatus,"proposed_unapproved");
 console.log("PASS exact final source, canonical club eligibility, standings and historical approval limits; obsolete draft-specific totals apply only to the draft.");
} else {
const d=JSON.parse(readFileSync("data/laliga-2019-20.json","utf8"));
const src=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
const p=d.players,po=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"],tier=["S","A+","A","A-","B+","B","B-","C+","C","C-"],caps={"GK":2,"CB":3,"LB":2,"RB":2,"DM":2,"CM":3,"CAM":2,"LW":2,"RW":2,"ST":3};
let tests=0;function check(name,fn){fn();tests++;console.log("PASS "+name)}
check("2019-20 draft is explicitly unapproved",()=>{assert.equal(d.meta.season,"2019-20");assert.equal(d.meta.status,"draft");assert.equal(d.meta.userApproved,false);assert.equal(d.meta.historicalFactVerification,false);assert.equal(d.meta.bestXiStatus,"proposed_unapproved")});
check("historical 20-team standings and 42 crest records unmodified",()=>{assert.deepEqual(d.standings,src.seasons["2019-20"].standings);assert.deepEqual(d.clubs,src.clubs)});
check("2020-21 7 verified UEFA entrant club keys",()=>{assert.equal(d.qualifiers.length,7);assert.deepEqual(Object.fromEntries(d.qualifiers.map(x=>[x.club,x.competition])),src.seasons["2019-20"].europeanParticipation)});
check("132 eligible unique candidates, 77 tactical starters",()=>{assert.equal(p.length,132);assert.equal(p.filter(x=>x.role==="starter").length,77);assert.equal(p.filter(x=>x.role==="backup").length,55);assert.equal(new Set(p.map(x=>x.id)).size,p.length);assert.ok(p.every(x=>d.qualifiers.some(q=>q.club===x.club)))});
check("per-club cap, no duplicate player",()=>{for(const q of d.qualifiers){const a=p.filter(x=>x.club===q.club);assert.equal(a.filter(x=>x.role==="starter").length,11,q.club);assert.equal(new Set(a.map(x=>x.name)).size,a.length,q.club);for(const pos of po){const b=a.filter(x=>x.position===pos);assert.ok(b.length<=caps[pos],q.club+" "+pos);assert.ok(b.filter(x=>x.role==="backup").length<=1)}}});
check("single BDF season source, current-season stats & DOB null allowed",()=>{for(const x of p){assert.equal(x.appearanceScope,"2019-20 La Liga");assert.equal(x.review,"draft_unapproved");assert.ok(x.positionVerification.includes("not_verified"));assert.ok(x.evidence.seasonPrimarySource.startsWith("https://www.bdfutbol.com/"));assert.ok(Number.isInteger(x.leagueAppearances)&&x.leagueAppearances>=1&&x.leagueAppearances<=38);assert.ok(Number.isInteger(x.leagueStarts)&&x.leagueStarts>=0&&x.leagueStarts<=x.leagueAppearances);assert.ok(Number.isInteger(x.leagueGoals)&&x.leagueGoals>=0);if(x.position==="GK"){assert.equal(x.leagueGoals,0);assert.ok(Number.isInteger(x.leagueGoalsConceded)&&x.leagueGoalsConceded>=0);}if(x.born!==null){assert.match(x.born,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(x.born+"T00:00:00Z").toISOString().slice(0,10),x.born);}}});
check("explicit audit and three-season windows for all players",()=>{for(const x of p){assert.deepEqual(x.threeSeasonReview.seasons,["2017-18","2018-19","2019-20"]);assert.equal(x.threeSeasonReview.olderSeasonsSourceAudit,"not_independently_completed");assert.ok(tier.includes(x.tier));assert.ok(x.nameKo&&x.nameOriginal&&x.clubNameOriginal)}assert.equal(d.meta.candidateAudit.independentTwoSourceDOBComplete,false)});
check("continuous positional ranks & tier priority",()=>{for(const pos of po){let arr=p.filter(x=>x.position===pos).sort((a,b)=>a.rank-b.rank);arr.forEach((x,i)=>{assert.equal(x.rank,i+1,pos);if(i)assert.ok(tier.indexOf(arr[i-1].tier)<=tier.indexOf(x.tier),pos)})}});
check("4-4-2 XI unique and positions aligned",()=>{assert.equal(d.meta.formation,"4-4-2");assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);const need={GK:1,CB:2,LB:1,RB:1,DM:1,CM:1,CAM:0,LW:1,RW:1,ST:2};for(const k of po)assert.equal(d.bestXi.filter(x=>x.position===k).length,need[k]);for(const x of d.bestXi)assert.equal(p.find(y=>y.id===x.playerId)?.position,x.position)});
check("counts and limitations explicitly logged",()=>{assert.equal(d.meta.candidateCount,132);assert.equal(p.filter(x=>["S","A+"].includes(x.tier)).length,13);assert.equal(p.filter(x=>["S","A+","A","A-"].includes(x.tier)).length,39);assert.equal(p.filter(x=>x.born===null).length,0);assert.equal(d.meta.historicalFactVerification,false)});
console.log(JSON.stringify({status:"PASS",tests,season:"2019-20",nominees:p.length,starters:77,backups:55,scope:"STRUCTURE ONLY, NOT HISTORICAL VALIDATION"},null,2));

}
