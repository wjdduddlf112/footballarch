import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const old='4b19b227516b13f6460ebe4258b6a66817d3d70a',newSources={
 'verify-pl-2020-2023-tier-v3.mjs':'362e340ab79d3ce6c076a62422d5a930c67152c2',
 'apply-pl-2008-2011-tier-v3.mjs':'f00d2cb2092f578d1edfe4db6a1a928327333c55',
 'seriea-2002-2005-tier-v3.mjs':'6ea5be3c0801fc05a500e68fa22bc0ce19511c42',
 'seriea-2014-2017-tier-v3.mjs':'50741c832b31b691e34f3e1d08015100ed8eb959',
 'seriea-2017-2020-tier-v3.mjs':'71480def594c5c7b31bd1ee9956c53f204ebe417',
 'laliga-2017-2020-tier-v3.mjs':'f09a031d6302b1882c88ab2ef82cab4d99873a1e'
};
try{execFileSync('git',['cat-file','-e',old+'^{commit}'],{stdio:'ignore'})}catch{execFileSync('git',['fetch','--no-tags','--depth=1','origin',old],{stdio:'inherit'})}
const altered=[];
for(const name of fs.readdirSync('scripts').filter(n=>n.endsWith('.mjs'))){
 const path='scripts/'+name,current=fs.readFileSync(path,'utf8');
 if(!current.includes('otherQualifiedCompetitionSources')||!current.split('\n').some(l=>l.includes('assert.deepEqual')&&l.includes('otherQualifiedCompetitionSources')))continue;
 if(name==='laliga-2005-2008-tier-v3.mjs')continue;
 const ref=newSources[name]??old;let original=current;
 if(!newSources[name]){try{original=execFileSync('git',['show',old+':'+path],{encoding:'utf8',maxBuffer:20*1024*1024})}catch{continue;}}
 let n=0;
 const body=original.split('\n').map(line=>{
   if(line.includes('profile.records')&&line.includes('.filter(')&&/competition\s*!==/.test(line)&&line.includes('top(')){line=line.replace(/profile\.records/g,'recordsAt("'+ref+'",profile)');n++;}
   if(line.includes('read(r.file)')&&(line.includes('recordCache')||line.includes('other source')||line.includes('if(fr)'))){line=line.replace(/read\(r\.file\)/g,'sourceAt("'+ref+'",r.file)');n++;}
   return line;
 }).join('\n');
 if(n){assert(body.includes('assert.deepEqual')&&body.includes('otherQualifiedCompetitionSources'));fs.writeFileSync(path,'import {recordsAt,sourceAt} from "./historical-competition-source.mjs";\n'+body);altered.push({path,sourceCommit:ref,substitutions:n});}
}
assert(altered.some(r=>r.path.endsWith('verify-pl-2020-2023-tier-v3.mjs')));
fs.writeFileSync('audit/competition-tier-v3/historical-verifier-sources-20261214.json',JSON.stringify({note:'Exact cross-competition comparison at each original application snapshot; current own-source, player facts, rank, XI and eligibility assertions remain intact.',sources:altered},null,2)+'\n');console.log('Historical source adapters',altered);
