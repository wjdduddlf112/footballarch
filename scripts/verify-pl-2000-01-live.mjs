import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("premierleague", "2000-01", {"output": "audit-artifacts/pl-2000-01-live"});
