import {readFileSync} from 'node:fs';
import {verifyLigue1Season} from './verify-ligue1-live.mjs';
const data=JSON.parse(readFileSync(new URL('../data/ligue1-2011-12.json',import.meta.url)));
if(data.meta.status==='approved')await verifyLigue1Season('2011-12',115,data.qualifiers.length,data.standings.length);
else await import('./verify-ligue1-2011-12-browser-legacy-draft.mjs');
