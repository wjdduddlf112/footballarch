import assert from "node:assert/strict";
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
import {execFileSync} from "node:child_process";
const read=p=>JSON.parse(readFileSync(p,"utf8")),write=(p,j)=>writeFileSync(p,JSON.stringify(j,null,2)+"\n");
const audit=read("audit/uefa-xi-reassessment-2-0-2.json");
const conflictPath="audit/uefa-xi-selection-discrepancies-2-0-2.json",conflicts=read(conflictPath);
assert.equal(audit.decisions.length,7);assert.equal(conflicts.length,7);
const files=new Map(),remaining=[],changed=[],world=readFileSync("data/world-index.json"),beforeCoverage=read("data/players/coverage.json");
for(const decision of audit.decisions){
 const {season,pos,old,target,reason,sources}=decision,path="data/ucl-"+season+".json",d=files.get(path)??read(path);files.set(path,d);
 const c=conflicts.find(x=>x.season===season&&x.position===pos);assert(c);
 const slot=d.bestXi.find(x=>x.playerId===old&&x.position===pos);assert(slot);
 const p=d.players.find(x=>x.id===target);assert.equal(p.position,pos);
 assert.equal(d.meta.formation,c.formation);
 slot.playerId=target;slot.reason=reason;slot.status="proposed_unapproved";slot.sources=[...new Set([...sources,...(target===old?slot.sources??[]:[])])];
 if(old===target){remaining.push({...c,reason,sources:[...new Set([...sources,...c.sources])],status:"reviewed_tactical_exception_draft"});}
 else changed.push({season,pos,old,target});
}
assert.equal(changed.length,4);assert.equal(remaining.length,3);
for(const [path,d] of files){
 const prior=read(path),oldXI=prior.bestXi,newXI=d.bestXi;
 assert.equal(newXI.length,11);assert.equal(new Set(newXI.map(x=>x.playerId)).size,11);
 assert.deepEqual(newXI.map(x=>x.position),oldXI.map(x=>x.position));
 assert.deepEqual({...d,bestXi:oldXI},prior);write(path,d);
}
write(conflictPath,remaining);
execFileSync(process.execPath,["scripts/build-player-directory.mjs"],{stdio:"inherit"});
assert.deepEqual(read("data/players/coverage.json"),beforeCoverage);
assert.deepEqual(readFileSync("data/world-index.json"),world);
const profiles=Object.assign({},...readdirSync("data/players/profiles").map(f=>read("data/players/profiles/"+f)));
const aliases=Object.assign({},...readdirSync("data/players/aliases").map(f=>read("data/players/aliases/"+f)));
for(const x of changed){
 const old=profiles[aliases["ucl-"+x.season+":"+x.old]],target=profiles[aliases["ucl-"+x.season+":"+x.target]];
 assert(old&&target);
 const oldRec=old.records.find(r=>r.competition==="ucl"&&r.season===x.season&&r.sourceId===x.old),newRec=target.records.find(r=>r.competition==="ucl"&&r.season===x.season&&r.sourceId===x.target);
 assert(oldRec&&newRec);assert(!oldRec.xi);assert(newRec.xi);
}
execFileSync(process.execPath,["scripts/verify-uefa-best-xi-completeness.mjs"],{stdio:"inherit"});
console.log(JSON.stringify({changed,exceptions:remaining.length,coverage:beforeCoverage}));
