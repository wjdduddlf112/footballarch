import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {eligible} from "../assets/archive.mjs";
import {verifyLiveSeason} from "./verify-live-season.mjs";

const data = JSON.parse(readFileSync(new URL("../data/ligue1-2003-04.json",import.meta.url)));
assert.equal(data.players.filter(eligible).length, Number(process.env.EXPECTED_PLAYERS || 138));
assert.equal(data.standings.length,20);
if (process.env.TARGET_URL) process.env.SITE_URL = new URL(".",process.env.TARGET_URL).href;
await verifyLiveSeason("ligue1","2003-04");
