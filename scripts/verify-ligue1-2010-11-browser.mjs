import {readFileSync} from 'node:fs';
import {verifyLigue1Season} from './verify-ligue1-live.mjs';
const data=JSON.parse(readFileSync(new URL('../data/ligue1-2010-11.json',import.meta.url)));
await verifyLigue1Season('2010-11',115,data.qualifiers.length,data.standings.length);
