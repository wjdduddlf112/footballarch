import {hasLigue1V3,verifyLigue1V3,originalLigue1V3} from "./ligue1-all-tier-v3.mjs";
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const tiers='S A+ A A- B+ B B- C+ C C- D'.split(' ');
const positions='GK CB LB RB DM CM CAM LW RW ST'.split(' ');
export function verifyFinalLigue1Season(season) {
 const id='ligue1-'+season, path='data/'+id+'.json';
 const d=read(path), fp='audit/evaluation-verified-source/'+id+'.json';
 if(d.meta.status!=='approved' || !existsSync(fp))return false;
 const f=read(fp), r=read('audit/evaluation-applied/'+id+'.json');
 assert.equal(r.status,'APPLIED');assert.equal(r.sourceBlobSha,f.sourceBlobSha);
 assert.equal(r.sourceCommitSha,f.sourceCommitSha);assert.equal(r.season,season);
 assert.equal(createHash('sha256').update(readFileSync(f.sourceAudit)).digest('hex'),f.auditSha256);
 assert.equal(d.meta.season,season);assert.equal(d.meta.formation,f.formation);
 assert.equal(d.meta.bestXiReview.status,'approved');
 assert.deepEqual(d.standings,f.standings);assert.deepEqual(d.qualifiers,f.qualifiers);
 const v3=hasLigue1V3(season);if(v3)verifyLigue1V3(d,f);const historical=v3?originalLigue1V3(season):d;
 const ps=d.players, clubs=new Set(d.qualifiers.map(q=>q.club));
 assert.equal(ps.length,Object.keys(f.players).length);assert.equal(new Set(ps.map(p=>p.id)).size,ps.length);
 assert.deepEqual(Object.fromEntries(historical.players.map(p=>[p.id,[p.position,p.tier,p.rank]])),f.players);
 for(const p of ps){
  assert(clubs.has(p.club));assert(positions.includes(p.position));assert(tiers.includes(p.tier));
  assert.equal(p.review,'approved');assert.equal(p.displayTier,p.tier);
  assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal);assert(p.role==='starter'||p.role==='backup');
  assert(p.born===null||typeof p.born==='string'&&/^\d{4}-\d\d-\d\d$/.test(p.born));
  assert(p.leagueStarts>=0&&p.leagueStarts<=p.leagueAppearances);assert(p.sources?.length>0);
  const fact=f.oldFacts[p.id]||f.newFacts[p.id];assert(fact,p.id);
  for(const [k,v] of Object.entries(fact))assert.equal(p[k]??null,k==='nameKo'&&f.displayNameEnrichment?.[p.id]?f.displayNameEnrichment[p.id].nameKo:v??null,p.id+' '+k);
 }
 for(const club of clubs){const rows=ps.filter(p=>p.club===club);assert(rows.length>0&&rows.length<=22);}
 for(const pos of positions){const a=ps.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);assert(a.every((p,i)=>p.rank===i+1&&(!i||tiers.indexOf(a[i-1].tier)<=tiers.indexOf(p.tier))));}
 assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
 assert.deepEqual(historical.bestXi.map(x=>[x.tacticalSlot,x.playerId]),f.xi);
 for(const x of historical.bestXi){assert.equal(x.position,f.xiDisplay[x.playerId]);assert.equal(x.actualPosition,f.players[x.playerId][0]);assert.equal(x.status,'approved');}
 const a=read('data/manager-assessments.json').editions[id],m=read('data/managers/'+id+'.json');
 assert.equal(a.status,'approved');assert.deepEqual(a.rankings,m.evaluations);
 assert.deepEqual(a.rankings.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]),f.managers);
 assert.equal(a.rankings.filter(x=>x.bestManager).length,1);
 assert.equal(d.meta.candidateCount,ps.length);
 if('worldClassCount' in d.meta)assert.equal(d.meta.worldClassCount,ps.filter(x=>tiers.slice(0,2).includes(x.tier)).length);
 if('leagueTopClassCount' in d.meta)assert.equal(d.meta.leagueTopClassCount,ps.filter(x=>tiers.slice(0,4).includes(x.tier)).length);
 console.log(JSON.stringify({season,pass:true,players:ps.length,managers:a.rankings.length,sourceBlobSha:r.sourceBlobSha,mode:'approved exact pinned source and structural verification'}));
 return true;
}
