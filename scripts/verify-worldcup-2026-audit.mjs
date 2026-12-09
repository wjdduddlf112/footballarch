import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
const base=process.argv[2];assert.ok(base);
const read=(y,root='.')=>JSON.parse(fs.readFileSync(path.join(root,'data',`worldcup-${y}.json`),'utf8'));
const d=read(2026),b=read(2026,base),a=d.audit.worldCup2026Review;
assert.equal(d.meta.status,'draft_unapproved');assert.equal(a.status,'DRAFT');
assert.equal(d.participants.length,48);assert.equal(new Set(d.participants).size,48);
assert.equal(d.groups.length,12);assert.equal(d.matches.length,104);
assert.equal(new Set(d.matches.map(m=>m.matchId)).size,104);
assert.equal(d.matches.filter(m=>m.round==='group').length,72);
assert.equal(d.matches.filter(m=>m.round==='round_of_32').length,16);
assert.equal(d.evaluatedClubs.length,32);assert.equal(d.groups.flatMap(g=>g.table.filter(r=>r.qualified)).length,32);
assert.deepEqual(d.matches.map(m=>[m.matchId,m.date,m.home,m.away,m.homeGoals,m.awayGoals,m.penaltyShootout]),b.matches.map(m=>[m.matchId,m.date,m.home,m.away,m.homeGoals,m.awayGoals,m.penaltyShootout]));
assert.deepEqual(d.groups,b.groups);assert.deepEqual(d.awards,b.awards);assert.deepEqual(d.placements,b.placements);
assert.equal(d.matches.reduce((s,m)=>s+m.homeGoals+m.awayGoals,0),308);
for(const g of d.groups){assert.equal(g.table.length,4);const ms=d.matches.filter(m=>m.group===g.code);assert.equal(ms.length,6);for(const r of g.table){let w=0,dr=0,l=0,gf=0,ga=0;for(const m of ms.filter(m=>[m.home,m.away].includes(r.club))){const [x,y]=m.home===r.club?[m.homeGoals,m.awayGoals]:[m.awayGoals,m.homeGoals];gf+=x;ga+=y;if(x>y)w++;else if(x===y)dr++;else l++;}assert.deepEqual([r.played,r.wins,r.draws,r.losses,r.gf,r.ga,r.gd,r.points],[3,w,dr,l,gf,ga,gf-ga,w*3+dr]);}}
const third=d.groups.map(g=>g.table.find(r=>r.rank===3)).sort((a,b)=>b.points-a.points||b.gd-a.gd||b.gf-a.gf);assert.equal(third.filter(r=>r.qualified).length,8);assert.ok(third.slice(0,8).every(r=>r.qualified)&&third.slice(8).every(r=>!r.qualified));
const qualified=d.groups.flatMap(g=>g.table.filter(r=>r.qualified).map(r=>r.club)).sort();assert.deepEqual(d.evaluatedClubs.slice().sort(),qualified);assert.deepEqual(d.matches.filter(m=>m.round==='round_of_32').flatMap(m=>[m.home,m.away]).sort(),qualified);
for(const m of d.matches){assert.equal(m.durationNominalMinutes,m.extraTime?120:90);assert.ok(m.scoreAtRegulation.home<=m.homeGoals&&m.scoreAtRegulation.away<=m.awayGoals);if(!m.extraTime)assert.deepEqual(m.scoreAtRegulation,{home:m.homeGoals,away:m.awayGoals});if(m.penaltyShootout){assert.equal(m.homeGoals,m.awayGoals);assert.notEqual(m.penaltyShootout.home,m.penaltyShootout.away)}}
const final=d.audit.independentFinalEvaluation;
if(final){
  assert.equal(final.status,'COMPLETE');
  const spec=fs.readFileSync('audit/worldcup-2026-final-evaluation-20261210.txt','utf8');
  const section=(a,b)=>spec.split('\n'+a+'. ')[1].split('\n'+b+'. ')[0];
  const rows=section(4,5).split('\n').filter(l=>l.startsWith('wc26-')).map(l=>l.split(' | '));
  assert.equal(rows.length,569);assert.equal(d.players.length,569);
  const actual=new Map(d.players.map(p=>[p.id,p]));
  assert.equal(actual.size,569);
  for(const r of rows){const p=actual.get(r[0]);assert.ok(p);assert.deepEqual([p.nameOriginal,p.club,p.position,p.tier,p.rank],[r[1],r[2],r[3],r[4],Number(r[5])]);}
  assert.deepEqual(d.bestXi,JSON.parse(section(8,9).split('\n').find(l=>l.startsWith('[{'))));
  assert.deepEqual(d.topClass,rows.filter(r=>['S','A+','A','A-'].includes(r[4])).map(r=>r[0]));
  assert.deepEqual(d.elite,rows.filter(r=>['S','A+'].includes(r[4])).map(r=>r[0]));
  const byPosition=Map.groupBy(d.players,p=>p.position);
  for(const group of byPosition.values())assert.deepEqual(group.map(p=>p.rank).sort((x,y)=>x-y),group.map((_,i)=>i+1));
  const managers=JSON.parse(fs.readFileSync('data/managers/worldcup-2026.json','utf8'));
  const assessments=JSON.parse(fs.readFileSync('data/manager-assessments.json','utf8'));
  const mr=section(7,8).split('\n').filter(l=>/^\d+ \|/.test(l)).map(l=>l.split(' | '));
  assert.equal(managers.evaluations.length,32);
  assert.deepEqual(managers.evaluations,assessments.editions['worldcup-2026'].rankings);
  assert.deepEqual(managers.evaluations.map(p=>[p.id,p.team,p.tier,p.rank]),mr.map(r=>[r[2],r[1],r[4].split(' -> ')[1].split('/')[0],Number(r[0])]));
  assert.equal(managers.evaluations.find(p=>p.bestManager).id,'m-fifa-42024492473f32f1');
  const basePlayers=new Map(b.players.map(p=>[p.id,p]));
  const additions=section(6,7).split('\n').filter(l=>l.startsWith('{')).map(JSON.parse);
  assert.equal(additions.length,19);
  for(const p of d.players){const before=basePlayers.get(p.id);const added=additions.find(x=>x.id===p.id);
    const facts=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!['tier','rank','review'].includes(k)));
    assert.ok(before||added);assert.deepEqual(facts(p),facts(added||before));}
}else{assert.equal(d.players.length,550);assert.equal(new Set(d.players.map(p=>p.id)).size,550);assert.deepEqual(d.players.map(p=>[p.id,p.position,p.role,p.tier,p.rank]),b.players.map(p=>[p.id,p.position,p.role,p.tier,p.rank]));assert.deepEqual(d.bestXi,b.bestXi);assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);assert.ok(d.bestXi.every(x=>d.players.some(p=>p.id===x.playerId)));}
assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);assert.ok(d.bestXi.every(x=>d.players.some(p=>p.id===x.playerId)));
assert.equal(d.players.filter(p=>p.assistsProvider==='FIFA (via tracker)').length,final?568:549);assert.equal(d.players.filter(p=>p.officialMinutesIncludingStoppage!=null).length,final?568:549);
for(const p of d.players){assert.equal(p.appearances,p.matchLogs.length);assert.equal(p.starts,p.matchLogs.filter(l=>l.starter).length);assert.equal(p.minutes,p.matchLogs.reduce((s,l)=>s+l.minutes,0));assert.ok(p.goals>=0);if(p.position==='GK'){assert.ok(Number.isInteger(p.goalsConceded)&&p.goalsConceded>=0);assert.equal(p.goalsConcededSource,a.sources.matches)}}
assert.equal(d.players.filter(p=>p.position==='GK').length,42);
for(const c of d.evaluatedClubs){let gks=d.players.filter(p=>p.club===c&&p.position==='GK');if(final){const expected=final.candidateCapExceptions.filter(id=>d.players.some(p=>p.id===id&&p.club===c)).length;assert.ok(d.players.filter(p=>p.club===c).length<=22+expected);}else assert.ok(d.players.filter(p=>p.club===c).length<=22);assert.equal(gks.reduce((s,p)=>s+p.goalsConceded,0),d.matches.filter(m=>m.home===c||m.away===c).reduce((s,m)=>s+(m.home===c?m.awayGoals:m.homeGoals),0));}
const p=d.players.find(p=>p.id==='wc26-bih-24');assert.equal(p.nameOriginal,'Arjan Malić');assert.equal(p.born,'2005-08-28');assert.equal(p.assists,null);assert.equal(d.players.find(p=>p.id==='wc26-esp-23').goalsConceded,1);
assert.equal(a.held.length,8);assert.equal(a.scope.trackerRosterMatched,550);assert.equal(a.changes.length,1950);
for(const y of [2002,2006,2010,2014,2018,2022])assert.deepEqual(fs.readFileSync(`data/worldcup-${y}.json`),fs.readFileSync(path.join(base,'data',`worldcup-${y}.json`)));
console.log('2026 structure, 104 scores, 48 group rows, candidate totals, 42 keeper totals, FIFA metrics, XI and 6 unchanged historical datasets passed');
