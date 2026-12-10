import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {eligible} from "../assets/archive.mjs";
import {verifyLiveSeason} from "./verify-live-season.mjs";

export async function verifyLigue1Season(season,players,clubs,leagueSize) {
  const data = JSON.parse(readFileSync(new URL("../data/ligue1-" + season + ".json",import.meta.url)));
  const roster = data.players.filter(eligible);
  if(data.meta.status==='approved') {
    const manifest=JSON.parse(readFileSync(new URL("../audit/evaluation-verified-source/ligue1-"+season+".json",import.meta.url)));
    assert.equal(roster.length,Object.keys(manifest.players).length);
    assert.equal(roster.length,players);
  } else assert.equal(roster.length,Number(process.env.EXPECTED_PLAYERS || players));
  assert.equal(new Set(roster.map(player => player.club)).size,clubs);
  assert.equal(data.standings.length,leagueSize);
  if (process.env.TARGET_URL) process.env.SITE_URL = new URL(".",process.env.TARGET_URL).href;
  if(data.meta.status==='approved' && (process.env.SITE_URL||'').startsWith('https://')) {
    const url=new URL("data/ligue1-"+season+".json",process.env.SITE_URL);
    const deadline=Date.now()+180000;
    let matched=false;
    do {
      try {
        url.searchParams.set("archive-check",String(Date.now()));
        const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(12000)});
        if(response.ok){assert.deepEqual(await response.json(),data);matched=true;break;}
      }catch{}
      await new Promise(resolve=>setTimeout(resolve,5000));
    }while(Date.now()<deadline);
    assert(matched,"Published Ligue 1 season does not match final local data");
  }
  await verifyLiveSeason("ligue1",season);
}
