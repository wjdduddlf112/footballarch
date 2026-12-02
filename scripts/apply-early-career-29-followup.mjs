import assert from "node:assert/strict";
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
import {execFileSync} from "node:child_process";
const read=p=>JSON.parse(readFileSync(p,"utf8")),write=(p,j)=>writeFileSync(p,JSON.stringify(j,null,2)+"\n");
const report=read("audit/early-career-29-followup-2-0-2.json"),prior=read("audit/early-career-review-2-0-2.json"),path="data/early-careers.json",careers=read(path),old=structuredClone(careers);
const profiles=Object.assign({},...readdirSync("data/players/profiles").map(f=>read("data/players/profiles/"+f)));
const coverage=read("data/players/coverage.json"),world=readFileSync("data/world-index.json");
assert.equal(prior.remaining.length,29);assert.equal(Object.keys(report.additions).length,19);assert.equal(report.excluded.length,10);
assert.deepEqual(new Set([...Object.keys(report.additions),...report.excluded.map(x=>x.id)]),new Set(prior.remaining.map(x=>x.id)));
for(const [id,career] of Object.entries(report.additions)){
 assert(profiles[id],"Missing canonical profile "+id);assert(!careers[id],"Existing career "+id);
 assert(career.source.startsWith("https://"));assert(career.spells.length>0);
 for(const s of career.spells){assert(Number.isInteger(s.from)&&s.from<1999&&s.through>=s.from);assert(s.club&&s.clubPage);assert((s.caps==null&&s.goals==null)||(Number.isInteger(s.caps)&&s.caps>=0&&Number.isInteger(s.goals)&&s.goals>=0));}
 for(const s of career.seasons??[]){assert(Number(s.season.slice(0,4))<1999);assert(Number.isInteger(s.appearances)&&s.appearances>=0&&Number.isInteger(s.goals)&&s.goals>=0);}
 careers[id]=career;
}
for(const x of report.excluded){assert(profiles[x.id]);assert(!careers[x.id]);assert(x.firstSeniorYear>=1999&&x.source.startsWith("https://"));}
assert.equal(Object.keys(careers).length,Object.keys(old).length+19);for(const id of Object.keys(old))assert.deepEqual(careers[id],old[id]);
write(path,careers);
execFileSync(process.execPath,["scripts/build-player-directory.mjs"],{stdio:"inherit"});
assert.deepEqual(read("data/players/coverage.json"),coverage);assert.deepEqual(readFileSync("data/world-index.json"),world);
const after=Object.assign({},...readdirSync("data/players/profiles").map(f=>read("data/players/profiles/"+f)));
for(const [id,c] of Object.entries(report.additions)){assert.deepEqual(after[id].earlyCareer,c);assert.deepEqual(after[id].records,profiles[id].records);}
report.summary.applied=19;report.summary.verifiedOutOfScope=10;report.summary.totalEarlyCareerProfiles=Object.keys(careers).length;report.summary.seasonStatisticsComplete=false;write("audit/early-career-29-followup-2-0-2.json",report);
console.log(JSON.stringify(report.summary));
