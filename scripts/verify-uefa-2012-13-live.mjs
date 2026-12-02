import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("ucl","2012-13",{regressions:[["ucl","2011-12"],["premierleague","2012-13"]]});
await verifyLiveSeason("uel","2012-13");
