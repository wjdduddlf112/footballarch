import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("ucl", "2010-11", {"regressions": [["ucl", "2009-10"]]});
