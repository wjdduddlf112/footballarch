import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {aggregateWorld,worldClassTiers,worldTiers,rankHallRecords} from '../assets/hall-of-fame.mjs';
const main='890a3e61f5f9403571a43ef802babe3477460e65', fixed='c0aeced700601f6f2da8b535283c01087624dc15', dir='audit/world-tier-calibration-v2/';
const git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:128*1024*1024}).trim();
const read=p=>JSON.parse(readFileSync(p,'utf8')), old=p=>JSON.parse(git('show',main+':'+p));
const same=(a,b,msg)=>assert.deepEqual(a,b,msg);
const pins={'stage19-application-final.json':'2d0293bcc93c65082bc092d6081bd99084e50b09','integration-validation-final.json':'251b9930575dfe02201daa466e25f0ee8cb894ed','integration-manifest.json':'f76bc34db0104168fec487f7b42378899b8dd3b3','criteria-v2-approved.json':'de98461c36a69e2ba0a681a525d773c27642959f'};
for(const [p,sha] of Object.entries(pins))same(git('hash-object',dir+p),sha,p);
const manifest=read(dir+'integration-manifest.json'),report=read(dir+'stage19-application-final.json'),db=read('data/world-index.json'),prior=old('data/world-index.json');
same(report.status,'COMPLETE');same(report.stage20Eligible,true);same(manifest.seasons.length,27);same(Object.keys(db.seasons).sort(),manifest.seasons.map(s=>s.season).sort());
same(db.players,prior.players);same(db.playerAliases,prior.playerAliases);
const grades=JSON.parse(gunzipSync(readFileSync('data/world-candidate-ratings.json.gz'))), dist={}, selections=new Map();let candidates=0,wc=0,slots=0,groups=0;
for(const s of manifest.seasons){
  same(git('hash-object',s.sourcePath),s.sourceBlobSha);same(git('hash-object',s.evaluationPath),s.evaluationBlobSha);
  const v=db.seasons[s.season],p=prior.seasons[s.season],e=read(s.evaluationPath),byId=new Map(e.rows.map(q=>[q.playerId,q])),oldRows=new Map(p.candidates.map(q=>[q.playerId,q])),rating=new Map(grades.seasons[s.season].map(q=>[q[0],q])),source=read(s.sourcePath);
  same(v.candidates.length,s.candidateCount);same(byId.size,s.candidateCount);same(oldRows.size,s.candidateCount);same(rating.size,s.candidateCount);
  same(v.candidates.map(q=>q.playerId).sort(),[...byId.keys()].sort());same([...oldRows.keys()].sort(),[...byId.keys()].sort());same(source.candidates.map(q=>q.canonicalPlayerId).sort(),[...byId.keys()].sort());
  const w=new Map(v.worldClass.rankings.map(q=>[q.playerId,q])),xi=new Map(v.bestXi.slots.map(q=>[q.playerId,q])),g=new Map();
  same(w.size,v.worldClass.rankings.length);same(xi.size,11);same(new Set(v.bestXi.slots.map(q=>q.slot)).size,11);
  const rx=report.seasons.find(q=>q.season===s.season).xi;same(v.bestXi.formation,rx.afterFormation);same(v.bestXi.slots,rx.after);
  for(const q of v.candidates){
    const a=byId.get(q.playerId),o=oldRows.get(q.playerId),omit=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!['worldTier','worldPositionRank','worldClass'].includes(k)));
    same(omit(q),omit(o));same([q.primaryPosition,q.worldTier,q.worldPositionRank,q.worldClass],[a.position,a.newTier,a.newRank,a.newWorldClass]);same(rating.get(q.playerId).slice(0,4),[q.playerId,q.primaryPosition,q.worldTier,q.worldPositionRank]);
    assert(worldTiers.includes(q.worldTier));same(q.worldClass,worldClassTiers.includes(q.worldTier));same(w.has(q.playerId),q.worldClass);
    if(q.worldClass){const z=w.get(q.playerId);same([z.position,z.tier,z.rank],[a.position,a.newTier,a.newRank]);const id=db.playerAliases?.[q.playerId]?.playerId||q.playerId;if(!selections.has(id))selections.set(id,new Map());assert(!selections.get(id).has(s.season));selections.get(id).set(s.season,[z.tier,z.position,z.rank,xi.get(q.playerId)?.slot]);}
    if(xi.has(q.playerId)){assert(q.worldClass);same(xi.get(q.playerId).primaryPosition,q.primaryPosition);}
    if(!g.has(q.primaryPosition))g.set(q.primaryPosition,[]);g.get(q.primaryPosition).push(q);
    dist[q.worldTier]=(dist[q.worldTier]||0)+1;
  }
  for(const rows of g.values()){rows.sort((a,b)=>a.worldPositionRank-b.worldPositionRank);same(rows.map(q=>q.worldPositionRank),rows.map((_,i)=>i+1));assert(rows.every((q,i)=>!i||worldTiers.indexOf(rows[i-1].worldTier)<=worldTiers.indexOf(q.worldTier)));}
  same(w.size,s.finalWorldClassCount);candidates+=v.candidates.length;wc+=w.size;slots+=xi.size;groups+=g.size;
}
same([candidates,wc,slots,groups],[9134,4330,297,270]);same(dist,{'S':224,'A+':822,'A':1304,'A-':1980,'B+':3698,'B':1068,'B-':38});
const hall=aggregateWorld(db);same(hall.issues,[]);same(hall.inducted.length,286);same(hall.inducted.map((q,i)=>({...q,rank:i+1})),report.hallOfFame.records);same(hall.inducted.map(q=>q.id).sort(),[...selections].filter(([,v])=>v.size>=5).map(([id])=>id).sort());
assert(hall.inducted.every((q,i)=>!i||rankHallRecords(hall.inducted[i-1],q)<=0));
let profiles=0,profileSelections=0;const found=new Set(),hof=new Set(hall.inducted.map(q=>q.id));
for(const file of readdirSync('data/players/profiles').filter(f=>f.endsWith('.json'))){const path='data/players/profiles/'+file,doc=read(path),prev=old(path);same(Object.keys(doc).sort(),Object.keys(prev).sort());for(const [id,p] of Object.entries(doc)){profiles++;const omit=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!['selections','hallOfFame'].includes(k)));same(omit(p),omit(prev[id]));const want=selections.get(id)||new Map();same(p.selections.length,want.size);same(new Set(p.selections.map(s=>s.season)).size,p.selections.length);for(const s of p.selections){assert(s.worldClass);same([s.tier,s.position,s.rank,s.xi],want.get(s.season));profileSelections++;}same(p.hallOfFame,hof.has(id));if(want.size)found.add(id);}}
same([profiles,profileSelections,found.size],[8132,4330,selections.size]);
const changed=git('diff','--name-only',main,'HEAD').split('\n').filter(Boolean), allowed=p=>p.startsWith(dir)||/^data\/players\/profiles\/[0-9a-f]{2}\.json$/.test(p)||['data/world-index.json','data/world-candidate-ratings.json.gz','assets/hall-of-fame.mjs','assets/hall-of-fame-ui.mjs','hall-of-fame.html','scripts/test-hall-of-fame.mjs','docs/WORLD_ARCHIVE_SCHEMA.md','audit/world-candidate-evidence-2-1-0.json.gz','audit/world-candidate-evidence-summary-2-1-0.json','scripts/apply-world-calibration-stage19.mjs','scripts/verify-world-calibration-stage19.mjs','.github/workflows/stage-world-calibration-19.yml','scripts/verify-world-calibration-stage20.mjs','.github/workflows/verify-world-calibration-stage20.yml'].includes(p);
assert(changed.every(allowed),changed.filter(p=>!allowed(p)).join(','));
for(const p of ['data/world-index.json','data/world-candidate-ratings.json.gz','data/players/profiles','data/world-collection'])same(git('rev-parse','HEAD:'+p),git('rev-parse',fixed+':'+p),p);
console.log(JSON.stringify({status:'PASS',seasons:27,candidates,wc,slots,groups,dist,hall:hall.inducted.length,profiles,profileSelections,protected:true,changedFiles:changed.length}));
