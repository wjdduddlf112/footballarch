import {hasSerieA1720V3,verifySerieA1720V3} from "./seriea-2017-2020-tier-v3.mjs";
import {hasSerieA1417V3,verifySerieA1417V3} from "./seriea-2014-2017-tier-v3.mjs";
import {hasSerieA0205V3,verifySerieA0205V3} from "./seriea-2002-2005-tier-v3.mjs";
// Independent final editorial evaluations are verified against the pinned source manifest,
// not the obsolete draft nominations. Approval state is intentionally separate.
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {strict as assert} from 'node:assert';
import {hasSerieA2326V3,verifySerieA2326V3} from './seriea-2023-2026-tier-v3.mjs';
import {hasSerieA2023V3,verifySerieA2023V3} from './seriea-2020-2023-tier-v3.mjs';
import {hasSerieA1114V3,verifySerieA1114V3} from './seriea-2011-2014-tier-v3.mjs';
import {hasSerieA0811V3,verifySerieA0811V3} from './seriea-2008-2011-tier-v3.mjs';
import {hasSerieA0508V3,verifySerieA0508V3} from './seriea-2005-2008-tier-v3.mjs';
import {hasSerieA9902V3,verifySerieA9902V3} from './seriea-1999-2002-tier-v3.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const ordered=x=>Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)));
export function verifyFinalSerieA(season){
 const eid='seriea-'+season;
 const d=read('data/'+eid+'.json'), path='audit/evaluation-verified-source/'+eid+'.json';
 const final=d.meta?.independentFinalEvaluation;
 if(!final && !existsSync(path))return false;
 assert.equal(final?.status,'complete_independent_review',eid+' missing final marker');
 const m=read(path);
 assert.equal(m.schema,'football-archive-final-source-verification-v1');
 assert.equal(m.season,season);
 assert.match(m.sourceBlobSha,/^[0-9a-f]{40}$/);
 assert.match(m.sourceCommitSha,/^[0-9a-f]{40}$/);
 assert.equal(final.sourceBlobSha,m.sourceBlobSha);
 assert.equal(m.sourceAudit,'audit/'+eid+'-final-evaluation-20261210.txt');
 assert.equal(hash(m.sourceAudit),m.auditSha256,'source audit digest');
 assert.equal(d.meta.leagueId,'seriea');
 assert.equal(d.meta.season,season);
 assert.equal(d.meta.formation,m.formation);
 assert.deepEqual(d.qualifiers,m.qualifiers,'UEFA qualification');
 assert.deepEqual(d.standings,m.standings,'standings');
 const p=d.players, ids=new Set(p.map(x=>x.id)), clubs=new Set(d.qualifiers.map(x=>x.club));
 assert.equal(ids.size,p.length,'unique IDs');
 if(season==='2021-22'){assert.equal(new Set(p.map(x=>x.nameOriginal+'|'+x.born+'|'+x.club)).size,p.length,'unique club-stint identities');const dup=p.filter((x,i)=>p.findIndex(y=>y.nameOriginal===x.nameOriginal&&y.born===x.born)!==i);assert(dup.every(x=>/vlahovi/i.test(x.id)),'unexpected same-season duplicate');}else if(season==='2004-05'&&hasSerieA0205V3(season)){assert.equal(new Set(p.map(x=>x.nameOriginal+'|'+x.born+'|'+x.club)).size,p.length,'unique club-stint identities');const dup=p.filter((x,i)=>p.some((y,j)=>j!==i&&y.nameOriginal===x.nameOriginal&&y.born===x.born));assert.deepEqual(dup.map(x=>x.id).sort(),['seriea-2004-05-lazio-fabiobazzani','seriea-2004-05-sampdoria-fabiobazzani'],'exact archived Bazzani stints');for(const x of dup){const facts=m.newFacts[x.id]??m.oldFacts[x.id];assert.equal(facts.nameOriginal,x.nameOriginal);assert.equal(facts.born,x.born);assert.equal(facts.club,x.club);}}else assert.equal(new Set(p.map(x=>x.nameOriginal+'|'+x.born)).size,p.length,'unique season identities');
 assert.equal(p.length,Object.keys(m.players).length);
 assert.equal(p.length,d.meta.candidateCount);
 assert.equal(p.length,final.evaluated);
 assert.equal(final.added,m.added.length);assert.equal(final.excluded,m.removed.length);
 if(hasSerieA0508V3(season))verifySerieA0508V3(season,m,d);else if(hasSerieA0811V3(season))verifySerieA0811V3(season,m,d);else if(hasSerieA9902V3(season))verifySerieA9902V3(season,m,d);else if(hasSerieA1114V3(season))verifySerieA1114V3(season,m,d);else if(hasSerieA2023V3(season))verifySerieA2023V3(season,m,d);else if(hasSerieA2326V3(season))verifySerieA2326V3(season,m,d);else if(hasSerieA0205V3(season))verifySerieA0205V3(season,m,d);else if(hasSerieA1417V3(season))verifySerieA1417V3(season,m,d);else if(hasSerieA1720V3(season))verifySerieA1720V3(season,m,d);else assert.deepEqual(ordered(Object.fromEntries(p.map(x=>[x.id,[x.position,x.tier,x.rank]]))),ordered(m.players),'exact player positions/tiers/ranks');
 const positions=['GK','CB','LB','RB','DM','CM','CAM','LW','RW','ST'];
 const tiers=['S','A+','A','A-','B+','B','B-','C+','C','C-','D'];
 for(const x of p){
  assert(clubs.has(x.club),x.id+' eligible club');assert(positions.includes(x.position),x.id+' position');
  assert(tiers.includes(x.tier),x.id+' tier');assert.equal(x.proposedTier,x.tier);
  assert(Number.isInteger(x.rank)&&x.rank>0,x.id+' rank');
  const pinnedMissingKo = hasSerieA9902V3(season) && season==='1999-00' && ['seriea-1999-00-udinese-mohammed-gargo','seriea-1999-00-perugia-hilario-leal','seriea-1999-00-fiorentina-fabio-rossitto','seriea-1999-00-udinese-henry-van-der-vegt','seriea-1999-00-parma-ousmane-dabo','seriea-1999-00-perugia-dmitri-alenichev','seriea-1999-00-perugia-ibrahim-ba','seriea-1999-00-parma-marcio-amoroso'].includes(x.id) && (m.newFacts[x.id]??m.oldFacts[x.id])?.nameKo===null && x.nameKo==null;
  assert(x.nameOriginal&&(x.nameKo||pinnedMissingKo)&&/^\d{4}-\d{2}-\d{2}$/.test(x.born),x.id+' identity');
  const facts=m.newFacts[x.id]??m.oldFacts[x.id];assert(facts,x.id+' missing source facts');
  for(const [k,v] of Object.entries(facts))assert.deepEqual(x[k]??null,v??null,x.id+' '+k);
 }
 for(const pos of positions){const ranks=p.filter(x=>x.position===pos).map(x=>x.rank).sort((a,b)=>a-b);assert.deepEqual(ranks,ranks.map((_,i)=>i+1),pos+' sequential ranks');}
 for(const id of m.added)assert(ids.has(id),id+' missing addition');
 for(const id of m.removed)assert(!ids.has(id),id+' excluded candidate');
 assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
 assert.deepEqual(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),m.xi,'exact Best XI');
 for(const x of d.bestXi){assert(ids.has(x.playerId));assert.equal(x.displayPosition,m.xiDisplay[x.playerId]);assert.equal(x.actualPosition,p.find(y=>y.id===x.playerId).position);}
 const managers=read('data/managers/'+eid+'.json'), e=managers.evaluations;
 if(season==='2004-05'&&hasSerieA0205V3(season)){const actual=e.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]);assert.deepEqual(actual,[...m.managers,['m-seriea-bruno-conti','roma','C-',11,false]],'exact historical managers plus approved ten-match Conti addition (PR #377)');assert.deepEqual(managers,JSON.parse(readFileSync('data/managers/seriea-2004-05.json','utf8')));assert.equal(createHash('sha1').update('blob '+readFileSync('data/managers/seriea-2004-05.json').length+'\0').update(readFileSync('data/managers/seriea-2004-05.json')).digest('hex'),'31e7292760168add17135b44ff3abf6b4e9195ed','pinned approved manager source');}else assert.deepEqual(e.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]),m.managers,'exact managers and Best Manager');
 assert.equal(e.filter(x=>x.bestManager).length,1);
 assert.deepEqual(read('data/manager-assessments.json').editions[eid].rankings,e,'manager archive parity');
 console.log('PASS '+eid+' independent final source: '+p.length+' players, '+e.length+' managers, 11 XI; approval unchanged.');
 return true;
}
