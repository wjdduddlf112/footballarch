import {gunzipSync} from 'node:zlib';
import {preV3,originalBlob} from "./ucl-tier-v3.mjs";
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {evaluationPaths} from './evaluation-version.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const hash=p=>{const b=readFileSync(p);return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')};
const key='ucl-2001-02',p='data/'+key+'.json',mp='data/managers/'+key+'.json',wp='data/world-collection/2001-02.json';
// This audit pins the 2001–02 candidate snapshot at the time the UCL v2 receipt was applied.
function readUclV2WorldReceipt(){
 const current=read(wp);
 if(current.evaluationStatus!=='COMPLETE')return current;
 const raw=gunzipSync(readFileSync('audit/world-collection-v3-integration/world-collection-2001-02-pre-v3.json.gz'));
 assert.equal(createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex'),'5fcb603203a330c6b3ea442c5372d3cd78661fb8');
 return JSON.parse(raw);
}
export function verifyUclV2(){
 const d=preV3(read(p)),meta=d.meta.independentFinalEvaluation,{receipt,verified}=evaluationPaths(key,d),r=read(receipt),v=read(verified),w=readUclV2WorldReceipt(),m=read(mp);
 assert.equal(meta.version,2);assert.equal(r.status,'APPLIED');assert.equal(hash(r.sourcePath),r.sourceBlobSha);
 assert.equal(d.players.length,311);assert.equal(new Set(d.players.map(x=>x.id)).size,311);
 assert.deepEqual(Object.fromEntries(d.players.map(x=>[x.id,[x.position,x.tier,x.rank]])),v.players);
 assert.deepEqual(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),v.xi);assert.equal(d.meta.formation,v.formation);
 const top=d.players.filter(x=>['S','A+','A','A-'].includes(x.tier));assert.equal(top.length,103);
 const alias=Object.assign({},...readdirSync('data/players/aliases').filter(x=>x.endsWith('.json')).map(x=>read('data/players/aliases/'+x)));
 assert.equal(new Set(d.players.map(x=>alias[key+':'+x.id])).size,311);assert(d.players.every(x=>alias[key+':'+x.id]));
 assert.equal(m.evaluations.length,19);assert.deepEqual(m.evaluations.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager===true]),v.managers);
 const source=w.sourceVerification[key+'.json'];assert.equal(source.receiptPath,receipt);assert.equal(source.receiptBlobSha,hash(receipt));assert.equal(source.sourceBlobSha,originalBlob(read(p)));assert.equal(source.evaluationSourceBlobSha,r.sourceBlobSha);
 assert.deepEqual(w.candidates.flatMap(x=>x.records.filter(y=>y.competition==='ucl'&&y.qualified).map(y=>y.sourceId)).sort(),top.map(x=>x.id).sort());
 assert.equal(w.candidateCount,334);assert.equal(w.evaluationStatus,'READY');assert.equal(w.editionRefresh.priorCandidateCount,329);assert.equal(w.editionRefresh.newlyEligibleCanonicalIds.length,6);assert.equal(w.editionRefresh.noLongerEligibleCanonicalIds.length,1);
 const result={version:2,status:'APPLIED',players:311,managers:19,topClass:103,worldCandidates:334,sourceBlobSha:r.sourceBlobSha,receipt};
 return {result,paths:[p,mp,wp,'data/world-collection/index.json','data/manager-assessments.json','data/player-master.json']};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {result,paths}=verifyUclV2();
 console.log(JSON.stringify(result));
 if(process.argv.includes('--live')){
  for(const file of paths){const url=new URL(file,'https://wjdduddlf112.github.io/footballarch/');url.searchParams.set('v2verify',Date.now());const res=await fetch(url,{headers:{'Cache-Control':'no-cache'}});assert.equal(res.status,200,file);assert(readFileSync(file).equals(Buffer.from(await res.arrayBuffer())),file+' differs');}
  console.log(JSON.stringify({...result,status:'DEPLOYED',matchingLiveFiles:paths.length}));
 }
}
