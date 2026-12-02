import {readFileSync, readdirSync, writeFileSync} from "node:fs";
import {managerCompetitionRecords} from "../assets/manager-data.mjs";

const root = new URL("../data/",import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path,root)));
const master = read("manager-master.json");
const assessments = read("manager-assessments.json");
const entries = Object.fromEntries(Object.keys(master).sort().map(id => [id,[]]));
const editions = {};
for (const file of readdirSync(new URL("managers/",root)).filter(name => /^(?:worldcup-\d{4}|[a-z0-9]+-\d{4}-\d{2})\.json$/.test(name)).sort()) {
  const edition = read("managers/" + file), key = file.slice(0,-5);
  const evaluations = new Map((assessments.editions[key]?.rankings || []).map(row => [row.team + ":" + row.id,row]));
  editions[key] = {
    competition:edition.competition, season:edition.season, coveredMatches:edition.matches.length,
    expectedMatches:edition.expectedMatches ?? edition.matches.length, source:edition.source
  };
  for (const record of managerCompetitionRecords(edition)) {
    if (!Object.hasOwn(entries,record.id)) throw new Error("Missing manager " + record.id);
    const assessment = evaluations.get(record.team + ":" + record.id);
    entries[record.id].push({...record,competition:edition.competition,season:edition.season,
      ...(assessment ? {assessment} : {})});
  }
}
for (const records of Object.values(entries)) records.sort((a,b) => b.firstMatch.localeCompare(a.firstMatch) ||
  a.competition.localeCompare(b.competition) || a.team.localeCompare(b.team));
writeFileSync(new URL("managers/index.json",root),JSON.stringify({editions,records:entries}) + "\n");
writeFileSync(new URL("managers/coverage.json",root),JSON.stringify(Object.fromEntries(
  Object.entries(editions).map(([key,edition]) => [key,edition.coveredMatches]))) + "\n");
console.log(Object.keys(editions).length + " editions, " + Object.values(entries).filter(rows => rows.length).length + " managers");
