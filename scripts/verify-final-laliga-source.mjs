import {readHistoricalWorld} from "./world-history-snapshot.mjs";
import {hasLaLiga0508V3,verifyLaLiga0508V3} from "./laliga-2005-2008-tier-v3.mjs";
import {hasLaLiga1720V3,verifyLaLiga1720V3} from "./laliga-2017-2020-tier-v3.mjs";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {hasLaLiga2326V3,verifyLaLiga2326V3} from "./laliga-2023-2026-tier-v3.mjs";
import {hasLaLiga2023V3,verifyLaLiga2023V3} from "./laliga-2020-2023-tier-v3.mjs";
import {hasLaLiga1114V3,verifyLaLiga1114V3,verifyApprovedLaLigaManagerReceipt} from "./laliga-2011-2014-tier-v3.mjs";
import {hasLaLiga0811V3,verifyLaLiga0811V3} from "./laliga-2008-2011-tier-v3.mjs";
import {hasLaLiga1417V3,verifyLaLiga1417V3} from "./laliga-2014-2017-tier-v3.mjs";
import {hasLaLiga9902V3,verifyLaLiga9902V3} from "./laliga-1999-2002-tier-v3.mjs";
import {hasLaLiga0205V3,verifyLaLiga0205V3} from "./laliga-2002-2005-tier-v3.mjs";
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const fields=["club","born","nameOriginal","nameKo","role","leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes"];
export const hasFinalSource=s=>existsSync("audit/evaluation-verified-source/laliga-"+s+".json");
export function verifyFinalSource(s){
 const eid="laliga-"+s,m=read("audit/evaluation-verified-source/"+eid+".json"),d=read("data/"+eid+".json");
 assert.equal(m.schema,"football-archive-final-source-verification-v1");
 assert.equal(m.season,s);assert.equal(m.sourceBlobSha,d.meta.independentFinalEvaluation.sourceBlobSha);
 const raw=readFileSync(m.sourceAudit);assert.equal(createHash("sha256").update(raw).digest("hex"),m.auditSha256);
 assert(raw.toString().startsWith("STATUS: COMPLETE"));
 assert.deepEqual(d.standings,m.standings);assert.deepEqual(d.qualifiers,m.qualifiers);
 if("leagueTopClassCount" in d.meta)assert.equal(d.meta.leagueTopClassCount,d.players.filter(p=>tiers.slice(0,4).includes(p.tier)).length);
 if("worldClassCount" in d.meta)assert.equal(d.meta.worldClassCount,d.players.filter(p=>tiers.slice(0,2).includes(p.tier)).length);
 if("birthdatesPopulatedCount" in d.meta)assert.equal(d.meta.birthdatesPopulatedCount,d.players.filter(p=>p.born).length);
 assert.equal(d.meta.candidateCount,Object.keys(m.players).length);assert.equal(d.players.length,Object.keys(m.players).length);
 assert.equal(new Set(d.players.map(p=>p.id)).size,d.players.length);
 if(hasLaLiga2023V3(s))verifyLaLiga2023V3(s,m,d);else if(hasLaLiga1114V3(s))verifyLaLiga1114V3(s,m,d);else if(hasLaLiga0811V3(s))verifyLaLiga0811V3(s,m,d);else if(hasLaLiga0205V3(s))verifyLaLiga0205V3(s,m,d);else if(hasLaLiga9902V3(s))verifyLaLiga9902V3(s,m,d);else if(hasLaLiga1417V3(s))verifyLaLiga1417V3(s,m,d);else if(hasLaLiga2326V3(s))verifyLaLiga2326V3(s,m,d);else if(hasLaLiga1720V3(s))verifyLaLiga1720V3(s,m,d);else if(hasLaLiga0508V3(s))verifyLaLiga0508V3(s,m,d);else assert.deepEqual(Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]])),m.players);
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
 for(const x of d.bestXi){const p=d.players.find(p=>p.id===x.playerId);assert(p);assert.equal(x.actualPosition,p.position);assert.equal(x.displayPosition,m.xiDisplay?.[x.playerId]??x.position);assert.equal(x.displayPosition,x.position);}
 const ed=read("data/manager-assessments.json").editions[eid],md=read("data/managers/"+eid+".json");
 // PR #377, merged d31988d570c9b4f0ed74f65df891cbebc2e38e11: the approved 10-match manager rule added Antonio Alvarez at rank 6 in 2009-10 only. Preserve the earlier receipt and apply the exact approved delta.
 const expectedManagers=s==="2009-10"?(()=>{const original=m.managers;assert.equal(original.length,8);assert.deepEqual(original.slice(5).map(r=>[r[0],r[3]]),[["m-laliga-manuel-jimenez",6],["m-bdfutbol-692",7],["m-club-5df32d8787b852d4",8]]);assert(!original.some(r=>r[0]==="m-laliga-antonio-alvarez"));return [...original.slice(0,5),["m-laliga-antonio-alvarez","sevilla","B+",6,false],...original.slice(5).map(([id,team,tier,rank,best])=>[id,team,tier,rank+1,best])];})():m.managers;
 verifyApprovedLaLigaManagerReceipt(s,m,ed,md);assert.deepEqual(md.evaluations,ed.rankings);
 assert.equal(ed.rankings.filter(r=>r.bestManager).length,1);assert(ed.rankings[0].bestManager);assert.deepEqual(ed.seasonWeights,[100,0,0]);
 const w=readHistoricalWorld(),top=d.players.filter(p=>tiers.slice(0,4).includes(p.tier)),sync=w.meta.pendingCompetitionCandidateSync[eid];
 assert.equal(sync.eligibleSourcePlayers,top.length);
 const linked=[...sync.linked,...sync.pending];assert.equal(linked.length,top.length);assert.equal(new Set(linked.map(x=>x.sourceId)).size,top.length);
 for(const p of top){const x=linked.find(x=>x.sourceId===p.id);assert(x);assert.deepEqual([x.position,x.competitionTier,x.competitionRank,x.club,x.qualified],[p.position,p.tier,p.rank,p.club,true]);}
 const elig=w.seasons[s].sourceEligibilityByCompetition?.laliga;
 if(elig){assert.equal(elig.candidateCount,top.length);assert.equal(elig.candidates.length,top.length);for(const p of top){const x=elig.candidates.find(x=>x.sourceId===p.id);assert(x);assert.deepEqual([x.position,x.tier,x.rank,x.clubId,x.qualified],[p.position,p.tier,p.rank,p.club,true]);}}
 console.log("PASS exact pinned La Liga final source "+s+" / "+d.players.length+" players");
}
if(process.argv[1]?.endsWith("verify-final-laliga-source.mjs")&&process.argv[2])verifyFinalSource(process.argv[2]);
