import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
import {verifyLiveSeason} from "./verify-live-season.mjs";
const site = process.env.SITE_URL || process.env.SITE || "https://wjdduddlf112.github.io/footballarch/";
export async function verifyBundesligaV3Live(season,prior) {
  // The old DRAFT badge, modal, and static pre-audit counts no longer describe
  // the production UI. Wait for the exact data and use the current full UI contract.
  const paths = [season,prior].map(s=>"data/bundesliga-"+s+".json");
  const deadline=Date.now()+240000;
  while(true){
    const results=await Promise.all(paths.map(async path=>{
      try {const u=new URL(path,site);u.searchParams.set("competition-v3-check",String(Date.now()));
        const r=await fetch(u,{cache:"no-store",signal:AbortSignal.timeout(12000)});
        return r.ok && readFileSync(path).equals(Buffer.from(await r.arrayBuffer()));
      } catch {return false;}
    }));
    if(results.every(Boolean))break;
    assert(Date.now()<deadline,"Published Bundesliga data not identical: "+paths.filter((_,i)=>!results[i]).join(", "));
    await sleep(5000);
  }
  await verifyLiveSeason("bundesliga",season,{regressions:[["bundesliga",prior]]});
}
