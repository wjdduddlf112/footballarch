import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("bundesliga", "2020-21", {regressions: [["bundesliga", "2019-20"]]});
