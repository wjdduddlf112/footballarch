import {verifyLiveSeason} from "./verify-live-season.mjs";

import {waitForPublishedSeason} from "./wait-for-published-season.mjs";

await waitForPublishedSeason(process.env.SITE_URL || process.env.SITE || "https://wjdduddlf112.github.io/footballarch/", "laliga-2008-09");
await verifyLiveSeason("laliga", "2008-09", {output: "/tmp/laliga-2008-09-live"});
