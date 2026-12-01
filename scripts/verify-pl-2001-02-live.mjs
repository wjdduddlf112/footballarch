import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("premierleague", "2001-02", {"output": "audit-artifacts/pl-2001-02-live"});
