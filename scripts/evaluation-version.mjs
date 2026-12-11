import {readFileSync,existsSync,readdirSync} from 'node:fs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
export function evaluationPaths(key,doc){
 const meta=doc.meta?.independentFinalEvaluation;
 const receipt=meta?.receiptPath||'audit/evaluation-applied/'+key+'.json';
 const verified=meta?.verifiedSourcePath||'audit/evaluation-verified-source/'+key+'.json';
 const dir='audit/evaluation-applied';
 const versions=readdirSync(dir).filter(n=>n.startsWith(key+'-v')&&/^\d+\.json$/.test(n.slice(key.length+2))).map(n=>({path:dir+'/'+n,version:Number(n.slice(key.length+2,-5))})).filter(x=>x.version>=2).sort((a,b)=>b.version-a.version);
 const latest=versions[0];
 if(latest&&(meta?.version!==latest.version||receipt!==latest.path))throw Error('Newer evaluation receipt not linked: '+key);
 if(meta?.version>=2){if(!existsSync(receipt)||!existsSync(verified))throw Error('Missing active evaluation '+key);const r=read(receipt),v=read(verified);if(r.status!=='APPLIED'||r.version!==meta.version||v.version!==meta.version||r.sourceBlobSha!==meta.sourceBlobSha||v.sourceBlobSha!==meta.sourceBlobSha||r.sourceCommitSha!==meta.sourceCommitSha||v.sourceCommitSha!==meta.sourceCommitSha)throw Error('Active evaluation provenance mismatch '+key);}
 return {receipt,verified};
}
