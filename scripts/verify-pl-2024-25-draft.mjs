import {hasFinalSource,verifyFinalSource} from "./verify-final-pl-source.mjs";
// Structural DRAFT validator for Premier League 2024-25; not proof of player match histories.
import assert from "node:assert/strict";
import {assertAuditedLeagueStats,assertAuditedSnapshot,assertAuditedFormation} from "./verify-pl-segment3-audit.mjs";
import { readFileSync } from "node:fs";
const read=path=>JSON.parse(readFileSync(path,"utf8"));
if(hasFinalSource("2024-25")){verifyFinalSource("2024-25");process.exit(0);}
const d=read("data/premierleague-2024-25.json");
const clubs=["liverpool","arsenal","mancity","chelsea","newcastle","tottenham","astonvilla","nottingham","crystalpalace"];
const pos=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const caps={GK:2,CB:4,LB:2,RB:2,DM:2,CM:3,CAM:2,LW:2,RW:2,ST:2};
assert.equal(d.meta.season,"2024-25");
assert.equal(d.meta.qualifyingSeason,"2025-26");
assert.equal(d.meta.status,"draft");
assert.equal(d.meta.standingsOnly,false);
assert.equal(d.meta.europeanQualificationVerified,true);
assert.equal(d.meta.formation,"4-2-3-1");
assertAuditedFormation(d);
assert(d.meta.formationNote.includes("408"));
assert.equal(d.standings.length,20);
assert.deepEqual(d.standings.map(s=>s.rank),Array.from({length:20},(_,i)=>i+1));
assert.equal(d.standings.reduce((n,r)=>n+r.played,0),760);
assert.deepEqual(d.qualifiers.map(q=>q.club).sort(),clubs.slice().sort());
assert.equal(d.qualifiers.filter(q=>q.competition==="UCL").length,6);
assert.equal(d.qualifiers.filter(q=>q.competition==="UEL").length,2);
assert.equal(d.qualifiers.filter(q=>q.competition==="UECL").length,1);
assert.equal(d.qualifiers.find(q=>q.club==="crystalpalace").competition,"UECL");
assert.equal(d.qualifiers.find(q=>q.club==="nottingham").competition,"UEL");
assert.equal(d.qualifiers.find(q=>q.club==="tottenham").competition,"UCL");
assert.equal(d.standings.find(s=>s.club==="tottenham").rank,17);
assert.equal(d.standings.find(s=>s.club==="crystalpalace").rank,12);
assert.deepEqual(d.standings.filter(s=>s.competition).map(s=>s.club).sort(),clubs.slice().sort());
assert.equal(d.players.length,163);
assert.equal(d.meta.candidateCount,163);
assert.equal(new Set(d.players.map(p=>p.id)).size,163);
assert.equal(d.players.filter(p=>p.role==="starter").length,99);
assert.equal(d.players.filter(p=>p.role==="backup").length,64);
const independent=d.meta.independentReview202425;
assert.equal(independent.status,"partial_applied");
const changed=new Map(independent.changes.map(c=>[c.id,c]));
const added=new Set(independent.added);
assert.equal(added.size,2);
const baseline=JSON.parse(JSON.stringify(d));
baseline.players=baseline.players.filter(p=>!added.has(p.id));
for(const p of baseline.players){const c=changed.get(p.id);if(c)Object.assign(p,c.before);}
for(const p of d.players){
 if(added.has(p.id)){
  assert.equal(p.currentSeasonStatsStatus,"independent_review_2026_12_09",p.id);
  for(const k of ["leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes"])assert(Number.isInteger(p[k])&&p[k]>=0,p.id+" "+k);
 }else assertAuditedLeagueStats(p);
 const c=changed.get(p.id);if(c)assert.deepEqual({tier:p.tier,rank:p.rank},c.after,p.id+" independent delta");
 assert(clubs.includes(p.club)&&pos.includes(p.position)&&tiers.includes(p.tier),p.id);
 assert(["starter","backup"].includes(p.role),p.id);
 assert.equal(p.review,"draft_unapproved",p.id);
 assert.equal(p.rankStatus,(changed.has(p.id)||added.has(p.id)||p.externalAuditSegment3?.changes?.some(x=>x.field==="rank")||d.meta.externalAuditSegment3.addedPlayers.some(x=>x.record.id===p.id))?"proposed_unapproved":"draft_unapproved",p.id);
 assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal&&p.assessmentRationale&&p.sources.length>=2,p.id);
 assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born),p.id);
 assert(Number.isInteger(p.leagueStarts)&&p.leagueStarts>0,p.id);
 assert(Number.isInteger(p.leagueAppearances)&&p.leagueAppearances>=p.leagueStarts,p.id);
 assert(Number.isInteger(p.rank)&&p.rank>=1,p.id);
 assert.equal(p.positionMajorityVerified,false,p.id);
 assert(p.previousSeasons["2022-23"]&&p.previousSeasons["2023-24"],p.id);
}
for(const club of clubs){
 const a=d.players.filter(p=>p.club===club);
 assert.equal(a.filter(p=>p.role==="starter").length,11,club+" starting 11");
 assert(a.length<=22,club+" total cap");
 for(const position of pos){
  const group=a.filter(p=>p.position===position);
  assert(group.length<=caps[position],club+"/"+position+" candidate cap");
  assert(group.filter(p=>p.role==="backup").length<=(position==="CB"?group.filter(p=>p.role==="starter").length:1),club+"/"+position+" backup slots");
 }
 const file=read("audit/player-research/premierleague-2024-25-"+club+"-fresh-draft.json");
 assertAuditedSnapshot(baseline,file.players,baseline.players.filter(p=>p.club===club),club);
}
for(const position of pos){
 const group=d.players.filter(p=>p.position===position);
 assert.deepEqual(group.map(p=>p.rank).sort((a,b)=>a-b),Array.from({length:group.length},(_,i)=>i+1),position+" consecutive rank");
 for(const a of group)for(const b of group)if(tiers.indexOf(a.tier)<tiers.indexOf(b.tier))assert(a.rank<b.rank,position+" order inconsistent");
}
assert.equal(d.meta.bestXiReview.status,"proposed_unapproved");
assert.equal(d.bestXi.length,11);
assert.equal(new Set(d.bestXi.map(p=>p.playerId)).size,11);
for(const x of d.bestXi){
 const p=d.players.find(p=>p.id===x.playerId);
 assert(p&&p.position===x.position,x.playerId);
}
for(const [p,n] of Object.entries({GK:1,CB:2,LB:1,RB:1,DM:1,CM:1,CAM:1,LW:1,RW:1,ST:1}))
 assert.equal(d.bestXi.filter(x=>x.position===p).length,n,p+" best XI formation");
assert(!d.players.some(p=>p.club==="astonvilla"&&p.nameOriginal==="Marcus Rashford"));
const chalobah=d.players.find(p=>p.id==="pl-2024-25-chelsea-180736");
const davies=d.players.find(p=>p.id==="pl-2024-25-tottenham-115556");
assert(chalobah&&chalobah.role==="backup"&&chalobah.leagueAppearances===13&&chalobah.leagueStarts===11&&chalobah.leagueMinutes===910&&chalobah.leagueGoals===0&&chalobah.leagueAssists===1);
assert(davies&&davies.role==="backup"&&davies.leagueAppearances===17&&davies.leagueStarts===14&&davies.leagueMinutes===1330);
assert.equal(d.players.filter(p=>p.nameOriginal==="Trevoh Chalobah").length,1);
assert.equal(d.players.filter(p=>p.club==="chelsea"&&p.position==="CB").length,4);
assert.equal(d.players.filter(p=>p.club==="tottenham"&&p.position==="CB").length,4);
assert.equal(d.bestXi.find(x=>x.position==="GK").playerId,"pl-2024-25-arsenal-154561");
assert.equal(d.bestXi.find(x=>x.position==="DM").playerId,"pl-2024-25-chelsea-486672");
assert.equal(d.bestXi.find(x=>x.position==="ST").playerId,"pl-2024-25-mancity-223094");
assert(!d.players.some(p=>p.club==="mancity"&&p.nameOriginal==="Rodri"));
const salah=d.players.find(p=>p.club==="liverpool"&&p.nameOriginal==="Mohamed Salah");
assert(salah&&salah.position==="RW"&&salah.leagueGoals===29&&salah.leagueAssists===18);
const isak=d.players.find(p=>p.club==="newcastle"&&p.nameOriginal==="Alexander Isak");
assert(isak&&isak.leagueGoals===23);
const palace=d.players.filter(p=>p.club==="crystalpalace");
assert.equal(palace.filter(p=>p.role==="starter"&&p.position==="CB").length,3);
console.log("PASS: PL 2024-25 structural DRAFT, 9 UEFA clubs, 163 retained players, 4-2-3-1 Best XI.");
