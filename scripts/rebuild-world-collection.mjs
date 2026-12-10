import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {eligible,normalizeName,normalizeTier,playerStats,validDate} from '../assets/archive.mjs';

const BASE='67996b44e8c53b33d47828e71ef76ef59867d497';
const REPO='wjdduddlf112/footballarch';
const verify=process.argv.includes('--verify');
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const files=p=>readdirSync(p).filter(x=>x.endsWith('.json')).sort();
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:20*1024*1024}).trim();
const digest=buf=>createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex');
const sha=p=>digest(readFileSync(p));
const tiers=new Set(['S','A+','A','A-']);
const top=x=>tiers.has(normalizeTier(x));
const yearSeason=y=>String(y-1)+'-'+String(y%100).padStart(2,'0');
const seasons=Array.from({length:27},(_,i)=>yearSeason(2000+i));
const competitions=['premierleague','laliga','seriea','bundesliga','ligue1','ucl','uel','uecl'];
const cupYears=[2002,2006,2010,2014,2018,2022,2026];
const world=read('data/world-index.json');
const ratings=JSON.parse(gunzipSync(readFileSync('data/world-candidate-ratings.json.gz')));
const master=read('data/player-master.json');
const redirects=read('data/players/redirects.json');
const aliases=Object.assign({},...files('data/players/aliases').map(x=>read('data/players/aliases/'+x)));
const profiles=Object.assign({},...files('data/players/profiles').map(x=>read('data/players/profiles/'+x)));
const bindings=new Map();
for(const [id,p] of Object.entries(master))for(const key of p.sourceKeys||[]){
  assert(!bindings.has(key),'duplicate master binding '+key);bindings.set(key,id);
}
const issues=[], sourceVerification={}, eligibleKeys=new Set(), allActive=new Map(), clubRecords=new Map(), cupRecords=new Map();
const legacyTiers=[];
const identity=(name,born)=>validDate(born)&&normalizeName(name)?normalizeName(name)+'|'+born:null;
const bioIndex=new Map();
for(const [id,p] of Object.entries(profiles))for(const name of [p.nameOriginal,p.nameKo,...(p.aliases||[])]){
  const k=identity(name,p.born);if(!k)continue;if(!bioIndex.has(k))bioIndex.set(k,new Set());bioIndex.get(k).add(id);
}
function resolve(id){
  const seen=new Set();let cur=id;
  while(cur&&(redirects[cur]||world.playerAliases?.[cur]?.playerId)){
    assert(!seen.has(cur),'redirect cycle '+id);seen.add(cur);cur=redirects[cur]||world.playerAliases[cur].playerId;
  }
  return cur;
}
function addIssue(kind,details){issues.push({kind,...details});}
function resolveOld(id){
  const direct=resolve(aliases['world:'+id]||id);
  if(profiles[direct])return {id:direct,method:'existing_id'};
  const person=ratings.players[id];
  const born=ratings.identityEvidence?.[id]?.born||world.meta.identityEvidence?.[id]?.born||person?.[2]||world.players[id]?.born;
  const original=person?.[1]||world.players[id]?.nameOriginal;
  const matches=[...new Set([...(bioIndex.get(identity(original,born))||[])].map(resolve))];
  if(matches.length===1&&profiles[matches[0]])return {id:matches[0],method:'unique_name_verified_birth_date'};
  return {id:null,method:matches.length?'ambiguous_existing_rating':'unlinked_existing_rating',matches};
}
function normTuple(x){
  if(Array.isArray(x))return [x[0],normalizeTier(x[1]),x[2]??null];
  return [x.position,normalizeTier(x.tier),x.rank??null];
}
async function rawReceipt(receipt){
  const url='https://api.github.com/repos/'+REPO+'/contents/'+receipt.sourcePath.split('/').map(encodeURIComponent).join('/')+'?ref='+receipt.sourceCommitSha;
  const headers={'Accept':'application/vnd.github+json','User-Agent':'football-archive-world-collection'};
  if(process.env.GH_TOKEN)headers.Authorization='Bearer '+process.env.GH_TOKEN;
  const response=await fetch(url,{headers});
  if(!response.ok)throw Error('HTTP '+response.status);
  const body=await response.json();
  if(body.encoding!=='base64')throw Error('source response has no base64 content');
  const buf=Buffer.from(body.content,'base64');
  assert.equal(body.sha,receipt.sourceBlobSha);assert.equal(digest(buf),receipt.sourceBlobSha);
  let raw=buf.toString('utf8');try{const j=JSON.parse(raw);raw=typeof j.patch==='string'?j.patch:JSON.stringify(j.patch||j);}catch{}
  return raw;
}
const expectedFiles=seasons.flatMap(s=>competitions.filter(c=>c!=='uecl'||s>='2021-22').map(c=>c+'-'+s+'.json')).concat(cupYears.map(y=>'worldcup-'+y+'.json')).sort();
assert.equal(expectedFiles.length,201);
assert.deepEqual(files('audit/evaluation-applied'),expectedFiles);
const checkedRaw=[];
for(const name of expectedFiles){
  const receiptPath='audit/evaluation-applied/'+name,sourcePath='data/'+name,verifiedPath='audit/evaluation-verified-source/'+name;
  const receipt=read(receiptPath),doc=read(sourcePath);
  const competition=receipt.competition,season=String(receipt.season);
  assert.equal(name,competition+'-'+season+'.json');assert.equal(receipt.status,'APPLIED');
  assert.match(receipt.sourceBlobSha,/^[a-f0-9]{40}$/);
  const clubMap=new Map((doc.clubs||[]).map(x=>[x.id,x]));
  const rawRows=(doc.players||[]).filter(eligible);
  const rowMap=new Map();
  for(const p of rawRows){if(!rowMap.has(p.id))rowMap.set(p.id,[]);rowMap.get(p.id).push(p);}
  const sourceIssues=[];
  let verifiedCount=0,rawSourceStatus=null;
  if(existsSync(verifiedPath)){
    const v=read(verifiedPath);
    if(v.sourceBlobSha!==receipt.sourceBlobSha||v.sourceCommitSha!==receipt.sourceCommitSha)sourceIssues.push({kind:'receipt_verified_source_pointer_mismatch'});
    const entries=Array.isArray(v.players)?v.players:Object.entries(v.players||{});
    for(const [id,t] of entries){
      const match=rowMap.get(id)||[];
      const expected=normTuple(t);
      if(!match.some(p=>JSON.stringify(normTuple(p))===JSON.stringify(expected)))sourceIssues.push({kind:'verified_source_value_mismatch',sourceId:id,expected,actual:match.map(normTuple)});
      else verifiedCount++;
    }
    if(!entries.length)sourceIssues.push({kind:'verified_source_empty'});
    const verifiedIDs=new Set(entries.map(x=>x[0]));
    for(const p of rawRows)if(!verifiedIDs.has(p.id))sourceIssues.push({kind:'active_source_not_in_verified_snapshot',sourceId:p.id});
  }else{
    try{
      const raw=await rawReceipt(receipt);
      rawSourceStatus='blob_sha_verified';
      checkedRaw.push(name);
      // Text reports use heterogeneous row layouts. Count exact ID + position/tier/rank in a single line when possible.
      const lines=raw.split(/\r?\n/);
      for(const [id,rs] of rowMap){
        const candidates=lines.filter(l=>l.includes(id));
        for(const p of rs){
          const q=String(p.position),t=String(p.tier),rank=String(p.rank);
          const normalized=t==='A0'?'A':t;
          const markers=[q+'|'+t+'|'+rank,q+':'+t+':'+rank,q+'/'+t+'/'+rank,q+' | '+t+' | '+rank,q+'|'+normalized+'|'+rank,q+':'+normalized+':'+rank];
          if(candidates.some(l=>markers.some(m=>l.includes(m))))verifiedCount++;
        }
      }
    }catch(e){rawSourceStatus='unavailable';sourceIssues.push({kind:'raw_receipt_source_unavailable',message:String(e)});}
    if(verifiedCount<rawRows.length)sourceIssues.push({kind:'raw_report_rows_not_machine_reconciled',matched:verifiedCount,activeRows:rawRows.length});
  }
  const activeTop=rawRows.filter(p=>top(p.tier)).length;
  const reported=receipt.verificationSummary?.topClass;
  if(Number.isInteger(reported)&&reported!==activeTop)sourceIssues.push({kind:'receipt_top_class_count_mismatch',reported,activeTop});
  sourceVerification[name]={sourcePath,sourceBlobSha:sha(sourcePath),receiptPath,receiptBlobSha:sha(receiptPath),evaluationSourceBlobSha:receipt.sourceBlobSha,evaluationSourceCommitSha:receipt.sourceCommitSha,evaluationSourcePath:receipt.sourcePath,verifiedPath:existsSync(verifiedPath)?verifiedPath:null,verifiedCount,rawSourceStatus,activeRows:rawRows.length,activeTop,issues:sourceIssues};
  for(const issue of sourceIssues)addIssue(issue.kind,{file:sourcePath,...issue});
  for(const p of rawRows){
    const sourceKey=name.slice(0,-5)+':'+p.id, key=sourcePath+'\t'+p.id+'\t'+p.club;
    if(allActive.has(key)){addIssue('duplicate_source_record',{key});continue;}
    const mapped=aliases[sourceKey],canonical=resolve(mapped);
    const profile=profiles[canonical];
    const qualified=top(p.tier);
    if(p.tier==='A0')legacyTiers.push({file:sourcePath,sourceId:p.id,normalized:'A'});
    if(qualified&&competition!=='worldcup')eligibleKeys.add(key);
    if(!profile){addIssue('unresolved_source_identity',{file:sourcePath,sourceId:p.id,sourceKey,canonical:canonical??null,qualified});}
    if(bindings.has(sourceKey)&&resolve(bindings.get(sourceKey))!==canonical)addIssue('master_alias_mismatch',{file:sourcePath,sourceId:p.id,canonical,master:bindings.get(sourceKey),qualified});
    if(profile&&validDate(p.born)&&profile.born!==p.born)addIssue('source_profile_birth_date_mismatch',{file:sourcePath,sourceId:p.id,canonical,sourceBorn:p.born,profileBorn:profile.born,qualified});
    if(!clubMap.has(p.club))addIssue('unknown_source_club',{file:sourcePath,sourceId:p.id,club:p.club,qualified});
    const pr=profile?.records?.filter(x=>x.competition===competition&&String(x.season)===season&&x.sourceId===p.id&&x.teamId===p.club)||[];
    if(profile&&!pr.some(x=>JSON.stringify(normTuple(x))===JSON.stringify(normTuple(p))))addIssue('profile_source_record_mismatch',{file:sourcePath,sourceId:p.id,canonical,qualified});
    const stats=playerStats(p,doc,competition);
    const record={sourceFile:sourcePath,sourceId:p.id,competition,season,teamId:p.club,team:clubMap.get(p.club)?.name??p.clubNameOriginal??null,teamKo:clubMap.get(p.club)?.nameKo??null,clubAtTournament:p.clubAtTournament??null,position:p.position??null,tier:p.tier??null,normalizedTier:normalizeTier(p.tier),rank:p.rank??null,stats:Object.fromEntries(['appearances','starts','minutes','goals','assists','goalsConceded','officialMinutesIncludingStoppage'].map(k=>[k,stats[k]??null])),qualified,canonicalPlayerId:canonical??null,sourceNameOriginal:p.nameOriginal??p.originalName??p.name??null,sourceNameKo:p.nameKo??null,sourceBorn:p.born??null,receiptPath,evaluationSourceBlobSha:receipt.sourceBlobSha,identityStatus:profile&&(!validDate(p.born)||p.born===profile.born)?'existing_canonical_binding':'unresolved',sources:p.sources??p.source??null};
    allActive.set(key,record);
    if(!canonical||!profile)continue;
    const target=competition==='worldcup'?cupRecords:clubRecords;
    const mapKey=(competition==='worldcup'?yearSeason(Number(season)):season)+'\t'+canonical;
    if(!target.has(mapKey))target.set(mapKey,[]);
    target.get(mapKey).push(record);
  }
}
const result={}, covered=new Set(), globalIDs=new Set(), summaries=[];
const issueSeasons=(s)=>issues.filter(x=>x.file?.includes('-'+s+'.json')||cupYears.some(y=>yearSeason(y)===s&&x.file?.includes('worldcup-'+y+'.json')));
for(const season of seasons){
  const oldRows=ratings.seasons[season];assert(Array.isArray(oldRows));
  assert.equal(oldRows.length,world.seasons[season].reviewCoverage.candidateCount);
  const old=new Map(),oldUnlinked=[];
  for(const [id,position,tier,rank,confidence] of oldRows){
    const link=resolveOld(id),previous={id,position,tier,rank,confidence,linkMethod:link.method};
    if(!link.id){oldUnlinked.push({...previous,matches:link.matches});continue;}
    if(!old.has(link.id))old.set(link.id,[]);old.get(link.id).push(previous);
  }
  const allSeason=[...clubRecords].filter(([key])=>key.startsWith(season+'\t'));
  const candidates=[], candidateIDs=new Set();
  const conflicts=issueSeasons(season).filter(x=>/identity|alias|birth_date|profile_source_record|duplicate_source_record|unknown_source_club/.test(x.kind));
  for(const [key,records] of allSeason){
    const id=key.split('\t')[1],qualified=records.filter(x=>x.qualified);
    if(!qualified.length)continue;
    const p=profiles[id];assert(!candidateIDs.has(id));candidateIDs.add(id);globalIDs.add(id);
    const potential=new Set();
    for(const n of [p.nameOriginal,p.nameKo,...(p.aliases||[])])for(const other of bioIndex.get(identity(n,p.born))||[]){
      const canon=resolve(other);
      if(canon!==id&&clubRecords.get(season+'\t'+canon)?.some(x=>x.qualified))potential.add(canon);
    }
    if(potential.size)conflicts.push({kind:'same_name_birth_date_multiple_canonical_ids',canonicalPlayerId:id,possibleIds:[...potential].sort(),sourceIds:records.map(x=>x.sourceId)});
    for(const rec of records)if(rec.qualified)covered.add(rec.sourceFile+'\t'+rec.sourceId+'\t'+rec.teamId);
    const prev=old.get(id)||[];
    const teams=[...new Map(records.map(r=>[r.competition+'\t'+r.teamId,{competition:r.competition,teamId:r.teamId,team:r.team,teamKo:r.teamKo}])).values()];
    candidates.push({canonicalPlayerId:id,nameKo:p.nameKo??null,nameOriginal:p.nameOriginal??null,born:p.born??null,season,aliases:p.aliases||[],identityStatus:potential.size||records.some(r=>r.identityStatus==='unresolved')?'review_required':'existing_canonical_binding',clubs:teams,clubCareerReference:p.clubCareer??null,positions:[...new Set(records.map(r=>r.position).filter(Boolean))].sort(),qualifiedCompetitions:[...new Set(qualified.map(r=>r.competition))].sort(),records,worldCupEvidence:cupRecords.get(key)||[],existingWorldRatings:prev,needsIndependentWorldEvaluation:true});
  }
  candidates.sort((a,b)=>a.canonicalPlayerId.localeCompare(b.canonicalPlayerId));
  const added=candidates.filter(c=>!old.has(c.canonicalPlayerId)).map(c=>({id:c.canonicalPlayerId,nameOriginal:c.nameOriginal,qualifiedCompetitions:c.qualifiedCompetitions}));
  const removed=[...old].filter(([id])=>!candidateIDs.has(id)).map(([id,previous])=>({id,nameOriginal:profiles[id]?.nameOriginal??null,previous,existingWorldClass:world.seasons[season].worldClass.rankings.some(x=>resolveOld(x.playerId).id===id)}));
  const selectedMissing=world.seasons[season].worldClass.rankings.filter(x=>!candidateIDs.has(resolveOld(x.playerId).id)).map(x=>({...x,canonicalPlayerId:resolveOld(x.playerId).id}));
  const wcTop=[...cupRecords].filter(([key])=>key.startsWith(season+'\t')).flatMap(([key,rs])=>rs.filter(x=>x.qualified).map(x=>({...x,linkedClubCandidate:candidateIDs.has(key.split('\t')[1])})));
  const seasonFiles=expectedFiles.filter(name=>name.endsWith('-'+season+'.json')||cupYears.some(y=>yearSeason(y)===season&&name==='worldcup-'+y+'.json'));
  const seasonVerification=Object.fromEntries(seasonFiles.map(n=>[n,sourceVerification[n]]));
  const duplicatePrevious=[...old].filter(([,rs])=>rs.length>1).map(([id,rs])=>({id,previousIds:rs.map(x=>x.id)}));
  const missingQualified=[...eligibleKeys].filter(key=>key.includes('-'+season+'.json\t')&&!covered.has(key));
  const evaluationStatus=conflicts.length||missingQualified.length||oldUnlinked.length||Object.values(seasonVerification).some(v=>v.issues.length)?'PARTIAL':'READY';
  result[season]={schemaVersion:1,season,baseCommitSha:BASE,candidateCount:candidates.length,candidates,sourceFiles:seasonFiles.map(n=>'data/'+n),sourceVerification:seasonVerification,identityConflicts:conflicts,addedCandidates:added,removedCandidates:removed,existingWorldClassOutsideCandidatePool:selectedMissing,unlinkedExistingWorldRatings:oldUnlinked,duplicatePreviousWorldIdentities:duplicatePrevious,missingQualifiedSourceKeys:missingQualified,worldCupTopClass:wcTop,evaluationStatus};
  summaries.push({season,old:oldRows.length,final:candidates.length,retained:candidates.length-added.length,added:added.length,removed:removed.length,unlinkedOld:oldUnlinked.length,duplicatePrevious:duplicatePrevious.reduce((n,x)=>n+x.previousIds.length-1,0),conflicts:conflicts.length,missingQualified:missingQualified.length,existingWorldClassOutside:selectedMissing.length,worldCupTopClass:wcTop.length,status:evaluationStatus});
}
const missing=[...eligibleKeys].filter(key=>!covered.has(key));
const totals=Object.fromEntries(['old','final','retained','added','removed','unlinkedOld','duplicatePrevious','conflicts','missingQualified','existingWorldClassOutside','worldCupTopClass'].map(k=>[k,summaries.reduce((n,x)=>n+x[k],0)]));
const report={schemaVersion:1,baseCommitSha:BASE,status:summaries.every(x=>x.status==='READY')&&!issues.length?'READY':'PARTIAL',seasonCount:seasons.length,competitionSeasonCount:expectedFiles.length,clubCompetitionSeasonCount:194,worldCupCount:7,verifiedSourceSnapshotCount:expectedFiles.length-checkedRaw.length,rawReceiptVerifiedCount:checkedRaw.length,policy:{clubQualification:['S','A+','A','A-'],legacyA0:'normalize to A using assets/archive.mjs',worldCup:'separate evidence linked to ending-year season; never auto-qualifies; no World Manager changes',identity:'existing alias and master/redirect mapping; no speculative merges',previousWorld:'comparison only'},totals:{...totals,uniquePlayers:globalIDs.size,eligibleSourceRows:eligibleKeys.size,coveredSourceRows:covered.size,missingQualifiedSourceRows:missing.length},seasons:summaries,sourceIssues:issues,legacyTiers,missingQualifiedSourceKeys:missing};
assert.equal(summaries.length,27);
assert.equal(totals.old,world.meta.assessmentCounts.candidateRows);
assert.equal(covered.size+missing.length,eligibleKeys.size);
for(const s of seasons){
  const doc=result[s];assert.equal(doc.candidateCount,doc.candidates.length);
  assert.equal(new Set(doc.candidates.map(x=>x.canonicalPlayerId)).size,doc.candidateCount);
  for(const c of doc.candidates){
    assert(c.records.some(x=>x.qualified&&x.competition!=='worldcup'));
    for(const r of c.records){assert.equal(r.canonicalPlayerId,c.canonicalPlayerId);assert.equal(r.qualified,top(r.tier));assert(allActive.has(r.sourceFile+'\t'+r.sourceId+'\t'+r.teamId));}
    assert.equal(c.records.length,clubRecords.get(s+'\t'+c.canonicalPlayerId).length);
  }
}
const index={schemaVersion:1,baseCommitSha:BASE,status:report.status,totals:report.totals,policy:report.policy,seasons:summaries.map(s=>({...s,path:'data/world-collection/'+s.season+'.json'}))};
const out=new Map(seasons.map(s=>['data/world-collection/'+s+'.json',result[s]]));
out.set('data/world-collection/index.json',index);out.set('audit/world-collection-rebuild-20261210.json',report);
if(verify){
  for(const [p,data] of out)assert.deepEqual(read(p),data,'generated data differs '+p);
  assert.deepEqual(files('data/world-collection'),['index.json',...seasons.map(s=>s+'.json')].sort());
}else{
  mkdirSync('data/world-collection',{recursive:true});
  for(const [p,data] of out)writeFileSync(p,JSON.stringify(data)+'\n');
}
const protectedPaths=git('diff','--name-only',BASE,'--','data','assets','audit').split('\n').filter(Boolean).filter(p=>!p.startsWith('data/world-collection/')&&p!=='audit/world-collection-rebuild-20261210.json');
assert.deepEqual(protectedPaths,[],'protected source / published data changed');
console.log(JSON.stringify({status:report.status,totals:report.totals,seasons:summaries,sourceIssues:issues.length,legacyTiers:legacyTiers.length,rawReceiptVerifiedCount:checkedRaw.length,verification:verify?'reproduced':'generated'}));
