import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gzipSync,gunzipSync} from 'node:zlib';
import {aggregateWorld,positions,worldClassTiers,worldTiers,rankHallRecords} from '../assets/hall-of-fame.mjs';
import {buildClubRegistry} from '../assets/club-identity.mjs';
const base='890a3e61f5f9403571a43ef802babe3477460e65', initial='a08551325dbc7537a6dbfce50d247224c1bd2211';
const dir='audit/world-tier-calibration-v2/';
const reportPath=dir+'stage19-application-final.json';
const git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:64*1024*1024}).trim();
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const write=(p,d)=>writeFileSync(p,JSON.stringify(d)+'\n');
const hash=p=>git('hash-object',p);
const same=(a,b,msg)=>assert.deepEqual(a,b,msg);
const pins={'integration-manifest.json':'f76bc34db0104168fec487f7b42378899b8dd3b3','integration-validation-final.json':'251b9930575dfe02201daa466e25f0ee8cb894ed','criteria-v2-approved.json':'de98461c36a69e2ba0a681a525d773c27642959f','stage18-risk-boundary-adjudication.json':'ddaea1b0c0c517bb9af99b21103aede85c6069f6'};
for(const [p,sha] of Object.entries(pins))same(hash(dir+p),sha,p);
const m=read(dir+'integration-manifest.json'),v=read(dir+'integration-validation-final.json');
same(m.status,'COMPLETE');same(v.status,'COMPLETE');same(m.applyEligible,true);same(v.stage19Eligible,true);same(m.mainHead,base);
same(git('rev-parse','origin/main'),base,'main moved');
same(hash('data/world-index.json'),m.worldIndex.blobSha);
same(m.seasons.length,27);same(new Set(m.seasons.map(s=>s.season)).size,27);
for(const s of m.seasons){same(hash(s.sourcePath),s.sourceBlobSha,s.sourcePath);same(hash(s.evaluationPath),s.evaluationBlobSha,s.evaluationPath);}
const db=read('data/world-index.json'),old=structuredClone(db),oldHall=aggregateWorld(old);
same(oldHall.issues,[]);same(oldHall.summary.worldClassSelections,4072);same(oldHall.summary.inducted,284);
const oldOrder=(a,b)=>b.worldClassCount-a.worldClassCount||b.tiers.S-a.tiers.S||b.tiers['A+']-a.tiers['A+']||b.tiers.A-a.tiers.A||b.bestXiCount-a.bestXiCount||a.nameOriginal.localeCompare(b.nameOriginal,'en',{sensitivity:'base'})||a.id.localeCompare(b.id);
const priorHall=[...oldHall.inducted].sort(oldOrder);
const normalize=t=>typeof t==='string'?t.replace(/^([ABC])0$/,'$1'):t;
const clubFor=buildClubRegistry(read('data/club-master.json'),read('data/clubs.json'));
const cache=new Map();
function source(file){if(!cache.has(file)){const d=read(file);cache.set(file,{players:new Map(d.players.map(p=>[p.id,p])),clubs:new Map(d.clubs.map(c=>[c.id,c]))});}return cache.get(file);}
function clubLabel(r){const names=new Map();for(const ref of r.records.filter(x=>x.qualified)){const s=source(ref.file),p=s.players.get(ref.id),c=s.clubs.get(ref.teamId);assert(p&&c&&p.club===ref.teamId,'unresolved club '+r.playerId+' '+ref.id);const z=clubFor(c)||c;names.set(z.id,z.name||c.nameOriginal||c.name||c.id);}assert(names.size,r.playerId);return [...names.values()].sort((a,b)=>a.localeCompare(b,'en')).join(' / ');}
const notes={
'1999-00':'Redondo anchors with Keane as a two-way left interior and Veron distributing; Zidane is omitted because a dedicated 10 would displace the two-way midfield. Figo provides right width over Mendieta; Raul leads the line ahead of Shevchenko and Jardel for movement and combination.',
'2000-01':'Hyypia supplies aerial coverage beside Nesta rather than Ayala; Cafu gives overlapping width outside Figo rather than Angloma. Rivaldo starts left of Totti with freedom to move inside, and Effenberg supplies progressive passing alongside Keane. Raul is the mobile lone striker over Crespo and Shevchenko.',
'2001-02':'Vieira covers Ballack in a double pivot, Henry attacks from the left half-space (rather than Pires) and Van Nistelrooy occupies the box ahead of Trezeguet. Zidane links both attackers; Makelele is omitted in favor of Vieira’s defensive range and carrying.',
'2002-03':'Makelele screens the two centre backs and allows Vieira/Nedved to advance; Pirlo is a higher-ranked deep playmaker but Zidane already supplies creation. Nedved is the left shuttler in a narrow diamond rather than a pure winger; Henry and Van Nistelrooy complement each other ahead of Makaay.',
'2003-04':'Vieira supplies ball-winning and covering beside Pirlo rather than the more advanced Lampard; Deco and Ronaldinho occupy the two inside channels. Totti and Giuly miss out because the narrow attacking roles are already occupied.',
'2004-05':'Gerrard supplies transition coverage and vertical running alongside Lampard and Makelele; Deco and Xavi offer different control qualities but not the same running profile. Ronaldinho is a free 10 over Riquelme, behind Henry and Eto’o.',
'2005-06':'Makelele balances Deco’s progression; Lampard and Pirlo are omitted to retain defensive screening and the Barcelona-style link with Ronaldinho. Eto’o is retained ahead of Henry for central pressing and runs behind with Ronaldinho and Gerrard on the flanks.',
'2006-07':'Essien covers Pirlo defensively; Scholes and Lampard rank higher but duplicate more of the creative or advanced work. Vidic complements Ferdinand as a physical aerial stopper rather than Carvalho. Totti links Ronaldo, Ronaldinho and Kaka as the central forward.',
'2007-08':'Ramos offers defensive balance opposite Evra rather than two aggressively overlapping fullbacks; Cambiasso screens Fabregas and Gerrard, with Senna an equal-tier alternative. Torres provides depth behind the attacking midfield ahead of Toni.',
'2008-09':'Lampard replaces Iniesta: higher S evaluation and late box runs alongside Xavi’s circulation and Cambiasso’s screen. Evra retains defensive coverage opposite Alves; Eto’o presses and runs in behind Messi and Ronaldo, ahead of Forlan as a combination choice. Ronaldo can operate from the left.',
'2009-10':'Pique offers left-side build-up and aerial support alongside Lucio instead of Samuel. Milito retains his central combination with Sneijder ahead of Drogba; Messi and Ronaldo occupy the wide attacking channels while Cambiasso covers Xavi.',
'2010-11':'Nani retains conventional right-side delivery opposite Ronaldo and Messi’s central roaming; Hulk is an equal-tier direct alternative. Busquets anchors Xavi and Iniesta; Ozil is not a separate 10 in this structure.',
'2011-12':'The existing 4-3-3 matches the top evaluated core. Pirlo controls build-up, Xavi and Iniesta circulate, and Silva supports Messi and Ronaldo from the right; Ozil would require a separate 10 and Van Persie another central forward.',
'2012-13':'Ribery stays left for genuine width; Messi plays an inside-right role and Ronaldo a central scoring role, preserving primary positions. Iniesta remains the progressive left interior alongside Schweinsteiger and Martinez rather than Vidal/Gundogan; Muller and Lewandowski are alternatives excluded by the exceptional S attacking trio.',
'2013-14':'Lahm moves from RB to his evaluated DM role to protect Yaya Toure and Di Maria; Juanfran, the top RB, restores natural right-back coverage. Modric is omitted from the midfield rather than forced into the anchor role. Robben and Ronaldo flank Suarez.',
'2014-15':'Busquets covers De Bruyne’s advanced right interior and Verratti’s ball retention; Fabregas is an alternative passer, but Verratti provides deeper progression. Boateng complements Pique with recovery pace; Alves overlaps Messi, while Neymar is excluded for Ronaldo on the left.',
'2015-16':'Bonucci gives distribution alongside Godin’s defensive command rather than Silva or Alderweireld. Iniesta retains left-side control with Modric and Kante rather than Pogba or Kroos. The front three are all S, with Higuain excluded by Suarez’s central role.',
'2016-17':'Carvajal balances Marcelo’s attacking freedom; Chiellini provides left-footed defensive cover alongside Ramos ahead of Bonucci/Godin. Kroos and Modric control play with Kante behind; Eriksen has no dedicated 10 and Neymar is blocked by Ronaldo.',
'2017-18':'Switch to 4-2-3-1 to avoid using Messi as a nominal left winger: Messi plays centrally behind Ronaldo, Salah remains right, Neymar supplies natural left-side creation; Fernandinho screens De Bruyne in the pivot. Modric is the sacrificed interior. Koulibaly gives physical coverage beside Ramos rather than Varane.',
'2018-19':'Mbappe replaces Lewandowski as the higher S-rated central forward, attacking depth behind Messi and Hazard. Fernandinho retains defensive screening over De Jong, and Alexander-Arnold provides wide delivery opposite Robertson rather than Kimmich.',
'2019-20':'Ronaldo replaces Neymar on the left: S over A+ and direct goal threat complementing Messi/Muller’s creation and Lewandowski’s central role. Kimmich provides mobility and circulation next to De Bruyne, Alaba supplies left-footed distribution beside Van Dijk.',
'2020-21':'Cancelo is deployed as an inverted left-back rather than Shaw to complement Hakimi’s outside runs; Mbappe is a left-channel inside forward alongside Lewandowski and Messi, rather than a pure winger such as Son. Kimmich and Kante cover Bruno.',
'2021-22':'The existing core is consistent with the top evaluations: Rodri screens Modric and De Bruyne, Vinicius and Salah supply width around Benzema. Lewandowski/Mbappe are excluded by a single central slot; Muller has no separate 10.',
'2022-23':'Gundogan is retained over Odegaard as a left interior who can support Rodri in buildup and make late runs, complementing De Bruyne’s advanced role. Kim and Dias are top centre backs; Mbappe is excluded by Haaland’s central slot.',
'2023-24':'Saka retains natural right width and defensive support for Carvajal rather than Palmer’s more central creative tendency. Bellingham is a free left interior, Valverde covers right transitions and Rodri anchors; Wirtz and Mbappe miss out due slot constraints.',
'2024-25':'Vitinha anchors progression and Rice provides running cover for Pedri. Salah retains the right slot over equal S Yamal; Dembele is a mobile central forward with Raphinha left; Wirtz has no dedicated 10.',
'2025-26':'Dimarco replaces Mendes: S versus A+ and left-side delivery supported by Rice’s covering role. Bruno operates as an advanced right interior while Vitinha and Rice provide balance; Mbappe is excluded by Kane’s central role.'
};
const edits={'2008-09':{'LCM':'Frank Lampard'},'2013-14':{'RB':'Juanfran','DM':'Philipp Lahm'},'2018-19':{'ST':'Kylian Mbappé'},'2019-20':{'LAM':'Cristiano Ronaldo'},'2025-26':{'LB':'Federico Dimarco'}};
const stats={candidates:0,tierChanges:0,rankChanges:0,tierOrRankChanges:0,entries:0,exits:0,groups:0,worldClass:0},dist={},seasonReports=[];
const grades=JSON.parse(gunzipSync(readFileSync('data/world-candidate-ratings.json.gz')));
same(grades.baselineCommit,db.meta.baselineCommit);same(Object.keys(grades.seasons).sort(),Object.keys(db.seasons).sort());
const oldGradePlayers=structuredClone(grades.players);
for(const s of m.seasons){
  const y=s.season,e=read(s.evaluationPath),c=read(s.sourcePath),entry=db.seasons[y],prior=old.seasons[y];
  same(e.status,'COMPLETE');same(e.rows.length,s.candidateCount);same(entry.candidates.length,s.candidateCount);
  const sourceIds=new Set(c.candidates.map(q=>q.canonicalPlayerId));same(sourceIds.size,s.candidateCount);
  const byId=new Map(e.rows.map(q=>[q.playerId,q]));same(byId.size,s.candidateCount);
  same([...sourceIds].sort(),[...byId.keys()].sort(),y+' source ids');
  same(entry.candidates.map(q=>q.playerId).sort(),[...byId.keys()].sort(),y+' service ids');
  const g=new Map(grades.seasons[y].map(q=>[q[0],q]));same(g.size,s.candidateCount);
  const counts={candidates:entry.candidates.length,tierChanges:0,rankChanges:0,tierOrRankChanges:0,entries:0,exits:0,groups:0,worldClass:0},groups=new Map(),labels=new Map(prior.worldClass.rankings.map(q=>[q.playerId,q.club]));
  for(const q of entry.candidates){const a=byId.get(q.playerId),p=g.get(q.playerId);same(q.primaryPosition,a.position);same(normalize(q.worldTier),normalize(a.oldTier));same(q.worldPositionRank,a.oldRank);same(q.worldClass,a.oldWorldClass);same(p.slice(0,4),[q.playerId,q.primaryPosition,q.worldTier,q.worldPositionRank]);
    assert(worldTiers.includes(a.newTier));same(a.newWorldClass,worldClassTiers.includes(a.newTier));assert(Number.isInteger(a.newRank)&&a.newRank>0);
    const tc=normalize(q.worldTier)!==a.newTier,rc=q.worldPositionRank!==a.newRank;
    counts.tierChanges+=+tc;counts.rankChanges+=+rc;counts.tierOrRankChanges+=+(tc||rc);
    counts.entries+=+(!q.worldClass&&a.newWorldClass);counts.exits+=+(q.worldClass&&!a.newWorldClass);
    q.worldTier=a.newTier;q.worldPositionRank=a.newRank;q.worldClass=a.newWorldClass;
    p[2]=a.newTier;p[3]=a.newRank;
    counts.worldClass+=+a.newWorldClass;dist[a.newTier]=(dist[a.newTier]||0)+1;
    if(!groups.has(a.position))groups.set(a.position,[]);groups.get(a.position).push(q);
    if(a.newWorldClass&&!labels.has(q.playerId))labels.set(q.playerId,clubLabel(q));
  }
  for(const [pos,rows] of groups){rows.sort((a,b)=>a.worldPositionRank-b.worldPositionRank);same(rows.map(q=>q.worldPositionRank),rows.map((_,i)=>i+1),y+pos);assert(rows.every((q,i)=>!i||worldTiers.indexOf(rows[i-1].worldTier)<=worldTiers.indexOf(q.worldTier)),y+pos+' tier order');}
  counts.groups=groups.size;same(counts.worldClass,s.finalWorldClassCount);
  entry.candidates.sort((a,b)=>positions.indexOf(a.primaryPosition)-positions.indexOf(b.primaryPosition)||a.worldPositionRank-b.worldPositionRank);
  const oldById=new Map(prior.candidates.map(q=>[q.playerId,q]));
  for(const q of entry.candidates){const prev=oldById.get(q.playerId);for(const k of Object.keys(prev))if(!['worldTier','worldPositionRank','worldClass'].includes(k))same(q[k],prev[k],y+' protected '+k);}
  grades.seasons[y]=entry.candidates.map(q=>g.get(q.playerId));
  entry.worldClass.rankings=entry.candidates.filter(q=>q.worldClass).map(q=>({playerId:q.playerId,position:q.primaryPosition,rank:q.worldPositionRank,club:labels.get(q.playerId),tier:q.worldTier}));
  entry.reviewCoverage.worldClassCount=counts.worldClass;
  const wcMap=new Map(entry.worldClass.rankings.map(q=>[q.playerId,q]));
  const find=name=>{const matches=e.rows.filter(q=>q.name===name);same(matches.length,1,y+' '+name);assert(matches[0].newWorldClass);return matches[0].playerId;};
  const slot=(oldSlot,id,overrides={})=>{const q=wcMap.get(id);assert(q,y+' XI '+id);return {...oldSlot,playerId:id,primaryPosition:q.position,club:q.club,...overrides};};
  if(y==='2017-18'){
    const before=Object.fromEntries(prior.bestXi.slots.map(q=>[q.slot,q]));
    const make=(oldKey,key,name,x,y)=>slot(before[oldKey],name?find(name):before[oldKey].playerId,{slot:key,position:key,x,y});
    entry.bestXi.formation='4-2-3-1';
    entry.bestXi.slots=[...['GK','RB','RCB','LCB','LB'].map(k=>slot(before[k],before[k].playerId)),
      make('DM','LDM',null,38,51),make('RCM','RDM',null,62,51),make('LW','LAM','Neymar',22,30),make('LCM','CAM','Lionel Messi',50,30),make('RW','RAM',null,78,30),make('ST','ST',null,50,12)];
  }else entry.bestXi.slots=prior.bestXi.slots.map(q=>slot(q,edits[y]?.[q.slot]?find(edits[y][q.slot]):q.playerId));
  same(entry.bestXi.slots.length,11);same(new Set(entry.bestXi.slots.map(q=>q.playerId)).size,11);
  for(const q of entry.bestXi.slots){same(q.primaryPosition,byId.get(q.playerId).position);assert(wcMap.has(q.playerId));}
  const chosen=new Set(entry.bestXi.slots.map(q=>q.playerId));
  const omitted=e.rows.filter(q=>!chosen.has(q.playerId)&&(q.newRank===1||entry.bestXi.slots.some(z=>z.primaryPosition===q.position&&byId.get(z.playerId).newRank>q.newRank))).map(q=>({id:q.playerId,name:q.name,position:q.position,tier:q.newTier,rank:q.newRank}));
  assert(notes[y]);
  seasonReports.push({season:y,...counts,sourceBlob:s.sourceBlobSha,evaluationBlob:s.evaluationBlobSha,xi:{reviewed:true,changed:JSON.stringify(prior.bestXi.slots.map(q=>[q.slot,q.playerId]))!==JSON.stringify(entry.bestXi.slots.map(q=>[q.slot,q.playerId])),beforeFormation:prior.bestXi.formation,afterFormation:entry.bestXi.formation,before:prior.bestXi.slots,after:entry.bestXi.slots,reason:notes[y],higherOrTopCandidatesNotSelected:omitted}});
  for(const k of Object.keys(stats))stats[k]+=counts[k];
}
same(stats.candidates,9134);same(stats.worldClass,4330);same(stats.groups,270);same(stats.entries,558);same(stats.exits,300);
same(dist,{'S':224,'A+':822,'A':1304,'A-':1980,'B+':3698,'B':1068,'B-':38});
same(grades.players,oldGradePlayers);same(db.players,old.players);
db.meta.worldClass.qualifiedWorldTiers=worldClassTiers;db.meta.worldClass.rankScope='all_evaluated_candidates_by_primary_position';
const hall=aggregateWorld(db);same(hall.issues,[]);same(hall.summary.worldClassSelections,4330);same(hall.summary.bestXiSelections,297);same(hall.summary.bestXiSeasons,27);
const byHall=new Map(hall.inducted.map((r,i)=>[r.id,{r,rank:i+1}])),byOld=new Map(priorHall.map((r,i)=>[r.id,{r,rank:i+1}]));
const independent=new Map();for(const [y,s] of Object.entries(db.seasons))for(const q of s.worldClass.rankings){const id=db.playerAliases?.[q.playerId]?.playerId||q.playerId;const a=independent.get(id)||new Set();assert(!a.has(y));a.add(y);independent.set(id,a);}
same([...byHall.keys()].sort(),[...independent].filter(([,ys])=>ys.size>=5).map(([id])=>id).sort());
for(const [i,r] of hall.inducted.entries()){same(r.worldClassCount,independent.get(r.id).size);same(Object.values(r.tiers).reduce((a,b)=>a+b,0),r.worldClassCount);same(r.bestXiCount,Object.values(db.seasons).filter(s=>s.bestXi.slots.some(q=>q.playerId===r.id)).length);if(i)assert(rankHallRecords(hall.inducted[i-1],r)<=0);}
Object.assign(db.meta.assessmentCounts,{worldClassRows:4330,worldClassPlayers:hall.summary.worldClassPlayers,hallOfFamePlayers:hall.summary.inducted});
db.meta.finalIntegration={...db.meta.finalIntegration,nonWorldClassNullRankCount:0,calibrationV2:{manifestBlob:pins['integration-manifest.json'],validationBlob:pins['integration-validation-final.json'],stage:19}};
write('data/world-index.json',db);writeFileSync('data/world-candidate-ratings.json.gz',gzipSync(JSON.stringify(grades)));
same(JSON.parse(gunzipSync(readFileSync('data/world-candidate-ratings.json.gz'))),grades);
const summarize=(r,rank)=>({id:r.id,name:r.nameOriginal,rank,worldClassCount:r.worldClassCount,tiers:r.tiers,bestXiCount:r.bestXiCount});
const report={schema:'football-archive-world-tier-calibration-application-v2',status:'VALIDATION_PENDING',baseMainSha:base,initialBranchHead:initial,manifestBlobSha:pins['integration-manifest.json'],validationReportBlobSha:pins['integration-validation-final.json'],stats,finalTierDistribution:dist,seasons:seasonReports,xi:{reviewed:27,slots:297,changed:seasonReports.filter(s=>s.xi.changed).map(s=>s.season),retained:seasonReports.filter(s=>!s.xi.changed).map(s=>s.season)},hallOfFame:{previousCount:priorHall.length,newCount:hall.inducted.length,entered:hall.inducted.filter(r=>!byOld.has(r.id)).map(r=>summarize(r,byHall.get(r.id).rank)),exited:priorHall.filter(r=>!byHall.has(r.id)).map(r=>summarize(r,byOld.get(r.id).rank)),rankChanges:hall.inducted.filter(r=>byOld.has(r.id)&&byOld.get(r.id).rank!==byHall.get(r.id).rank).map(r=>({id:r.id,name:r.nameOriginal,before:byOld.get(r.id).rank,after:byHall.get(r.id).rank})),topBefore:priorHall.slice(0,20).map((r,i)=>summarize(r,i+1)),topAfter:hall.inducted.slice(0,20).map((r,i)=>summarize(r,i+1)),records:hall.inducted.map((r,i)=>({...r,rank:i+1}))},stage20Eligible:false,unresolved:['Repository regression tests and generated profile checks pending']};
write(reportPath,report);
console.log(JSON.stringify({stats,dist,xi:report.xi,hall:{old:priorHall.length,new:hall.inducted.length,entered:report.hallOfFame.entered.length,exited:report.hallOfFame.exited.length}}));
