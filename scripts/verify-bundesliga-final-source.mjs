import {hasBundesligaFinalV3,verifyBundesligaFinalV3} from "./bundesliga-final-eighteen-tier-v3.mjs";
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
 const v3=hasBundesligaFinalV3(d.meta.season)?verifyBundesligaFinalV3(d,f):verifyBundesligaV3(d,f);
 if(!v3)assert(d.players.length===Object.keys(f.players).length&&sort(Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]])))===sort(verifiedBundesliga0508Expected(d,f,verifiedBundesligaV3Expected(d,f))),"exact candidates");
 const facts={...f.oldFacts,...f.newFacts};
 for(const p of d.players){assert(facts[p.id]&&Object.entries(facts[p.id]).every(([k,v])=>eq(p[k]??null,v??null)),"candidate facts "+p.id)}
 for(const c of new Set(d.players.map(p=>p.club)))assert(d.players.filter(p=>p.club===c).length<=(d.meta.season==="2022-23"&&c==="bayern"&&Object.values(f.oldFacts).filter(x=>x.club===c).length===23?23:22),"club cap "+c);
 assert(eq(d.qualifiers,f.qualifiers)&&eq(d.standings,f.standings),"standings/qualifiers");
 assert(d.meta.formation===f.formation&&eq(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),f.xi)&&d.bestXi.every(x=>x.position===f.xiDisplay[x.playerId]&&x.actualPosition===f.players[x.playerId][0]&&x.seasonPrimaryPosition===x.actualPosition),"XI");
 const mgr=JSON.parse(readFileSync("data/manager-assessments.json","utf8")).editions["bundesliga-"+d.meta.season].rankings;
 const currentManagers=mgr.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]);
 const expectedManagers=[...f.managers];
 if(d.meta.season==="2019-20"){
   const raw=readFileSync("data/managers/bundesliga-2019-20.json");
   assert(createHash("sha1").update("blob "+raw.length).update(Buffer.from([0])).update(raw).digest("hex")==="09f81f69f72632e9de6d6537d01ea51ed4b4f416","approved manager source blob");
   const extra=JSON.parse(raw).evaluations.find(x=>x.id==="m-fjelstul-206");
   assert(extra?.finalDecision===true&&extra.status==="approved","approved manager addition");
   const tuple=[extra.id,extra.team,extra.tier,extra.rank,extra.bestManager];
   assert(eq(tuple,["m-fjelstul-206","bayern","B-",8,false]),"approved manager addition exact");
   assert(!expectedManagers.some(x=>x[0]===extra.id),"unexpected duplicate manager");
   expectedManagers.push(tuple);
 }
 assert(eq(currentManagers,expectedManagers),"managers "+d.meta.season);
 return v3?{...f,players:Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]]))}:f;
}
