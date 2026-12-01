import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2004-05", {"output": "audit-artifacts/bundesliga-2004-05-live", "regressions": [["bundesliga", "2003-04"]]});
