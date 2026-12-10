import {hasFinalSource,verifyFinalSource} from "./verify-final-pl-source.mjs";
// Only validates structure of Premier League 2023-24 DRAFT; does not prove player records.
import assert from "node:assert/strict";
import {assertAuditedLeagueStats,assertAuditedSnapshot,assertAuditedFormation} from "./verify-pl-segment3-audit.mjs";
import {readFileSync} from "node:fs";
const get=path=>JSON.parse(readFileSync(path,"utf8"));
if(hasFinalSource("2023-24")){verifyFinalSource("2023-24");process.exit(0);}
const d=get("data/premierleague-2023-24.json");
const clubs=["mancity","arsenal","liverpool","astonvilla","tottenham","chelsea","manutd"];
const positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const cap={GK:2,CB:4,LB:2,RB:2,DM:2,CM:4,CAM:2,LW:2,RW:2,ST:2};
assert.equal(d.meta.season,"2023-24");assert.equal(d.meta.qualifyingSeason,"2024-25");
assert.equal(d.meta.status,"draft");assert.equal(d.meta.standingsOnly,false);assert.equal(d.meta.europeanQualificationVerified,true);
assert.equal(d.meta.formation,"4-2-3-1");
assertAuditedFormation(d);assert(d.meta.formationNote.includes("296/760"));
assert.equal(d.standings.length,20);
assert.deepEqual(d.standings.map(s=>s.rank),Array.from({length:20},(_,i)=>i+1));
assert.equal(d.standings.reduce((s,r)=>s+r.played,0),760);
assert.deepEqual(d.qualifiers.map(q=>q.club).sort(),clubs.slice().sort());
assert.equal(d.qualifiers.filter(q=>q.competition==="UCL").length,4);
assert.equal(d.qualifiers.filter(q=>q.competition==="UEL").length,2);
assert.equal(d.qualifiers.filter(q=>q.competition==="UECL").length,1);
assert.equal(d.qualifiers.find(q=>q.club==="manutd").competition,"UEL");
assert.equal(d.standings.find(s=>s.club==="manutd").rank,8);
assert(!d.qualifiers.some(q=>q.club==="newcastle"));
assert.deepEqual(d.standings.filter(s=>s.competition).map(s=>s.club).sort(),clubs.slice().sort());
// Preserve the frozen November audit while validating the separately applied December review.
const independent=d.meta.independentReview202324;
assert.equal(independent.status,"partial_applied");
const delta=new Map([["pl-2023-24-liverpool-116535","A+",2,"A+",1],["pl-2023-24-arsenal-154561","A+",1,"A+",2],["pl-2023-24-manutd-202641","B+",6,"A-",6],["pl-2023-24-chelsea-51090","B+",11,"B+",12],["pl-2023-24-manutd-95658","B+",12,"B+",13],["pl-2023-24-liverpool-204716","B+",13,"B+",14],["pl-2023-24-manutd-90152","B",16,"B+",15],["pl-2023-24-chelsea-220362","B",14,"B",17],["pl-2023-24-astonvilla-165659","B",15,"B",19],["pl-2023-24-liverpool-441428","B",17,"B",20],["pl-2023-24-tottenham-115556","B",18,"B",21],["pl-2023-24-chelsea-242880","B-",19,"B-",24],["pl-2023-24-manutd-184667","B-",20,"B-",25],["pl-2023-24-liverpool-122798","A-",3,"A",1],["pl-2023-24-mancity-477424","A-",1,"A",2],["pl-2023-24-tottenham-487053","A-",2,"A-",3],["pl-2023-24-manutd-106760","B",10,"B+",8],["pl-2023-24-arsenal-440854","B+",8,"B+",9],["pl-2023-24-chelsea-460028","B",9,"B",10],["pl-2023-24-liverpool-169187","A",2,"A+",1],["pl-2023-24-arsenal-198869","A+",1,"A+",2],["pl-2023-24-mancity-58621","A-",5,"A",3],["pl-2023-24-tottenham-441164","A-",3,"A",4],["pl-2023-24-manutd-216051","A-",4,"A-",5],["pl-2023-24-chelsea-225796","B-",13,"B",12],["pl-2023-24-tottenham-241157","B-",12,"B-",13],["pl-2023-24-chelsea-486672","A-",3,"A",3],["pl-2023-24-manutd-61256","B-",9,"B",9],["pl-2023-24-arsenal-184029","A+",1,"S",1],["pl-2023-24-liverpool-243016","A",3,"A+",3],["pl-2023-24-arsenal-219847","A-",5,"A",5],["pl-2023-24-chelsea-448047","B",12,"B+",13],["pl-2023-24-manutd-195851","B",13,"B",14],["pl-2023-24-tottenham-202993","B",14,"B",15],["pl-2023-24-arsenal-167199","B-",15,"B-",16],["pl-2023-24-manutd-141746","A",2,"A+",1],["pl-2023-24-mancity-61366","A+",1,"A+",2],["pl-2023-24-tottenham-172780","A-",3,"A",3],["pl-2023-24-mancity-461358","A-",4,"A",4],["pl-2023-24-chelsea-232787","B+",5,"A-",5],["pl-2023-24-liverpool-244731","B+",4,"A",1],["pl-2023-24-liverpool-194634","A-",1,"A-",2],["pl-2023-24-astonvilla-122806","A-",2,"A-",4],["pl-2023-24-arsenal-444145","B+",7,"A-",5],["pl-2023-24-manutd-176297","B-",11,"B+",6],["pl-2023-24-manutd-493105","B+",5,"B+",7],["pl-2023-24-mancity-248875","B+",6,"B+",8],["pl-2023-24-chelsea-103955","B",8,"B+",9],["pl-2023-24-mancity-114283","B",9,"B+",10],["pl-2023-24-tottenham-165153","B",10,"B",11],["pl-2023-24-liverpool-118748","A+",3,"S",2],["pl-2023-24-arsenal-223340","A+",4,"S",3],["pl-2023-24-chelsea-244851","S",2,"A+",4],["pl-2023-24-astonvilla-215711","A-",5,"A",5],["pl-2023-24-astonvilla-178301","A+",2,"S",2],["pl-2023-24-liverpool-447203","B+",4,"A-",4],["pl-2023-24-chelsea-517052","B+",5,"A-",5],["pl-2023-24-manutd-497894","B",8,"B+",8],["pl-2023-24-arsenal-205651","B",9,"B+",9]].map(([id,oldTier,oldRank,tier,rank])=>[id,{oldTier,oldRank,tier,rank}]));
const additions=[["pl-2023-24-mancity-97299","mancity","CB","backup","A-",11,16,12,1,0,1064],["pl-2023-24-chelsea-180736","chelsea","CB","backup","B+",16,13,10,1,0,950],["pl-2023-24-manutd-37642","manutd","CB","backup","B",18,23,15,0,1,1396],["pl-2023-24-astonvilla-171101","astonvilla","CB","backup","B",22,14,14,0,1,1155],["pl-2023-24-liverpool-60914","liverpool","CB","backup","B",23,10,9,0,0,783],["pl-2023-24-liverpool-444884","liverpool","CM","backup","B+",12,34,11,3,6,1337]];
const added=new Map(additions.map(row=>[row[0],row]));
assert.equal(independent.changedRows,delta.size);
assert.deepEqual([...independent.added].sort(),[...added.keys()].sort());
assert.equal(independent.candidateCountBefore,125);
assert.equal(independent.candidateCountAfter,131);
assert.equal(d.players.length,131);assert.equal(d.meta.candidateCount,131);
assert.equal(new Set(d.players.map(p=>p.id)).size,131);
const baseline=JSON.parse(JSON.stringify(d));
baseline.players=baseline.players.filter(p=>!added.has(p.id));
for(const p of baseline.players){const c=delta.get(p.id);if(c){p.tier=c.oldTier;p.rank=c.oldRank;}}
assert.equal(baseline.players.length,125);
for(const id of delta.keys())assert(d.players.some(p=>p.id===id),id+" missing independent review record");
for(const p of d.players){
 const c=delta.get(p.id);
 if(c){assert.deepEqual([p.tier,p.rank],[c.tier,c.rank],p.id+" independent review delta");assert.equal(p.independentEvaluationReview,"applied_partial_season_review");}
 if(added.has(p.id)){
  assert.equal(p.currentSeasonStatsStatus,"independent_review_snapshot_checked",p.id);
  assert.equal(p.independentEvaluationReview,"applied_partial_season_review",p.id);
  assert.deepEqual([p.id,p.club,p.position,p.role,p.tier,p.rank,p.leagueAppearances,p.leagueStarts,p.leagueGoals,p.leagueAssists,p.leagueMinutes],added.get(p.id),p.id+" independent addition");
  for(const k of ["leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes"])assert(Number.isInteger(p[k])&&p[k]>=0,p.id+" "+k);
  assert(p.leagueMinutes<=90*p.leagueAppearances,p.id+" minutes");
 }else assertAuditedLeagueStats(baseline.players.find(q=>q.id===p.id));
 assert(clubs.includes(p.club)&&positions.includes(p.position)&&tiers.includes(p.tier),p.id);
 assert(["starter","backup"].includes(p.role),p.id);
 assert.equal(p.review,"draft_unapproved",p.id);
 assert.equal(p.rankStatus,(p.externalAuditSegment3?.changes?.some(x=>x.field==="rank")||d.meta.externalAuditSegment3.addedPlayers.some(x=>x.record.id===p.id))?"proposed_unapproved":"draft_unapproved",p.id);
 assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal&&p.assessmentRationale&&p.sources.length>=2,p.id);
 assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born),p.id);
 assert(Number.isInteger(p.leagueStarts)&&p.leagueStarts>0,p.id);
 assert(Number.isInteger(p.leagueAppearances)&&p.leagueAppearances>=p.leagueStarts,p.id);
 assert(Number.isInteger(p.rank)&&p.rank>0,p.id);
 assert(p.previousSeasons["2021-22"]&&p.previousSeasons["2022-23"],p.id);
}
for(const club of clubs){
 const ps=d.players.filter(p=>p.club===club);
 assert.equal(ps.filter(p=>p.role==="starter").length,11,club+" starting XI");
 assert(ps.length<=22,club+" total cap");
 for(const pos of positions){
   const group=ps.filter(p=>p.position===pos);
   assert(group.length<=cap[pos],club+"/"+pos+" cap");
   assert(group.filter(p=>p.role==="backup").length<=((pos==="CB"||pos==="CM")?group.filter(p=>p.role==="starter").length:1),club+"/"+pos+" backups");
 }
 const f=get("audit/player-research/premierleague-2023-24-"+club+"-fresh-draft.json");
 assertAuditedSnapshot(baseline,f.players,baseline.players.filter(p=>p.club===club),club);
}
for(const position of positions){
 const ps=d.players.filter(p=>p.position===position);
 assert.deepEqual(ps.map(p=>p.rank).sort((a,b)=>a-b),Array.from({length:ps.length},(_,i)=>i+1),position+" ranks");
 for(const a of ps)for(const b of ps)if(tiers.indexOf(a.tier)<tiers.indexOf(b.tier)) assert(a.rank<b.rank,position+" tier order");
}
assert.equal(d.meta.bestXiReview.status,"proposed_unapproved");
assert.equal(d.bestXi.length,11);
assert.equal(new Set(d.bestXi.map(p=>p.playerId)).size,11);
const tacticalExceptions=new Map([["pl-2023-24-arsenal-204480","DM:CM"],["pl-2023-24-arsenal-184029","CM:CAM"]]);
for(const x of d.bestXi){const p=d.players.find(p=>p.id===x.playerId);assert(p&&p.position===x.actualPosition,x.playerId);assert.equal(x.position,x.displayPosition);assert(p.position===x.position||tacticalExceptions.get(p.id)===p.position+":"+x.position,x.playerId+" tactical slot");}
for(const [pos,n] of Object.entries({GK:1,CB:2,LB:1,RB:1,DM:1,CM:1,CAM:1,LW:1,RW:1,ST:1}))assert.equal(d.bestXi.filter(x=>x.position===pos).length,n,pos+" XI");
assert(!d.players.some(p=>["James McAtee","Issa Kaboré","Albert Sambi Lokonga","Sergio Reguilón","David Datro Fofana","Lewis Hall"].includes(p.nameOriginal)));
const palmer=d.players.find(p=>p.club==="chelsea"&&p.nameOriginal==="Cole Palmer");
assert(palmer&&palmer.position==="RW"&&palmer.leagueGoals===22);
const foden=d.players.find(p=>p.club==="mancity"&&p.nameOriginal==="Phil Foden");
assert(foden&&foden.position==="RW"&&foden.leagueGoals===19);
console.log("PASS: PL 2023-24 structural DRAFT, 131 player proposals in 7 eligible UEFA clubs; frozen snapshot and independent review checked.");
