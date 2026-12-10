import {readFileSync} from 'node:fs';
import {verifyLigue1Season} from './verify-ligue1-live.mjs';
const data=JSON.parse(readFileSync(new URL('../data/ligue1-2006-07.json',import.meta.url)));
if(data.meta.status==='approved')await verifyLigue1Season('2006-07',124,data.qualifiers.length,data.standings.length);
else await import('./verify-ligue1-2006-07-browser-legacy-draft.mjs');
