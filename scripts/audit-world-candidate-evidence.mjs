import {mkdirSync,readFileSync,readdirSync,writeFileSync} from "node:fs";
import {gzipSync,gunzipSync} from "node:zlib";
import {normalizeName,normalizeTier} from "../assets/archive.mjs";
import {aggregateWorld} from "../assets/hall-of-fame.mjs";

const root = new URL("../",import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path,root)));
const world = read("data/world-index.json");
const reviews = read("audit/world-performance-case-reviews-2-1-0.json");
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
    const review = world.seasons[season].independentEvaluation ? undefined : reviews[season]?.[id];
    if (review) {
      if (!profile || !confidence || !review.sources?.length || !review.sources.every(url => /^https:\/\//.test(url))) {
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
const reviewCount = Object.entries(reviews).reduce((count,[season,rows]) => count + (world.seasons[season].independentEvaluation ? 0 : Object.keys(rows).length),0);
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
  policy,total,blocks,seasons:summary,worldClass:winning.summary.worldClassSelections,bestXi:winning.summary.bestXiSelections,hall:world.meta.hallOfFameSnapshot?.result.inducted.length ?? winning.inducted.length
},null,2) + "\n");
console.log(JSON.stringify({total,blocks,worldClass:winning.summary.worldClassSelections,bestXi:winning.summary.bestXiSelections,hall:winning.inducted.length}));
