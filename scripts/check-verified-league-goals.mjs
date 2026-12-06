import {readFileSync} from "node:fs";

const audit = JSON.parse(readFileSync(new URL("../audit/task02-player-statistics.json", import.meta.url)));
const knownGoals = new Map(
  audit.changes.filter(row => Number.isInteger(row.fields.goals) &&
    Object.values(row.provenance).some(source =>
      source.values.goals === row.fields.goals && source.source.startsWith("https://")
    )).map(row => [row.edition + ":" + row.id, row.fields.goals])
);

export function verifiedKeeperGoals(player, edition) {
  if (player.position !== "GK" || player.leagueGoals === null) return true;
  return Number.isInteger(player.leagueGoals) && player.leagueGoals >= 0 &&
    knownGoals.get(edition + ":" + player.id) === player.leagueGoals;
}
