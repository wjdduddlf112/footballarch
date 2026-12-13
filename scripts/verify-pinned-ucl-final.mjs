import {preV3} from "./ucl-tier-v3.mjs";
import fs from "node:fs";
export function pinnedFinalErrors(d,f){
 d=preV3(d);
 const errors=[],check=(v,k)=>{if(!v)errors.push(k)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const pids=new Map(d.players.map(p=>[p.id,p]));
 check(d.meta.formation===f.formation,"pinned formation");
 check(pids.size===Object.keys(f.players).length&&d.players.length===pids.size,"pinned player universe");
 for(const p of d.players){check(same([p.position,p.tier,p.rank],f.players[p.id])&&p.review==="approved","pinned player "+p.id);check(d.evaluatedClubs.includes(p.club)&&p.nameKo&&p.nameOriginal,"pinned identity "+p.id);for(const [k,v] of Object.entries(f.oldFacts[p.id]||f.newFacts[p.id]||{}))if(k!=="role"||!f.roleDecisions?.[p.id])check(same(p[k],v),"pinned fact "+p.id+" "+k);for(const k of ["appearances","starts","minutes","goals","assists","goalsConceded"])check(p[k]==null||Number.isInteger(p[k])&&p[k]>=0,"pinned stat "+p.id+" "+k);}
 check(same(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),f.xi),"pinned XI");
 check(d.bestXi.length===11&&new Set(d.bestXi.map(x=>x.playerId)).size===11&&d.bestXi.every(x=>pids.has(x.playerId)&&x.position===f.xiDisplay[x.playerId]&&x.seasonPrimaryPosition===pids.get(x.playerId).position),"pinned XI identity and role");
 for(const [k,v] of Object.entries(f.fixtures))check(same(d[k],v),"pinned historical "+k);
 const m=JSON.parse(fs.readFileSync("data/managers/ucl-"+d.meta.season+".json","utf8"));
 check(same(m.evaluations.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]),f.managers),"pinned manager decisions");
 return errors;
}
