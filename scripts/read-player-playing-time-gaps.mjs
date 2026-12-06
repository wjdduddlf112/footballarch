import { readdirSync, readFileSync } from "node:fs";
import { playerStats } from "../assets/archive.mjs";

const root = new URL("../data/", import.meta.url);
const gaps = [];
for (const file of readdirSync(root).filter(name => /^(?:[a-z0-9]+-\d{4}-\d{2}|worldcup-\d{4})\.json$/.test(name))) {
  const season = JSON.parse(readFileSync(new URL(file, root)));
  for (const p of season.players || []) {
    const stats = playerStats(p, season, file.split("-")[0]);
    const fields = [];
    if (stats.minutes == null) fields.push("minutes");
    if (p.position === "GK" && stats.goalsConceded == null) fields.push("goalsConceded");
    if (fields.length) gaps.push({ file, fields, p, stats });
  }
}
process.stdout.write(JSON.stringify(gaps) + "\n");
