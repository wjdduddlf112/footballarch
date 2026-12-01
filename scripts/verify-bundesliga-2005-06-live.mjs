import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2005-06", {"output": "audit-artifacts/bundesliga-2005-06-live", "regressions": [["bundesliga", "2004-05"]]});
