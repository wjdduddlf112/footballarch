// PL 2021-22 structural DRAFT validation; independent historical proof NOT claimed.
import assert from "node:assert/strict";
import {assertAuditedLeagueStats,assertAuditedSnapshot,assertAuditedFormation} from "./verify-pl-segment3-audit.mjs";
import {readFileSync} from "node:fs";
const d=JSON.parse(readFileSync("data/premierleague-2021-22.json","utf8"));
const audit=JSON.parse(readFileSync("audit/PL_2021_22_INDEPENDENT_REASSESSMENT.json","utf8"));
const changes=new Map(audit.directChanges.map(c=>[c.id,c]));
const added=new Map(audit.added.map(p=>[p.id,p]));
const clubs=["mancity","liverpool","chelsea","tottenham","arsenal","manutd","westham"],positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"],grades=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"],caps={"GK":2,"CB":4,"LB":2,"RB":2,"DM":2,"CM":3,"CAM":2,"LW":2,"RW":2,"ST":2};
assert.equal(d.meta.season,"2021-22");
assert.equal(d.meta.qualifyingSeason,"2022-23");
assert.equal(d.meta.status,"draft");
assert.equal(d.meta.standingsOnly,false);
assert.equal(d.meta.europeanQualificationVerified,true);
assert.equal(d.meta.formation,"4-3-3");
assertAuditedFormation(d);
assert(d.meta.formationNote.includes("185/760"));
assert.equal(d.standings.length,20);
assert.deepEqual(d.standings.map(s=>s.rank),Array.from({length:20},(_,i)=>i+1));
assert.equal(d.standings.reduce((n,s)=>n+s.played,0),760);
assert.deepEqual(d.qualifiers.map(q=>q.club).sort(),[...clubs].sort());
assert.equal(d.qualifiers.filter(q=>q.competition==="UCL").length,4);
assert.equal(d.qualifiers.filter(q=>q.competition==="UEL").length,2);
assert.equal(d.qualifiers.filter(q=>q.competition==="UECL").length,1);
assert.equal(d.meta.candidateCount,d.players.length);
assert.equal(d.players.length,130);
assert.equal(d.meta.independentReassessment.fullReviewComplete,false);
assert.equal(new Set(d.players.map(p=>p.id)).size,d.players.length);
assert.equal(new Set(d.players.map(p=>p.nameOriginal.toLowerCase())).size,d.players.length);
for(const p of d.players){
 if(added.has(p.id)){assert.deepEqual(p,added.get(p.id));for(const k of ["leagueAppearances","leagueStarts","leagueMinutes","leagueGoals","leagueAssists"])assert(Number.isInteger(p[k])&&p[k]>=0,p.id+" "+k);assert(p.leagueStarts<=p.leagueAppearances&&p.leagueMinutes<=90*p.leagueAppearances);}
 else {const c=changes.get(p.id);if(c)assert.deepEqual({tier:p.tier,rank:p.rank,position:p.position},c.after);assertAuditedLeagueStats(c?{...p,...c.before}:p);}
 assert(clubs.includes(p.club)&&positions.includes(p.position)&&grades.includes(p.tier),p.id);
 assert(["starter","backup"].includes(p.role),p.id);
 assert.equal(p.review,"draft_unapproved");
 assert.equal(p.rankStatus,(p.externalAuditSegment3?.changes?.some(x=>x.field==="rank")||d.meta.externalAuditSegment3.addedPlayers.some(x=>x.record.id===p.id))?"proposed_unapproved":"draft_unapproved",p.id);
 assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal&&p.assessmentRationale&&p.sources.length>=2,p.id);
 assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born),p.id);
 assert(Number.isInteger(p.leagueStarts)&&p.leagueStarts>0,p.id);
 assert(Number.isInteger(p.leagueAppearances)&&p.leagueAppearances>=p.leagueStarts,p.id);
 assert(Number.isInteger(p.rank)&&p.rank>=1,p.id);
 assert(p.positionMajorityVerified===false,p.id);
 assert(p.previousSeasons["2019-20"]&&p.previousSeasons["2020-21"],p.id);
}
for(const c of clubs){
 const ps=d.players.filter(p=>p.club===c);
 assert.equal(ps.filter(p=>p.role==="starter").length,11,c+" starters");
 assert(ps.length<=22,c+" total cap");
 for(const pos of positions){const subset=ps.filter(p=>p.position===pos);const starters=subset.filter(p=>p.role==="starter").length;assert(subset.filter(p=>p.role==="backup").length<=starters,c+"/"+pos+" actual slot backup cap");}
 const a=JSON.parse(readFileSync("audit/player-research/premierleague-2021-22-"+c+"-fresh-draft.json","utf8"));
 const baseline=ps.filter(p=>!added.has(p.id)).map(p=>changes.has(p.id)?{...p,...changes.get(p.id).before}:p);
 assertAuditedSnapshot(d,a.players,baseline,c);
}
for(const pos of positions){
 const ps=d.players.filter(p=>p.position===pos);
 assert.deepEqual(ps.map(p=>p.rank).sort((a,b)=>a-b),Array.from({length:ps.length},(_,i)=>i+1),pos+" rank");
 for(const a of ps)for(const b of ps)if(grades.indexOf(a.tier)<grades.indexOf(b.tier))assert(a.rank<b.rank,pos+" tier-rank inversion");
}
assert.equal(d.meta.bestXiReview.status,"proposed_unapproved");
assert.deepEqual(d.bestXi,audit.bestXiAfter);
assert.equal(audit.worldTopClassNew.length,7);
assert.equal(audit.worldTopClassRemoved.length,1);
assert(audit.worldTopClassNew.every(id=>["S","A+","A","A-"].includes(d.players.find(p=>p.id===id)?.tier)));
assert(audit.worldTopClassRemoved.every(id=>!["S","A+","A","A-"].includes(d.players.find(p=>p.id===id)?.tier)));
assert.equal(d.bestXi.length,11);
assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
for(const x of d.bestXi){const p=d.players.find(p=>p.id===x.playerId);assert(p&&p.position===x.position,x.playerId);}
for(const [p,n] of Object.entries({GK:1,CB:2,LB:1,RB:1,DM:1,CM:2,LW:1,RW:1,ST:1}))assert.equal(d.bestXi.filter(x=>x.position===p).length,n,p+" XI");
console.log("PASS: PL 2021-22 DRAFT integrity",d.players.length,"players, 7 eligible clubs, 11 XI");
