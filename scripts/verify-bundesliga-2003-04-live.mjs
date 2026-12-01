import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2003-04", {"output": "audit-artifacts/bundesliga-2003-04-live", "regressions": [["bundesliga", "2002-03"]]});
