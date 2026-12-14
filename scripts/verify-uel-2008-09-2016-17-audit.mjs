import {preUelV3} from "./uel-all-27-tier-v3.mjs";
// Factual audit only: retained player evaluations and Best XI remain provisional.
import fs from "node:fs";
import path from "node:path";
import {checkUefaDisplay, checkMissingStats} from "./check-uefa-display.mjs";
import {matchNotes} from "../assets/tournament.mjs";
import {playerStats} from "../assets/archive.mjs";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {validateSeason} from "./uel-historical-patch-core.mjs";
const seasons=["2008-09","2009-10","2010-11","2011-12","2012-13","2013-14","2014-15","2015-16","2016-17"];
const ready=[615,624,432,596,555,664,620,537,717],held=[38,40,4,1,20,2,14,71,37],excluded=[0,1,1,0,2,3,0,0,0];
const read=(s)=>preUelV3(JSON.parse(fs.readFileSync("data/uel-"+s+".json","utf8")));
let total=0,totalRows=0,totalActive=0,totalReady=0,totalHeld=0,finalRowDelta=0,finalActiveDelta=0;
const results=[];
for(const [i,s] of seasons.entries()){
 const d=read(s),a=d.audit.uelHistoricalPatch,v=validateSeason(d);
 assert.deepEqual(v.errors,[],s+" structural errors");
 assert.equal(a.baselineCommit,"f8e339ce94330f38e6f245e90322fec68f06821a");
 assert.equal(a.recordsStatus,"verified_ready_fields");
 assert.equal(a.status,"draft_unapproved");
 let finalExcluded=excluded[i],facts=[];
 if(d.meta.status==="approved"){
  const f=JSON.parse(fs.readFileSync("audit/evaluation-verified-source/uel-"+s+".json","utf8"));
  assert.equal(d.meta.independentFinalEvaluation.sourceBlobSha,f.sourceBlobSha);
  assert.equal(d.players.length,f.historicalPlayerCount+f.added.length);
  const active=d.players.filter(p=>!/^(not_eligible|ineligible)/.test(String(p.eligibilityStatus||"")));
  assert.equal(active.length,Object.keys(f.players).length);
  assert.deepEqual(d.players.filter(p=>!active.includes(p)).map(p=>p.id).sort(),[...f.excluded].sort());
  finalExcluded=f.excluded.length;facts=f.factChanges??[];
  for(const x of facts)assert.equal(d.players.find(p=>p.id===x.id)?.[x.field],x.new);
  for(const p of active)assert.deepEqual([p.position,p.tier,p.rank],f.players[p.id]);
  assert.deepEqual(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),f.xi);
  finalRowDelta+=d.players.length-f.historicalPlayerCount;finalActiveDelta+=active.length-f.historicalActiveCount;
 }
 assert.equal(a.readyChanges,ready[i]);assert.equal(a.applied+a.already,ready[i]);assert.equal(a.held.length,held[i]);
 assert.equal(new Set(a.confirmedChangeIds).size,ready[i]);assert.equal(a.excludedCandidateIds.length,excluded[i]);assert.equal(v.excluded,finalExcluded);
 const sourceFields=Object.values(a.fieldSources).flatMap(x=>Object.values(x));
 assert.equal(sourceFields.length,ready[i]+(a.supplementalChanges?.length||0));
 assert(sourceFields.every(refs=>refs.length&&refs.every(id=>a.sources[id]?.url)),s+" field source references");
 assert(a.held.every(x=>x.status==="held"&&x.reason&&(x.sources||[]).every(id=>a.sources[id]?.url)),s+" held references");
 const {model,players:people}=checkUefaDisplay(d),ids=model.matches.map(match=>match.id);
 const groupRows=model.groups.map(group=>model.matches.filter(match=>["group","group_stage"].includes(match.round)&&match.group===(group.code??group.id)).length);
 assert.equal(groupRows.length,d.groups.length);assert(groupRows.every(n=>n===(i===0?10:12)));
 assert.equal(people.length,v.active);assert(people.every(p=>!a.excludedCandidateIds.includes(p.id)));
 checkMissingStats(d);
 assert.equal(playerStats({assists:0,assistsProvider:"UEFA"},d,"uel").assists,0);
 const fixture=(id)=>d.matches.find(x=>x.id===id);
 if(s==="2012-13"){
  const m=fixture("uel-2012-13-106"),et=fixture("uel-2012-13-164");
  assert.equal(m.date,"2012-11-28");assert.equal(m.scheduledDate,"2012-11-22");assert(et.extraTime);
  assert.deepEqual(et.scoreAtRegulation,[2,0]);assert.deepEqual([et.homeGoals,et.awayGoals],[2,0]);
  assert.deepEqual(et.penaltyShootout,{home:4,away:2});assert(matchNotes(m).includes("2012-11-22 예정")&&matchNotes(et).includes("90분 2–0")&&matchNotes(et).includes("승부차기 4–2"));
 }
 if(s==="2013-14"){
  const tie=d.knockout.find(x=>x.stage==="round_of_16").ties.find(t=>t.home==="sevilla"&&t.away==="betis");
  assert.deepEqual(tie.aggregate,[2,2]);assert.equal(tie.winner,"sevilla");assert.equal(tie.awayGoalsRule,false);
  assert.deepEqual(tie.penalties,{home:4,away:3});
 }
 if(s==="2014-15"){
  const m=fixture("uel-2014-15-058");assert.equal(m.startedDate,"2014-11-27");assert.equal(m.date,"2014-11-28");
  assert.deepEqual([m.homeGoals,m.awayGoals],[3,3]);assert(matchNotes(m).includes("2014-11-27 시작 · 2014-11-28 속개"));
 }
 if(s==="2015-16"){
  const m=fixture("uel-2015-16-175"),p=d.players.find(p=>p.id==="uel-2015-16-sparta-tiemokokonate");
  assert(m.extraTime);assert.deepEqual(m.scoreAtRegulation,[1,0]);assert.deepEqual([m.homeGoals,m.awayGoals],[1,2]);
  const correction=facts.find(x=>x.id===p.id&&x.field==="goals");
  if(correction){assert.equal(correction.old,0);assert.equal(correction.new,3);assert.equal(p.goals,3);assert(correction.reason.includes("UEFA 기술보고서"));}else assert.equal(p.goals,0);
  assert.equal(p.assists,3);assert(p.assistsProvider);
 }
 if(s==="2016-17"){
  const m=fixture("uel-2016-17-172"),p=d.players.find(p=>p.id==="uel-2016-17-manutd-chrissmalling");
  assert(m.extraTime);assert.deepEqual(m.scoreAtRegulation,[0,1]);assert.deepEqual([m.homeGoals,m.awayGoals],[0,2]);
  assert.equal(p.goals,0);assert.equal(p.assists,1);assert(p.assistsProvider);
  assert.deepEqual(d.groups.find(g=>g.code==="K").table.slice(1,3).map(t=>[t.club,t.status]),[["hapoelbeer","round_of_32"],["southampton","eliminated"]]);
  assert.deepEqual(d.groups.find(g=>g.code==="L").table.slice(2).map(t=>[t.club,t.rank]),[["zurich",3],["steaua",4]]);
 }
 total+=ids.length;totalRows+=d.players.length;totalActive+=v.active;totalReady+=a.readyChanges;totalHeld+=a.held.length;
 results.push({season:s,matches:ids.length,groups:groupRows.length,groupMatches:v.groupMatches,active:v.active,xi:v.xi,ready:a.readyChanges,held:a.held.length});
}
assert.deepEqual([total,totalRows,totalActive,totalReady,totalHeld],[1861,1184+finalRowDelta,1177+finalActiveDelta,5360,227]);
console.log(JSON.stringify({passed:true,total,totalRows,totalActive,totalReady,totalHeld,results},null,2));
if(process.argv[2]==="--baseline"){
 const baseline=path.resolve(process.argv[3]),current=process.cwd();
 function bestXi(cwd){
  const run=spawnSync(process.execPath,["scripts/verify-uefa-best-xi-completeness.mjs"],{cwd,encoding:"utf8",maxBuffer:16*1024*1024});
  if(run.error)throw run.error;
  const report=JSON.parse((run.status===0?run.stdout:run.stderr).trim());
  assert.equal(report.totalFiles,61,"UEFA file count");
  return report.errors||[];
 }
 const old=bestXi(baseline),now=bestXi(current),remaining=new Map();
 for(const e of old)remaining.set(e,(remaining.get(e)||0)+1);
 const newErrors=now.filter(e=>{const n=remaining.get(e)||0;if(!n)return true;remaining.set(e,n-1);return false});
 const targetErrors=now.filter(e=>seasons.some(s=>e.startsWith("uel-"+s+".json:")));
 console.log(JSON.stringify({baselineErrors:old.length,currentErrors:now.length,newErrors,targetErrors},null,2));
 assert.deepEqual(newErrors,[]);assert.deepEqual(targetErrors,[]);
}
