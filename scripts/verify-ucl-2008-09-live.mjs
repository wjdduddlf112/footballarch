import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("ucl", "2008-09", {"regressions": [["ucl", "2007-08"]]});
