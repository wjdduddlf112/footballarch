import {verifyWorldCollectionV3} from "./verify-world-collection-v3.mjs";
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from "node:fs";
import {gzipSync,gunzipSync} from "node:zlib";
import {normalizeName,normalizeTier} from "../assets/archive.mjs";
import {aggregateWorld} from "../assets/hall-of-fame.mjs";

const root = new URL("../",import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path,root)));
const world = read("data/world-index.json");
if (world.meta.worldCollectionV3) {
  // The 2.1.0 evidence files remain historical and may not be regenerated from v3.
  const result = verifyWorldCollectionV3(world);
  console.log(JSON.stringify({worldCollectionV3:result,historicalEvidence:"preserved"}));
  process.exit(0);
}
const historicalReviews = read("audit/world-performance-case-reviews-2-1-0.json");
// Historical comparison-review IDs predate the canonical World candidate identities.
// Preserve all seven original cases and their sources; the final independent evaluation supersedes their provisional ratings.
const reviewIdentityMap = {
  "world-nigelmartyn-1966-08-11":"p-e1382c3ff7f40f3e78f4",
  "world-guillaumewarmuz-1970-05-22":"p-a86030bf9f6f61582999",
  "world-thiagomotta-1982-08-28":"p-24e658fa9a9f9909d42f",
  "world-martinzubimendi-1999-02-02":"p-e93a38833f3815cb2a2a",
  "world-aurelientchouameni-2000-01-27":"p-a6eecbd6690a1c5528aa"
};
const finalIntegrated = Boolean(world.meta.finalIntegration);
const reviews = Object.fromEntries(Object.entries(historicalReviews).map(([season,rows]) => [season,
  Object.fromEntries(Object.entries(rows).map(([id,review]) => {
    const canonical = finalIntegrated ? reviewIdentityMap[id] || id : id;
    if (canonical !== id && world.players[canonical]?.born !== id.slice(-10)) throw new Error("Historical review identity mismatch: " + id);
    return [canonical, {...review, historicalPlayerId:id, supersededByFinalEvaluation:finalIntegrated}];
  }))
]));
const ratings = JSON.parse(gunzipSync(readFileSync(new URL("data/world-candidate-ratings.json.gz",root))));
const profiles = Object.assign({},...readdirSync(new URL("data/players/profiles",root))
  .filter(file => file.endsWith(".json")).map(file => read("data/players/profiles/" + file)));
const redirects = read("data/players/redirects.json");
const keyFor = (name,born) => born ? normalizeName(name) + "|" + born : null;
const identities = new Map();
for (const profile of Object.values(profiles)) {
  for (const name of new Set([profile.nameOriginal,...profile.aliases])) {
    const key = keyFor(name,profile.born);
    if (!key) continue;
    if (!identities.has(key)) identities.set(key,new Set());
    identities.get(key).add(profile.id);
  }
}

const eligibleTiers = new Set(["S","A+","A","A-"]);
const clubRecord = record => record.competition !== "worldcup";
const winning = aggregateWorld(world);
const summary = Object.create(null);
const evidence = Object.create(null);
const compactRecord = ({competition,season,sourceId,teamId,position,tier,stats,source}) =>
  ({competition,season,sourceId,teamId,position,tier,stats,...(source ? {source} : {})});

for (const [season,rows] of Object.entries(ratings.seasons).sort(([a],[b]) => a.localeCompare(b))) {
  const candidates = new Set(), year = Number(season.slice(0,4)), counters = {
    ratings:rows.length,publishedReview:0,comparisonEstimates:0,linkedIdentities:0,eligibleSeasonEvidence:0,
    estimatesWithSeasonEvidence:0,estimatesWithReference:0,estimatesWithNoLinkedIdentity:0,
    reviewedIndependentlyInThisAudit:0,sourceEligibleNotInRatings:0
  };
  evidence[season] = rows.map(([id,position,tier,rank,confidence]) => {
    const person = ratings.players[id], official = profiles[world.playerAliases?.[id]?.playerId || id];
    const identity = identities.get(keyFor(person?.[1],ratings.identityEvidence?.[id]?.born || person?.[2]));
    const profile = official || profiles[redirects[id]] || (identity?.size === 1 ? profiles[[...identity][0]] : undefined);
    if (profile) {
      candidates.add(profile.id);
      counters.linkedIdentities++;
    }
    const clubRecords = profile?.records.filter(clubRecord) || [];
    const current = clubRecords.filter(record => record.season === season);
    const earlier = clubRecords.filter(record => {
      const offset = year - Number(record.season.slice(0,4));
      return offset === 1 || offset === 2;
    });
    const qualified = current.some(record => eligibleTiers.has(normalizeTier(record.tier)));
    if (qualified) counters.eligibleSeasonEvidence++;
    const review = reviews[season]?.[id];
    if (review) {
      if (!profile || (!confidence && !finalIntegrated) || !review.sources?.length || !review.sources.every(url => /^https:\/\//.test(url))) {
        throw new Error("Invalid comparative review source evidence: " + season + " " + id);
      }
      counters.reviewedIndependentlyInThisAudit++;
    }
    if (confidence) {
      counters.comparisonEstimates++;
      if (current.length) counters.estimatesWithSeasonEvidence++;
      if (current.some(record => record.source)) counters.estimatesWithReference++;
      if (!profile) counters.estimatesWithNoLinkedIdentity++;
    } else counters.publishedReview++;
    return {id,profile:profile?.id,season,position,tier,rank,method:confidence ? "comparison_estimate" : "published_review",
      confidence,qualified,...(review ? {review} : {}),current:current.map(compactRecord),earlier:earlier.map(compactRecord)};
  });
  const unassessed = Object.values(profiles).filter(profile => !candidates.has(profile.id) && profile.records.some(record =>
    clubRecord(record) && record.season === season && eligibleTiers.has(normalizeTier(record.tier))));
  counters.sourceEligibleNotInRatings = unassessed.length;
  evidence[season] = {candidates:evidence[season],unassessed:unassessed.map(profile => profile.id).sort()};
  summary[season] = counters;
}

const total = Object.fromEntries(Object.keys(Object.values(summary)[0]).map(key =>
  [key,Object.values(summary).reduce((n,row) => n + row[key],0)]));
const reviewCount = Object.values(reviews).reduce((count,rows) => count + Object.keys(rows).length,0);
if (total.reviewedIndependentlyInThisAudit !== reviewCount) throw new Error("Unmatched independent reviews");
const blocks = {};
for (const [season,counts] of Object.entries(summary)) {
  const slot = Math.floor((Number(season.slice(0,4)) - 1999)/9) + 1;
  blocks[slot] ??= {ratings:0,comparisonEstimates:0,eligibleSeasonEvidence:0,reviewedIndependentlyInThisAudit:0,sourceEligibleNotInRatings:0};
  for (const key of Object.keys(blocks[slot])) blocks[slot][key] += counts[key];
}
const output = new URL("audit/",root);
mkdirSync(output,{recursive:true});
const policy = {
  world:"current_season",
  previousSeasons:"Archive evidence listed separately for context; not attributed as World rating or default scores.",
  source:"docs/WORLD_ARCHIVE_SCHEMA.md",
  competition:"60/30/10 three-season policy documented for domestic and UEFA competition evaluations."
};
writeFileSync(new URL("world-candidate-evidence-2-1-0.json.gz",output),gzipSync(JSON.stringify(evidence) + "\n",{level:9}));
writeFileSync(new URL("world-candidate-evidence-summary-2-1-0.json",output),JSON.stringify({
  policy,total,blocks,seasons:summary,worldClass:winning.summary.worldClassSelections,bestXi:winning.summary.bestXiSelections,hall:winning.inducted.length
},null,2) + "\n");
console.log(JSON.stringify({total,blocks,worldClass:winning.summary.worldClassSelections,bestXi:winning.summary.bestXiSelections,hall:winning.inducted.length}));
