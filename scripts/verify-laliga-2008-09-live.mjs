import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("laliga", "2008-09", {output: "/tmp/laliga-2008-09-live"});
