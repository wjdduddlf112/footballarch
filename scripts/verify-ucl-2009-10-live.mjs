import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("ucl", "2009-10", {"regressions": [["ucl", "2008-09"]]});
