import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2008-09", {"output": "audit-artifacts/bundesliga-2008-09-live", "regressions": [["bundesliga", "2007-08"]]});
