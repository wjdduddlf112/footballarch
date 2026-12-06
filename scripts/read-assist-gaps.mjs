import {readdirSync, readFileSync} from "node:fs";
import {playerStats} from "../assets/archive.mjs";

const root = new URL("../data/", import.meta.url);
const result = {};
for (const file of readdirSync(root).filter(name => /^(?:[a-z0-9]+-\d{4}-\d{2}|worldcup-\d{4})\.json$/.test(name))) {
  const edition = JSON.parse(readFileSync(new URL(file, root)));
  const gaps = [];
  for (const player of edition.players || []) {
    const stats = playerStats(player, edition, file.split("-")[0]);
    if (stats.assists != null) continue;
    const {id, club, born, name, nameOriginal, originalName} = player;
    gaps.push({id, club, born, names: [...new Set([name, nameOriginal, originalName].filter(Boolean))], stats});
  }
  result[file.slice(0, -5)] = {total: edition.players?.length || 0, gaps};
}
console.log(JSON.stringify(result));
