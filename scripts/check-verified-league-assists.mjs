import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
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

 // Approved Ligue 1 additions postdate the Task04 ledger. Validate their exact
 // archived decision, not a generic provider allowlist or an unverified new value.
 // This proves provenance to the pinned editorial source, not a fresh historical audit.
const ligue1FinalAuditBlobs = {
  "2011-12":"8ba431585eaf71809dc1d5506659fc9142d35544",
  "2012-13":"43e1e312e7b85a072c05a0252eae96b946061afe",
  "2013-14":"cb078b5cfe3286d70f1ca1237271a26d9a399cfc",
  "2016-17":"0b080f85e2c6d2b7deb8df2ae40b0cefabe7181f",
  "2017-18":"c423bd1f7df2db28aedf574f4d7364750ca42f02",
  "2019-20":"77dafd9f553d6d3181c0367383635bb75cfbefdd",
  "2020-21":"f785d99841ce4584ee54931df9b74687485b0115",
  "2021-22":"8bb46645560f80a8d7faef70c1d9b28146673feb",
  "2022-23":"05b7196979645b425c9a73d541773b0af56444bd",
  "2023-24":"a9d31e915d957b077308fa8b024938beab930ecd",
  "2024-25":"251e20d9917f053857b5d6f9ffdaa306a98ead33",
  "2025-26":"0f64ecd1467a80479dd72e5d1ab038516a32a903"
};
const finalAuditCache = new Map();
function finalAuditRows(season) {
  if (finalAuditCache.has(season)) return finalAuditCache.get(season);
  const filename = "ligue1-" + season + "-final-evaluation-20261210.txt";
  const raw = readFileSync(new URL(filename, directory));
  const blob = createHash("sha1").update("blob " + raw.length + "\0").update(raw).digest("hex");
  if (blob !== ligue1FinalAuditBlobs[season]) throw new Error("Final Ligue 1 audit blob mismatch: " + season);
  const content = raw.toString("utf8");
  if (!content.startsWith("STATUS: COMPLETE")) throw new Error("Final Ligue 1 audit not COMPLETE: " + season);
  const rows = new Map();
  for (const match of content.matchAll(/"id"\s*:\s*"([^"]+)"/g)) {
    const start = content.lastIndexOf("{", match.index);
    let depth=0, quoted=false, escaped=false;
    for(let i=start;i<content.length;i++){
      const ch=content[i];
      if(quoted){if(escaped)escaped=false;else if(ch==="\\")escaped=true;else if(ch==='"')quoted=false;continue;}
      if(ch==='"')quoted=true;
      else if(ch==="{")depth++;
      else if(ch==="}"&&--depth===0){
        let row;
        try { row=JSON.parse(content.slice(start,i+1)); } catch { break; }
        if(row.id===match[1] && Number.isInteger(row.leagueAssists) && row.leagueAssists>=0 && row.club && row.sources?.length){
          const list=rows.get(row.id)||[];list.push(row);rows.set(row.id,list);
        }
        break;
      }
    }
  }
  finalAuditCache.set(season,rows);
  return rows;
}
export function verifiedFinalLigue1LeagueAssist(player,edition) {
  const season=edition.slice("ligue1-".length);
  if(edition!=="ligue1-"+season || !ligue1FinalAuditBlobs[season] ||
    player.finalEvaluationSource!=="audit/ligue1-"+season+"-final-evaluation-20261210.txt" ||
    !Number.isInteger(player.leagueAssists) || player.leagueAssists<0) return false;
  return (finalAuditRows(season).get(player.id)||[]).some(row =>
    row.club===player.club && row.leagueAssists===player.leagueAssists &&
    (row.leagueAssistProvider??null)===(player.leagueAssistProvider??null) &&
    (row.leagueAssistSource??null)===(player.leagueAssistSource??null) &&
    row.sources.every(url=>/^https:\/\//.test(url)&&player.sources?.includes(url)) &&
    (!player.leagueAssistSource || row.sources.includes(player.leagueAssistSource)));
}
