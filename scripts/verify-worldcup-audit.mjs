import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const base=process.argv[2];
assert.ok(base,'baseline path required');
const read=(y,root='.')=>JSON.parse(fs.readFileSync(path.join(root,'data',`worldcup-${y}.json`),'utf8'));
const years=[2002,2006,2010,2014,2018,2022], expected=[298,38,43,39,833,687];
let count=0,held=0;
for(const [i,y] of years.entries()){
 const d=read(y),b=read(y,base),a=d.audit.worldCupHistoricalPatch;
 assert.equal(d.participants.length,32);assert.equal(new Set(d.participants).size,32);
 assert.equal(d.matches.length,64);assert.equal(d.groups.length,8);
 assert.equal(d.evaluatedClubs.length,16);
 assert.equal(d.matches.filter(m=>m.round==='group').length,48);
 assert.equal(d.groups.flatMap(g=>g.table.filter(r=>r.qualified)).length,16);
 const final2002=y===2002&&d.audit.independentFinalEvaluation?.status==='APPLIED_PENDING_APPROVAL';
 const final2010=y===2010&&d.audit.independentFinalEvaluation?.status==='APPLIED_PENDING_APPROVAL';
 const final2006=y===2006&&d.audit.independentFinalEvaluation?.status==='APPLIED_PENDING_APPROVAL';
 const final2018=y===2018&&d.audit.independentFinalEvaluation?.status==='APPLIED_PENDING_APPROVAL';
 const final2014=y===2014&&d.audit.independentFinalEvaluation?.status==='APPLIED_PENDING_APPROVAL';
 const final2022=y===2022&&d.audit.independentFinalEvaluation?.status==='APPLIED_PENDING_APPROVAL';
 if(final2022){
  const spec=fs.readFileSync('audit/worldcup-2022-final-evaluation-20261210.txt','utf8');
  const rows=[...spec.matchAll(/^(GK|CB|LB|RB|DM|CM|CAM|LW|RW|ST) \| (\d+) \|\s*(\S+)\s*\| (wc22-[\w-]+) \|.*?\|\s*(\S+)\s*\| (KEEP|CHANGE|ADD)$/gm)];
  assert.equal(rows.length,277);
  assert.deepEqual(d.players.map(p=>[p.id,p.position,p.tier,p.rank]),rows.map(r=>[r[4],r[1],r[3],Number(r[2])]));
  for(const [key,field,n] of [['TOPCLASS','topClass',123],['ELITE','elite',33]]){
   const ids=spec.match(new RegExp(key+'_FINAL_IDS: ([^\\n]+)'))[1].trim().split(', ');
   assert.equal(ids.length,n);assert.deepEqual(d[field],ids);
  }
  const xi=[...spec.matchAll(/^(GK|RB|RCB|LCB|LB|DM|RCM|LCM|RW|ST|LW) \| (wc22-[\w-]+) \|.*?tier=(\S+) \| positionalRank=(\d+)$/gm)];
  assert.equal(xi.length,11);
  assert.deepEqual(new Set(d.bestXi.map(x=>[x.id,x.tier,x.rank].join('/'))),new Set(xi.map(r=>[r[2],r[3],Number(r[4])].join('/'))));
  assert.equal(d.meta.verification.omittedByQuota.length,77);
  assert.equal(new Set(d.players.map(p=>p.fifaPlayerId)).size,277);
  assert.deepEqual(d.matches,b.matches);assert.deepEqual(d.awards,b.awards);
 }
 else if(final2010){const lines=fs.readFileSync('audit/worldcup-2010-final-evaluation-20261210.txt','utf8').split('\n');const rows=lines.map(l=>l.match(/^(wc10-\S+) \| (.*?) \| (\w+) \| ([SABCD][+-]?) \| (\d+) \| (\w+)\/([SABCD][+-]?)\/(\d+) \| (KEEP|CHANGE)$/)).filter(Boolean);assert.equal(rows.length,277);assert.deepEqual(d.players.slice().sort((a,b)=>["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"].indexOf(a.position)-["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"].indexOf(b.position)||a.rank-b.rank).map(p=>[p.id,p.position,p.tier,p.rank]),rows.map(r=>[r[1],r[3],r[4],Number(r[5])]));const originals=new Map(b.players.map(p=>[p.id,p]));for(const p of d.players){const original=originals.get(p.id);assert.ok(original);const {position,tier,rank,...rest}=p;const {position:op,tier:ot,rank:or,...before}=original;assert.deepEqual(rest,before);}assert.deepEqual(d.topClass,rows.filter(r=>['S','A+','A','A-'].includes(r[4])).map(r=>r[1]));assert.deepEqual(d.elite,rows.filter(r=>['S','A+'].includes(r[4])).map(r=>r[1]));const xi=lines.map(l=>l.match(/^(GK|RB|RCB|LCB|LB|DM|CM|RW|CAM|LW|ST) \| (wc10-\S+) \| (.*?) \| (\w+) \| ([SABCD][+-]?) \| (\d+)$/)).filter(Boolean);assert.deepEqual(d.bestXi.map(p=>[p.displayPosition||p.position,p.playerId,p.tier,p.rank]).sort((a,b)=>a[1].localeCompare(b[1])),xi.map(r=>[r[1],r[2],r[5],Number(r[6])]).sort((a,b)=>a[1].localeCompare(b[1])));const villa=d.bestXi.find(p=>p.playerId==='wc10-esp-07');assert.equal(villa.seasonPrimaryPosition,'ST');assert.equal(villa.tacticalSlot,'LW');const managers=JSON.parse(fs.readFileSync('data/managers/worldcup-2010.json','utf8'));const assessments=JSON.parse(fs.readFileSync('data/manager-assessments.json','utf8'));assert.equal(managers.evaluations.length,16);assert.deepEqual(managers.evaluations,assessments.editions['worldcup-2010'].rankings);assert.equal(managers.evaluations.find(p=>p.bestManager).id,'m-fjelstul-419');}
 else if(final2006){const lines=fs.readFileSync('audit/worldcup-2006-final-evaluation-20261210.txt','utf8').split('\n');const rows=lines.map(l=>l.match(/^(wc06-\w+-\d+) \| ([^|]+) \| (.*?) \| (\w+\/[SABCD][+-]?\/\d+) \| (KEEP|CHANGE|ADD)$/)).filter(Boolean);assert.equal(rows.length,279);assert.deepEqual(d.players.map(p=>[p.id,`${p.position}/${p.tier}/${p.rank}`]),rows.map(r=>[r[1],r[4]]));assert.equal(d.topClass.length,103);assert.equal(d.elite.length,29);assert.equal(d.meta.verification.omittedAppearedPlayers.length,32);assert.equal(new Set(d.players.map(p=>p.externalPlayerId)).size,279);const xi=lines.map(l=>l.match(/^(GK|RB|RCB|LCB|LB|DM|RCM|LCM|CAM|RST|LST) \| (wc06-\w+-\d+) \| ([^|]+) \| (\w+\/[SABCD][+-]?\/\d+)$/)).filter(Boolean);assert.deepEqual(d.bestXi.map(p=>[p.playerId,`${p.position}/${p.tier}/${p.rank}`]),xi.map(r=>[r[2],r[4]]));}
 else if(!final2002&&!final2010&&!final2006&&!final2018&&!final2014&&!final2022) assert.equal(d.players.length,b.players.length);
 else if(final2014){const lines=fs.readFileSync('audit/worldcup-2014-final-evaluation-20261210.txt','utf8').split('\n');const rows=lines.filter(l=>/^wc14-\S+ \| .*? \| [A-Z]+\/[A-Z+-]+\/\d+ \| .*? \| (KEEP|CHANGE|ADD)$/.test(l)).map(l=>l.split(' | '));assert.equal(rows.length,259);assert.deepEqual(d.players.map(p=>[p.id,`${p.position}/${p.tier}/${p.rank}`]),rows.map(r=>[r[0],r[2]]));assert.equal(d.topClass.length,119);assert.equal(d.elite.length,29);assert.equal(d.meta.verification.omittedAppearedPlayers.length,50);assert.equal(new Set(d.players.map(p=>p.externalPlayerId)).size,259);const xi=lines.filter(l=>/^(GK|RB|CB|LB|DM|CM|RW|CAM|LW|ST) \| wc14-\S+ \| .*? \| [A-Z]+\/[A-Z+-]+\/\d+$/.test(l)).map(l=>l.split(' | '));assert.deepEqual(d.bestXi.map(p=>[p.position,p.playerId]),xi.map(r=>[r[0],r[1]]));const old=new Map(b.players.map(p=>[p.id,p]));for(const p of d.players){const prev=old.get(p.id);if(prev)for(const k of ['born','club','shirtNumber','externalPlayerId','appearances','starts','minutes','goals','redCards','matchLogs'])assert.deepEqual(p[k],prev[k],p.id+' '+k);} }
 else if(final2018){ const spec=fs.readFileSync('audit/worldcup-2018-final-evaluation-20261210.txt','utf8'); const rows=[...spec.matchAll(/^(wc18-\S+) \| (.*?) \| (.*?) \| (\w+\/[^/]+\/\d+) \| (KEEP|CHANGE|ADD)$/gm)]; assert.equal(rows.length,271); assert.deepEqual(d.players.map(p=>[p.id,`${p.position}/${p.tier}/${p.rank}`]),rows.map(r=>[r[1],r[4]])); assert.equal(d.topClass.length,101); assert.equal(d.elite.length,28); assert.equal(d.meta.verification.omittedAppearedPlayers.length,37); assert.equal(new Set(d.players.map(p=>p.externalPlayerId)).size,271); const xi=[...spec.matchAll(/^(GK|RB|RCB|LCB|LB|DM|CM|RW|CAM|LW|ST) \| (wc18-\S+) \| .*? \| 주 포지션 .*? \| (\S+) \| rank (\d+)$/gm)]; assert.deepEqual(d.bestXi.map(p=>[p.position,p.playerId,`${p.tier}/${p.rank}`]),xi.map(r=>[['RCB','LCB'].includes(r[1])?'CB':r[1],r[2],`${r[3]}/${r[4]}`])); }
 else {
 const spec=fs.readFileSync('audit/worldcup-2002-verified-final-evaluation-20261210.txt','utf8');
 const rows=[...spec.matchAll(/^(wc-[^ ]+) \| (.*?) \| .*? → (\w+):([SABCD][+-]?):(\d+) \| (유지|변경|추가)$/gm)];
 assert.equal(rows.length,255);
 assert.deepEqual(d.players.map(p=>[p.id,p.position,p.tier,p.rank]),rows.map(r=>[r[1],r[3],r[4],Number(r[5])]));
 assert.deepEqual(d.topClass,rows.filter(r=>['S','A+','A','A-'].includes(r[4])).map(r=>r[1]));
 assert.deepEqual(d.elite,rows.filter(r=>['S','A+'].includes(r[4])).map(r=>r[1]));
 assert.equal(d.topClass.length,104);assert.equal(d.elite.length,20);
 assert.equal(d.meta.verification.omittedAppearedPlayers.length,44);assert.equal(new Set(d.players.map(p=>p.externalPlayerId)).size,255);
 const xi=[...spec.matchAll(/^(GK|RB|CB-R|CB-L|LB|DM|CM|RW|LW|ST-SS|ST-CF) \| (wc-[^ ]+) \| .*? \| primaryPosition=(\w+) \| tier=([SABCD][+-]?) \| positionRank=(\d+)$/gm)];
 assert.equal(xi.length,11);const pitchOrder=[...xi];const right=pitchOrder.findIndex(r=>r[1]==='CB-R'),left=pitchOrder.findIndex(r=>r[1]==='CB-L');[pitchOrder[right],pitchOrder[left]]=[pitchOrder[left],pitchOrder[right]];assert.deepEqual(d.bestXi.map(p=>[p.position,p.playerId,p.tier,p.rank]),pitchOrder.map(r=>[r[1].split('-')[0],r[2],r[4],Number(r[5])]));
 const managers=JSON.parse(fs.readFileSync('data/managers/worldcup-2002.json','utf8'));const assessments=JSON.parse(fs.readFileSync('data/manager-assessments.json','utf8'));
 const mrows=[...spec.matchAll(/^(\d{2}) \| (m-fjelstul-\d+) \| (\w+) \| (.*?) \| 기존 .*? → ([SABCD][+-]?):(\d+) \| (.*?) \| (.*)$/gm)];
 assert.equal(mrows.length,17);assert.deepEqual(managers.evaluations.map(p=>[p.id,p.team,p.tier,p.rank,p.tactic,p.reason]),mrows.map(r=>[r[2],r[3],r[5],Number(r[6]),r[7],r[8]]));assert.deepEqual(managers.evaluations,assessments.editions['worldcup-2002'].rankings);assert.deepEqual(managers.evaluations.filter(p=>p.bestManager).map(p=>p.id),['m-fjelstul-168']);assert.deepEqual(d.matches,b.matches);assert.deepEqual(d.awards,b.awards);
 }
 assert.equal(new Set(d.players.map(p=>p.id)).size,d.players.length);
 if(!final2002&&!final2010&&!final2006&&!final2018&&!final2014&&!final2022) assert.deepEqual(d.bestXi,b.bestXi);assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
 assert.ok(d.bestXi.every(x=>d.players.some(p=>p.id===x.playerId)));
 assert.equal(d.meta.status,'draft_unapproved');assert.equal(a.status,'DRAFT');
 assert.equal(a.changes.length,expected[i]);count+=a.changes.length;held+=a.held.length;
 assert.ok(a.changes.every(c=>c.sources.every(s=>a.sources[s])));
 if(!final2002&&!final2010&&!final2006&&!final2018&&!final2014&&!final2022) assert.deepEqual(d.players.map(p=>[p.id,p.position,p.role,p.tier,p.rank]),b.players.map(p=>[p.id,p.position,p.role,p.tier,p.rank]));
 for(const g of d.groups){
  assert.equal(g.table.length,4);
  const ms=d.matches.filter(m=>m.group===g.code);assert.equal(ms.length,6);
  for(const r of g.table){let wins=0,draws=0,losses=0,gf=0,ga=0;
   for(const m of ms.filter(m=>[m.home,m.away].includes(r.club))){const [f,a]=m.home===r.club?[m.homeGoals,m.awayGoals]:[m.awayGoals,m.homeGoals];gf+=f;ga+=a;if(f>a)wins++;else if(f===a)draws++;else losses++}
   assert.deepEqual([r.played,r.wins,r.draws,r.losses,r.gf,r.ga,r.gd,r.points],[3,wins,draws,losses,gf,ga,gf-ga,wins*3+draws]);
  }
 }
 for(const m of d.matches){const et=m.extraTime||m.goldenGoal||m.durationNominalMinutes>90;
  if(et){assert.ok(m.scoreAtRegulation);assert.ok(m.scoreAtRegulation.home<=m.homeGoals&&m.scoreAtRegulation.away<=m.awayGoals);}
  if(m.penaltyShootout){assert.equal(m.homeGoals,m.awayGoals);assert.notEqual(m.penaltyShootout.home,m.penaltyShootout.away);}
 }
 assert.equal(d.matches.reduce((s,m)=>s+m.homeGoals+m.awayGoals,0),a.validation.goals);
 for(const p of d.players){assert.ok(p.starts<=p.appearances);assert.ok(p.goals>=0);if(p.goalsConceded!=null)assert.ok(p.goalsConceded>=0);}
 if(y===2002){assert.deepEqual(d.matches.filter(m=>m.goldenGoalMinute).map(m=>m.goldenGoalMinute).sort((a,b)=>a-b),[94,104,117]);for(const [id,min] of [['wc-ger-carsten-ramelow',355],['wc-par-13',112],['wc-ita-francesco-totti',345]]){const p=d.players.find(p=>p.id===id);assert.equal(p.minutes,min);assert.equal(p.redCards,1)}}
 if(y===2018){const h=d.groups.find(g=>g.code==='H').table;assert.deepEqual(h.filter(r=>['JPN','SEN'].includes(r.club)).map(r=>[r.club,r.rank,r.fairPlayPoints]),[['JPN',2,-4],['SEN',3,-6]]);}
 if(y===2022){const p=d.players.find(p=>p.id==='wc22-por-07');assert.equal(p.clubAtOpening,'Manchester United FC');assert.equal(p.clubAtTournament,'Free agent');assert.equal(a.held.find(h=>h.fields.includes('minutes')).differences.length,194);}
 console.log(y,'passed',a.changes.length,'changes',a.held.length,'held');
}
assert.equal(count,1938);assert.equal(held,14);
const current2026=fs.readFileSync('data/worldcup-2026.json');
const base2026=fs.readFileSync(path.join(base,'data/worldcup-2026.json'));
const final2026=JSON.parse(current2026).audit.independentFinalEvaluation;
const receiptPath='audit/evaluation-applied/worldcup-2026.json';
if (!base2026.equals(current2026) && final2026?.status==='COMPLETE' && fs.existsSync(receiptPath) && !fs.existsSync(path.join(base,receiptPath))) {
 const receipt=JSON.parse(fs.readFileSync(receiptPath,'utf8'));
 assert.equal(receipt.schema,'football-archive-applied-v1');
 assert.equal(receipt.competition,'worldcup');assert.equal(receipt.season,'2026');assert.equal(receipt.status,'APPLIED');
 for(const k of ['sourceBlobSha','sourceCommitSha','baseCommitSha'])assert.equal(receipt[k],final2026[k]);
 assert.equal(receipt.sourcePath,'audit/evaluation-inbox/worldcup-2026.json');
 assert.equal(receipt.sourceBranch,'archive-eval/worldcup-2026');
 assert.equal(receipt.verificationSummary.players,569);
 const before=JSON.parse(base2026),after=JSON.parse(current2026);
 const allowed=new Set(['meta','players','bestXi','bestXiReview','elite','topClass','audit']);
 for(const k of new Set([...Object.keys(before),...Object.keys(after)]))if(!allowed.has(k))assert.deepEqual(after[k],before[k],k);
 const {independentFinalEvaluation,...priorAudit}=after.audit;
 assert.deepEqual(priorAudit,before.audit);
 for(const k of new Set([...Object.keys(before.meta),...Object.keys(after.meta)]))if(!['verification','tierMethod'].includes(k))assert.deepEqual(after.meta[k],before.meta[k],k);
 execFileSync(process.execPath,['scripts/verify-worldcup-2026-audit.mjs',base],{stdio:'inherit'});
} else if (!base2026.equals(current2026)) {
 const baseline=JSON.parse(base2026);
 const danilo=baseline.players.find(p=>p.id==='wc26-bra-18');
 const corrections=JSON.parse(fs.readFileSync('audit/player-source-corrections-2-0-2.json'));
 const change=corrections.find(row=>row.context==='worldcup-2026'&&row.id==='wc26-bra-18');
 assert.ok(change,'2026 name correction requires provenance');
 assert.equal(danilo.nameOriginal,'Danilo Santos');
 assert.equal(danilo.nameKo,'다닐루 산투스');
 assert.equal(danilo.born,'2001-04-29');
 assert.equal(danilo.clubAtTournament,'Botafogo');
 assert.deepEqual([change.oldName,change.newName,change.oldBorn,change.newBorn],
  ['Danilo Santos','Danilo','2001-04-29','2001-04-29']);
 assert.match(change.source,/^https:\/\//);
 // Compare the entire World Cup payload after applying only the documented registered name.
 danilo.name=danilo.nameOriginal='Danilo';
 danilo.nameKo='다닐루';
 assert.deepEqual(JSON.parse(current2026),baseline);
}
console.log('All historical structures and protected 2026 data passed');
