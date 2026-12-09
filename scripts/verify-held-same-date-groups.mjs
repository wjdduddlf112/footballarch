import assert from "node:assert/strict";
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const file="audit/player-same-date-held-review-2-0-2.json",audit=read(file);
const links=Object.assign({},...readdirSync("data/players/aliases").map(f=>read("data/players/aliases/"+f)));
const profiles=Object.assign({},...readdirSync("data/players/profiles").map(f=>read("data/players/profiles/"+f)));
assert.equal(audit.records.length,22);
for(const g of audit.records){
 const season=read("data/"+g.season+".json");
 for(const p of g.players){
  const source=season.players.find(x=>x.id===p.sourceId);
  let profileId=links[g.season+":"+p.sourceId];
  if(source){
   assert.equal(source.born,g.date);
   assert.equal(source.club,g.club);
  }else{
   // A documented candidate exclusion retains the original identity and actual match record.
   assert(!profileId,"Excluded candidate must not have an active source alias");
   profileId=p.profileId;
   const archived=profiles[profileId]?.archivedRecords?.find(r=>r.competition+"-"+r.season===g.season&&r.sourceId===p.sourceId);
   assert(archived,"Missing active or archived source "+p.sourceId);
   assert.equal(archived.teamId,g.club);
   assert.equal(archived.archiveStatus,"excluded_from_active_candidate_pool");
   assert(Number.isInteger(archived.stats?.appearances)&&Number.isInteger(archived.stats?.starts),"Missing historical appearances "+p.sourceId);
  }
  assert(profileId&&profiles[profileId],"Missing profile "+p.sourceId);
  assert.equal(profiles[profileId].born,g.date);
  p.profileId=profileId;p.source=p.source??g.sources[g.players.indexOf(p)];
 }
 assert.equal(new Set(g.players.map(p=>p.profileId)).size,2,"Distinct players share profile");
 g.status="verified_distinct_people_same_birth_date";
}
audit.summary.remainingHeld=0;
audit.summary.sourceRowsChecked=44;
audit.summary.distinctProfilePairs=new Set(audit.records.map(g=>g.players.map(p=>p.profileId).sort().join("|"))).size;
audit.summary.verifiedGroups=22;
writeFileSync(file,JSON.stringify(audit,null,2)+"\n");
console.log(JSON.stringify(audit.summary));
