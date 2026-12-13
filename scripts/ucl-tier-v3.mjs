import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
const root='audit/ucl-tier-v3/UCL_TIER_RECLASSIFICATION_V3_COMPLETED';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const ledger=read(root+'_1999_2026.json'), patch=read(root+'_PATCH.json');
const encode=d=>JSON.stringify(d,null,['2000-01','2001-02'].includes(d.meta.season)?0:2)+'\n';
const blob=b=>createHash('sha1').update('blob '+Buffer.byteLength(b)+'\0').update(b).digest('hex');
const tiers='S A+ A A- B+ B B- C+ C C- D'.split(' ');
assert.equal(ledger.seasonResults.length,27);
assert.equal(patch.seasonPatches.length,27);
function validate(d,apply){
 const s=d.meta.season,cp=ledger.seasonResults.find(x=>x.season===s),op=patch.seasonPatches.find(x=>x.season===s);
 assert.equal(cp.targetPath,'data/ucl-'+s+'.json');
 assert.equal(op.originalBlobSha,cp.originalBlobSha);
 const by=new Map(cp.players.map(p=>[p.playerId,p])),ops=new Map(op.playerOperations.map(x=>[x.playerId,x]));
 assert.equal(by.size,d.players.length);assert.equal(by.size,cp.players.length);
 assert.equal(new Set(d.players.map(p=>p.id)).size,by.size);
 const original=structuredClone(d);
 let changed=0;
 for(const [i,p] of d.players.entries()){
  const q=by.get(p.id);
  assert(q.reason&&q.evidenceRef&&tiers.includes(q.newTier)&&q.newGroup===q.newTier[0]);
  assert.deepEqual([p.position,p.club],[q.position,q.club]);
  const old={tier:q.oldTier,displayTier:q.oldTier,proposedTier:q.oldTier,rank:q.oldRank};
  const next={tier:q.newTier,displayTier:q.newTier,proposedTier:q.newTier,rank:q.newRank};
  if(!isDeepStrictEqual(old,next)){
   changed++;assert.deepEqual(ops.get(p.id),{playerId:p.id,position:p.position,old,new:next});
  }
  for(const k of Object.keys(old)){
   if(apply&&p[k]===old[k])p[k]=next[k];
   assert.equal(p[k],next[k],p.id+' '+k);
  }
  Object.assign(original.players[i],old);
 }
 assert.equal(changed,op.playerOperations.length);
 assert.deepEqual(cp.bestXiOperations,op.bestXiOperations);
 for(const x of op.bestXiOperations){
  let i=d.bestXi.findIndex(z=>isDeepStrictEqual(z,x.new)||apply&&isDeepStrictEqual(z,x.old));
  assert(i>=0);assert.equal(x.old.tacticalSlot,x.new.tacticalSlot);
  original.bestXi[i]=x.old;d.bestXi[i]=x.new;
 }
 assert.equal(blob(encode(original)),cp.originalBlobSha,s+' retained historical source');
 assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
 for(const x of d.bestXi){const q=by.get(x.playerId);assert(q&&q.position===x.seasonPrimaryPosition&&tiers.indexOf(q.newTier)<4)}
 const pos=new Set(d.players.map(p=>p.position));assert.equal(pos.size,10);
 for(const k of pos){
  const g=cp.players.filter(x=>x.position===k).sort((a,b)=>tiers.indexOf(a.newTier)-tiers.indexOf(b.newTier)||a.oldRank-b.oldRank);
  g.forEach((p,i)=>assert.equal(p.newRank,i+1));
 }
 return original;
}
export function preV3(d){return validate(structuredClone(d),false)}
export const originalBlob=d=>blob(encode(preV3(d)));
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const apply=process.argv.includes('--apply'),files=[];
 for(let i=0;i<27;i++){
  const f='data/ucl-'+(1999+i)+'-'+String(i).padStart(2,'0')+'.json',d=read(f);
  validate(d,apply);const b=encode(d);validate(d,true);assert.equal(b,encode(d));files.push([f,b]);
 }
 if(apply)for(const [f,b] of files)fs.writeFileSync(f,b);
 console.log('27 UCL editions checked against original blobs, decisions, XI and patch replay');
}
// Compare earlier cross-competition receipts at their original UCL revision.
// Require the live record to agree with the adjudicated v3 tier and rank first.
const priorById=new Map(ledger.seasonResults.flatMap(s=>s.players.map(p=>[p.playerId,p])));
export function atPriorUcl(r){
 if(r.competition!=='ucl')return r;
 const q=priorById.get(r.sourceId);
 assert(q&&q.newTier===r.tier&&q.newRank===r.rank,r.sourceId+' live UCL mismatch');
 return {...r,tier:q.oldTier,rank:q.oldRank};
}
export function historicalUclTiers(){
 const out=new Map();
 for(const cp of ledger.seasonResults){
  const d=preV3(read(cp.targetPath));
  for(const p of d.players)out.set([cp.targetPath,p.id,p.club].join('\t'),p.tier);
 }
 return out;
}
