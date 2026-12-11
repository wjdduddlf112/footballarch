import {readFileSync,existsSync} from 'node:fs';
export function evaluationPaths(key,doc){
 const meta=doc.meta?.independentFinalEvaluation;
 const receipt=meta?.receiptPath||'audit/evaluation-applied/'+key+'.json';
 const verified=meta?.verifiedSourcePath||'audit/evaluation-verified-source/'+key+'.json';
 if(meta?.version>=2){if(!existsSync(receipt)||!existsSync(verified))throw Error('Missing active evaluation '+key);const r=JSON.parse(readFileSync(receipt,'utf8')),v=JSON.parse(readFileSync(verified,'utf8'));if(r.status!=='APPLIED'||r.sourceBlobSha!==meta.sourceBlobSha||v.sourceBlobSha!==meta.sourceBlobSha||r.sourceCommitSha!==meta.sourceCommitSha||v.sourceCommitSha!==meta.sourceCommitSha)throw Error('Active evaluation provenance mismatch '+key);}
 return {receipt,verified};
}
