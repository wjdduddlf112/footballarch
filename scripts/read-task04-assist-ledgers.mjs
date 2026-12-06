import {existsSync, readdirSync} from "node:fs";

export function task04AssistLedgerNames(directory) {
  return existsSync(directory) ? readdirSync(directory)
    .filter(file => /^task04-assists-formations(?:-[a-z0-9-]+)?\.json$/.test(file))
    .sort() : [];
}
