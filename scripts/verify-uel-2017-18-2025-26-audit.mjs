import {preUelV3} from "./uel-all-27-tier-v3.mjs";
import {preV3} from "./ucl-tier-v3.mjs";
// Modern Europa League factual audit; no provisional player ratings are promoted.
import fs from "node:fs";
import path from "node:path";
import {readPlayerStatisticsDelta, withPlayerStatisticsDelta} from "./check-season-player-statistics-delta.mjs";
import {checkSeasonDobDelta} from "./check-season-dob-delta.mjs";
import {checkUefaDisplay, checkMissingStats} from "./check-uefa-display.mjs";
import {matchNotes} from "../assets/tournament.mjs";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
const seasons=["2017-18","2018-19","2019-20","2020-21","2021-22","2022-23","2023-24","2024-25","2025-26"];
const matchCounts=[205,205,197,205,139,141,141,189,189],playerCounts=[139,141,145,144,130,137,140,150,142],ready=[474,513,263,465,484,318,483,966,779],held=[55,53,27,1,22,1,21,3,3];
const read=(cwd,file)=>JSON.parse(fs.readFileSync(path.join(cwd,"data",file),"utf8"));
const norm=r=>({quarter_finals:"quarter_final",semi_finals:"semi_final",knockout_play_off:"knockout_playoffs"}[r]??r);
const key=m=>m.id??[m.round,m.date,m.home,m.away].join("|");
const pk=x=>Array.isArray(x)?x:[x.home,x.away];
const cwd=process.cwd(),summary=[];let finalPlayerDelta=0;
function table(rows,ms,size){
 assert.equal(rows.length,size);assert.equal(new Set(rows.map(x=>x.club)).size,size);
 assert.deepEqual(rows.map(x=>x.rank),Array.from({length:size},(_,i)=>i+1));
 for(const row of rows){let w=0,dr=0,l=0,gf=0,ga=0,ag=0,aw=0;
  const mm=ms.filter(x=>x.home===row.club||x.away===row.club);
  for(const m of mm){const h=m.home===row.club,a=h?m.homeGoals:m.awayGoals,b=h?m.awayGoals:m.homeGoals;gf+=a;ga+=b;if(a>b){w++;if(!h)aw++}else if(a===b)dr++;else l++;if(!h)ag+=a;}
  assert.deepEqual([mm.length,w,dr,l,gf,ga,gf-ga,w*3+dr],[row.played,row.wins,row.draws,row.losses,row.goalsFor,row.goalsAgainst,row.gd??row.goalDifference,row.points],row.club);
  if(row.awayGoals!=null)assert.equal(row.awayGoals,ag,row.club);
  if(row.awayWins!=null)assert.equal(row.awayWins,aw,row.club);
 }
}
for(const [i,s] of seasons.entries()){
 const d=preUelV3(read(cwd,"uel-"+s+".json")),a=d.audit.uelHistoricalPatch,y=+s.slice(0,4),ms=d.matches,ps=d.players,xi=d.bestXi;
 assert.equal(d.meta.season,s);
 if(d.meta.status==="approved"){
  const f=JSON.parse(fs.readFileSync(path.join(cwd,"audit/evaluation-verified-source","uel-"+s+".json"),"utf8"));
  assert.equal(f.schema,"football-archive-verified-source-v1");assert.equal(d.meta.independentFinalEvaluation.sourceBlobSha,f.sourceBlobSha);
  assert.equal(f.historicalPlayerCount,playerCounts[i]);assert.equal(ps.length,playerCounts[i]+f.added.length);
  const active=ps.filter(p=>!/^(not_eligible|ineligible)/.test(p.eligibilityStatus||""));
  assert.deepEqual(active.map(p=>p.id).sort(),Object.keys(f.players).sort());
  assert.deepEqual(ps.filter(p=>!active.includes(p)).map(p=>p.id).sort(),[...f.excluded].sort());
  for(const p of active){assert.deepEqual([p.position,p.tier,p.rank],f.players[p.id]);assert.equal(p.displayTier,p.tier);assert.equal(p.review,"approved");}
  assert.equal(d.meta.formation,f.formation);assert.deepEqual(xi.map(x=>[x.tacticalSlot,x.playerId]),f.xi);
  assert.deepEqual([...d.competitionTopClass].sort(),active.filter(p=>["S","A+","A","A-"].includes(p.tier)).map(p=>p.id).sort());
  finalPlayerDelta+=f.added.length;
 }else {assert.equal(d.meta.status,"draft_unapproved");assert.equal(ps.length,playerCounts[i]);}
 assert.equal(ms.length,matchCounts[i]);assert.equal(new Set(ms.map(key)).size,ms.length);
 assert(ms.every(m=>Number.isInteger(m.homeGoals)&&m.homeGoals>=0&&Number.isInteger(m.awayGoals)&&m.awayGoals>=0));
 assert.equal(new Set(ps.map(p=>p.id)).size,ps.length);assert(ps.every(p=>p.starts==null||p.appearances==null||p.starts<=p.appearances));
 assert(ps.every(p=>["goals","goalsConceded","assists","minutes","starts","appearances"].every(k=>p[k]==null||typeof p[k]==="number"&&p[k]>=0)));
 const pool=r=>new Set(ms.filter(m=>norm(m.round)===r).flatMap(m=>[m.home,m.away]));
 assert.equal(d.evaluatedClubs.length,8);assert.equal(new Set(d.evaluatedClubs).size,8);assert.equal(pool("quarter_final").size,8);assert(d.evaluatedClubs.every(c=>pool("quarter_final").has(c)));
 assert.equal(xi.length,11);assert.equal(new Set(xi.map(x=>x.playerId)).size,11);assert(xi.every(x=>ps.some(p=>p.id===x.playerId)));
 const ties=d.knockout.flatMap(k=>(k.ties??[k]).map(t=>({r:norm(k.stage),t})));
 if(y<2024){
  assert.equal(d.groups.length,y<=2020?12:8);const seen=new Set();
  for(const g of d.groups){const gm=ms.filter(m=>m.round==="group_stage"&&m.group===(g.code??g.id)),rows=g.table??g.standings;assert.equal(gm.length,12);table(rows,gm,4);
   for(const m of gm){assert(!seen.has(key(m)));seen.add(key(m))}
   for(const row of rows){const exp=y<=2020?(row.rank<=2?"round_of_32":"eliminated"):(row.rank===1?"round_of_16":row.rank===2?"knockout_playoffs":row.rank===3?"conference_league_transfer":"eliminated");assert.equal(norm(row.status),exp,row.club);
    if(exp==="round_of_32"||exp==="knockout_playoffs")assert(pool(exp).has(row.club),row.club);
    if(y>=2021&&row.rank===1)assert(pool(exp).has(row.club)||ties.some(x=>x.r===exp&&[x.t.home,x.t.away].includes(row.club)),row.club);
   }
  }
  assert.equal(seen.size,ms.filter(m=>m.round==="group_stage").length);
 }else{
  const lm=ms.filter(m=>m.round==="league_phase");assert.equal(lm.length,144);table(d.leaguePhase.table,lm,36);
  for(let md=1;md<=8;md++)assert.equal(lm.filter(m=>m.matchday===md).length,18);
  for(const row of d.leaguePhase.table){if(row.rank<=8){assert.equal(row.status,"round_of_16");assert(pool("round_of_16").has(row.club));}else if(row.rank<=24){assert.equal(norm(row.status),"knockout_playoffs");assert(pool("knockout_playoffs").has(row.club));}else assert.equal(row.status,"eliminated");}
 }
 let penalties=0;
 for(const m of ms.filter(x=>x.penaltyShootout)){
  const ts=ties.filter(({r,t})=>r===norm(m.round)&&[t.home,t.away].includes(m.home)&&[t.home,t.away].includes(m.away));assert.equal(ts.length,1,key(m));const t=ts[0].t,p=t.penalties??t.penaltyShootout;assert(p,key(m));
  const [h,a]=pk(m.penaltyShootout),[th,ta]=pk(p);assert.deepEqual([h,a],t.home===m.home?[th,ta]:[ta,th],key(m));assert.equal(t.winner,h>a?m.home:m.away);penalties++;
 }
 assert.equal(a.baselineCommit,"f8e339ce94330f38e6f245e90322fec68f06821a");assert.equal(a.recordsStatus,"verified_ready_fields");
 assert.equal(a.applied+a.already,ready[i]);assert.equal(a.readyChanges,ready[i]);assert.equal(a.held.length,held[i]);assert.equal(new Set(a.confirmedChangeIds).size,ready[i]);
 const sourceFields=Object.values(a.fieldSources).flatMap(x=>Object.values(x));assert.equal(sourceFields.length,ready[i]);assert(sourceFields.every(refs=>refs.length&&refs.every(id=>a.sources[id]?.url)));
 assert(a.held.every(x=>x.status==="held"&&x.reason&&(x.sources||[]).every(id=>a.sources[id]?.url)));
 const {model,players:active}=checkUefaDisplay(d);
 assert.equal(active.length,ps.filter(p=>!/^not_eligible|^ineligible/.test(p.eligibilityStatus||"")).length);
 checkMissingStats(d);
 if(y<=2020)assert(model.rounds.includes("round_of_32"));
 else if(y<2024)assert(model.rounds.includes("knockout_playoffs")&&!model.rounds.includes("round_of_32"));
 else assert.equal(new Set(model.matches.filter(m=>m.round==="league_phase").map(m=>m.matchday)).size,8);
 if(s==="2018-19")assert(model.matches.some(m=>matchNotes(m).includes("승부차기 4–3")));
 if(s==="2019-20"){assert.equal(model.ties.filter(t=>t.singleLeg).length,9);assert.equal(ms.filter(m=>m.neutral).length,9);}
 if(s==="2020-21"){const m=ms.find(m=>m.home==="villarreal"&&m.away==="qarabag");assert(m.forfeit&&!m.played&&m.homeGoals===3&&m.awayGoals===0);assert(matchNotes(m).includes("몰수"));}
 if(s==="2021-22"){assert.equal(model.ties.filter(t=>t.status?.startsWith("cancelled")).length,1);assert(!ms.some(m=>[m.home,m.away].includes("leipzig")&&[m.home,m.away].includes("spartak")));}
 if(s==="2024-25"){const p=ps.find(p=>p.id.includes("sonheungmin"));assert.deepEqual([p.appearances,p.starts,p.goals,p.minutes],[10,9,3,673]);}
 if(s==="2025-26"){assert.equal(model.matches.filter(m=>matchNotes(m).includes("연장")).length,5);assert(model.matches.some(m=>m.venue==="Beşiktaş Stadium, Istanbul"));const f=d.knockout.find(k=>k.stage==="final");assert(f.singleLeg&&f.neutral&&f.winner==="astonvilla");const p=ps.find(p=>p.id.includes("morgan-rogers"));assert.deepEqual([p.appearances,p.starts,p.goals,p.assists,p.minutes],[15,12,3,5,1088]);}
 summary.push({season:s,matches:ms.length,players:ps.length,ready:a.readyChanges,held:a.held.length,penalties});
}
const sum=k=>summary.reduce((n,x)=>n+x[k],0);
assert.deepEqual([sum("matches"),sum("players"),sum("ready"),sum("held")],[1611,1268+finalPlayerDelta,4745,186]);
console.log(JSON.stringify({passed:true,summary,matchRows:sum("matches"),players:sum("players"),ready:sum("ready"),held:sum("held"),penaltyShootouts:sum("penalties")},null,2));
if(process.argv[2]==="--baseline"){
 const base=path.resolve(process.argv[3]);
 const stats=readPlayerStatisticsDelta(base,cwd);
 const files=fs.readdirSync(path.join(cwd,"data")).filter(f=>/^(ucl|uel|uecl)-\d{4}-\d{2}\.json$/.test(f));
 // A separately verified UECL audit is a declared co-target, not an accidental data change.
 const ueclTargets=["2021-22","2022-23","2023-24","2024-25","2025-26"].map(s=>"uecl-"+s+".json");
 const joint=ueclTargets.every(f=>!read(base,f).audit?.ueclHistoricalPatch&&read(cwd,f).audit?.ueclHistoricalPatch?.baselineCommit==="4ab7033977982c310e34ca5962b9928492b01885");
 if(joint){
  const r=spawnSync(process.execPath,["scripts/verify-uecl-2021-22-2025-26-audit.mjs","--baseline",base],{cwd,stdio:"inherit"});
  if(r.error)throw r.error;assert.equal(r.status,0,"separate UECL co-target verification");
 }
 const untouched=files.filter(f=>!seasons.some(s=>f==="uel-"+s+".json")&&!(joint&&ueclTargets.includes(f)));let rendered=0;
 // A newly applied UCL edition is a declared co-target only if its exact-source
 // manifest and application receipt agree. Every other edition retains the original regression.
 for(const f of untouched){
  const before=read(base,f),after=read(cwd,f),eid=f.slice(0,-5);
  // All 27 UEL tier-v3 editions are explicit co-targets. Validate the exact
  // patch and historical projection rather than accepting a generic data delta.
  if(f.startsWith("uel-") && !fs.existsSync(path.join(base,"audit/competition-tier-v3/uel-all-27-application.json")) && fs.existsSync(path.join(cwd,"audit/competition-tier-v3/uel-all-27-application.json"))){
   assert.deepEqual(preUelV3(after),before,eid+" exact pre-v3 source including facts and XI");
   checkUefaDisplay(after);rendered++;continue;
  }
  if(/^ucl-\d{4}-\d{2}\.json$/.test(f) && before.meta.status==="approved" && !fs.existsSync(path.join(base,"audit/ucl-tier-v3/checksums.sha256")) && Number(f.slice(4,8))<=2025){
   assert.deepEqual(preV3(after),before,eid+" exact pre-v3 source including facts and XI");
   checkUefaDisplay(after);rendered++;continue;
  }
  const manifest=path.join(cwd,"audit/evaluation-verified-source",f),receipt=path.join(cwd,"audit/evaluation-applied",f);
  const isAppliedUcl=f.startsWith("ucl-")&&before.meta.status!=="approved"&&after.meta.status==="approved"&&fs.existsSync(manifest)&&fs.existsSync(receipt);
  if(isAppliedUcl){
   const m=JSON.parse(fs.readFileSync(manifest,"utf8")),r=JSON.parse(fs.readFileSync(receipt,"utf8"));
   assert.equal(r.schema,"football-archive-applied-v1");assert.equal(r.status,"APPLIED");assert.equal(r.competition,"ucl");assert.equal(r.season,after.meta.season);
   assert.equal(r.sourceBlobSha,m.sourceBlobSha);assert.equal(r.sourceCommitSha,m.sourceCommitSha);assert.equal(after.meta.independentFinalEvaluation.sourceBlobSha,m.sourceBlobSha);
   for(const k of Object.keys(before).filter(k=>!["meta","audit","players","bestXi"].includes(k)))assert.deepEqual(after[k],before[k],eid+" preserved "+k);
   const oldIds=new Set(before.players.map(p=>p.id)),newIds=new Set(after.players.map(p=>p.id));
   assert.deepEqual([...newIds].filter(id=>!oldIds.has(id)).sort(),[...m.added].sort());
   assert.deepEqual([...oldIds].filter(id=>!newIds.has(id)).sort(),[...m.removed].sort());
   assert.equal(after.players.length,Object.keys(m.players).length);assert.equal(newIds.size,after.players.length);
   for(const p of after.players){
    assert.deepEqual([p.position,p.tier,p.rank],m.players[p.id],p.id);
    assert.equal(p.review,"approved");assert.equal(p.displayTier,p.tier);assert(after.evaluatedClubs.includes(p.club));
    const original=before.players.find(x=>x.id===p.id),facts=original?m.oldFacts[p.id]:m.newFacts[p.id];
    assert(facts,p.id);for(const [k,v] of Object.entries(facts))assert.deepEqual(p[k]??null,v??null,p.id+" "+k);
    if(original)for(const k of ["club","born","nameOriginal","nameKo","appearances","starts","goals","assists","minutes"])assert.deepEqual(p[k]??null,original[k]??null,p.id+" original "+k);
   }
   assert.equal(after.meta.formation,m.formation);
   assert.deepEqual(after.bestXi.map(x=>[x.tacticalSlot,x.playerId]),m.xi);
   assert(after.bestXi.every(x=>x.status==="approved"&&newIds.has(x.playerId)));
   assert.deepEqual(after.qualifiers,m.qualifiers);
  }else if(f.startsWith("uel-")&&before.meta.status!=="approved"&&after.meta.status==="approved"&&fs.existsSync(manifest)&&fs.existsSync(receipt)){
   // Independently finalized historical UEL editions are co-targets only with exact source and receipt.
   const m=JSON.parse(fs.readFileSync(manifest,"utf8")),r=JSON.parse(fs.readFileSync(receipt,"utf8"));
   assert.equal(r.schema,"football-archive-applied-v1");assert.equal(r.status,"APPLIED");assert.equal(r.competition,"uel");assert.equal(r.season,after.meta.season);
   assert.equal(m.schema,"football-archive-verified-source-v1");assert.equal(m.season,r.season);
   assert.equal(r.sourceBlobSha,m.sourceBlobSha);assert.equal(r.sourceCommitSha,m.sourceCommitSha);assert.equal(r.baseCommitSha,m.baseCommitSha);
   assert.equal(after.meta.independentFinalEvaluation.sourceBlobSha,m.sourceBlobSha);
   assert.equal(before.players.length,m.historicalPlayerCount);
   const allowed=new Set(["meta","audit","players","bestXi","competitionTopClass","worldClass","clubFormations"]);
   for(const k of new Set([...Object.keys(before),...Object.keys(after)]))if(!allowed.has(k))assert.deepEqual(after[k],before[k],eid+" preserved "+k);
   for(const k of new Set([...Object.keys(before.audit),...Object.keys(after.audit)]))if(k!=="independentFinalEvaluation")assert.deepEqual(after.audit[k],before.audit[k],eid+" historical audit "+k);
   for(const k of new Set([...Object.keys(before.meta),...Object.keys(after.meta)]))if(!["status","formation","verification","bestXiNote","bestXiReview","independentFinalEvaluation"].includes(k))assert.deepEqual(after.meta[k],before.meta[k],eid+" meta "+k);
   const oldIds=new Set(before.players.map(p=>p.id)),newIds=new Set(after.players.map(p=>p.id));
   assert.equal(newIds.size,after.players.length);assert([...oldIds].every(id=>newIds.has(id)),eid+" historical rows retained");
   assert.deepEqual([...newIds].filter(id=>!oldIds.has(id)).sort(),[...m.added].sort());
   const active=after.players.filter(p=>!/^not_eligible|^ineligible/.test(p.eligibilityStatus||""));
   assert.deepEqual(active.map(p=>p.id).sort(),Object.keys(m.players).sort(),eid+" exact active candidate set");
   assert.deepEqual(after.players.filter(p=>!active.includes(p)).map(p=>p.id).sort(),[...m.excluded].sort(),eid+" exclusions");
   const evaluationFields=new Set(["position","tier","displayTier","rank","review","assessmentStatus","rankStatus","evaluationStatus","candidateStatus","finalEvaluationSource","role","eligibilityStatus","exclusionReason","proposedTier"]);
   for(const p of after.players){
    const original=before.players.find(x=>x.id===p.id);
    if(original)for(const k of new Set([...Object.keys(original),...Object.keys(p)]))if(!evaluationFields.has(k)){
     const correction=(m.factChanges??[]).find(x=>x.id===p.id&&x.field===k);
     if(correction){assert.equal(eid,"uel-2015-16");assert.equal(p.id,"uel-2015-16-sparta-tiemokokonate");assert.equal(k,"goals");assert.equal(correction.old,0);assert.equal(correction.new,3);assert(correction.reason.includes("UEFA 기술보고서"));assert.equal(original[k],correction.old);assert.equal(p[k],correction.new);}
     else assert.deepEqual(p[k],original[k],p.id+" preserved "+k);
    }
    if(m.players[p.id]){assert.deepEqual([p.position,p.tier,p.rank],m.players[p.id],p.id);assert.equal(p.review,"approved");assert.equal(p.displayTier,p.tier);assert(after.evaluatedClubs.includes(p.club));}
   }
   assert.equal(after.meta.formation,m.formation);
   assert.deepEqual(after.bestXi.map(x=>[x.tacticalSlot,x.playerId]),m.xi);
   assert(after.bestXi.every(x=>x.status==="approved"&&m.players[x.playerId]));
   assert.deepEqual([...after.competitionTopClass].sort(),active.filter(p=>["S","A+","A","A-"].includes(p.tier)).map(p=>p.id).sort(),eid+" top class");
   if(JSON.stringify(after.worldClass)!==JSON.stringify(before.worldClass))assert(after.worldClass.every(id=>after.competitionTopClass.includes(id)),eid+" competition-local world class");
   if(eid==="uel-2010-11"){
    const expected=structuredClone(before.clubFormations);const club=expected.find(x=>x.club==="spartak-moskva");const idx=club.starters.indexOf("uel-2010-11-spartak-moskva-nicolaspareja");assert(idx>=0);club.starters[idx]="uel-2010-11-spartak-moskva-marcosrojo";assert.deepEqual(after.clubFormations,expected);
   }else assert.deepEqual(after.clubFormations,before.clubFormations,eid+" club formations");
  }else checkSeasonDobDelta(f,withPlayerStatisticsDelta(eid,before,stats),after);
  checkUefaDisplay(after);rendered++;
 }
 function bestXi(dir){const r=spawnSync(process.execPath,["scripts/verify-uefa-best-xi-completeness.mjs"],{cwd:dir,encoding:"utf8",maxBuffer:16*1024*1024});if(r.error)throw r.error;const report=JSON.parse((r.status===0?r.stdout:r.stderr).trim());assert.equal(report.totalFiles,61);return report.errors||[];}
 const baseline=bestXi(base),current=bestXi(cwd),remaining=new Map();
 for(const e of baseline)remaining.set(e,(remaining.get(e)||0)+1);
 const newErrors=current.filter(e=>{const n=remaining.get(e)||0;if(!n)return true;remaining.set(e,n-1);return false});
 const targetErrors=current.filter(e=>seasons.some(s=>e.startsWith("uel-"+s+".json:")));
 console.log(JSON.stringify({baselineErrors:baseline.length,currentErrors:current.length,newErrors,targetErrors,untouchedDataFiles:untouched.length,regressionRendered:rendered},null,2));
 assert.deepEqual(newErrors,[]);assert.deepEqual(targetErrors,[]);
}
