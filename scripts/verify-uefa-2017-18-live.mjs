import {verifyLiveSeason} from "./verify-live-season.mjs";
for (const competition of ["ucl","uel"]) await verifyLiveSeason(competition,"2017-18");
