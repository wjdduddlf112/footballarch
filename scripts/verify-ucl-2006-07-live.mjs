import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("ucl", "2006-07", {"regressions": [["ucl", "2005-06"]]});
