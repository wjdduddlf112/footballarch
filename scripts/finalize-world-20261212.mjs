import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {aggregateWorld,worldClassTiers} from '../assets/hall-of-fame.mjs';
import {buildClubRegistry} from '../assets/club-identity.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const write=(p,d)=>writeFileSync(p,JSON.stringify(d)+'\n');
const hash=p=>execFileSync('git',['hash-object',p],{encoding:'utf8'}).trim();
const pIndex=read('audit/world-player-integration/index.json'),xIndex=read('audit/world-best-xi/index.json'),h=read('audit/world-hall-of-fame/rebuild.json');
const expected=Array.from({length:27},(_,i)=>`${1999+i}-${String((2000+i)%100).padStart(2,'0')}`);
const load=index=>{const out={};for(const s of index.segments){assert.equal(hash(s.path),s.blobSha,s.path);for(const [k,v] of Object.entries(read(s.path).seasons)){assert.ok(!out[k],k);out[k]=v}}assert.deepEqual(Object.keys(out).sort(),expected);return out};
const p=load(pIndex),x=load(xIndex),db=read('data/world-index.json');
assert.equal(hash('data/manager-assessments.json'),h.sources.managerAssessmentBlob);
assert.equal(hash('data/manager-master.json'),h.sources.managerMasterBlob);
const clubFor=buildClubRegistry(read('data/club-master.json'),read('data/clubs.json'));
const norm=s=>String(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const tier=t=>({A:'A0',B:'B0',C:'C0'}[t]??t);
const players={},grades={schemaVersion:1,baselineCommit:pIndex.baseCommitSha,columns:['playerId','primaryPosition','worldTier','worldPositionRank','estimateConfidence'],players:{},seasons:{}};
const sourceCache=new Map();
function getSource(file){if(!sourceCache.has(file)){const d=read(file);sourceCache.set(file,{players:new Map(d.players.map(r=>[r.id,r])),clubs:new Map(d.clubs.map(r=>[r.id,r]))})}return sourceCache.get(file)}
const issues=[],resolvedRefs=new Set();
function clubsFor(r,s){const names=new Map();for(const ref of r.records.filter(z=>z.qualified)){const source=getSource(ref.file),player=source.players.get(ref.id),club=source.clubs.get(ref.teamId);if(!club||!player||player.club!==ref.teamId){issues.push({season:s,id:r.id,ref,reason:'source player/club missing or changed'});continue}const c=clubFor(club)||club;names.set(c.id,c.name||club.nameOriginal||club.name||club.id);resolvedRefs.add(ref.file+':'+ref.id)}assert.ok(names.size,'No resolvable club '+s+' '+r.id);return [...names.values()].sort((a,b)=>a.localeCompare(b,'en')).join(' / ')}
let total=0,wc=0;
for(const s of expected){const rows=p[s].rows,byId=new Map(),labels=new Map();assert.equal(rows.length,p[s].candidateCount);for(const r of rows){assert.ok(!byId.has(r.id));byId.set(r.id,r);const bio={nameOriginal:r.name,nameKo:r.nameKo||r.name,born:r.born};if(players[r.id]){assert.equal(norm(players[r.id].nameOriginal),norm(bio.nameOriginal));assert.equal(players[r.id].born,bio.born)}else players[r.id]=bio;assert.equal(r.worldClass,worldClassTiers.includes(tier(r.tier)));assert.ok(!r.held);grades.players[r.id]=players[r.id];if(r.worldClass)labels.set(r.id,clubsFor(r,s))}
const candidates=rows.map(r=>({playerId:r.id,primaryPosition:r.position,worldTier:tier(r.tier),worldClass:r.worldClass,worldPositionRank:r.rank??null,comparativeRank:r.comparativeRank??null,confidence:r.confidence??null,records:r.records.map(z=>({...z,club:z.teamId}))}));
const rankings=rows.filter(r=>r.worldClass).map(r=>({playerId:r.id,position:r.position,rank:r.rank,club:labels.get(r.id),tier:tier(r.tier)}));assert.equal(rankings.length,p[s].worldClassCount);
const slots=x[s].slots.map(r=>{const q=byId.get(r.playerId);assert.ok(q?.worldClass);assert.equal(tier(q.tier),tier(r.tier));assert.equal(q.rank,r.rank);assert.equal(q.position,r.primaryPosition);return {playerId:r.playerId,position:r.position,slot:r.position,primaryPosition:r.primaryPosition,club:labels.get(r.playerId),x:r.x,y:r.y}});
assert.equal(slots.length,11);assert.equal(new Set(slots.map(r=>r.playerId)).size,11);
db.seasons[s]={...db.seasons[s],reviewCoverage:{candidateCount:rows.length,gradedCount:rows.length,ungradedCount:0,worldClassCount:rankings.length,estimatedCount:0},candidates,worldClass:{status:'published_review',rankings},bestXi:{status:'published_review',formation:x[s].formation,slots}};
grades.seasons[s]=rows.map(r=>[r.id,r.position,tier(r.tier),r.rank??null,null]);total+=rows.length;wc+=rankings.length;
}
db.players=players;delete db.playerAliases;
db.meta={...db.meta,baselineCommit:pIndex.baseCommitSha,candidateRatingsFile:'world-candidate-ratings.json.gz',assessmentCounts:{candidateRows:total,originalReviewed:total,additionalGraded:0,directlyReviewed:total,comparativeEstimates:0,worldClassRows:wc,worldClassPlayers:h.summary.worldClassPlayers,hallOfFamePlayers:h.summary.inducted,ungraded:0},finalIntegration:{playerIntegrationCommit:h.sources.playerIntegrationCommit,bestXiCommit:h.sources.bestXiCommit,hallOfFameCommit:'1ad128621fbdfc2f38337befb920ffe9f05bde1b',sourceSnapshot:pIndex.baseCommitSha,nonWorldClassNullRankCount:pIndex.totals.nonWorldClassNullRankCount,sourceReferenceIssues:issues}};
const result=aggregateWorld(db);
assert.deepEqual(result.issues,[]);
assert.equal(result.summary.worldClassSeasons,27);assert.equal(result.summary.bestXiSeasons,27);assert.equal(result.summary.worldClassSelections,4072);assert.equal(result.summary.bestXiSelections,297);assert.equal(result.summary.worldClassPlayers,1347);
assert.equal(total,9134);assert.equal(result.inducted.length,284);
assert.deepEqual(result.inducted.map(r=>r.id),h.players.map(r=>r.id));
for(const [i,r] of result.inducted.entries()){const a=h.players[i];for(const k of ['worldClassCount','bestXiCount','induction','first','last','longestStreak','position','tiers'])assert.deepEqual(r[k],a[k],r.id+' '+k);assert.deepEqual(r.entries.map(e=>[e.season,e.tier,e.position]),a.entries.map(e=>[e.season,e.tier,e.position]));assert.deepEqual(r.bestXi.map(e=>[e.season,e.slot,e.primaryPosition]),a.bestXi.map(e=>[e.season,e.slot,e.primaryPosition]))}
assert.deepEqual(issues,[],'source reference mismatch');
write('data/world-index.json',db);writeFileSync('data/world-candidate-ratings.json.gz',gzipSync(JSON.stringify(grades)));
assert.deepEqual(JSON.parse(gunzipSync(readFileSync('data/world-candidate-ratings.json.gz'))),grades);
let ui=readFileSync('assets/world.js','utf8');ui=ui.replace('let worldClassReview, worldClassReview2, worldClassReview3;\n','').replace(/  const review = worldClassReview[^\n]*\n[\s\S]*?  const controls = /,'  const classRankings = worldClass.rankings;\n  const className = row => name(row.playerId);\n  const classBorn = row => person(row.playerId).born;\n  const controls = ').replace('showContent(reviewNotice + controls','showContent(controls').replace(/  \[db, worldClassReview[^\n]*\n(?:  if \(worldClassReview[^\n]*\n){3}/,'  [db] = await Promise.all([readJson("./data/world-index.json"),managerView || loadTeams(),loadEmblems()]);\n');
assert.ok(!ui.includes('worldClassReview')&&!ui.includes('reviewNotice'));writeFileSync('assets/world.js',ui);
writeFileSync('world.html',readFileSync('world.html','utf8').replace(/assets\/world\.js\?v=[^"]+/,'assets/world.js?v=20261212-final-world'));
let managerUi=readFileSync('assets/manager-world.mjs','utf8');managerUi=managerUi.replace("root.innerHTML = '<h3>명예의 전당</h3>' + render(managerHonors(world,{includeDrafts:true}));","root.innerHTML = '<h3>명예의 전당</h3><p class=\"small muted\">현재 감독 평가에는 검토 중인 잠정 기록이 포함되어 있습니다.</p>' + render(managerHonors(world,{includeDrafts:true}));");writeFileSync('assets/manager-world.mjs',managerUi);
for(const file of ['assets/hall-of-fame-ui.mjs','assets/world.js'])writeFileSync(file,readFileSync(file,'utf8').replaceAll('manager-world.mjs?v=20261209-tier','manager-world.mjs?v=20261212-final-world'));
writeFileSync('hall-of-fame.html',readFileSync('hall-of-fame.html','utf8').replace(/assets\/hall-of-fame-ui\.mjs\?v=[^"]+/,'assets/hall-of-fame-ui.mjs?v=20261212-final-world'));
// Preserve original null ranks for non-selected candidates; no invented confidence estimates.
let verify=readFileSync('scripts/verify-world-integration.mjs','utf8');verify=verify.replace('assert.ok(position === null ? rank === null : Number.isInteger(rank) && rank > 0);','assert.ok(position === null ? rank === null : (rank === null && !worldClassTiers.includes(tier)) || Number.isInteger(rank) && rank > 0);');writeFileSync('scripts/verify-world-integration.mjs',verify);
write('audit/world-hall-of-fame/final-verification.json',{schema:'football-archive-final-world-verification-v1',status:'DATA_VALIDATED',summary:result.summary,sourceReferenceCount:resolvedRefs.size,sourceReferenceIssues:issues,managerAssessmentBlob:h.sources.managerAssessmentBlob,stagedHallOfFameBlob:hash('audit/world-hall-of-fame/rebuild.json'),candidateRows:total,inductees:result.inducted.map(r=>r.id)});
console.log(JSON.stringify({summary:result.summary,sourceReferenceCount:resolvedRefs.size,issues},null,2));
