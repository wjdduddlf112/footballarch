import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2007-08", {"output": "audit-artifacts/bundesliga-2007-08-live", "regressions": [["bundesliga", "2006-07"]]});
