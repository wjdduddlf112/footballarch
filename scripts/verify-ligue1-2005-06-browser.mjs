import {readFileSync} from 'node:fs';
import {verifyLigue1Season} from './verify-ligue1-live.mjs';
const data=JSON.parse(readFileSync(new URL('../data/ligue1-2005-06.json',import.meta.url)));
if(data.meta.status==='approved')await verifyLigue1Season('2005-06',143,data.qualifiers.length,data.standings.length);
else await import('./verify-ligue1-2005-06-browser-legacy-draft.mjs');
