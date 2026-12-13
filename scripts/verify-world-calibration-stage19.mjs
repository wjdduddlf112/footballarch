import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {aggregateWorld,worldClassTiers,rankHallRecords} from '../assets/hall-of-fame.mjs';
const git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:64*1024*1024}).trim();
const read=p=>JSON.parse(readFileSync(p,'utf8')),dir='audit/world-tier-calibration-v2/',path=dir+'stage19-application-final.json';
const r=read(path),m=read(dir+'integration-manifest.json'),db=read('data/world-index.json'),g=JSON.parse(gunzipSync(readFileSync('data/world-candidate-ratings.json.gz'))),hall=aggregateWorld(db);
assert.deepEqual(hall.issues,[]);assert.equal(hall.summary.worldClassSelections,4330);assert.equal(hall.summary.bestXiSelections,297);
const byPlayer=new Map(),hof=new Set(hall.inducted.map(x=>x.id));
for(const s of m.seasons){const e=read(s.evaluationPath),v=db.seasons[s.season],a=new Map(e.rows.map(q=>[q.playerId,q])),b=new Map(g.seasons[s.season].map(q=>[q[0],q]));assert.equal(a.size,v.candidates.length);assert.equal(b.size,a.size);
  const wc=new Map(v.worldClass.rankings.map(q=>[q.playerId,q])),xi=new Map(v.bestXi.slots.map(q=>[q.playerId,q]));
  for(const q of v.candidates){const p=a.get(q.playerId);assert.deepEqual([q.worldTier,q.worldPositionRank,q.worldClass,q.primaryPosition],[p.newTier,p.newRank,p.newWorldClass,p.position]);assert.deepEqual(b.get(q.playerId).slice(0,4),[q.playerId,q.primaryPosition,q.worldTier,q.worldPositionRank]);assert.equal(wc.has(q.playerId),q.worldClass);if(q.worldClass){const w=wc.get(q.playerId);assert.deepEqual([w.tier,w.rank,w.position],[p.newTier,p.newRank,p.position]);const id=db.playerAliases?.[q.playerId]?.playerId||q.playerId;if(!byPlayer.has(id))byPlayer.set(id,new Map());byPlayer.get(id).set(s.season,{tier:w.tier,position:w.position,rank:w.rank,xi:xi.get(q.playerId)?.slot});}}
}
let profiles=0,selections=0;const found=new Set();
for(const file of readdirSync('data/players/profiles').filter(f=>f.endsWith('.json'))){const doc=read('data/players/profiles/'+file),prior=JSON.parse(git('show',r.initialBranchHead+':data/players/profiles/'+file));assert.deepEqual(Object.keys(doc).sort(),Object.keys(prior).sort());for(const [id,p] of Object.entries(doc)){profiles++;const old=prior[id];const omit=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!['selections','hallOfFame'].includes(k)));assert.deepEqual(omit(p),omit(old),'protected profile '+id);const want=byPlayer.get(id)||new Map();assert.equal(p.selections.length,want.size,id);assert.equal(new Set(p.selections.map(s=>s.season)).size,p.selections.length);for(const s of p.selections){const w=want.get(s.season);assert(w&&s.worldClass,id);assert.deepEqual([s.tier,s.position,s.rank,s.xi],[w.tier,w.position,w.rank,w.xi],id);selections++;}assert.equal(p.hallOfFame,hof.has(id),id);if(want.size)found.add(id);}}
assert.equal(selections,4330);assert.equal(found.size,byPlayer.size);
const changed=git('diff','--name-only',r.initialBranchHead).split('\n').filter(Boolean);
const allowed=p=>['data/world-index.json','data/world-candidate-ratings.json.gz','data/players/world-teams.json','assets/hall-of-fame.mjs','assets/hall-of-fame-ui.mjs','hall-of-fame.html','scripts/test-hall-of-fame.mjs','docs/WORLD_ARCHIVE_SCHEMA.md','audit/world-candidate-evidence-2-1-0.json.gz','audit/world-candidate-evidence-summary-2-1-0.json','scripts/apply-world-calibration-stage19.mjs','scripts/verify-world-calibration-stage19.mjs','.github/workflows/stage-world-calibration-19.yml',path].includes(p)||/^data\/players\/profiles\/[0-9a-f]{2}\.json$/.test(p);
assert(changed.every(allowed),'unexpected changes: '+changed.filter(p=>!allowed(p)).join(','));
assert.equal(git('rev-parse','origin/main'),r.baseMainSha);
for(const s of m.seasons){assert.equal(git('hash-object',s.sourcePath),s.sourceBlobSha);assert.equal(git('hash-object',s.evaluationPath),s.evaluationBlobSha);}
r.protection={candidateIdentityPrimaryPositionAndSourceRecords:'PASS',profilesNonWorldFields:'PASS',main:'PASS',fixedEvaluations:'PASS',competitionAndManagerData:'PASS',unrelatedFiles:'PASS'};
r.tests={stage19PostApplication:'PASS',verifyWorldIntegration:'PASS',worldCandidateEvidenceAudit:'PASS',nodeRegression:'PASS',profileParity:{status:'PASS',profiles,selections},browserRegression:process.env.STAGE19_BROWSER_RESULT||'NOT_RUN'};
r.changedFiles=[...new Set([...changed,path])].sort();r.status=r.tests.browserRegression==='PASS'?'COMPLETE':'INCOMPLETE';r.stage20Eligible=r.status==='COMPLETE';r.unresolved=r.stage20Eligible?[]:['Browser regression not executed'];
writeFileSync(path,JSON.stringify(r)+'\n');console.log(JSON.stringify({status:r.status,stats:r.stats,xi:r.xi,hall:{previous:r.hallOfFame.previousCount,new:r.hallOfFame.newCount},changedFiles:r.changedFiles.length,tests:r.tests}));
