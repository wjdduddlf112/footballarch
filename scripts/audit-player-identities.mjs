import {readFileSync, readdirSync, writeFileSync} from "node:fs";
import {ageAt, ageReference, archivedSelection, eligible, normalizeName, validDate} from "../assets/archive.mjs";
import {aggregateWorld} from "../assets/hall-of-fame.mjs";

const read = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url)));
const files = readdirSync(new URL("../data/", import.meta.url)).filter(name =>
  /^(?:(?:bundesliga|laliga|ligue1|premierleague|seriea|ucl|uel|uecl)-\d{4}-\d{2}|worldcup-\d{4})\.json$/.test(name)).sort();
const mergeShards = kind => Object.assign({}, ...readdirSync(new URL("../data/players/" + kind, import.meta.url))
  .sort().map(name => read("data/players/" + kind + "/" + name)));
const profiles = mergeShards("profiles");
const links = mergeShards("aliases");
const master = read("data/player-master.json");
const careers = read("data/early-careers.json");
const world = read("data/world-index.json");
const groups = () => new Map();
const add = (map, key, item) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(item);
};
const distinct = values => [...new Set(values)];
const sameDayTeam = groups(), sameDaySeason = groups(), sharedBirth = groups(), byName = groups(), byIdentity = groups();
const dateMissing = [], unusualAge = [], unresolvedLinks = [], profileBirthMismatch = [], metadataPatterns = groups();
let raw = 0, eligibleRows = 0;

function scanPlayer({context, player, team, counted, reference}) {
  const {id, born, nameKo, position, nationality, birthEvidenceStatus} = player;
  const name = player.nameOriginal || player.originalName || player.name || "";
  const key = context + ":" + id;
  const row = {context,id,name,nameKo,born:born ?? null,team,position,nationality,birthEvidenceStatus,profile:links[key]};
  if (counted && !profiles[links[key]]) unresolvedLinks.push(key);
  const original = normalizeName(name);
  if (original) add(byName,original,row);
  if (nameKo && /\p{Script=Hangul}/u.test(nameKo)) add(byName,normalizeName(nameKo),row);
  if (birthEvidenceStatus) add(metadataPatterns,context + "|" + birthEvidenceStatus,row);
  if (validDate(born)) {
    if (original) add(byIdentity,original + "|" + born,row);
    if (team) add(sameDayTeam,[context,team,born].join("|"),row);
    add(sameDaySeason,[context,born].join("|"),row);
    add(sharedBirth,born,row);
    const age = ageAt(born,reference);
    if (reference && (age == null || age < 15 || age > 45)) unusualAge.push({...row,age});
    if (row.profile && profiles[row.profile]?.born !== born) profileBirthMismatch.push(row);
  } else {
    dateMissing.push(row);
  }
}

for (const file of files) {
  const data = read("data/" + file), context = file.slice(0,-5);
  const competition = context.split("-")[0], season = data.meta.season || data.meta.year;
  const picks = new Set(archivedSelection(data).map(row => row.id));
  for (const player of data.players) {
    const counted = eligible(player) || picks.has(player.id);
    raw++;
    if (counted) eligibleRows++;
    scanPlayer({context,player,team:player.club,counted,reference:ageReference(competition,season,data.meta)});
  }
}
for (const [id,player] of Object.entries(world.players)) scanPlayer({context:"world",player:{...player,id},counted:true});
const dateTeam = [...sameDayTeam.values()].filter(v => distinct(v.map(r => normalizeName(r.name))).length > 1);
const worldSummary = aggregateWorld(world).summary;
const clusters = list => list.map(([key,rows]) => ({key,rows}));
const corrections = read("audit/player-identity-review.json");
const masterBirthMismatch = Object.entries(master).filter(([id,p]) => p.born && p.born !== profiles[id]?.born).map(([id]) => id);
const careerOrphans = Object.keys(careers).filter(id => !profiles[id]);
const report = {
  note:"Candidates require review. Shared dates, names, ages, positions and aliases cannot independently prove a correction.",
  summary:{seasonFiles:files.length,rawSeasonRows:raw,eligibleSeasonRows:eligibleRows,worldIdentities:Object.keys(world.players).length,
    profiles:Object.keys(profiles).length,masterEntries:Object.keys(master).length,earlyCareerEntries:Object.keys(careers).length,
    unknownBirth:dateMissing.length,sameTeamSameDate:dateTeam.length,unusualAge:unusualAge.length,unresolvedLinks:unresolvedLinks.length,
    priorSameNameGroups:corrections.conflictingOrMissingBirthDates.length,worldClass:worldSummary.worldClassSelections,
    worldBestXI:worldSummary.bestXiSelections,hall:worldSummary.inducted},
  sameTeamSameDate:dateTeam,
  seasonConcentrations:clusters([...sameDaySeason].filter(([,rows]) => distinct(rows.map(r => normalizeName(r.name))).length >= 4)),
  archiveConcentrations:[...sharedBirth].map(([born,rows]) => ({born,distinctNames:distinct(rows.map(r => normalizeName(r.name))).length}))
    .filter(r => r.distinctNames >= 6).sort((a,b) => b.distinctNames-a.distinctNames),
  conflictingOrMissing:clusters([...byName].filter(([,rows]) => distinct(rows.map(r => r.born)).length > 1)),
  sameNameAndBirthSplit:clusters([...byIdentity].filter(([,rows]) => distinct(rows.map(r => r.profile).filter(Boolean)).length > 1)),
  suspectMetadata:[...metadataPatterns].filter(([,rows]) => rows.length >= 4).map(([key,rows]) => ({
    key,rows:rows.length,dates:distinct(rows.map(r => r.born)).length
  })),
  dateMissing,unusualAge,unresolvedLinks,profileBirthMismatch,masterBirthMismatch,careerOrphans
};
if (process.argv[2]) writeFileSync(process.argv[2],JSON.stringify(report,null,2) + "\n");
console.log(JSON.stringify(report.summary));
