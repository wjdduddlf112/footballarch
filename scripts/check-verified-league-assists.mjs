import {readFileSync} from "node:fs";
import {task04AssistLedgerNames} from "./read-task04-assist-ledgers.mjs";

const directory = new URL("../audit/", import.meta.url);
const changes = task04AssistLedgerNames(directory).flatMap(file =>
  JSON.parse(readFileSync(new URL(file, directory))).assistsChanges);
const evidence = new Map(changes.filter(row => row.leagueAssistProvider)
  .map(row => [row.edition + ":" + row.id, row]));

export function verifiedTask04LeagueAssist(player, edition) {
  const row = evidence.get(edition + ":" + player.id);
  return Boolean(row && row.club === player.club && Number.isInteger(player.leagueAssists) &&
    player.leagueAssists >= 0 && player.leagueAssists === row.fields.assists &&
    player.leagueAssistProvider === row.leagueAssistProvider && player.leagueAssistSource === row.leagueAssistSource &&
    Object.values(row.provenance).some(proof =>
      proof.values.assists === player.leagueAssists && proof.source === player.leagueAssistSource) &&
    player.sources?.includes(player.leagueAssistSource));
}
