import {verifyLaLigaPRSeason} from "./verify-laliga-pr-browser.mjs";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
import {readFileSync} from "node:fs";
const final=hasFinalSource("2007-08");
if(final)verifyFinalSource("2007-08");
const count=final?Object.keys(JSON.parse(readFileSync("audit/evaluation-verified-source/laliga-2007-08.json","utf8")).players).length:156;
await verifyLaLigaPRSeason("2007-08",count);
