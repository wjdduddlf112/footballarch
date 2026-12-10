import {readFileSync} from 'node:fs';
import {verifyLigue1Season} from './verify-ligue1-live.mjs';
const data=JSON.parse(readFileSync(new URL('../data/ligue1-2025-26.json',import.meta.url)));
if(data.meta.status==='approved')await verifyLigue1Season('2025-26',135,data.qualifiers.length,data.standings.length);
else await import('./verify-ligue1-2025-26-browser-legacy-draft.mjs');
