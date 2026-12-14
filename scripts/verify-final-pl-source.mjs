import {hasPL2020V3,verifyPL2020V3} from "./verify-pl-2020-2023-tier-v3.mjs";
import {hasPL2008V3,verifyPL2008V3} from "./apply-pl-2008-2011-tier-v3.mjs";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {hasPL2023V3,verifyPL2023V3} from "./verify-pl-2023-2026-tier-v3.mjs";
import {hasPL2014V3,verifyPL2014V3} from "./verify-pl-2014-2017-tier-v3.mjs";
import {hasPL2017V3,verifyPL2017V3} from "./verify-pl-2017-2020-tier-v3.mjs";
import {hasPL2011V3,verifyPL2011V3} from "./verify-pl-2011-2014-tier-v3.mjs";
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const fields=["club","born","nameOriginal","nameKo","role","leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes"];
export const hasFinalSource=s=>existsSync("audit/evaluation-verified-source/premierleague-"+s+".json");
// v3 is a scoped, audited overlay. Historical pin and World source snapshot remain immutable.
const tierV3Dir="audit/competition-tier-reclassification-v3/";
const tierV3Report=tierV3Dir+"premierleague-2005-2008-application.json";
const tierV3Seasons=new Set(["2005-06","2006-07","2007-08"]);
export const hasTierV3=s=>tierV3Seasons.has(s)&&existsSync(tierV3Report);
function verifiedTierV3(s,m,d){
 const report=read(tierV3Report),a=report.seasons[s];
 assert.equal(report.base,"3eb6f7e926ff82310c88c7ba3b89d2cf6cfd7232");
 assert.equal(report.status,"APPLIED_ON_WORK_BRANCH_WITH_EXPLICIT_HOLDS");
 assert.equal(report.worldRatingsModified,false);assert.equal(report.hallOfFameModified,false);
 const audit=n=>read(tierV3Dir+"premierleague-"+n+".json");
 const rows=[...audit("2005-2008-checkpoint").seasons[s].decisions,...audit(s+"-defensive-checkpoint").decisions,...audit(s+"-attacking-checkpoint").decisions];
 const decisions=new Map(rows.map(x=>[x.id,x]));
 assert.equal(rows.length,decisions.size);assert.equal(decisions.size,d.players.length);
 for(const suffix of ["hold-reconciliation","prior-season-reconciliation","targeted-reconciliation"]){
  for(const x of audit("2005-2008-"+suffix).decisions.filter(x=>x.season===s)){
   assert.equal(decisions.get(x.id)?.status,"HOLD");decisions.set(x.id,x);
  }
 }
 const expected=Object.fromEntries(Object.entries(m.players).map(([id,row])=>{
  const x=decisions.get(id);assert(x&&x.reason,id);assert.deepEqual([x.position,x.oldTier,x.oldRank],row,id+" original decision");
  if(x.status==="HOLD"){assert.equal(x.newTier,null);return [id,[...row]];}
  assert.equal(x.status,"PROVISIONAL_DECISION");assert(tiers.includes(x.newTier));assert.equal(x.newMajor,x.newTier[0]);return [id,[row[0],x.newTier,row[2]]];
 }));
 for(const pos of new Set(Object.values(expected).map(x=>x[0]))){
  Object.entries(expected).filter(([,x])=>x[0]===pos).sort(([,a],[,b])=>tiers.indexOf(a[1])-tiers.indexOf(b[1])||a[2]-b[2]).forEach(([,x],i)=>{x[2]=i+1;});
 }
 // A follow-up overlay is independently checked against the immutable v3 result.
 const followup=tierV3Dir+"premierleague-2005-2008-holds-applied.json";
 if(existsSync(followup)){
  const f=read(followup),e=read(tierV3Dir+"premierleague-2005-2008-holds-fresh-research-20261213.json");
  assert.equal(f.status,"APPLIED_ON_WORK_BRANCH");assert.equal(e.status,"EDITORIAL_DECISIONS_COMPLETE_NOT_APPLIED");
  const seasonEvidence=e.rows.filter(x=>x.season===s),priorHolds=new Set(a.holds.map(x=>x.id));
  assert.equal(seasonEvidence.length,priorHolds.size);assert.equal(new Set(seasonEvidence.map(x=>x.id)).size,priorHolds.size);
  const next=structuredClone(expected);
  for(const x of seasonEvidence){assert(priorHolds.has(x.id)&&x.status==="EDITORIAL_DECISION"&&x.rationale&&x.externalSources.length&&tiers.includes(x.recommendedTier),x.id);assert.deepEqual([x.position,x.oldTier,x.oldRank],expected[x.id]);next[x.id][1]=x.recommendedTier;}
  for(const pos of new Set(Object.values(next).map(x=>x[0]))){Object.entries(next).filter(([,x])=>x[0]===pos).sort(([,a],[,b])=>tiers.indexOf(a[1])-tiers.indexOf(b[1])||a[2]-b[2]).forEach(([,x],i)=>{x[2]=i+1;});}
  assert.deepEqual(Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]])),next);
  const entry=f.seasons[s],changed=d.players.filter(p=>p.tier!==expected[p.id][1]||p.rank!==expected[p.id][2]);
  assert.equal(entry.reviewed,seasonEvidence.length);assert.equal(entry.changes.length,changed.length);assert.equal(new Set(entry.changes.map(x=>x.id)).size,changed.length);
  for(const p of changed){const x=entry.changes.find(x=>x.id===p.id);assert(x);assert.deepEqual([x.oldTier,x.oldRank,x.tier,x.rank],[expected[p.id][1],expected[p.id][2],p.tier,p.rank]);}
  // Check the original v3 application against its own reconstructed state, not the new overlay.
  d={...d,players:d.players.map(p=>({...p,tier:expected[p.id][1],rank:expected[p.id][2]}))};
 }
 assert.deepEqual(Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]])),expected);
 const changes=d.players.filter(p=>p.tier!==m.players[p.id][1]||p.rank!==m.players[p.id][2]);
 assert.equal(a.changes.length,changes.length);
 assert.equal(new Set(a.changes.map(x=>x.id)).size,changes.length);
 for(const p of changes){
  const x=a.changes.find(x=>x.id===p.id);assert(x);
  assert.deepEqual([x.position,x.oldTier,x.oldRank,x.tier,x.rank],[p.position,m.players[p.id][1],m.players[p.id][2],p.tier,p.rank]);
 }
 const holds=[...decisions.values()].filter(x=>x.status==="HOLD");
 assert.deepEqual(a.holds.map(x=>x.id).sort(),holds.map(x=>x.id).sort());
 assert.equal(a.counts.held,holds.length);assert.equal(a.counts.decided,d.players.length-holds.length);
 assert.equal(a.counts.tierChanges,changes.filter(p=>p.tier!==m.players[p.id][1]).length);
 assert.equal(a.counts.rankChanges,changes.filter(p=>p.rank!==m.players[p.id][2]).length);
 const top=t=>tiers.slice(0,4).includes(t);
 assert.equal(a.counts.topBefore,Object.values(m.players).filter(x=>top(x[1])).length);
 assert.equal(a.counts.topAfter,d.players.filter(p=>top(p.tier)).length);
 const delta=d.players.filter(p=>top(m.players[p.id][1])!==top(p.tier));
 const logged=report.worldEligibilityChanges.filter(x=>x.season===s);
 assert.equal(logged.length,delta.length);assert.equal(new Set(logged.map(x=>x.id)).size,delta.length);
 for(const p of delta){const x=logged.find(x=>x.id===p.id);assert(x);assert.deepEqual([x.oldTier,x.tier,x.qualified,x.status],[m.players[p.id][1],p.tier,top(p.tier),"pending_separate_world_review"]);}
 return m.players;
}
export function verifyFinalSource(s){
 const eid="premierleague-"+s,m=read("audit/evaluation-verified-source/"+eid+".json"),d=read("data/"+eid+".json");
 assert.equal(m.schema,"football-archive-final-source-verification-v1");
 assert.equal(m.season,s);assert.equal(m.sourceBlobSha,d.meta.independentFinalEvaluation.sourceBlobSha);
 const raw=readFileSync(m.sourceAudit);assert.equal(createHash("sha256").update(raw).digest("hex"),m.auditSha256);
 assert(raw.toString().startsWith("STATUS: COMPLETE"));
 assert.deepEqual(d.standings,m.standings);assert.deepEqual(d.qualifiers,m.qualifiers);
 assert.equal(d.meta.candidateCount,Object.keys(m.players).length);assert.equal(d.players.length,Object.keys(m.players).length);
 assert.equal(new Set(d.players.map(p=>p.id)).size,d.players.length);
 if(s==='2004-05'&&existsSync('audit/competition-tier-v3/premierleague-2004-05-checkpoint.json')){
 const cp=read('audit/competition-tier-v3/premierleague-2004-05-checkpoint.json');
 const rows=new Map(cp.rows.map(x=>[x.id,x]));assert.equal(rows.size,d.players.length);
 for(const p of d.players){const x=rows.get(p.id);assert(x&&x.reason,p.id);
 assert.deepEqual([x.position,x.oldTier,x.oldRank],m.players[p.id],p.id+' pinned historical decision');
 assert.deepEqual([p.position,p.tier,p.rank],[x.position,x.newTier,x.proposedRank],p.id+' audited v3 decision');}
 }else if(hasPL2011V3(s))verifyPL2011V3(s,m,d);else if(hasPL2014V3(s))verifyPL2014V3(s,m,d);else if(hasPL2017V3(s))verifyPL2017V3(s,m,d);else if(hasPL2023V3(s))verifyPL2023V3(s,m,d);else if(hasTierV3(s))verifiedTierV3(s,m,d);else if(hasPL2008V3(s))verifyPL2008V3(s,m,d);else if(hasPL2020V3(s))verifyPL2020V3(s,m,d);else assert.deepEqual(Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]])),m.players);
 const qualified=new Set(d.qualifiers.map(x=>x.club));
 for(const p of d.players){
  assert(qualified.has(p.club));assert(p.nameOriginal&&p.nameKo&&p.sources?.length,p.id+" identity/evidence");assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born),p.id);
  assert.deepEqual(Object.fromEntries(fields.map(k=>[k,p[k]??null])),m.oldFacts[p.id]??m.newFacts[p.id],p.id+" factual fields");
  for(const k of ["leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes"])if(p[k]!=null)assert(Number.isInteger(p[k])&&p[k]>=0,p.id+" "+k);
  if(p.leagueStarts!=null&&p.leagueAppearances!=null)assert(p.leagueStarts<=p.leagueAppearances,p.id);
  if(p.starts!=null&&p.leagueStarts!=null)assert.equal(p.starts,p.leagueStarts,p.id);
 }
 for(const c of qualified)assert(d.players.filter(p=>p.club===c).length<=22,c);
 for(const p of new Set(d.players.map(x=>x.position))){
  const a=d.players.filter(x=>x.position===p).sort((a,b)=>a.rank-b.rank);
  a.forEach((r,i)=>{assert.equal(r.rank,i+1);assert(tiers.includes(r.tier));if(i)assert(tiers.indexOf(a[i-1].tier)<=tiers.indexOf(r.tier));});
 }
 assert(m.removed.every(id=>!d.players.some(p=>p.id===id)));
 assert(m.added.every(id=>d.players.some(p=>p.id===id)));
 assert.equal(d.meta.formation,m.formation);assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
 assert.deepEqual(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),m.xi);
 for(const x of d.bestXi){const p=d.players.find(p=>p.id===x.playerId);assert(p);assert.equal(x.actualPosition,p.position);if(s==="2014-15"&&x.playerId==="pl-2014-15-arsenal-15"){assert.equal(p.position,"LW");assert.equal(x.tacticalSlot,"RW");assert.equal(x.displayPosition,"RW");}else assert.equal(x.displayPosition,x.position);}
 const ed=read("data/manager-assessments.json").editions[eid],md=read("data/managers/"+eid+".json");
 // Preserve the pinned historical manifest; apply the explicitly approved 10-match eligibility supplement (#377).
 const supplements={
  "2007-08":["m-club-1da07c9719411df2","tottenham","C-",10,false],
  "2021-22":["m-club-e5f8eaf9613cb28c","tottenham","C+",7,false],
 };
 const supplement=supplements[s];
 const managerExpected=m.managers.map(r=>[...r]);
 if(supplement){
  const [id,team,,rank]=supplement;
  assert(!managerExpected.some(r=>r[0]===id&&r[1]===team));
  assert(rank>=1&&rank<=managerExpected.length+1);
  for(const row of managerExpected)if(row[3]>=rank)row[3]++;
  managerExpected.splice(rank-1,0,supplement);
  const matches=md.matches.filter(m=>[m.home,m.away].some(t=>t.team===team&&t.managers.includes(id)));
  assert.equal(matches.length,10);
 }
 assert.deepEqual(ed.rankings.map(r=>[r.id,r.team,r.tier,r.rank,r.bestManager]),managerExpected);assert.deepEqual(md.evaluations,ed.rankings);
 assert.equal(ed.rankings.filter(r=>r.bestManager).length,1);assert(ed.rankings[0].bestManager);assert.deepEqual(ed.seasonWeights,[100,0,0]);
 // World source qualification remains the historical snapshot until its separate review.
 const sourceRows=hasTierV3(s)?d.players.map(p=>({...p,tier:m.players[p.id][1],rank:m.players[p.id][2]})):d.players;
 const w=read("data/world-index.json"),top=sourceRows.filter(p=>tiers.slice(0,4).includes(p.tier)),sync=w.meta.pendingCompetitionCandidateSync[eid];
 assert.equal(sync.eligibleSourcePlayers,top.length);
 const linked=[...sync.linked,...sync.pending];assert.equal(linked.length,top.length);assert.equal(new Set(linked.map(x=>x.sourceId)).size,top.length);
 for(const p of top){const x=linked.find(x=>x.sourceId===p.id);assert(x);assert.deepEqual([x.position,x.competitionTier,x.competitionRank,x.club,x.qualified],[p.position,p.tier,p.rank,p.club,true]);}
 const elig=w.seasons[s].sourceEligibilityByCompetition?.premierleague;
 if(elig){assert.equal(elig.candidateCount,top.length);assert.equal(elig.candidates.length,top.length);for(const p of top){const x=elig.candidates.find(x=>x.sourceId===p.id);assert(x);assert.deepEqual([x.position,x.tier,x.rank,x.clubId,x.qualified],[p.position,p.tier,p.rank,p.club,true]);}}
 console.log("PASS exact pinned PL final source "+s+" / "+d.players.length+" players");
}
if(process.argv[1]?.endsWith("verify-final-pl-source.mjs")&&process.argv[2])verifyFinalSource(process.argv[2]);
