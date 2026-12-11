import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
function quality(data, prediction, reference){
 const tiers=["D","C-","C","C+","B-","B","B+","A-","A","A+","S"];
 const aspects=["performance","positionStats","tacticalImpact","contemporaryReview","consistency"];
 const validTier=x=>tiers.includes(x);
 const scope={competition:data.meta.leagueId,season:data.meta.season};
 const ids=new Map(data.players.map(p=>[p.id,p]));
 if(ids.size!==data.players.length)throw Error("Duplicate candidate IDs");
 const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
 for(const x of [prediction,reference]){
  if(x.competition!==scope.competition||x.season!==scope.season||!sha(x.baselineCommit)||!x.players||typeof x.players!=="object"||Array.isArray(x.players))throw Error("Bad benchmark scope or SHA");
  if(Object.keys(x.players).some(id=>!ids.has(id)))throw Error("Unknown candidate ID");
 }
 if(prediction.baselineCommit!==reference.baselineCommit)throw Error("Baseline mismatch");
 if(reference.kind!=="independent_review"||reference.blindToExisting!==true||typeof reference.reviewer!=="string"||!reference.reviewer.trim())throw Error("Independent reference required; archive tiers are not a reference");
 if(prediction.kind!=="blind_prediction"||prediction.blindToExisting!==true||typeof prediction.evaluator!=="string"||!prediction.evaluator.trim()||prediction.evaluator===reference.reviewer)throw Error("Separate blind evaluator required");
 const y=Number(scope.season.slice(0,4));
 const seasons=[0,1,2].map(i=>`${y-i}-${String((y-i+1)%100).padStart(2,"0")}`);
 const norm=s=>String(s??"").replace(/\s+/g," ").trim();
 const eligibleSource=(s,year,aspect)=> {
   if(!s||s.season!==year||typeof s.url!=="string"||!/^https:\/\/[^/\s]+(?:\/|$)/.test(s.url)||!norm(s.origin)||!norm(s.excerpt)||!norm(s.quote)||!norm(s.excerpt).includes(norm(s.quote))||!norm(s.claim))return false;
   if(!["official_statistics","historical_statistics","contemporary_report","contemporary_award","match_analysis","lineup_record"].includes(s.type))return false;
   if(s.type==="contemporary_report"||s.type==="match_analysis"){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(s.publicationDate||"")||s.publicationDate<`${year.slice(0,4)}-07-01`||s.publicationDate>`${Number(year.slice(0,4))+1}-06-30`)return false;
   }
   const permitted={performance:["contemporary_report","match_analysis"],positionStats:["official_statistics","historical_statistics"],tacticalImpact:["contemporary_report","match_analysis"],contemporaryReview:["contemporary_report","contemporary_award"],consistency:["official_statistics","historical_statistics","lineup_record"]};
   if(!permitted[aspect].includes(s.type))return false;
   // An award about the target season is usable, not a later calendar-year award.
   if(s.type==="contemporary_award"&&s.awardScope!=="season")return false;
   return true;
 };
 function audit(row,id,requireReview){
   if(!row)return ["missing"];
   const issues=[];
   if(!validTier(row.tier))issues.push("invalid_tier");
   if(!Number.isInteger(row.rank)||row.rank<1)issues.push("invalid_rank");
   if(row.position!==ids.get(id).position)issues.push("position_not_matching_baseline");
   if(!norm(row.rationale))issues.push("missing_rationale");
   if(row.identityVerified!==true)issues.push("identity_not_verified");
   if(row.positionVerified!==true)issues.push("position_not_verified");
   if(requireReview&&row.reviewStatus!=="independently_reviewed")issues.push("reference_not_reviewed");
   for(const s of seasons){
     const origins=new Set(), urlOrigins=new Map();
     for(const a of aspects){
       const item=row.evidence?.[s]?.[a];
       const sources=Array.isArray(item?.sources)?item.sources.filter(x=>eligibleSource(x,s,a)):[];
       if(!item||!norm(item.judgment)||!sources.length)issues.push(`${s}:${a}:no_eligible_evidence`);
       for(const src of sources){const origin=norm(src.origin).toLowerCase();origins.add(origin);const key=src.url.split(/[?#]/)[0];if(!urlOrigins.has(key))urlOrigins.set(key,new Set());urlOrigins.get(key).add(origin);}
     }
     if(origins.size<2||urlOrigins.size<2)issues.push(`${s}:fewer_than_two_declared_origins`);
     if([...urlOrigins.values()].some(x=>x.size>1))issues.push(`${s}:source_origin_conflict`);
   }
   return issues;
 }
 const records=[];
 for(const [id,p] of ids){
   const a=prediction.players[id],b=reference.players[id];
   const ap=audit(a,id,false),bp=audit(b,id,true);
   records.push({id,name:p.nameOriginal||p.name,position:p.position,archiveTier:p.tier??null,archiveRank:p.rank??null,predictedTier:a?.tier??null,predictedRank:a?.rank??null,referenceTier:b?.tier??null,referenceRank:b?.rank??null,predictionIssues:ap,referenceIssues:bp,comparable:!ap.length&&!bp.length,tierDistance:!ap.length&&!bp.length?Math.abs(tiers.indexOf(a.tier)-tiers.indexOf(b.tier)):null});
 }
 const eligible=records.filter(r=>r.comparable),n=eligible.length;
 const exact=eligible.filter(r=>r.tierDistance===0).length,adjacent=eligible.filter(r=>r.tierDistance<=1).length;
 const fraction=(a,b)=>b?+(a/b).toFixed(4):null;
 const meanRank=(a)=>a.reduce((s,x)=>s+x,0)/a.length;
 const correlation=(x,y)=>{const mx=meanRank(x),my=meanRank(y);const sx=x.reduce((s,v)=>s+(v-mx)**2,0),sy=y.reduce((s,v)=>s+(v-my)**2,0);return sx&&sy?+((x.reduce((s,v,i)=>s+(v-mx)*(y[i]-my),0))/Math.sqrt(sx*sy)).toFixed(4):null;};
 const positions=[...new Set(records.map(r=>r.position))].map(position=>{
   const pool=records.filter(r=>r.position===position),valid=pool.filter(r=>r.comparable);
   const ranksValid=k=>new Set(valid.map(r=>r[k])).size===pool.length&&valid.every(r=>r[k]<=pool.length);
   const complete=valid.length===pool.length&&ranksValid("predictedRank")&&ranksValid("referenceRank");
   return {position,total:pool.length,comparable:valid.length,exactRate:fraction(valid.filter(r=>r.tierDistance===0).length,valid.length),rankCorrelation:complete&&pool.length>1?correlation(valid.map(r=>r.predictedRank),valid.map(r=>r.referenceRank)):null,rankComparisonComplete:complete};
 });
 const metrics={candidates:records.length,comparable:n,coverage:fraction(n,records.length),exactTierRate:fraction(exact,n),withinOneTierRate:fraction(adjacent,n),twoOrMoreTierDifferences:eligible.filter(r=>r.tierDistance>=2).length};
 const benchmarkThresholdMet=records.length>0&&n===records.length&&metrics.exactTierRate>=.8&&metrics.withinOneTierRate>=.95&&metrics.twoOrMoreTierDifferences===0&&positions.every(p=>p.rankComparisonComplete);
 return {...scope,baselineCommit:prediction.baselineCommit,mode:"read_only_benchmark",metrics,positions,benchmarkThresholdMet,releaseAuthorized:false,limitations:["Source metadata, claimed independence and quotations are structurally checked only; actual source contents and interpretation require external verification.","Thresholds are proposed pilot criteria, not proof of accuracy or permission to publish.","Candidate completeness, managers, formation, Best XI and cross-season generalization are not tested by this module.","Production data and archive grades are not used as benchmark answers."],records};
}
function qualityTests(){
 const sha="a".repeat(40),data={meta:{leagueId:"laliga",season:"1999-00"},players:[{id:"a",position:"ST",tier:"D"},{id:"b",position:"ST",tier:"S"}]};
 const prediction={competition:"laliga",season:"1999-00",baselineCommit:sha,kind:"blind_prediction",blindToExisting:true,evaluator:"synthetic model",players:{}};
 const reference={competition:"laliga",season:"1999-00",baselineCommit:sha,kind:"independent_review",blindToExisting:true,reviewer:"synthetic reviewer",players:{}};
 const assert=(condition,label)=>{if(!condition)throw Error(label);};
 let out=quality(data,prediction,reference);assert(out.metrics.exactTierRate===null&&out.metrics.comparable===0&&!out.releaseAuthorized,"missing reference not 0% accuracy");
 function row(tier,rank){
  const evidence={};
  for(const s of ["1999-00","1998-99","1997-98"]){
   evidence[s]={};
   for(const [a,type] of Object.entries({performance:"contemporary_report",positionStats:"historical_statistics",tacticalImpact:"match_analysis",contemporaryReview:"contemporary_award",consistency:"official_statistics"})){
    evidence[s][a]={judgment:"synthetic only",sources:[{type,season:s,origin:type==="historical_statistics"?"Synthetic B":"Synthetic A",url:type==="historical_statistics"?"https://example.org/test":"https://example.com/test",excerpt:"Synthetic evidence only",quote:"Synthetic evidence",claim:"Synthetic claim",awardScope:"season",publicationDate:s.slice(0,4)+"-10-01"}]};
   }
  }
  return {tier,rank,position:"ST",rationale:"synthetic",identityVerified:true,positionVerified:true,reviewStatus:"independently_reviewed",evidence};
 }
 prediction.players={a:row("A",1),b:row("B",2)};reference.players={a:row("A",1),b:row("B",2)};
 out=quality(data,prediction,reference);assert(out.metrics.exactTierRate===1&&out.positions[0].rankCorrelation===1&&out.benchmarkThresholdMet&&!out.releaseAuthorized,"full synthetic comparison");
 prediction.players.b.tier="B+";out=quality(data,prediction,reference);assert(out.metrics.exactTierRate===.5&&out.metrics.withinOneTierRate===1&&!out.benchmarkThresholdMet,"tier distances");
 prediction.players.b.evidence["1999-00"].performance.sources[0].publicationDate="2001-01-01";
 out=quality(data,prediction,reference);assert(out.metrics.comparable===1&&out.positions[0].rankCorrelation===null,"future leak and incomplete ranking");
 let rejected=false;try{quality(data,prediction,{...reference,kind:"archive"})}catch{rejected=true}assert(rejected,"archive cannot be reference");
 return "5 benchmark tests passed (synthetic)";
}
const [dataPath,predictionPath,referencePath]=process.argv.slice(2);
if(dataPath==='--self-test')console.log(qualityTests());else{if(!dataPath||!predictionPath||!referencePath)throw Error('Usage: node scripts/football-quality.mjs DATA.json PREDICTION.json REFERENCE.json');const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));const data=read(dataPath),prediction=read(predictionPath),reference=read(referencePath);const result=quality(data,prediction,reference);const expected='data/'+result.competition+'-'+result.season+'.json';const pinned=execFileSync('git',['show',result.baselineCommit+':'+expected],{maxBuffer:64*1024*1024});if(!pinned.equals(fs.readFileSync(dataPath)))throw Error('Data does not match pinned baseline commit');console.log(JSON.stringify(result,null,2));}
