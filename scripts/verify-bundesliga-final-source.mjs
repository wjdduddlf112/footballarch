import {hasBundesligaV3 as hasPending,verifyBundesligaV3 as verifyPending} from "./bundesliga-pending-nine-tier-v3.mjs";
import {verifiedBundesliga0508Expected} from "./bundesliga-2005-2008-tier-v3.mjs";
import {verifiedBundesligaV3Expected} from "./bundesliga-2002-2005-tier-v3.mjs";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {verifyBundesligaV3} from "./bundesliga-2008-2011-tier-v3.mjs";
export function verifyFinalSource(d){
 if(d.meta?.independentFinalEvaluation?.status!=="complete_independent_review")return null;
 const f=JSON.parse(readFileSync("audit/evaluation-verified-source/bundesliga-"+d.meta.season+".json","utf8"));
 const assert=(ok,msg)=>{if(!ok)throw Error("Final source: "+msg)};
 const sort=o=>JSON.stringify(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)));
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 assert(f.sourceBlobSha===d.meta.independentFinalEvaluation.sourceBlobSha,"source blob");
 assert(createHash("sha256").update(readFileSync(f.sourceAudit)).digest("hex")===f.auditSha256,"audit digest");
 if(hasPending(d.meta.season))verifyPending(d,f);else if(!verifyBundesligaV3(d,f))assert(d.players.length===Object.keys(f.players).length&&sort(Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]])))===sort(verifiedBundesliga0508Expected(d,f,verifiedBundesligaV3Expected(d,f))),"exact candidates");
 const facts={...f.oldFacts,...f.newFacts};
 for(const p of d.players){assert(facts[p.id]&&Object.entries(facts[p.id]).every(([k,v])=>eq(p[k]??null,v??null)),"candidate facts "+p.id)}
 for(const c of new Set(d.players.map(p=>p.club)))assert(d.players.filter(p=>p.club===c).length<=(d.meta.season==="2022-23"&&c==="bayern"&&Object.values(f.oldFacts).filter(x=>x.club===c).length===23?23:22),"club cap "+c);
 assert(eq(d.qualifiers,f.qualifiers)&&eq(d.standings,f.standings),"standings/qualifiers");
 assert(d.meta.formation===f.formation&&eq(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),f.xi)&&d.bestXi.every(x=>x.position===f.xiDisplay[x.playerId]&&x.actualPosition===f.players[x.playerId][0]&&x.seasonPrimaryPosition===x.actualPosition),"XI");
 const mgr=JSON.parse(readFileSync("data/manager-assessments.json","utf8")).editions["bundesliga-"+d.meta.season].rankings;
 assert(eq(mgr.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]),f.managers),"managers");
 return (hasPending(d.meta.season)||verifyBundesligaV3(d,f))?{...f,players:Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]]))}:f;
}
