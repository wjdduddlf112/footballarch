import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2006-07", {"output": "audit-artifacts/bundesliga-2006-07-live", "regressions": [["bundesliga", "2005-06"]]});
