// Football Archive: read-only evaluation evidence and diagnostic engine.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
function seasonAt(season, offset=0) {
  const m=/^(\d{4})-(\d{2})$/.exec(season);
  if(!m || Number(m[2])!==(Number(m[1])+1)%100) throw Error("Invalid season: "+season);
  const y=Number(m[1])+offset;
  return `${y}-${String((y+1)%100).padStart(2,"0")}`;
}
function evaluate(data, competition, season, evidence={}) {
  const time=[.6,.3,.1], aspects={performance:.30,positionStats:.25,tacticalImpact:.20,contemporaryReview:.15,consistency:.10};
  const seasons=time.map((_,i)=>seasonAt(season,-i));
  if(!["laliga","premierleague","seriea","bundesliga","ligue1","ucl","uel","uecl"].includes(competition)) throw Error("Unsupported competition");
  if(data.meta?.leagueId!==competition || data.meta?.season!==season || !Array.isArray(data.players)) throw Error("Scope or schema mismatch");
  if(evidence.competition!==undefined && (evidence.competition!==competition || evidence.season!==season)) throw Error("Evidence scope mismatch");
  const ids=data.players.map(p=>p.id);
  if(ids.some(x=>typeof x!=="string"||!x)||new Set(ids).size!==ids.length) throw Error("Missing/duplicate IDs");
  const keys=new Set(ids);
  if(Object.keys(evidence.players||{}).some(id=>!keys.has(id))) throw Error("Unknown evidence player ID");
  const finite=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
  const field=(p,...names)=>{for(const n of names) if(finite(p?.[n]))return p[n];return null;};
  const metric=(p)=>({minutes:field(p,"leagueMinutes","minutes"),starts:field(p,"leagueStarts","starts"),appearances:field(p,"leagueAppearances","appearances"),goals:p?.position==="GK"?null:field(p,"leagueGoals","goals"),assists:p?.position==="GK"?null:field(p,"leagueAssists","assists")});
  const current=new Map(data.players.map(p=>[p.id,metric(p)]));
  const peer=(p,k)=>{
    const v=current.get(p.id)[k];
    const pool=data.players.filter(q=>q.position===p.position).map(q=>current.get(q.id)[k]).filter(finite);
    if(!finite(v)||pool.length<2) return null;
    return +((pool.filter(x=>x<v).length+(pool.filter(x=>x===v).length-1)/2)/(pool.length-1)*100).toFixed(2);
  };
  const validSource=s=>typeof s==="string"&&/^https?:\/\/[^/\s]+(?:\/|$)/i.test(s);
  const rows=data.players.map(p=>{
    const prior=p.evidence?.priorSeasons||p.threeSeasonReview?.previousDRAFTArchiveRecords||[];
    const history=seasons.map((s,i)=>{
      if(i===0) return {season:s,weight:time[i],metrics:current.get(p.id),provenance:"archive_current_unverified_independently"};
      const matches=Array.isArray(prior)?prior.filter(v=>v.season===s):[];
      return {season:s,weight:time[i],metrics:matches.length===1?metric({...matches[0],position:p.position}):metric({position:p.position}),provenance:matches.length===1?"archive_prior_pointer_unverified_independently":"missing_or_ambiguous",source:matches.length===1?matches[0].source??null:null};
    });
    const coverage=Object.fromEntries(["minutes","starts","appearances","goals","assists"].map(k=>[k,+history.reduce((a,h)=>a+(finite(h.metrics[k])?h.weight:0),0).toFixed(2)]));
    const participation={minutesPercentile:peer(p,"minutes"),startsPercentile:peer(p,"starts"),appearancesPercentile:peer(p,"appearances")};
    const attack=["ST","LW","RW","CAM"].includes(p.position)?{goalsPercentile:peer(p,"goals"),assistsPercentile:peer(p,"assists")}:null;
    let covered=0,weighted=0; const missing=[];
    for(let i=0;i<seasons.length;i++)for(const [aspect,w] of Object.entries(aspects)){
      const v=evidence.players?.[p.id]?.[seasons[i]]?.[aspect];
      const wt=time[i]*w;
      if(v&&finite(v.score)&&v.score<=100&&typeof v.reason==="string"&&v.reason.trim()&&Array.isArray(v.sources)&&v.sources.length&&v.sources.every(validSource)){
        covered+=wt;weighted+=v.score*wt;
      }else missing.push(`${seasons[i]}:${aspect}`);
    }
    return {id:p.id,name:p.nameOriginal||p.name,club:p.clubId||p.club,position:p.position,existing:{tier:p.tier??null,rank:p.rank??null},history,coverage,participation,attack,weightedEvidenceCoverage:+covered.toFixed(4),weightedEvidenceScore:missing.length?null:+weighted.toFixed(3),evidenceStatus:missing.length?"held_missing_evidence":"scored_supplied_evidence_not_verified",missing,proposedRank:null,proposedTier:null};
  });
  for(const pos of new Set(rows.map(p=>p.position))){
    const pool=rows.filter(p=>p.position===pos);
    if(pool.every(p=>p.weightedEvidenceScore!==null)){
      for(const p of pool)p.proposedRank=1+pool.filter(q=>q.weightedEvidenceScore>p.weightedEvidenceScore).length;
    }
  }
  const scored=rows.filter(p=>p.weightedEvidenceScore!==null).length;
  return {competition,season,seasons,qualifyingSeason:["laliga","premierleague","seriea","bundesliga","ligue1"].includes(competition)?seasonAt(season,1):null,mode:"read_only_provisional",counts:{players:rows.length,scoredSuppliedEvidence:scored,held:rows.length-scored,independentlyVerified:0},managerStatus:"not_evaluated",candidateEligibilityStatus:"not_independently_verified",formationStatus:"not_independently_verified",tierStatus:"no_automatic_tier_cutoffs_approved",notes:["Archive statistics and source pointers are not independent verification.","Percentiles measure observed participation or attacking output within the existing candidate pool, not overall playing quality. Missing values are not zero.","Historical pointers may come from different leagues or clubs and are not used as comparable ratings.","Scores are weighted 60:30:10 and 30:25:20:15:10 only when every evidence cell is supplied; URLs and judgments still require verification.","No existing grades, ranks, Best XI, World data or manager records are changed. Tied provisional ranks require review."],players:rows};
}
function selfTest(){
 const assert=(x,m)=>{if(!x)throw Error(m)};
 assert(seasonAt("1999-00",1)==="2000-01","century rollover");
 assert(seasonAt("2012-13",-2)==="2010-11","season offset");
 const a={meta:{leagueId:"laliga",season:"2012-13"},players:[{id:"a",position:"ST",leagueStarts:10,leagueGoals:0,tier:"A"},{id:"b",position:"ST",leagueStarts:20,leagueGoals:8,tier:"B"}]};
 let o=evaluate(a,"laliga","2012-13");
 assert(o.counts.held===2&&o.players[0].weightedEvidenceScore===null,"missing evidence cannot be scored");
 assert(o.players[0].history[0].metrics.goals===0&&o.players[0].history[0].metrics.assists===null,"zero vs missing");
 assert(o.players[0].participation.startsPercentile===0&&o.players[1].participation.startsPercentile===100,"percentiles");
 assert(a.players[0].tier==="A","no mutation");
 const e={competition:"laliga",season:"2012-13",players:{}};
 for(const id of ["a","b"]){e.players[id]={};for(const [i,s] of ["2012-13","2011-12","2010-11"].entries()){e.players[id][s]={};for(const aspect of ["performance","positionStats","tacticalImpact","contemporaryReview","consistency"])e.players[id][s][aspect]={score:id==="a"?[100,50,0][i]:50,reason:"Synthetic test",sources:["https://example.com/test"]};}}
 o=evaluate(a,"laliga","2012-13",e);
 assert(o.players[0].weightedEvidenceScore===75&&o.players[0].proposedRank===1,"weight/rank");
 delete e.players.b["2010-11"].performance;
 o=evaluate(a,"laliga","2012-13",e);assert(o.players[0].proposedRank===null,"incomplete cohort must not rank");
 let rejected=false;try{evaluate(a,"laliga","2011-12")}catch{rejected=true}assert(rejected,"scope check");
 return "9 assertions passed (synthetic fixtures)";
}
const [competition, season, evidencePath] = process.argv.slice(2);
if (competition === '--self-test') { console.log(selfTest()); } else {
  if (!competition || !season) throw Error('Usage: node scripts/football-evaluation.mjs COMPETITION YYYY-YY [EVIDENCE.json]');
  seasonAt(season);
  if (!['laliga','premierleague','seriea','bundesliga','ligue1','ucl','uel','uecl'].includes(competition)) throw Error('Unsupported competition');
  const file = 'data/'+competition+'-'+season+'.json';
  const data = JSON.parse(fs.readFileSync(file,'utf8'));
  const evidence = evidencePath ? JSON.parse(fs.readFileSync(evidencePath,'utf8')) : {};
  const result = evaluate(data,competition,season,evidence);
  result.file = file;
  try { result.checkoutSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(); result.dataDirty=execFileSync('git',['status','--porcelain','--',file],{encoding:'utf8'}).trim()!==''; } catch { result.checkoutSha=null;result.dataDirty=null; }
  console.log(JSON.stringify(result,null,2));
}
