import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2000-01", {"output": "audit-artifacts/bundesliga-2000-01-live", "regressions": [["bundesliga", "1999-00"]]});
