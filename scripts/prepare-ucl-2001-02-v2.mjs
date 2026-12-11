import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const base='916dda7c5cfc80b44991a4f9c5179287e8d6f65b',key='ucl-2001-02',receiptPath='audit/evaluation-applied/'+key+'-v2.json',sourcePath='audit/evaluation-inbox/'+key+'-v2.json',sourceBlobSha='70e42f90d071931feacdf518b129308ce285086a',sourceCommitSha='106efa97bdefc6e5a64d5e5a85a5f28a3aeaf5c4';
const read=p=>JSON.parse(readFileSync(p,'utf8')),write=(p,v)=>writeFileSync(p,JSON.stringify(v)+'\n');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:20*1024*1024}).trim(),run=(...args)=>execFileSync('node',args,{stdio:'inherit'});
assert.equal(git('hash-object',sourcePath),sourceBlobSha);
const outer=read(sourcePath),p=JSON.parse(outer.patch.slice(outer.patch.indexOf('{'))),d=read('data/'+key+'.json'),manager=read('data/managers/'+key+'.json');
assert.equal(outer.status,'COMPLETE');assert.equal(outer.baseCommitSha,base);assert.equal(p.players.length,311);assert.equal(d.players.length,311);assert.equal(manager.evaluations.length,19);
assert.deepEqual(d.players.map(x=>[x.id,x.club,x.position,x.tier,x.rank]),p.players.map(x=>[x.id,x.club,x.position,x.tier,x.rank]));
assert.deepEqual(manager.evaluations.map(x=>[x.id,x.team,x.tier,x.rank]),p.managerDraft.map(x=>[x.id,x.team,x.tier,x.rank]));
assert.deepEqual(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),p.bestXi.players.map(x=>[x.slot,x.id]));
assert.equal(d.meta.formation,p.bestXi.formation);assert.equal(manager.evaluations.filter(x=>x.bestManager).length,1);assert.equal(manager.evaluations.find(x=>x.bestManager).id,p.bestManager.id);
for(const c of p.clubs){const rows=d.players.filter(x=>x.club===c.club);assert.equal(rows.length,c.finalCount);assert(rows.length<=22);for(const [slot,ids] of Object.entries(c.slots)){assert(ids.length<=2);assert.deepEqual(rows.filter(x=>x.tacticalSlot===slot).map(x=>x.id).sort(),[...ids].sort());}}
run('scripts/build-player-directory.mjs');
const aliases=Object.assign({},...readdirSync('data/players/aliases').filter(x=>x.endsWith('.json')).map(x=>read('data/players/aliases/'+x))),master=read('data/player-master.json');
const profiles=Object.assign({},...readdirSync('data/players/profiles').filter(x=>x.endsWith('.json')).map(x=>read('data/players/profiles/'+x)));
const ids=new Set();for(const row of d.players){const sk=key+':'+row.id,id=aliases[sk];assert(id&&profiles[id],row.id);assert(!ids.has(id),'duplicate canonical identity '+id);ids.add(id);assert.equal(profiles[id].born,row.born,row.id);const decision=d.audit.v2FinalEvaluation.identityDecisions.find(x=>x.id===row.id);if(decision&&!decision.canonicalId){const old=master[id];assert(!old||old.born===row.born);const m=master[id]||(master[id]={nameKo:row.nameKo,nameOriginal:row.nameOriginal,born:row.born,previousIds:[]});if(!m.sourceKeys?.includes(sk))(m.sourceKeys??=[]).push(sk);}}
write('data/player-master.json',master);run('scripts/build-player-directory.mjs');run('scripts/build-manager-directory.mjs');run('scripts/audit-world-candidate-evidence.mjs');
const prev=read('audit/evaluation-applied/'+key+'.json');
const receipt={schema:'football-archive-applied-v1',version:2,competition:'ucl',season:'2001-02',sourceBranch:'archive-eval/'+key,sourcePath,sourceBlobSha,sourceCommitSha,baseCommitSha:base,applicationBaseCommitSha:base,status:'APPLIED',changedPaths:[],verificationSummary:{players:311,added:116,excluded:3,clubs:Object.fromEntries(p.clubs.map(c=>[c.club,c.finalCount])),managers:19,bestXi:11,bestManager:p.bestManager.id,topClass:103,sourceValues:'exact',identityBindings:311,canonicalDuplicates:0,derivedIndexes:'rebuilt',worldIndependentRatings:'unchanged',deployment:'not asserted'},supersedes:{version:1,sourcePath:prev.sourcePath,sourceBlobSha:prev.sourceBlobSha,sourceCommitSha:prev.sourceCommitSha,receiptPath:'audit/evaluation-applied/'+key+'.json'}};
function changes(){return [...new Set([...git('diff','--name-only',base).split('\n'),...git('ls-files','--others','--exclude-standard').split('\n')].filter(Boolean))].sort()}
receipt.changedPaths=[...new Set([...changes(),receiptPath,'data/world-collection/2001-02.json','data/world-collection/index.json'])].sort();
write(receiptPath,receipt);run('scripts/refresh-world-collection-ucl-2001-02-v2.mjs');
receipt.changedPaths=changes();write(receiptPath,receipt);run('scripts/refresh-world-collection-ucl-2001-02-v2.mjs');
assert.equal(git('diff',base,'--','data/world-index.json','data/world-candidate-ratings.json.gz','audit/evaluation-applied/'+key+'.json','audit/evaluation-verified-source/'+key+'.json'),'');
const before=JSON.parse(git('show',base+':data/manager-assessments.json')),after=read('data/manager-assessments.json');assert.deepEqual(before.world,after.world);delete before.editions[key];delete after.editions[key];assert.deepEqual(before,after);
run('scripts/verify-uefa-best-xi-completeness.mjs');
run('--test','scripts/test-archive-2.mjs','scripts/test-hall-of-fame.mjs','scripts/test-manager-archive.mjs');
console.log('UCL 2001-02 v2 preparation passed');
