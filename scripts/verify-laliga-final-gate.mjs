import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
const read=p=>JSON.parse(readFileSync(p,"utf8"));
export function isFinalLaLiga(s){
 const d=read("data/laliga-"+s+".json");
 const final=!!d.meta.independentFinalEvaluation;
 assert.equal(hasFinalSource(s),final,"final evaluation must have exact pinned source manifest");
 return final;
}
export function verifyFinalLaLigaGate(s){
 verifyFinalSource(s);
 const eid="laliga-"+s,d=read("data/"+eid+".json"),archive=read("data/laliga-standings-verified-1999-2026.json"),a=archive.seasons[s];
 const receipt=read("audit/evaluation-applied/"+eid+".json");
 assert.equal(receipt.schema,"football-archive-applied-v1");assert.equal(receipt.competition,"laliga");assert.equal(receipt.season,s);assert.equal(receipt.status,"APPLIED");assert.equal(receipt.sourceBlobSha,d.meta.independentFinalEvaluation.sourceBlobSha);
 assert.equal(d.meta.season,s);assert.equal(d.meta.userApproved,false);
 assert.deepEqual(d.standings,a.standings);assert.deepEqual(d.clubs,archive.clubs);
 assert.deepEqual(Object.fromEntries(d.qualifiers.map(x=>[x.club,x.competition])),a.europeanParticipation);
 assert.equal(d.standings.length,20);
 const pos=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
 for(const p of d.players){
  assert(pos.includes(p.position),p.id);assert(p.name&&p.nameOriginal&&p.nameKo&&p.clubNameOriginal,p.id);
  assert.equal(new Date(p.born+"T00:00:00Z").toISOString().slice(0,10),p.born,p.id);
  assert(["starter","backup"].includes(p.role),p.id);
  if(p.leagueAppearances!=null)assert(p.leagueAppearances<=38,p.id);
  if(p.position==="GK"&&p.leagueGoals!=null)assert.equal(p.leagueGoals,0,p.id);
 }
 const starterExceptions=s==="2015-16"?{atleti:10,athletic:12}:{};
 // The pinned final source explicitly changes Carrasco starter->backup and Muniain backup->starter.
 // These are season-role labels, not an assertion that a team fielded 10 or 12 players.
 // Retain those exact source labels; check every other team's 11 nominal starter roles.
 for(const q of d.qualifiers)assert.equal(d.players.filter(p=>p.club===q.club&&p.role==="starter").length,starterExceptions[q.club]??11,q.club);
 if(s==="2015-16"){
  assert.equal(d.players.find(p=>p.id==="laliga-201516-atleti-13").role,"backup");
  assert.equal(d.players.find(p=>p.id==="laliga-201516-athletic-17").role,"starter");
  console.log("NOTICE: pinned 2015-16 nominal season-role counts differ for Atletico (10) and Athletic (12); no independent role changes authorized.");
 }
 const formations={"4-4-2":["GK","CB","CB","LB","RB","DM","CM","LW","RW","ST","ST"],"4-2-3-1":["GK","CB","CB","LB","RB","DM","CM","CAM","LW","RW","ST"],"4-3-3":["GK","CB","CB","LB","RB","DM","CM","CM","LW","RW","ST"]};
 assert(formations[d.meta.formation],"unknown final formation");
 assert.deepEqual(d.bestXi.map(x=>x.position).sort(),formations[d.meta.formation].slice().sort());
 execFileSync(process.execPath,["--check","assets/app.js"]);
 console.log("PASS final source, receipt, standings, entrant identity, factual constraints, season-role labels, and XI formation "+s);
}
