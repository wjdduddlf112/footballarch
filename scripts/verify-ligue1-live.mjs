import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {eligible} from "../assets/archive.mjs";
import {verifyLiveSeason} from "./verify-live-season.mjs";

export async function verifyLigue1Season(season,players,clubs,leagueSize) {
  const data = JSON.parse(readFileSync(new URL("../data/ligue1-" + season + ".json",import.meta.url)));
  const roster = data.players.filter(eligible);
  assert.equal(roster.length,Number(process.env.EXPECTED_PLAYERS || players));
  assert.equal(new Set(roster.map(player => player.club)).size,clubs);
  assert.equal(data.standings.length,leagueSize);
  if (process.env.TARGET_URL) process.env.SITE_URL = new URL(".",process.env.TARGET_URL).href;
  await verifyLiveSeason("ligue1",season);
}
