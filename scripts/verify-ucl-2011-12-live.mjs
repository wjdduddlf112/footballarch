import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("ucl", "2011-12", {"regressions": [["ucl", "2010-11"]]});
