import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("ucl", "2007-08", {"regressions": [["ucl", "2006-07"]]});
