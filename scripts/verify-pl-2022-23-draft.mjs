// PL 2022-23 DRAFT structural validator — not historical player proof.
import assert from "node:assert/strict";
import {assertAuditedLeagueStats,assertAuditedSnapshot,assertAuditedFormation} from "./verify-pl-segment3-audit.mjs";
import { readFileSync } from "node:fs";
const get = p => JSON.parse(readFileSync(p, "utf8"));
const d = get("data/premierleague-2022-23.json");
const clubs = ["mancity","arsenal","manutd","newcastle","liverpool","brighton","astonvilla","westham"];
const positions = ["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const tiers = ["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const independent=d.meta.independentReview202223;
assert.equal(independent.status,"partial_review_draft");
assert.equal(independent.baseCommit,"1cbcf4121b63bcea158d227932c83216ba99685e");
const amendments=new Map(independent.changes.map(c=>[c.playerId,c]));
const addedIds=new Set(independent.added);
assert.equal(amendments.size,68);
assert.equal(addedIds.size,4);
const currentSnapshot=get("audit/player-research/premierleague-2022-23-source-stat-snapshot.json");
const priorSnapshot=get("audit/player-research/premierleague-2022-23-source-prior-snapshot.json");
const expectedNew=new Map([
 ["pl-2022-23-mancity-146941",["CB","B+",17]],
 ["pl-2022-23-liverpool-60914",["CB","B+",16]],
 ["pl-2022-23-manutd-95658",["CB","B",22]],
 ["pl-2022-23-liverpool-206915",["CM","B",16]]
]);
assert.deepEqual([...addedIds].sort(),[...expectedNew.keys()].sort());
// Preserve the frozen Segment 3 snapshot check by reversing only the recorded
// independent tier/rank amendments, and validating each amendment separately.
const previousPlayers=d.players.filter(p=>!addedIds.has(p.id)).map(p=>{
 const c=amendments.get(p.id);
 if(!c)return p;
 assert.equal(p.position,c.position,p.id);
 assert.deepEqual({tier:p.tier,rank:p.rank},c.after,p.id+" independent after");
 assert.deepEqual(p.independentReview202223.before,c.before,p.id+" independent before");
 return {...p,...c.before};
});
assert.equal(previousPlayers.length,141);
assert.equal(d.meta.season, "2022-23");
assert.equal(d.meta.qualifyingSeason, "2023-24");
assert.equal(d.meta.status, "draft");
assert.equal(d.meta.standingsOnly, false);
assert.equal(d.meta.europeanQualificationVerified, true);
assert.equal(d.meta.formation, "4-2-3-1");
assertAuditedFormation(d);
assert(d.meta.formationNote.includes("261/760"));
assert.equal(d.standings.length, 20);
assert.deepEqual(d.standings.map(x=>x.rank),Array.from({length:20},(_,i)=>i+1));
assert.equal(d.standings.reduce((sum,x)=>sum+x.played,0),760);
assert.deepEqual(d.qualifiers.map(x=>x.club).sort(),clubs.slice().sort());
assert.equal(d.qualifiers.filter(x=>x.competition==="UCL").length,4);
assert.equal(d.qualifiers.filter(x=>x.competition==="UEL").length,3);
assert.equal(d.qualifiers.filter(x=>x.competition==="UECL").length,1);
assert.equal(d.qualifiers.find(x=>x.club==="westham").competition,"UEL");
assert.equal(d.standings.find(x=>x.club==="westham").rank,14);
assert.deepEqual(d.standings.filter(x=>x.competition).map(x=>x.club).sort(),clubs.slice().sort());
assert.equal(d.players.length,d.meta.candidateCount);
assert.equal(d.players.length,145);
assert.equal(new Set(d.players.map(p=>p.id)).size,d.players.length);
assert.equal(new Set(d.players.map(p=>p.nameOriginal.normalize("NFKC").toLowerCase())).size,d.players.length);
for(const p of d.players){
 if(addedIds.has(p.id)){
  const expected=expectedNew.get(p.id);
  assert.deepEqual([p.position,p.tier,p.rank],expected,p.id);
  assert.equal(p.role,"backup",p.id);
  const numericId=p.id.split("-").at(-1);
  const row=currentSnapshot.teams[p.club].find(x=>x.id===numericId);
  assert.ok(row,p.id+" snapshot");
  assert.deepEqual([p.leagueAppearances,p.leagueStarts,p.leagueMinutes,p.leagueGoals,p.leagueAssists,p.born],[row.ap,row.st,row.min,row.g,row.a,row.born],p.id+" current stats");
  for(const year of ["2020-21","2021-22"]){
   const q=priorSnapshot.teams[p.club][year].find(x=>x.id===numericId);
   const v=p.previousSeasons[year];
   assert.ok(q&&v,p.id+" prior snapshot");
   assert.deepEqual([v.leagueAppearances,v.leagueStarts,v.leagueGoals,v.leagueAssists],[q.ap,q.st,q.g,q.a],p.id+" prior stats");
  }
  assert.equal(p.currentSeasonStatsStatus,"supplied_independent_review_snapshot_crosschecked");
 }else assertAuditedLeagueStats(previousPlayers.find(q=>q.id===p.id));
  assert(clubs.includes(p.club)&&positions.includes(p.position)&&tiers.includes(p.tier),p.id);
  assert(["starter","backup"].includes(p.role),p.id);
  assert.equal(p.review,"draft_unapproved",p.id);
  assert.equal(p.rankStatus,(p.externalAuditSegment3?.changes?.some(x=>x.field==="rank")||d.meta.externalAuditSegment3.addedPlayers.some(x=>x.record.id===p.id))?"proposed_unapproved":"draft_unapproved",p.id);
  assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal&&p.assessmentRationale&&p.sources.length>=2,p.id);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born),p.id);
  assert(Number.isInteger(p.leagueStarts)&&p.leagueStarts>0,p.id);
  assert(Number.isInteger(p.leagueAppearances)&&p.leagueAppearances>=p.leagueStarts,p.id);
  assert(Number.isInteger(p.rank)&&p.rank>0,p.id);
  assert.equal(p.positionMajorityVerified,false,p.id);
  assert(p.previousSeasons["2020-21"]&&p.previousSeasons["2021-22"],p.id);
}
for(const club of clubs){
  const ps=d.players.filter(p=>p.club===club);
  assert.equal(ps.filter(p=>p.role==="starter").length,11,club+" starters");
  for(const pos of positions){
    const group=ps.filter(p=>p.position===pos);
    const starters=group.filter(p=>p.role==="starter").length;
    const backups=group.filter(p=>p.role==="backup").length;
    assert(starters<=3,club+"/"+pos+" starter cap");
    assert(backups<=Math.max(starters,1),club+"/"+pos+" backup cap per actual starter slot");
  }
  assert(ps.length<=22,club+" total cap");
  const research=get("audit/player-research/premierleague-2022-23-"+club+"-fresh-draft.json");
  assertAuditedSnapshot(d,research.players,previousPlayers.filter(p=>p.club===club),club);
}
for(const pos of positions){
  const group=d.players.filter(p=>p.position===pos);
  assert.deepEqual(group.map(p=>p.rank).sort((a,b)=>a-b),Array.from({length:group.length},(_,i)=>i+1),pos+" rank continuity");
  for(const a of group)for(const b of group){
    if(tiers.indexOf(a.tier)<tiers.indexOf(b.tier)) assert(a.rank<b.rank,pos+" grade-rank contradiction");
  }
}
assert.equal(d.meta.bestXiReview.status,"proposed_unapproved");
assert.equal(d.bestXi.length,11);
assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
for(const x of d.bestXi){const p=d.players.find(p=>p.id===x.playerId);assert(p&&p.position===x.position,x.playerId);}
for(const [p,count] of Object.entries({GK:1,CB:2,LB:1,RB:1,DM:1,CM:1,CAM:1,LW:1,RW:1,ST:1}))
 assert.equal(d.bestXi.filter(x=>x.position===p).length,count,p+" XI");
const tr=d.players.find(p=>p.club==="arsenal"&&p.nameOriginal==="Leandro Trossard");
assert(tr&&tr.leagueStarts===10&&tr.leagueAppearances===20&&tr.leagueGoals===1&&tr.leagueAssists===10);
const jo=d.players.find(p=>p.club==="arsenal"&&p.nameOriginal==="Jorginho");
assert(jo&&jo.leagueStarts===9&&jo.leagueAppearances===14&&jo.leagueGoals===0);
assert(!d.players.some(p=>p.nameOriginal==="Dean Henderson"||p.nameOriginal==="Ainsley Maitland-Niles"));
assert(d.bestXi.some(x=>x.playerId==="pl-2022-23-mancity-97299"));
assert(d.bestXi.some(x=>x.playerId==="pl-2022-23-liverpool-122798"));
assert.equal(independent.worldNewEligible.length,8);
console.log("PASS: PL 2022-23 provisional structure, 145 candidates and 8 eligible teams.");
