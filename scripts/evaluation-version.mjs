import {readFileSync,existsSync,readdirSync} from 'node:fs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
export function evaluationPaths(key,doc){
 const meta=doc.meta?.independentFinalEvaluation;
 const dir='audit/evaluation-applied';
 const versions=readdirSync(dir).filter(n=>n.startsWith(key+'-v')&&/^\d+\.json$/.test(n.slice(key.length+2))).map(n=>({path:dir+'/'+n,version:Number(n.slice(key.length+2,-5))})).filter(x=>x.version>=2).sort((a,b)=>b.version-a.version);
 const latest=versions[0];
 // Older application pipelines use a versioned receipt but keep the historical
 // unversioned snapshot and omit version/path fields from the edition metadata.
 // Infer only when the active source blob AND commit agree; never silently use v1.
 const receipt=meta?.receiptPath||latest?.path||dir+'/'+key+'.json';
 const verified=meta?.verifiedSourcePath||'audit/evaluation-verified-source/'+key+'.json';
 if(latest&&(receipt!==latest.path||(meta?.version!=null&&meta.version!==latest.version)))throw Error('Newer evaluation receipt not linked: '+key);
 if(latest||meta?.version>=2){
  if(!meta||!existsSync(receipt)||!existsSync(verified))throw Error('Missing active evaluation '+key);
  const r=read(receipt),v=read(verified),version=meta.version??latest?.version;
  if(r.status!=='APPLIED'||(r.version!=null&&r.version!==version)||(v.version!=null&&v.version!==version)||r.sourceBlobSha!==meta.sourceBlobSha||v.sourceBlobSha!==meta.sourceBlobSha||r.sourceCommitSha!==meta.sourceCommitSha||v.sourceCommitSha!==meta.sourceCommitSha)throw Error('Active evaluation provenance mismatch '+key);
 }
 return {receipt,verified};
}
