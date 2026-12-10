import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gunzipSync,gzipSync} from 'node:zlib';
import {aggregateWorld,normalizeText} from './assets/hall-of-fame.mjs';
import {managerHonors} from './assets/manager-data.mjs';
import {buildClubRegistry} from './assets/club-identity.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const write=(p,x)=>{mkdirSync(p.slice(0,p.lastIndexOf('/')),{recursive:true});writeFileSync(p,JSON.stringify(x,null,2)+'\n')};
const git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:64*1024*1024}).trim();
const base='30ee33b2dc9e95e1ff36692a33065b184bae6f29';
assert.equal(git('rev-parse','HEAD'),'dd7dc725e5bcf220e295a63492f4e75b3026d317');
const positions=['GK','CB','LB','RB','DM','CM','CAM','LW','RW','ST'];
const tiers=['S','A+','A','A-','B+','B','B-','C+','C','C-','D'];
const norm=t=>({A0:'A',B0:'B',C0:'C'}[t]??t);
const top=t=>tiers.slice(0,4).includes(norm(t));
const ids=a=>a.map(x=>x.canonicalPlayerId);
const sorted=a=>[...a].sort();
const eq=(a,b,msg)=>assert.deepEqual(sorted(a),sorted(b),msg);
const index=read('data/world-collection/index.json');
assert.equal(index.status,'READY');
const allSeasons=Array.from({length:27},(_,i)=>String(1999+i)+'-'+String(2000+i).slice(-2));
const refs=Object.fromEntries(git('for-each-ref','--format=%(refname:strip=4) %(objectname)','refs/remotes/origin/archive-eval/').split('\n').filter(x=>x.startsWith('world-')).map(x=>{let [k,v]=x.split(' ');return [k.slice(6),v]}));
const world=read('data/world-index.json'), managers=read('data/manager-assessments.json'), managerMaster=read('data/manager-master.json');
const oldWorld=structuredClone(world),oldManagers=structuredClone(managers);
const grades=JSON.parse(gunzipSync(readFileSync('data/world-candidate-ratings.json.gz')));
const oldGrades=structuredClone(grades);
const hof=world.meta.hallOfFameSnapshot??{status:'stale_pending_all_world_evaluations',baseCommitSha:base,result:aggregateWorld(world)};
assert.deepEqual(hof.result.issues,[]);
world.meta.hallOfFameSnapshot=hof;
managers.hallOfFameSnapshot??={status:'stale_pending_all_world_evaluations',baseCommitSha:base,records:managerHonors(managers.world,{includeDrafts:true})};
const registry=buildClubRegistry(read('data/club-master.json'),read('data/clubs.json'));
const profiles=Object.assign({},...readdirSync('data/players/profiles').filter(x=>x.endsWith('.json')).map(x=>read('data/players/profiles/'+x)));
const comp=['premierleague','laliga','seriea','bundesliga','ligue1','ucl','uel','uecl'];
const layouts={'4-3-3':[['GK'],['LB','LCB','RCB','RB'],['LCM','DM','RCM'],['LW','ST','RW']],'4-2-3-1':[['GK'],['LB','LCB','RCB','RB'],['LDM','RDM'],['LAM','CAM','RAM'],['ST']],'4-3-1-2':[['GK'],['LB','LCB','RCB','RB'],['LCM','DM','RCM'],['CAM'],['LST','RST']],'4-2-2-2':[['GK'],['LB','LCB','RCB','RB'],['LDM','RDM'],['LAM','RAM'],['LST','RST']],'4-4-2':[['GK'],['LB','LCB','RCB','RB'],['LM','LCM','RCM','RM'],['LST','RST']]};
const result=[],applied=[];
const stage=(s,c,e,source)=>{
 const map=new Map(c.candidates.map(x=>[x.canonicalPlayerId,x]));
 assert.equal(map.size,c.candidateCount);
 assert.equal(e.schema,'football-archive-world-evaluation-v1');assert.equal(e.competition,'world');assert.equal(e.season,s);
 assert.equal(e.baseCommitSha,base);assert.equal(e.collectionBlobSha,git('rev-parse',base+':data/world-collection/'+s+'.json'));
 assert.equal(e.status,'COMPLETE','Only explicitly verified COMPLETE sources are handled by this staging runner');
 assert.equal(e.candidateCount,map.size);assert.equal(e.evaluatedCount,map.size);assert.equal(e.unevaluatedCount,0);
 assert.equal(e.playerEvaluations.length,map.size);eq(ids(e.playerEvaluations),map.keys(),'candidate coverage');
 const ev=new Map(e.playerEvaluations.map(x=>[x.canonicalPlayerId,x]));
 for(const x of ev.values()){assert(positions.includes(x.position));assert(tiers.includes(norm(x.tier)));assert.equal(x.worldClass,top(x.tier));assert(x.reason);assert(x.rank===null&&!x.worldClass||Number.isInteger(x.rank)&&x.rank>0);assert(profiles[x.canonicalPlayerId], 'canonical profile absent '+x.canonicalPlayerId);}
 const ranking=[];
 const grouped=Array.isArray(e.worldClassRankings)?Object.groupBy(e.worldClassRankings,x=>x.position):e.worldClassRankings;
 for(const [p,rows] of Object.entries(grouped)){assert(positions.includes(p));rows.forEach((r,i)=>{let x=ev.get(r.canonicalPlayerId);assert(x&&x.worldClass);assert.equal(x.position,p);assert.equal(norm(x.tier),norm(r.tier));assert.equal(x.rank,r.rank);assert.equal(r.rank,i+1);ranking.push({p,r});});}
 eq(ranking.map(x=>x.r.canonicalPlayerId),[...ev.values()].filter(x=>x.worldClass).map(x=>x.canonicalPlayerId),'WC rows');
 assert.equal(ranking.length,e.worldClassCount);
 const expected=new Map();
 for(const k of comp){for(const row of managers.editions[k+'-'+s]?.rankings??[]){if(!expected.has(row.id))expected.set(row.id,[]);expected.get(row.id).push({...row,competition:k});}}
 eq(e.managerEvaluations.map(x=>x.id),expected.keys(),'eligible manager set');
 let mrows=e.managerEvaluations.slice().sort((a,b)=>a.rank-b.rank);
 mrows.forEach((m,i)=>{assert(managerMaster[m.id]);assert.equal(m.rank,i+1);assert(tiers.includes(norm(m.tier)));assert(m.reason);if(i)assert(tiers.indexOf(norm(m.tier))>=tiers.indexOf(norm(mrows[i-1].tier)));});
 assert.equal(e.bestManager.id,mrows[0].id);assert(top(mrows[0].tier));
 const clubs=new Map();
 for(const [id,p] of map){
   const q=profiles[id];assert.equal(q.born,p.born,'birth '+id);assert(p.nameOriginal);
   const by=new Map();
   for(const r of p.records.filter(r=>r.competition!=='worldcup')){const x=registry({id:r.teamId,name:r.team});by.set(x?.id??r.teamId,x?.name??r.team);}
   assert(by.size,'club '+id);clubs.set(id,[...by.values()].join(' / '));
   const old=world.players[id];if(old)assert.equal(old.born,p.born);
 }
 const xi=e.bestXi.players, layout=layouts[e.bestXi.formation];assert(layout&&xi.length===11);assert.equal(new Set(ids(xi)).size,11);
 const slots=new Map();const generic={CB:['RCB','LCB'],CM:e.bestXi.formation==='4-3-3'?['RCM','LCM']:['LDM'],DM:['RDM']};
 for(const x of xi){let p=ev.get(x.canonicalPlayerId);assert(p?.worldClass);if(x.position!=null)assert.equal(x.position,p.position);if(x.primaryPosition!=null)assert.equal(x.primaryPosition,p.position);if(x.tier!=null)assert.equal(norm(x.tier),norm(p.tier));if(x.rank!=null)assert.equal(x.rank,p.rank);let slot=x.slot;
   if(!layout.flat().includes(slot)){if(slot==='RW')slot='RAM';else if(slot==='LW')slot='LAM';else if(slot==='LS'||slot==='ST-L')slot='LST';else if(slot==='RS'||slot==='ST-R')slot='RST';else {slot=(generic[slot]??[]).find(k=>!slots.has(k));}}
   assert(slot&&layout.flat().includes(slot)&&!slots.has(slot),'XI slot '+x.slot);assert.equal(slot==='GK',p.position==='GK');slots.set(slot,{playerId:x.canonicalPlayerId,sourceSlot:x.slot,slot,position:slot,primaryPosition:p.position,club:clubs.get(x.canonicalPlayerId)});
 }
 eq(slots.keys(),layout.flat(),'XI positions');
 const lineup=layout.flatMap((row,i)=>row.map((slot,j)=>({...slots.get(slot),x:row.length===1?50:Math.round(12+76*j/(row.length-1)),y:Math.round(89-73*i/(layout.length-1))})));
 const urls=o=>{const out=[];const visit=v=>{if(typeof v==='string'&&/^https:\/\//.test(v))out.push(v);else if(v&&typeof v==='object')Object.values(v).forEach(visit);};visit(o);return [...new Set(out)]};
 const managerRows=mrows.map(m=>{
   const rows=expected.get(m.id);const specified=m.club??m.team;const matchTeam=t=>rows.find(x=>x.team===t)||rows.find(x=>registry({id:t})?.id&&registry({id:x.team})?.id===registry({id:t})?.id);let team=rows[0].team;if(typeof specified==='string'){const parts=specified.split(/\s*\/\s*/);const found=parts.map(matchTeam);assert(found.every(Boolean),'manager club '+m.id+' '+specified);team=found[0].team;}
   return {id:m.id,team,rank:m.rank,tier:norm(m.tier),status:'approved',reason:m.reason,tactic:m.tactic??'원본 정성 평가 근거 참조',sources:[...new Set([source.url,...urls(m)])],competitions:[...new Set(rows.map(x=>x.competition))],...(m.rank===1?{bestManager:true}:{}),sourceEvaluation:m};
 });
 const players=Object.fromEntries([...map].map(([id,p])=>[id,{nameOriginal:p.nameOriginal,nameKo:p.nameKo,born:p.born}]));
 const allBios={...world.players};for(const [id,p] of Object.entries(players))allBios[id]??=p;
 const seasonEntry={...world.seasons[s],independentEvaluation:{sourceStatus:e.status,sourceBlobSha:source.blob,sourceCommitSha:source.commit,collectionBlobSha:e.collectionBlobSha,limitations:e.limitations},reviewCoverage:{candidateCount:map.size,gradedCount:map.size,ungradedCount:0,worldClassCount:ranking.length,estimatedCount:0},candidates:[...ev.values()].map(p=>({playerId:p.canonicalPlayerId,primaryPosition:p.position,worldTier:norm(p.tier),worldPositionRank:p.rank,worldClass:p.worldClass})),worldClass:{...world.seasons[s].worldClass,status:'published_review',rankings:ranking.map(({p,r})=>({playerId:r.canonicalPlayerId,position:p,rank:r.rank,club:clubs.get(r.canonicalPlayerId),tier:norm(r.tier)}))},bestXi:{...world.seasons[s].bestXi,status:'published_review',formation:e.bestXi.formation,slots:lineup}};
 return {players:allBios,seasonEntry,gradeRows:[...ev.values()].map(p=>[p.canonicalPlayerId,p.position,norm(p.tier),p.rank,null]),gradePlayers:Object.fromEntries([...map].map(([id,p])=>[id,[p.nameKo,p.nameOriginal,p.born]])),managerEntry:{status:'approved',context:'독립 최종 원본 반영. 원본 상태 '+e.status+'. 적격 클럽 대회 감독 전수 평가.',independentEvaluation:{sourceStatus:e.status,sourceBlobSha:source.blob,sourceCommitSha:source.commit,limitations:e.limitations},rankings:managerRows.filter(x=>top(x.tier)),notSelected:managerRows.filter(x=>!top(x.tier)),held:[]},counts:{players:map.size,worldClass:ranking.length,managers:managerRows.length,bestXi:11,bestManager:e.bestManager.id}};
};
for(const s of allSeasons){
 const c=read('data/world-collection/'+s+'.json');assert.equal(c.season,s);assert.equal(new Set(ids(c.candidates)).size,c.candidateCount);
 const commit=refs[s];if(!commit){result.push({season:s,status:'MISSING'});continue;}
 const path='audit/evaluation-inbox/world-'+s+'.json';
 let source;
 try{
   const raw=execFileSync('git',['show',commit+':'+path],{encoding:'utf8',maxBuffer:64*1024*1024});
   const e=JSON.parse(raw);source={commit,blob:git('rev-parse',commit+':'+path),url:'https://github.com/wjdduddlf112/footballarch/blob/'+commit+'/'+path};
   const rp='audit/evaluation-applied/world-'+s+'.json';
   if(existsSync(rp)){const receipt=read(rp);assert.equal(receipt.sourceBlobSha,source.blob);result.push({season:s,status:'ALREADY_APPLIED'});continue;}
   const x=stage(s,c,e,source);
   const master=read('data/player-master.json');for(const [id,p] of Object.entries(x.gradePlayers)){const old=grades.players[id];if(old&&old[2]!==p[2]){assert.equal(master[id]?.born,p[2],'unresolved existing compressed identity '+id);assert.equal(profiles[id]?.born,p[2]);console.log('Preserved legacy compressed bio; verified canonical master '+id+' '+p[2]);}}
   const snapshot='audit/evaluation-verified-source/world-'+s+'.json';mkdirSync('audit/evaluation-verified-source',{recursive:true});writeFileSync(snapshot,raw);
   world.players=x.players;world.seasons[s]=x.seasonEntry;grades.seasons[s]=x.gradeRows;for(const [id,p] of Object.entries(x.gradePlayers))grades.players[id]??=p;managers.world[s]=x.managerEntry;
   applied.push({season:s,source,sourceStatus:e.status,sourceSchema:e.schema,baseCommitSha:e.baseCommitSha,collectionBlobSha:e.collectionBlobSha,limitations:e.limitations,counts:x.counts,snapshot});
   result.push({season:s,status:'STAGED',...x.counts});
 }catch(err){result.push({season:s,status:'HELD',reason:err.message,location:err.stack?.split('\n').slice(1,4),source});}
}
console.log(JSON.stringify(result,null,2));assert(applied.length,'No applicable seasons');
world.meta.independentWorldEvaluation={status:'partial_integration',applied:[...new Set([...(oldWorld.meta.independentWorldEvaluation?.applied??[]),...applied.map(x=>x.season)])].sort(),pending:result.filter(x=>x.status!=='STAGED'&&x.status!=='ALREADY_APPLIED').map(x=>x.season)};
world.meta.legacyAssessmentCounts??=structuredClone(oldWorld.meta.assessmentCounts);
const counts=world.meta.assessmentCounts;counts.candidateRows=Object.values(grades.seasons).reduce((n,r)=>n+r.length,0);counts.comparativeEstimates=Object.values(grades.seasons).flat().filter(x=>x[4]!==null).length;counts.directlyReviewed=counts.candidateRows-counts.comparativeEstimates;counts.worldClassRows=Object.values(world.seasons).reduce((n,x)=>n+x.worldClass.rankings.length,0);counts.worldClassPlayers=new Set(Object.values(world.seasons).flatMap(x=>x.worldClass.rankings.map(r=>r.playerId))).size;counts.hallOfFamePlayers=hof.result.inducted.length;
write('data/world-index.json',world);write('data/manager-assessments.json',managers);writeFileSync('data/world-candidate-ratings.json.gz',gzipSync(JSON.stringify(grades)+'\n',{level:9}));
const patch=(p,a,b)=>{let v=readFileSync(p,'utf8');if(v.includes(b))return;assert(v.includes(a),'patch anchor '+p+' '+a);writeFileSync(p,v.replace(a,b));};
patch('assets/hall-of-fame.mjs',"'C-', 'D'];","'C-', 'D', 'A', 'B', 'C'];\nexport const isWorldClassTier = t => worldClassTiers.includes(t === 'A' ? 'A0' : t);");
patch('assets/hall-of-fame.mjs','worldClassTiers.includes(row.worldTier)','isWorldClassTier(row.worldTier)');
patch('assets/hall-of-fame.mjs','tiers[entry.tier]++;',"tiers[entry.tier === 'A' ? 'A0' : entry.tier]++;");
patch('scripts/verify-world-integration.mjs','aggregateWorld, worldClassTiers, worldTiers','aggregateWorld, worldClassTiers, worldTiers, isWorldClassTier');
patch('scripts/verify-world-integration.mjs','if (worldClassTiers.includes(tier)) selected.add(id);','if (isWorldClassTier(tier)) selected.add(id);');
patch('scripts/verify-world-integration.mjs','assert.ok(position === null ? rank === null : Number.isInteger(rank) && rank > 0);','assert.ok(position === null ? rank === null : (Number.isInteger(rank) && rank > 0) || (entry.independentEvaluation && rank === null && !isWorldClassTier(tier)));');
patch('scripts/verify-world-integration.mjs','assert.equal(result.summary.inducted, base.meta.assessmentCounts.hallOfFamePlayers);','assert.equal(base.meta.hallOfFameSnapshot?.result.inducted.length ?? result.summary.inducted, base.meta.assessmentCounts.hallOfFamePlayers);');
patch('assets/hall-of-fame-ui.mjs','renderHall(aggregateWorld(archive));','renderHall(archive.meta.hallOfFameSnapshot?.result ?? aggregateWorld(archive));\n    if(archive.meta.hallOfFameSnapshot) content.insertAdjacentHTML("afterbegin", \'<p class="world-note">기존 명예의 전당 보존 · 전 시즌 독립 평가 완료 후 갱신</p>\');');
patch('assets/manager-world.mjs','mountManagerHall(root,[{world},master])','mountManagerHall(root,[{world,hallOfFameSnapshot},master])');
patch('assets/manager-world.mjs','render(managerHonors(world,{includeDrafts:true}))','(hallOfFameSnapshot ? \'<p class="small muted">기존 명예의 전당 보존 · 전 시즌 독립 평가 완료 후 갱신</p>\' : "") + render(hallOfFameSnapshot?.records ?? managerHonors(world,{includeDrafts:true}))');
patch('assets/managers.mjs','function profile(manager,index,world) {','function profile(manager,index,world,hallOfFameSnapshot) {');
patch('assets/managers.mjs','managerHonors(world,{includeDrafts:true}).find','(hallOfFameSnapshot?.records ?? managerHonors(world,{includeDrafts:true})).find');
patch('assets/managers.mjs','records},index,assessments.world);','records},index,assessments.world,assessments.hallOfFameSnapshot);');
patch('scripts/build-player-directory.mjs','hall = aggregateWorld(world);','hall = world.meta.hallOfFameSnapshot?.result ?? aggregateWorld(world);');
patch('scripts/build-player-directory.mjs','function clubTerms(p) {','for(const p of profiles.values()) p.hallOfFame = inducted.has(p.id);\n  function clubTerms(p) {');
patch('scripts/test-manager-archive.mjs','result.id === row.id && tierIndex(result.tier) >= 0 && tierIndex(result.tier) <= 3','result.id === row.id && (edition.independentEvaluation ? tierIndex(result.tier) >= 0 : tierIndex(result.tier) >= 0 && tierIndex(result.tier) <= 3)');
patch('scripts/test-manager-archive.mjs','assert.deepEqual(all.map(r=>r.id).sort(),[...independentCandidates,...Object.keys(retained)].sort(),season+" candidate coverage");','assert.deepEqual(all.map(r=>r.id).sort(),(entry.independentEvaluation ? [...new Set(clubCompetitions.flatMap(c=>(assessments.editions[c+"-"+season]?.rankings||[]).map(r=>r.id)))] : [...independentCandidates,...Object.keys(retained)]).sort(),season+" candidate coverage");');
patch('scripts/audit-world-candidate-evidence.mjs','const review = reviews[season]?.[id];','const review = world.seasons[season].independentEvaluation ? undefined : reviews[season]?.[id];');
patch('scripts/audit-world-candidate-evidence.mjs','Object.values(reviews).reduce((count,rows) => count + Object.keys(rows).length,0)','Object.entries(reviews).reduce((count,[season,rows]) => count + (world.seasons[season].independentEvaluation ? 0 : Object.keys(rows).length),0)');
patch('scripts/audit-world-candidate-evidence.mjs','hall:winning.inducted.length','hall:world.meta.hallOfFameSnapshot?.result.inducted.length ?? winning.inducted.length');
const updatedModule=await import('./assets/hall-of-fame.mjs?updated=1');const live=updatedModule.aggregateWorld(world);assert.deepEqual(live.issues,[]);assert.equal(live.summary.bestXiSelections,297);
for(const s of allSeasons.filter(s=>!applied.some(x=>x.season===s))){assert.deepEqual(world.seasons[s],oldWorld.seasons[s]);assert.deepEqual(grades.seasons[s],oldGrades.seasons[s]);assert.deepEqual(managers.world[s],oldManagers.world[s]);}
assert.deepEqual(managers.editions,oldManagers.editions);for(const [id,bio] of Object.entries(oldWorld.players))assert.deepEqual(world.players[id],bio);
assert.deepEqual(world.playerAliases,oldWorld.playerAliases);
const run=(...a)=>execFileSync(a[0],a.slice(1),{stdio:'inherit'});
run('node','scripts/build-player-directory.mjs');run('node','scripts/build-manager-directory.mjs');run('node','scripts/audit-world-candidate-evidence.mjs');
run('node','scripts/verify-world-integration.mjs');run('node','--test','scripts/test-archive-2.mjs','scripts/test-manager-archive.mjs','scripts/test-hall-of-fame.mjs');
const files=[...new Set([...git('diff','--name-only','HEAD').split('\n'),...git('ls-files','--others','--exclude-standard').split('\n')].filter(Boolean))];for(const p of files)assert(/^(data\/(?:world-index\.json|world-candidate-ratings\.json\.gz|manager-assessments\.json|players\/|managers\/index\.json)|audit\/(?:world-candidate-evidence|evaluation-verified-source\/world-)|assets\/(?:hall-of-fame|manager-world|managers\.mjs)|scripts\/(?:verify-world-integration|test-manager-archive|audit-world-candidate-evidence|build-player-directory))/.test(p),'Protected path changed '+p);
for(const x of applied){const p='audit/evaluation-applied/world-'+x.season+'.json';write(p,{schema:'football-archive-applied-v1',sourceSchema:x.sourceSchema,sourceStatus:x.sourceStatus,competition:'world',season:x.season,sourceBranch:'archive-eval/world-'+x.season,sourcePath:'audit/evaluation-inbox/world-'+x.season+'.json',sourceBlobSha:x.source.blob,sourceCommitSha:x.source.commit,baseCommitSha:x.baseCommitSha,collectionBlobSha:x.collectionBlobSha,status:'APPLIED',limitations:x.limitations,verificationSummary:{...x.counts,sourceValues:'exact, only tier label and XI presentation normalization',existingTests:'actual core unit tests and world verifier passed',hallOfFame:'preserved stale snapshot',deployment:'not asserted'},changedPaths:[...files,p].sort()});}
write('audit/world-evaluation-integration-20261211.json',{baseCommitSha:base,results:result,staged:world.meta.independentWorldEvaluation.applied,status:'STAGED_TESTED',hallOfFame:'preserved pending final re-selection'});
console.log('STAGED_TESTED '+applied.map(x=>x.season).join(','));
