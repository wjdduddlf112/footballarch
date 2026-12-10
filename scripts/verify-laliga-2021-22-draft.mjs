import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
if(hasFinalSource("2021-22")) {
 verifyFinalSource("2021-22");
 const final=JSON.parse(readFileSync("data/laliga-2021-22.json","utf8"));
 const canonical=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
 assert.deepEqual(final.clubs,canonical.clubs);
 assert.deepEqual(final.standings,canonical.seasons["2021-22"].standings);
 assert.deepEqual(Object.fromEntries(final.qualifiers.map(q=>[q.club,q.competition])),canonical.seasons["2021-22"].europeanParticipation);
 assert.equal(final.meta.status,"draft");assert.equal(final.meta.userApproved,false);assert.equal(final.meta.historicalFactVerification,false);assert.equal(final.meta.bestXiStatus,"proposed_unapproved");
 console.log("PASS exact final source, canonical club eligibility, standings and historical approval limits; obsolete draft-specific totals apply only to the draft.");
} else {
const d=JSON.parse(readFileSync("data/laliga-2021-22.json","utf8"));
const source=JSON.parse(readFileSync("data/laliga-standings-verified-1999-2026.json","utf8"));
const P=d.players, positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"], tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-"], caps={"GK":2,"CB":3,"LB":2,"RB":2,"DM":2,"CM":3,"CAM":2,"LW":2,"RW":2,"ST":3};
let n=0;function check(name,fn){fn();n++;console.log("PASS "+name);}
check("2021-22 explicitly provisional",()=>{assert.equal(d.meta.season,"2021-22");assert.equal(d.meta.status,"draft");assert.equal(d.meta.userApproved,false);assert.equal(d.meta.historicalFactVerification,false);assert.equal(d.meta.bestXiStatus,"proposed_unapproved");});
check("Historic 20-team standing and crests untouched",()=>{assert.deepEqual(d.standings,source.seasons["2021-22"].standings);assert.deepEqual(d.clubs,source.clubs);});
check("2022-23 7 verified UEFA entrant competition categories incl Villarreal UECL",()=>{assert.equal(d.qualifiers.length,7);assert.deepEqual(Object.fromEntries(d.qualifiers.map(q=>[q.club,q.competition])),source.seasons["2021-22"].europeanParticipation);assert.equal(d.qualifiers.find(x=>x.club==="villarreal").competition,"UECL");});
check("131 distinct eligible nominees, 77 nominal starters",()=>{assert.equal(P.length,131);assert.equal(d.meta.candidateCount,P.length);assert.equal(P.filter(p=>p.role==="starter").length,77);assert.equal(P.filter(p=>p.role==="backup").length,54);assert.equal(new Set(P.map(p=>p.id)).size,P.length);assert.ok(P.every(p=>d.qualifiers.some(q=>q.club===p.club)));});
check("No invented starter slots or backup caps, one club/player identity",()=>{for(const q of d.qualifiers){let arr=P.filter(p=>p.club===q.club);assert.equal(arr.filter(p=>p.role==="starter").length,11,q.club);assert.equal(new Set(arr.map(p=>p.name)).size,arr.length,q.club);for(const k of positions){let b=arr.filter(p=>p.position===k);assert.ok(b.length<=caps[k],q.club+" "+k);assert.ok(b.filter(p=>p.role==="backup").length<=1,q.club+" "+k);}}});
check("Every single current season BDF appearance/starts is internally valid; keeper scored goals zero",()=>{for(const p of P){assert.equal(p.appearanceScope,"2021-22 La Liga");assert.equal(p.review,"draft_unapproved");assert.ok(p.positionVerification.includes("not_verified"));assert.match(p.evidence.seasonPrimarySource,/^https:\/\/www\.bdfutbol\.com\/en\/t\/t2021-22/);assert.ok(Number.isInteger(p.leagueAppearances)&&p.leagueAppearances>=1&&p.leagueAppearances<=38,p.name);assert.ok(Number.isInteger(p.leagueStarts)&&p.leagueStarts>=0&&p.leagueStarts<=p.leagueAppearances,p.name);assert.ok(Number.isInteger(p.leagueGoals)&&p.leagueGoals>=0,p.name);if(p.position==="GK"){assert.equal(p.leagueGoals,0);assert.ok(Number.isInteger(p.leagueGoalsConceded)&&p.leagueGoalsConceded>=0);}}});
check("Birthdates no fabricated dates, all three-season slots",()=>{for(const p of P){if(p.born!==null){assert.match(p.born,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(p.born+"T00:00:00Z").toISOString().slice(0,10),p.born);}assert.deepEqual(p.threeSeasonReview.seasons,["2019-20","2020-21","2021-22"]);assert.equal(p.threeSeasonReview.olderSeasonsSourceAudit,"incomplete");assert.ok(p.nameKo&&p.nameOriginal&&p.clubNameOriginal);assert.ok(tiers.includes(p.tier));}assert.equal(d.meta.candidateAudit.birthdateIndependentlyVerifiedCount,0);});
check("1..N tier monotonic positional ranking",()=>{for(const k of positions){const b=P.filter(p=>p.position===k).sort((a,b)=>a.rank-b.rank);b.forEach((p,i)=>{assert.equal(p.rank,i+1,k);if(i)assert.ok(tiers.indexOf(b[i-1].tier)<=tiers.indexOf(p.tier),k);});}});
check("Best XI 4-4-2 unique 11 & true player original position matches",()=>{const need={GK:1,CB:2,LB:1,RB:1,DM:1,CM:1,CAM:0,LW:1,RW:1,ST:2};assert.equal(d.meta.formation,"4-4-2");assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);for(const k of positions)assert.equal(d.bestXi.filter(x=>x.position===k).length,need[k]);for(const x of d.bestXi)assert.equal(P.find(p=>p.id===x.playerId)?.position,x.position);});
check("Provisional tier counts and transparent DOB blanks",()=>{assert.equal(P.filter(p=>["S","A+"].includes(p.tier)).length,8);assert.equal(P.filter(p=>["S","A+","A","A-"].includes(p.tier)).length,49);assert.equal(P.filter(p=>p.born===null).length,0);assert.equal(d.meta.historicalFactVerification,false);});
console.log(JSON.stringify({result:"PASS",checks:n,nominees:P.length,starters:77,backups:54,note:"STRUCTURAL ONLY; second-source league stats, actual main positions, DOB and 3-year form audit still incomplete"},null,2));

}
