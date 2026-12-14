import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const run=(a,opts={})=>execFileSync('git',a,{maxBuffer:256*1024*1024,...opts});
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')), save=(p,d)=>{fs.mkdirSync(p.slice(0,p.lastIndexOf('/')),{recursive:true});fs.writeFileSync(p,JSON.stringify(d,null,2)+'\n')};
const raw=(ref,p)=>run(['show',ref+':'+p]), blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const from=(ref,p)=>JSON.parse(raw(ref,p)), copy=(ref,p)=>{const b=raw(ref,p);fs.mkdirSync(p.slice(0,p.lastIndexOf('/')),{recursive:true});fs.writeFileSync(p,b)};
const plan=read('audit/competition-tier-v3/final-integration-plan-20261214.json'), tiers=['S','A+','A','A-','B+','B','B-','C+','C','C-','D'],top=p=>tiers.slice(0,4).includes(p.tier)&&! /^(not_eligible|ineligible)/.test(p.eligibilityStatus??'');
assert.equal(plan.rows.length,45);
for(const ref of new Set(plan.groups.map(g=>g.ref)))run(['fetch','--no-tags','--depth=1','origin',ref],{stdio:'inherit'});
for(const g of plan.groups)for(const p of [...g.audits,...g.scripts]){if(fs.existsSync(p))assert.deepEqual(fs.readFileSync(p),raw(g.ref,p),p+' existing source conflict');else copy(g.ref,p);}
const w=read('data/world-index.json'), oldW=structuredClone(w), sources=new Map(), report={status:'STAGED_EXACT_SOURCE_SNAPSHOTS',base:plan.base,sourceAudit:plan.sourceAudit,rows:[],protectedWorldRatings:true,protectedWorldSelections:true};
w.meta.pendingCompetitionCandidateSync??={};w.meta.competitionCandidateSourceSnapshots??={};
for(const r of plan.rows){
 const {competition:c,season:s,ref,ledger}=r,eid=c+'-'+s,path='data/'+eid+'.json';
 const old=fs.readFileSync(path),next=raw(ref,path);assert.equal(blob(old),r.baseBlob,eid+' exact before blob');if(r.sourceBlob)assert.equal(blob(next),r.sourceBlob,eid+' exact final blob');
 const before=JSON.parse(old),after=JSON.parse(next);assert.equal(before.meta.season,after.meta.season);assert.equal(after.meta.season,s);
 const oldPlayers=new Map(before.players.map(p=>[p.id,p]));assert.equal(oldPlayers.size,before.players.length);assert.equal(after.players.length,before.players.length);let changed=0;
 for(const p of after.players){const o=oldPlayers.get(p.id);assert(o&&p.club===o.club&&p.position===o.position&&p.born===o.born,p.id+' identity');if(p.tier!==o.tier||p.rank!==o.rank)changed++;}
 const eligible=after.players.filter(p=>p.tier!=null&&!/^(not_eligible|ineligible)/.test(p.eligibilityStatus??''));
 for(const pos of new Set(eligible.map(p=>p.position))){const list=eligible.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);list.forEach((p,i)=>{assert(tiers.includes(p.tier),p.id+' tier');assert.equal(p.rank,i+1,p.id+' rank');if(i)assert(tiers.indexOf(list[i-1].tier)<=tiers.indexOf(p.tier),p.id+' rank/tier order')});}
 assert.equal(after.bestXi.length,11);assert.equal(new Set(after.bestXi.map(p=>p.playerId)).size,11);assert(after.bestXi.every(x=>eligible.some(p=>p.id===x.playerId)));
 const qualified=after.players.filter(top);if(Array.isArray(after.competitionTopClass))assert.deepEqual([...after.competitionTopClass].sort(),qualified.map(p=>p.id).sort());
 if(!sources.has(ref))sources.set(ref,from(ref,'data/world-index.json'));const sw=sources.get(ref);
 // Never copy entire World or profile file from an old branch.
 assert.equal(sw.meta.baselineCommit,w.meta.baselineCommit,eid+' frozen baseline');
 for(const key of ['candidates','worldClass','bestXi'])assert.deepEqual(sw.seasons[s][key],oldW.seasons[s][key],eid+' frozen '+key);
 const es=sw.seasons[s].sourceEligibilityByCompetition?.[c],sy=sw.meta.pendingCompetitionCandidateSync[eid],hs=sw.meta.competitionCandidateSourceSnapshots?.[eid];assert(es&&sy&&hs,eid+' source receipt');
 assert.equal(es.candidateCount,qualified.length);assert.equal(sy.eligibleSourcePlayers,qualified.length);
 for(const p of qualified){const x=es.candidates.find(x=>x.sourceId===p.id),y=[...sy.linked,...sy.pending].find(y=>y.sourceId===p.id);assert(x&&y,p.id);assert.deepEqual([x.tier,x.rank,x.position,x.clubId,x.qualified],[p.tier,p.rank,p.position,p.club,true]);assert.deepEqual([y.competitionTier,y.competitionRank,y.position,y.club,y.qualified],[p.tier,p.rank,p.position,p.club,true]);}
 w.seasons[s].sourceEligibilityByCompetition??={};w.seasons[s].sourceEligibilityByCompetition[c]=es;w.meta.pendingCompetitionCandidateSync[eid]=sy;w.meta.competitionCandidateSourceSnapshots[eid]=hs;fs.writeFileSync(path,next);
 report.rows.push({competition:c,season:s,sourceCommit:ref,ledger,baseBlob:r.baseBlob,stagedBlob:blob(next),players:after.players.length,active:eligible.length,tiers:Object.fromEntries(tiers.map(t=>[t,eligible.filter(p=>p.tier===t).length])),changedRecords:changed,topClass:qualified.length,sourceEligibilityExact:true,rankChecks:true,bestXiChecks:true,mainApplied:false,deploymentVerified:false});
}
const check=structuredClone(w);for(const r of plan.rows){const c=r.competition,s=r.season,eid=c+'-'+s;if(oldW.seasons[s].sourceEligibilityByCompetition?.[c])check.seasons[s].sourceEligibilityByCompetition[c]=oldW.seasons[s].sourceEligibilityByCompetition[c];else delete check.seasons[s].sourceEligibilityByCompetition[c];if(!oldW.seasons[s].sourceEligibilityByCompetition)delete check.seasons[s].sourceEligibilityByCompetition;if(oldW.meta.pendingCompetitionCandidateSync?.[eid])check.meta.pendingCompetitionCandidateSync[eid]=oldW.meta.pendingCompetitionCandidateSync[eid];else delete check.meta.pendingCompetitionCandidateSync[eid];if(oldW.meta.competitionCandidateSourceSnapshots?.[eid])check.meta.competitionCandidateSourceSnapshots[eid]=oldW.meta.competitionCandidateSourceSnapshots[eid];else delete check.meta.competitionCandidateSourceSnapshots[eid];}
assert.deepEqual(check,oldW,'no unrelated World changes');save('data/world-index.json',w);
const mid='p-ee0a2d775fd3409be1b8',mp='data/player-master.json',master=read(mp),sm=from(plan.uelRef,mp);assert(!Object.hasOwn(master,mid));assert.equal(sm[mid].archivedRecords[0].sourceId,'uel-2000-01-porto-antoniofolha');master[mid]=sm[mid];save(mp,master);
// Integrate exact new verifier modules and preserve all pre-existing checks.
function edit(path,fn){const text=fs.readFileSync(path,'utf8');const out=fn(text);assert.notEqual(out,text,path+' missing verifier anchor');fs.writeFileSync(path,out);}
const extra=[
 ['verifiedPL2008WorldSnapshotTiers','apply-pl-2008-2011-tier-v3.mjs','hasPL2008V3','verifyPL2008V3','scripts/verify-final-pl-source.mjs','s'],
 ['verifiedPL2020WorldSnapshotTiers','verify-pl-2020-2023-tier-v3.mjs','hasPL2020V3','verifyPL2020V3','scripts/verify-final-pl-source.mjs','s'],
 ['verifiedSerieA0205WorldSnapshotTiers','seriea-2002-2005-tier-v3.mjs','hasSerieA0205V3','verifySerieA0205V3','scripts/verify-seriea-final-source.mjs','season'],
 ['verifiedSerieA1417WorldSnapshotTiers','seriea-2014-2017-tier-v3.mjs','hasSerieA1417V3','verifySerieA1417V3','scripts/verify-seriea-final-source.mjs','season'],
 ['verifiedSerieA1720WorldSnapshotTiers','seriea-2017-2020-tier-v3.mjs','hasSerieA1720V3','verifySerieA1720V3','scripts/verify-seriea-final-source.mjs','season'],
 ['verifiedLaLiga1720WorldSnapshotTiers','laliga-2017-2020-tier-v3.mjs','hasLaLiga1720V3','verifyLaLiga1720V3','scripts/verify-final-laliga-source.mjs','s']
];
for(const [bridge,module,has,verify,file,arg] of extra){
 assert(fs.existsSync('scripts/'+module),module);
 edit('scripts/deferred-pl-v3-world-source.mjs',x=>'import {'+bridge+'} from "./'+module+'";\n'+x.replace('  return out;','  for(const [key,tier] of '+bridge+'()){assert.ok(!out.has(key));out.set(key,tier);}\n  return out;'));
 edit(file,x=>'import {'+has+','+verify+'} from "./'+module+'";\n'+x.replace('else assert.deepEqual('+ (arg==='season'?'ordered(Object.fromEntries(p.map(x=>[x.id,[x.position,x.tier,x.rank]])))':'Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]]))'), 'else if('+has+'('+arg+'))'+verify+'('+arg+',m,d);else assert.deepEqual('+(arg==='season'?'ordered(Object.fromEntries(p.map(x=>[x.id,[x.position,x.tier,x.rank]])))':'Object.fromEntries(d.players.map(p=>[p.id,[p.position,p.tier,p.rank]]))')));
}
// The source 2004-05 verifier includes exact approved club-stint and manager-receipt exceptions.
const sr=plan.rows.find(r=>r.competition==='seriea'&&r.season==='2004-05').ref, vf='scripts/verify-seriea-final-source.mjs', sourceText=raw(sr,vf).toString();
edit(vf,x=>{const sourceIdentity=sourceText.split('\n').find(l=>l.includes("exact archived Bazzani stints"));const sourceManager=sourceText.split('\n').find(l=>l.includes("exact historical managers plus approved ten-match Conti addition"));assert(sourceIdentity&&sourceManager);return x.split('\n').map(l=>l.includes("unexpected same-season duplicate")?sourceIdentity:l.includes("'exact managers and Best Manager'")?sourceManager:l).join('\n')});
for(const file of ['scripts/verify-uel-2008-09-2016-17-audit.mjs','scripts/verify-uel-2017-18-2025-26-audit.mjs','scripts/uel-all-27-tier-v3.mjs'])copy(plan.uelRef,file);
edit('scripts/deferred-pl-v3-world-source.mjs',x=>'import {historicalUelTiers} from "./uel-all-27-tier-v3.mjs";\n'+x.replace('  return out;','  for(const [key,tier] of historicalUelTiers()){assert.ok(!out.has(key));out.set(key,tier);}\n  return out;'));
edit('scripts/test-archive-2.mjs',x=>'import {hasPL2020V3} from "./verify-pl-2020-2023-tier-v3.mjs";\n'+x.replace('  for(const s of ["2014-15","2015-16","2016-17"])','  for(const s of ["2020-21","2021-22","2022-23"])if(hasPL2020V3(s))verifyFinalSource(s);\n  for(const s of ["2014-15","2015-16","2016-17"])'));
save('audit/competition-tier-v3/final-integration-staged-20261214.json',report);
console.log('Staged '+report.rows.length+' exact pinned competition seasons; full CI still required.');
