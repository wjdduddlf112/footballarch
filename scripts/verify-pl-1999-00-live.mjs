import {verifyLiveSeason} from "./verify-live-season.mjs";

await verifyLiveSeason("premierleague", "1999-00", {"output": "audit-artifacts/pl-1999-00-live"});
