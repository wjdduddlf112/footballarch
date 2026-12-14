import {verifiedLaLiga0508WorldSnapshotTiers} from "./laliga-2005-2008-tier-v3.mjs";
import {historicalUelTiers} from "./uel-all-27-tier-v3.mjs";
import {verifiedLaLiga1720WorldSnapshotTiers} from "./laliga-2017-2020-tier-v3.mjs";
import {verifiedSerieA1720WorldSnapshotTiers} from "./seriea-2017-2020-tier-v3.mjs";
import {verifiedSerieA1417WorldSnapshotTiers} from "./seriea-2014-2017-tier-v3.mjs";
import {verifiedSerieA0205WorldSnapshotTiers} from "./seriea-2002-2005-tier-v3.mjs";
import {verifiedPL2020WorldSnapshotTiers} from "./verify-pl-2020-2023-tier-v3.mjs";
import {verifiedPL2008WorldSnapshotTiers} from "./apply-pl-2008-2011-tier-v3.mjs";
import {verifiedLigue1WorldSnapshotTiers} from "./ligue1-all-tier-v3.mjs";
import {verifiedBundesligaFinalWorldSnapshotTiers} from "./bundesliga-final-eighteen-tier-v3.mjs";
import {historicalUclTiers} from "./ucl-tier-v3.mjs";
import {verifiedBundesliga0508WorldSnapshotTiers} from "./bundesliga-2005-2008-tier-v3.mjs";
import {verifiedBundesliga0205WorldSnapshotTiers} from "./bundesliga-2002-2005-tier-v3.mjs";
// Temporary, strictly scoped snapshot bridge for PL tier v3.
// Remove/retire the marker when the separate World integration updates its source snapshot.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {verifiedBundesligaWorldSnapshotTiers} from "./bundesliga-2008-2011-tier-v3.mjs";
import {verifiedSerieA2326WorldSnapshotTiers} from "./seriea-2023-2026-tier-v3.mjs";
import {verifiedSerieA2023WorldSnapshotTiers} from "./seriea-2020-2023-tier-v3.mjs";
import {verifiedSerieA1114WorldSnapshotTiers} from "./seriea-2011-2014-tier-v3.mjs";
import {verifiedSerieA0811WorldSnapshotTiers} from "./seriea-2008-2011-tier-v3.mjs";
import {verifiedSerieA0508WorldSnapshotTiers} from "./seriea-2005-2008-tier-v3.mjs";
import {verifiedSerieA9902WorldSnapshotTiers} from "./seriea-1999-2002-tier-v3.mjs";
import {verifiedLaLiga2326WorldSnapshotTiers} from "./laliga-2023-2026-tier-v3.mjs";
import {verifiedLaLiga2023WorldSnapshotTiers} from "./laliga-2020-2023-tier-v3.mjs";
import {verifiedLaLiga1114WorldSnapshotTiers} from "./laliga-2011-2014-tier-v3.mjs";
import {verifiedLaLiga0811WorldSnapshotTiers} from "./laliga-2008-2011-tier-v3.mjs";
import {verifiedLaLiga1417WorldSnapshotTiers} from "./laliga-2014-2017-tier-v3.mjs";
import {verifiedLaLiga9902WorldSnapshotTiers} from "./laliga-1999-2002-tier-v3.mjs";
import {verifiedLaLiga0205WorldSnapshotTiers} from "./laliga-2002-2005-tier-v3.mjs";
import {verifiedPL2023WorldSnapshotTiers} from "./verify-pl-2023-2026-tier-v3.mjs";
import {verifiedPL2014WorldSnapshotTiers} from "./verify-pl-2014-2017-tier-v3.mjs";
import {verifiedPL2017WorldSnapshotTiers} from "./verify-pl-2017-2020-tier-v3.mjs";
import {verifiedPL2011WorldSnapshotTiers} from "./verify-pl-2011-2014-tier-v3.mjs";
const read = p => JSON.parse(readFileSync(p,"utf8"));
const allowed=new Set(["S","A+","A","A-","B+","B","B-","C+","C","C-","D"]);
const top=t=>["S","A+","A","A-"].includes(t);
const scoped=["1999-00","2000-01","2001-02"];
export function deferredWorldSourceTiers() {
  const out=new Map();
  for(const season of scoped){
    const file="data/premierleague-"+season+".json", doc=read(file);
    const marker=doc.meta.competitionTierReclassificationV3;
    if(marker?.status!=="judgments_applied_world_sync_deferred") continue;
    const audit="audit/competition-tier-v3/premierleague-"+season+".json";
    assert.equal(marker.source,audit);
    const ledger=read(audit);
    assert.equal(ledger.status,"APPLIED_PENDING_WORLD_SYNC");
    assert.equal(ledger.season,season);
    assert.equal(ledger.baseCommitSha,marker.baseCommitSha);
    assert.equal(ledger.rows.length,doc.players.length);
    assert.equal(ledger.stats.hold,0);
    const rows=new Map(ledger.rows.map(r=>[r.id,r]));
    assert.equal(rows.size,doc.players.length);
    const keys=new Set();
    for(const p of doc.players){
      const q=rows.get(p.id);
      assert.ok(q && ["JUDGED","LINKED_TRANSFER"].includes(q.status));
      assert.equal(p.club,q.club);assert.equal(p.position,q.position);
      assert.equal(p.tier,q.newTier);assert.equal(p.rank,q.proposedRank);
      assert.ok(allowed.has(q.oldTier)&&allowed.has(q.newTier));
      const key=[file,p.id,p.club].join("\t");
      assert.ok(!keys.has(key));keys.add(key);
      if(q.oldTier!==q.newTier)out.set(key,q.oldTier);
    }
    const deltas=ledger.rows.filter(q=>top(q.oldTier)!==top(q.newTier));
    assert.equal(ledger.sourceEligibilityDeltas.length,deltas.length);
    for(const q of deltas)assert.ok(ledger.sourceEligibilityDeltas.some(x=>x.id===q.id&&x.club===q.club&&x.oldTier===q.oldTier&&x.newTier===q.newTier&&x.action===(top(q.newTier)?"ADD":"REMOVE")));
  }
  for(const [key,tier] of verifiedPL2014WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedPL2017WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedPL2011WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedPL2023WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLaLiga0205WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLaLiga9902WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLaLiga1417WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLaLiga0811WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLaLiga1114WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLaLiga2023WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLaLiga2326WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedSerieA9902WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedSerieA0508WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedSerieA0811WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedSerieA1114WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedSerieA2023WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedSerieA2326WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedBundesliga0205WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedBundesliga0508WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedBundesligaWorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of historicalUclTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedBundesligaFinalWorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLigue1WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedPL2008WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedPL2020WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedSerieA0205WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedSerieA1417WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedSerieA1720WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLaLiga1720WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of historicalUelTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  for(const [key,tier] of verifiedLaLiga0508WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}
  return out;
}
