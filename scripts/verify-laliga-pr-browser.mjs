import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {readFileSync} from "node:fs";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
import {verifyLiveSeason} from "./verify-live-season.mjs";

export async function verifyLaLigaPRSeason(season,players) {
  const data = JSON.parse(readFileSync(new URL("../data/laliga-" + season + ".json",import.meta.url)));
  if(hasFinalSource(season)) {
    verifyFinalSource(season);
    const manifest=JSON.parse(readFileSync(new URL("../audit/evaluation-verified-source/laliga-"+season+".json",import.meta.url)));
    assert.equal(data.players.length,Object.keys(manifest.players).length);
  } else {
    assert.equal(data.players.length,players);
  }
  assert.equal(data.meta.status,"draft");
  const local = !process.env.SITE_URL;
  const server = local ? spawn("python3",["-m","http.server","8765","--bind","127.0.0.1"],{stdio:"ignore"}) : null;
  if (local) process.env.SITE_URL = "http://127.0.0.1:8765/";
  try {
    await verifyLiveSeason("laliga",season,{output:"/tmp/laliga-" + season});
  } finally {
    server?.kill();
  }
}
