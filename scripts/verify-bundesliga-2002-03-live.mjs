import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2002-03", {"output": "audit-artifacts/bundesliga-2002-03-live", "regressions": [["bundesliga", "2001-02"]]});
