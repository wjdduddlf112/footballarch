import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2001-02", {"output": "audit-artifacts/bundesliga-2001-02-live", "regressions": [["bundesliga", "2000-01"]]});
