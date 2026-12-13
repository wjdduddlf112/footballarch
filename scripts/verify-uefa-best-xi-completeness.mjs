import {preV3} from "./ucl-tier-v3.mjs";
// Guardrail: no UEFA season with a nominated player pool can silently ship an empty Best XI.
// 1999-00 through 2004-05 have strict position/formation checks after 2026-11-14 repair.
import fs from "node:fs";
import path from "node:path";
import {evaluationPaths} from "./evaluation-version.mjs";
import {verifyUclV2} from "./verify-ucl-2001-02-v2-status.mjs";
import {expected as auditedSeasons,validateUclAudit} from "./verify-ucl-2008-09-2016-17-audit.mjs";
const dir="data",files=fs.readdirSync(dir).filter(f=>/^(ucl|uel|uecl)-\d{4}-\d{2}\.json$/.test(f)).sort();
const exactYears=new Set(["1999-00","2000-01","2001-02","2002-03","2003-04","2004-05"]);
const expectedFormations={"4-4-2":{GK:1,RB:1,CB:2,LB:1,DM:1,CM:1,LW:1,RW:1,ST:2},"4-3-3":{GK:1,RB:1,CB:2,LB:1,DM:1,CM:2,LW:1,RW:1,ST:1},"4-3-1-2":{GK:1,RB:1,CB:2,LB:1,DM:1,CM:2,CAM:1,ST:2},"4-2-3-1":{GK:1,RB:1,CB:2,LB:1,DM:1,CM:1,CAM:1,LW:1,RW:1,ST:1}};
const conflicts=JSON.parse(fs.readFileSync("audit/uefa-xi-selection-discrepancies-2-0-2.json","utf8"));
const errors=[],results=[],heldComparisons=[]; const approvedUclSeasons=new Set();
const sameIds=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
function chk(value,label){if(!value)errors.push(label)}
for(const file of files){
 const d=JSON.parse(fs.readFileSync(path.join(dir,file),"utf8")), season=d.meta?.season, competition=d.meta?.competitionId;
 if(!d.players?.length){results.push({file,players:0,xi:d.bestXi?.length||0,skipped:true});continue;}
 if(competition==="ucl"&&Number(season.slice(0,4))>=1999&&Number(season.slice(0,4))<=2025)Object.assign(d,preV3(d));
 const xi=d.bestXi||[];const idSet=new Set((d.players||[]).map(p=>p.id));
 chk(xi.length===11,file+": Best XI must have 11; actual "+xi.length);
 chk(new Set(xi.map(p=>p.playerId)).size===xi.length,file+": duplicate best XI player IDs");
 for(const pick of xi)chk(idSet.has(pick.playerId),file+": unknown XI player ID "+pick.playerId);
 if(competition==="ucl"&&d.meta?.status==="approved"&&d.meta?.independentFinalEvaluation?.sourceBlobSha){
  const f=JSON.parse(fs.readFileSync(evaluationPaths("ucl-"+season,d).verified,"utf8"));
  if(season==="2001-02"&&d.meta.independentFinalEvaluation.version===2)verifyUclV2();
  approvedUclSeasons.add(season);
  chk(d.meta.formation===f.formation,file+": final formation");
  chk(JSON.stringify(xi.map(x=>[x.tacticalSlot,x.playerId]))===JSON.stringify(f.xi),file+": exact final XI");
  chk(xi.every(x=>x.status==="approved"&&x.sources?.length&&x.position===f.xiDisplay[x.playerId]&&x.seasonPrimaryPosition===d.players.find(p=>p.id===x.playerId)?.position),file+": final slot integrity");
  chk(d.players.length===Object.keys(f.players).length&&d.players.every(p=>JSON.stringify([p.position,p.tier,p.rank])===JSON.stringify(f.players[p.id])&&p.review==="approved"),file+": exact final candidates");
  const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
  for(const pos of new Set(d.players.map(p=>p.position))){const rows=d.players.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);chk(rows.every((p,i)=>p.rank===i+1&&tiers.includes(p.tier)&&(!i||tiers.indexOf(rows[i-1].tier)<=tiers.indexOf(p.tier))),file+": final rank and tier order "+pos);}
  const names=new Map();for(const p of d.players){if(!p.nameKo||!p.nameOriginal)continue;if(!names.has(p.nameKo))names.set(p.nameKo,new Set());names.get(p.nameKo).add(p.nameOriginal);}for(const [name,ids] of names)chk(ids.size<4,file+": possible copied Korean name "+name);
  chk(d.players.every(p=>d.evaluatedClubs.includes(p.club)),file+": eligible club scope");
  for(const [k,v] of Object.entries(f.fixtures))chk(JSON.stringify(d[k])===JSON.stringify(v),file+": preserved historical "+k);
  results.push({file,players:d.players.length,xi:xi.length,formation:d.meta.formation,approved:true});continue;
 }
 if(competition==="ucl"&&auditedSeasons[season]&&d.audit?.uclHistoricalPatch){
  const r=validateUclAudit(d,auditedSeasons);
  errors.push(...r.errors.map(e=>file+": "+e));
  results.push({file,players:d.players.length,xi:xi.length,formation:d.meta?.formation,audit:r});
  continue;
 }

 // UCL-wide checks: every XI player's field slot must match their registered
 // primary season role. Also catch the 2005-07 goalkeeper-name propagation bug.
 if(competition==="ucl"){
  for(const pick of xi){
   const player=d.players.find(p=>p.id===pick.playerId);
   if(player)chk(pick.position===player.position,file+": XI/primary role mismatch: "+player.nameOriginal+" XI="+pick.position+" roster="+player.position);
  }
  // Prevent a positional rank leader from being silently excluded from the XI.
  // For multiple CB/CM/ST places, the chosen set must match the top N rated
  // candidates, rather than merely containing position rank #1.
  for(const pos of [...new Set(xi.map(x=>x.position))]){
   const picks=xi.filter(x=>x.position===pos);
   const ranked=d.players.filter(p=>p.position===pos&&p.tier!=null&&Number.isInteger(p.rank)&&p.rank>0).sort((a,b)=>a.rank-b.rank);
   if(ranked.length<picks.length)continue; // explicitly ungraded early-era pools stay under review
   const chosen=new Set(picks.map(x=>x.playerId));
   const expected=ranked.slice(0,picks.length);
   const comparison=conflicts.find(row=>row.season===season&&row.position===pos);
   if (comparison) {
    const applies=d.meta?.formation===comparison.formation && comparison.reason && comparison.sources.every(s=>s.startsWith("https://")) &&
     sameIds(expected.map(p=>p.id),comparison.expected) && sameIds(chosen,comparison.selected) &&
     picks.every(p=>p.reason?.length>=30 && p.status==="proposed_unapproved");
    chk(applies,file+": documented draft comparison changed "+pos);
    if (applies) heldComparisons.push(comparison);
   } else {
    chk(expected.every(p=>chosen.has(p.id)),file+": undocumented Best XI/rank divergence "+pos);
   }
  }
  const koToOriginals=new Map();
  for(const player of d.players){
   if(!player.nameKo||!player.nameOriginal)continue;
   if(!koToOriginals.has(player.nameKo))koToOriginals.set(player.nameKo,new Set());
   koToOriginals.get(player.nameKo).add(player.nameOriginal);
  }
  for(const [ko,originalNames] of koToOriginals)
   chk(originalNames.size<4,file+": possible copied Korean name "+ko+" assigned to "+originalNames.size+" different original names");
 }

 // 2012-13 through 2018-19: provisional source-linked tier previews are NOT
 // equivalent to independently verified Champions League personal ratings.
 if(competition==="ucl"&&/^201[2-8]-/.test(season)){
  const a=d.audit?.tierImport;
  chk(Boolean(a),file+": missing tier recovery provenance audit");
  const graded=d.players.filter(p=>p.tier!=null);
  const unresolved=d.players.filter(p=>p.tier==null);
  const imported=d.players.filter(p=>p.tierEvidenceStatus==="current_domestic_archival_draft_only"||p.tierEvidenceStatus==="same_season_domestic_archive_draft_only");
  const levels=["S","A+","A","A-","B+","B","B-","C+","C","C-"];
  chk(graded.length===d.meta?.verification?.provisionalTiers,file+": tier count verification");
  chk(graded.length===d.meta?.verification?.provisionalRanks,file+": rank count verification");
  const reviewed17=d.audit?.UEFA2017_18Research;
  const reviewed18=d.audit?.independentUCL2018_19Review;
  const review=reviewed17 || reviewed18;
  if(review){
   const gradedBefore=reviewed17?.existingTieredBefore ?? reviewed18.priorTiered;
   const pendingBefore=reviewed17?.originalUngraded ?? reviewed18.previouslyUntiered;
   const gradedNow=reviewed17?.provisionalNow ?? reviewed18.nowTiered;
   const pendingNow=reviewed17?.stillPending ?? reviewed18.existingCandidates-reviewed18.nowTiered;
   const providerCount=Object.values(a?.sourceDistribution || {}).reduce((sum,n)=>sum+n,0);
   chk(a?.provisionalRated===gradedBefore&&a?.stillPending===pendingBefore,file+": tier import snapshot totals");
   chk(a?.added===a?.originalImportedAtRecovery&&a?.added===providerCount,file+": tier import snapshot provenance count");
   chk(graded.length===gradedNow&&unresolved.length===pendingNow,file+": current independent season review totals");
   chk(imported.length===0&&typeof (review.sourceReport || review.source)==="string",file+": current season review provenance");
  }else{
   chk(a?.provisionalRated===graded.length,file+": tier audit graded count");
   chk(a?.stillPending===unresolved.length,file+": tier audit pending count");
   chk(a?.added===imported.length,file+": tier import count");
  }
  chk(d.meta?.verification?.independentThreeSeasonPlayerAuditComplete===false,file+": false UCL 3-year audit completion");
  chk(d.meta?.bestXiReview?.status==="proposed_unapproved",file+": Best XI falsely approved");
  for(const p of graded){
   chk(levels.includes(p.tier),file+": invalid tier "+p.id);
   chk(p.review==="draft_unapproved",file+": graded player review status "+p.id);
   chk(Number.isInteger(p.rank)&&p.rank>0,file+": graded player missing rank "+p.id);
   chk((p.tierRationale||"").length>=60,file+": missing individual tier source narrative "+p.id);
  }
  for(const p of unresolved){chk(p.rank==null&&p.review==="evidence_pending",file+": unrated player must remain pending "+p.id);}
  for(const pos of ["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"]){
   const ranked=graded.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);
   for(let i=0;i<ranked.length;i++){
    chk(ranked[i].rank===i+1,file+": non-contiguous draft position rank "+pos+" "+ranked[i].id);
    if(i)chk(levels.indexOf(ranked[i-1].tier)<=levels.indexOf(ranked[i].tier),file+": tier/rank order contradiction "+pos);
   }
  }
 }
 if(competition==="ucl"&&exactYears.has(season)){
  chk(d.meta?.bestXiReview?.status==="proposed_unapproved",file+": must be DRAFT, not approved");
  chk(xi.every(p=>p.status==="proposed_unapproved"&&p.reason?.length>30),file+": missing rationale/DRAFT status");
  chk(xi.every(p=>p.sources?.length>0),file+": XI source URLs missing");
  chk(d.evaluatedClubs?.length===16,file+": wrong assessed club count");
  const posCounts=Object.fromEntries(xi.map(s=>s.position).filter((x,i,a)=>a.indexOf(x)===i).map(x=>[x,xi.filter(s=>s.position===x).length]));
  const target=expectedFormations[d.meta?.formation];
  chk(Boolean(target),file+": invalid formation "+d.meta?.formation);
  if(target)for(const pos of new Set([...Object.keys(posCounts),...Object.keys(target)]))chk((posCounts[pos]||0)===(target[pos]||0),file+": formation mismatch "+pos);
  for(const selected of xi){const p=d.players.find(p=>p.id===selected.playerId);if(p){chk(selected.position===p.position,file+": primary position conflict "+p.id);chk(d.evaluatedClubs.includes(p.club),file+": chosen non-qualifying club "+p.id);chk(!/registration_only/.test(p.role||""),file+": registration only "+p.id);}}
 }
 results.push({file,players:d.players.length,xi:xi.length,formation:d.meta?.formation,draft:d.meta?.bestXiReview?.status||null});
}
chk(heldComparisons.length===conflicts.filter(c=>!approvedUclSeasons.has(c.season)).length,"Stale or unused documented draft comparisons");
if(errors.length){console.error(JSON.stringify({passed:false,totalFiles:files.length,errors,results},null,2));process.exit(1)}
console.log(JSON.stringify({passed:true,heldComparisons,totalFiles:files.length,withPlayerPool:results.filter(x=>x.players>0).length,restoredSix:results.filter(x=>x.file.startsWith("ucl-")&&exactYears.has(x.file.slice(4,11))),results},null,2));
