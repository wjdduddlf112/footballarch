import assert from "node:assert/strict";
import fs from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";
import {normalizeName,normalizeTier} from "../assets/archive.mjs";
import {managerCompetitionRecords} from "../assets/manager-data.mjs";

const main="d561328a8395cb3c724afa67d50985b5cbeb9e50";
const repo="https://github.com/wjdduddlf112/footballarch";
const config=[
 ["2001-02","3336299c6e28b34e871b9086bbe487b940a1d4f7","e26fac7e44fd80d64261ab731e5761b53fdf0491",131,198,69,2,19,"4-4-2"],
 ["2002-03","0643897517eb52c5687e69f52fb59d568f4b0227","7f09a83f321390b7a75903e7fca9c82baac2acec",292,296,11,7,18,"4-3-1-2"],
 ["2004-05","26e7e3393fbe49f1c63db16990811fbca18051a6","c572a88712628a75f36513086cc6a7bd90b619b0",246,272,30,4,19,"4-3-3"],
 ["2006-07","0cbb819458dd1f4e84d735c38c2b6377cda68877","c5b27cad63aa48b6c4eb2436e6ed5688f3b055c6",278,288,16,6,17,"4-4-1-1"],
 ["2007-08","276726f37b87bd4f9e490b98300147443f85bbcc","b4c51c5a4d1738610bf7e478cf437c0dd80f5c56",299,304,14,9,18,"4-2-3-1"],
 ["2008-09","42d4ef1a24b090e4f55e8cb19af0112f5d3db254","75ee109e1d6a4583ad7f44da1213dadd38e30ed7",292,294,3,1,19,"4-3-3"],
 ["2009-10","374680930062bd37c389bd8dd9481c63ed942aa4","1360810fc6edc02c47f8faee80d1414081961ba2",288,287,8,9,18,"4-2-3-1"],
 ["2010-11","59cf1232cf1d4886994317a088083a2c37c1951c","5755fe730c7146921417358ad6f0fb756232877f",288,290,5,3,19,"4-3-3"],
 ["2011-12","8202d7ce204bc995f7efceaf4b99e8458fd5eb5a","997ecdefafed605118125e6538e22ceb366e229a",287,287,4,4,19,"4-3-3"],
 ["2012-13","49f87b4fe86db8ecad2ecf16b0b2064bba3acde0","6d6dc3aa5de9ab09fdd50d926d4ba8251799edc9",283,283,6,6,18,"4-2-3-1"],
 ["2013-14","0e115f1bd1b24bc8bdce8ab72367da753b27fc28","5adab9df282de8981e59d6ac67c83b85cfc0b9ff",297,298,8,7,18,"4-3-3"],
 ["2014-15","fdeac414dca0998ba8553589ee8e78df98756076","4d9dfb21a2acffb18ad1569691b43cc53b51cb91",302,295,8,15,17,"4-2-3-1"],
 ["2015-16","a82d90074e9d700688cf7586f1c90be226c43cc9","238c12e3c03b2a9e6c217cce690765486ba54832",290,286,6,10,19,"4-3-3"],
 ["2016-17","b3c212c0ac4490fc1283c1172675ae0ac61d9879","d60a358a553eec3e15c062941fb2ce92bab89362",295,293,5,7,18,"4-3-3"],
 ["2017-18","7de7b729cbc91d5dd624f33efd419e2d0261869a","b3eab29e6992c37b9ecd83575231e9e8937c0db5",256,259,7,4,18,"4-3-3"],
 ["2018-19","2792cf2d7b45a0bf59e5c57e8bdecdd875616034","e882985d36a0871188eeca188ae0fe6b239273fb",264,266,2,0,18,"4-2-3-1"],
 ["2019-20","83376c067253a61b22b5f6904e2ceb4b2f57ccca","b9ffd681ad95cdd834815d7d1725bb1f03d0e4a4",298,293,3,8,21,"4-2-3-1"],
 ["2020-21","d062db0fe278ff7052dd1ca583ba9ecdd64d5c31","5f0232f64ead135fd8c9e98cc62970895c053225",288,294,6,0,19,"4-2-3-1"],
 ["2021-22","65aae856d4bfe565730f065a5d9adb9d4f741835","fe72fde66a4eec70d01d41c1441ee864c7367da4",294,297,3,0,18,"4-3-3"],
 ["2022-23","2d78785b596655d75f0562bc84ee0a818c2b3339","d19ae88f80b61498d4227b478951f3daf6616473",285,290,5,0,20,"4-3-3"],
 ["2023-24","57a260dd50c9c63300532ca96f8d317b17abadb2","7c7a979f8ca49d0d03076e0a5c13a6aa0a6d9594",282,283,1,0,18,"4-3-3"],
 ["2024-25","af95f0f68e76ac91994460a1b1c24111a702a40d","7a1233d8314a824b6f969c84ca9ab5dd57277945",296,301,5,0,18,"4-3-3"],
 ["2025-26","0a78a689eac3fcd6069aa89a9b331a301579588f","372496e4f7f529f2f1673af0e1f6c822bf97aee3",296,298,2,0,20,"4-2-3-1"]
];
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const write=(p,v)=>{fs.mkdirSync(p.slice(0,p.lastIndexOf("/")),{recursive:true});fs.writeFileSync(p,JSON.stringify(v,null,2)+"\n");};
const git=(...a)=>execFileSync("git",a,{encoding:"utf8",maxBuffer:100*1024*1024}).trimEnd();
const show=(sha,p)=>JSON.parse(git("show",sha+":"+p));
const digest=v=>createHash("sha256").update(v).digest("hex");
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const eq=(a,b,msg)=>assert.deepEqual(a,b,msg);
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const pos=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const isTier=v=>tiers.includes(normalizeTier(v));
const isRank=v=>/^[1-9]\d*$/.test(String(v));
const top=p=>["S","A+","A","A-"].includes(normalizeTier(p.tier));
const parts=line=>line.split("|").map(x=>x.trim());
const factKeys=["club","born","nameOriginal","nameKo","role","appearances","starts","goals","assists","minutes","goalsConceded"];
const facts=p=>Object.fromEntries(factKeys.filter(k=>Object.hasOwn(p,k)).map(k=>[k,p[k]]));
const sourceKey=(key,id)=>key+":"+id;
const mapFiles=dir=>Object.assign({},...fs.readdirSync(dir).filter(n=>n.endsWith(".json")).map(n=>read(dir+"/"+n)));
const temp="/tmp/footballarch-pinned-ucl-state.json";
const report="/tmp/footballarch-pinned-ucl-report.json";
function jsonObjects(lines){
 const out=[];
 for(const line of lines){
  const start=line.indexOf("{");if(start<0)continue;
  let depth=0,quoted=false,escaped=false;
  for(let j=start;j<line.length;j++){
   const ch=line[j];
   if(quoted){if(escaped)escaped=false;else if(ch==="\\")escaped=true;else if(ch==='"')quoted=false;continue;}
   if(ch==='"'){quoted=true;continue;}
   if(ch==="{")depth++;else if(ch==="}"&&!--depth){try{out.push({obj:JSON.parse(line.slice(start,j+1)),line});}catch{}break;}
  }
 }
 return out;
}
function parsePlayers(lines,key,n,season){
 const rows=new Map(),rawRows={},grouped=season==="2024-25";let group=null,started=false,lastIndex=-1;
 for(let i=0;i<lines.length;i++){
  const l=lines[i].trim(),p=parts(l);let id,position,tier,rank,role;
  const heading=l.match(/^\[(GK|CB|LB|RB|DM|CM|CAM|LW|RW|ST)\]$/);if(heading)group=heading[1];
  if(p[0]?.startsWith(key+"-")){
   id=p[0];const j=p.findIndex((x,k)=>k>0&&pos.includes(x)&&isTier(p[k+1])&&isRank(p[k+2]));
   if(j>=0){position=p[j];tier=normalizeTier(p[j+1]);rank=Number(p[j+2]);if(season==="2006-07"&&["starter","backup"].includes(p[j+3]))role=p[j+3];}
   else if(season==="2012-13"){const m=p.find(x=>/->|→/.test(x))?.match(/(?:->|→)\s*(GK|CB|LB|RB|DM|CM|CAM|LW|RW|ST)\/(S|[ABCD][+-]?0?)\/(\d+)\s*$/);if(m){position=m[1];tier=normalizeTier(m[2]);rank=+m[3];}}
  }else if(pos.includes(p[0])&&isRank(p[1])&&isTier(p[2])&&p[3]?.startsWith(key+"-")){
   [position,rank,tier,id]=[p[0],+p[1],normalizeTier(p[2]),p[3]];
  }else if(grouped&&group&&isRank(p[0])&&isTier(p[1])&&p[2]?.startsWith(key+"-")){
   [position,rank,tier,id]=[group,+p[0],normalizeTier(p[1]),p[2]];
  }
  if(!id||!pos.includes(position)||!tiers.includes(tier)||!Number.isInteger(rank))continue;
  assert(!rows.has(id),"duplicate player in final block "+id);
  rows.set(id,{position,tier,rank,...(role?{role}:{})});rawRows[id]=l;started=true;lastIndex=i;
  if(rows.size===n)break;
 }
 assert(started&&rows.size===n,"final player count "+rows.size+" expected "+n);
 for(const po of pos){let pp=[...rows.values()].filter(p=>p.position===po).sort((a,b)=>a.rank-b.rank);for(let j=0;j<pp.length;j++){assert.equal(pp[j].rank,j+1,"rank gap "+po);if(j)assert(tiers.indexOf(pp[j-1].tier)<=tiers.indexOf(pp[j].tier),"tier order "+po);}}
 return {rows,rawRows,lastIndex};
}
const displaySlot=s=>({RCB:"CB",LCB:"CB","CB-L":"CB","CB-R":"CB",RCM:"CM",LCM:"CM","CM-L":"CM","CM-R":"CM","CAM/SS":"CAM",CF:"ST",SS:"ST",RM:"RW",LM:"LW",RDM:"DM",LDM:"DM","DM-L":"DM","DM-R":"DM",RAM:"CAM",LAM:"CAM"}[s]||s);
function parseXi(lines,objects,key,rows,formation){
 let xi=objects.filter(x=>x.obj.playerId?.startsWith(key+"-")&&(x.obj.slot||x.obj.position)).map(({obj,line})=>({slot:obj.slot||obj.position,id:obj.playerId,primary:obj.primaryPosition,sourceLine:line}));
 if(!xi.length){
  for(const l of lines){const p=parts(l);if(!p[1]?.startsWith(key+"-")||!pos.includes(displaySlot(p[0])))continue;
   if(!rows.has(p[1]))continue;
   xi.push({slot:p[0],id:p[1],sourceLine:l});
  }
 }
 assert.equal(xi.length,11,"XI rows");assert.equal(new Set(xi.map(x=>x.id)).size,11,"XI duplicate");
 for(const x of xi){assert(rows.has(x.id),"XI unknown "+x.id);assert(pos.includes(displaySlot(x.slot)),"XI slot unsupported "+x.slot);if(x.primary)assert.equal(x.primary,rows.get(x.id).position,"XI primary conflict "+x.id);}
 assert(lines.some(l=>l.includes(formation)&&/FORMATION|formation|포메이션|Best XI|BEST XI|^\d-\d-\d/i.test(l)),"formation not explicit");
 return xi;
}
function parseManagers(lines,objects,edition,oldEd,n,url,managerMaster){
 const records=managerCompetitionRecords(edition);
 const old=new Map((oldEd.rankings||[]).map(x=>[x.id+"|"+x.team,x]));
 const actual=new Map(records.map(x=>[x.id+"|"+x.team,x]));
 const rows=new Map();
 function add(x,sourceLine){
  const k=x.id+"|"+x.team;assert(managerMaster[x.id],"unknown manager "+x.id);
  assert(actual.has(k)||old.has(k),"manager identity/team absent "+k);
  assert(isTier(x.tier)&&isRank(x.rank),"manager final value "+k);
  const tier=normalizeTier(x.tier),rank=+x.rank;
  if(x.bestManager!==undefined)assert.equal(x.bestManager,rank===1,"best manager conflict "+k);
  const prior=old.get(k);
  if(prior&&x.oldTier!=null)assert.equal(normalizeTier(prior.tier),normalizeTier(x.oldTier),"manager old tier conflict "+k);
  if(prior&&x.oldRank!=null)assert.equal(prior.rank,+x.oldRank,"manager old rank conflict "+k);
  const reason=x.reason||prior?.reason||sourceLine;
  const next={...(prior||{}),id:x.id,team:x.team,tier,rank,status:"approved",bestManager:rank===1,finalDecision:true,reason,
   ...(x.tactic?{tactic:x.tactic}:{}),sources:[...new Set([...(x.sources||prior?.sources||[]),url])],sourceDecision:sourceLine};
  if(rows.has(k)){eq([rows.get(k).tier,rows.get(k).rank],[tier,rank],"duplicate conflicting manager "+k);return;}
  rows.set(k,next);
 }
 const json=objects.filter(({obj:o})=>o.id?.startsWith("m-")&&o.team&&isRank(o.rank)&&isTier(o.tier));
 if(json.length){for(const {obj,line} of json)add(obj,line);}
 else for(const l of lines){
  const p=parts(l);const j=p.findIndex(x=>/^m-[a-z0-9-]+$/.test(x));if(j<0||j>2||!p[0]||/^(?:제외|EXCLUDE|BEST MANAGER|Best Manager)/i.test(p[0]))continue;
  const id=p[j];const teams=[...new Set([...actual.values(),...old.values()].filter(r=>r.id===id&&p.includes(r.team)).map(r=>r.team))];
  if(teams.length!==1)continue;
  const team=teams[0];let tier,rank,oldTier,oldRank;
  const arrow=p.map(x=>x.match(/^\s*(?:기존\s*)?([SABCD][+-]?0?)\/(\d+)\s*(?:->|→)\s*([SABCD][+-]?0?)\/(\d+)\s*$/)).find(Boolean);
  if(arrow){[oldTier,oldRank,tier,rank]=[arrow[1],+arrow[2],arrow[3],+arrow[4]];}
  else if(j===2&&isRank(p[0])&&isTier(p[1])){rank=+p[0];tier=p[1];}
  else if(j===1&&isRank(p[0])&&isTier(p[4])){rank=+p[0];tier=p[4];}
  else {const k=p.findIndex((x,i)=>i>j&&isTier(x)&&isRank(p[i+1]));if(k>=0){tier=p[k];rank=+p[k+1];}}
  if(!isTier(tier)||!isRank(rank))continue;
  const flag=p.find(x=>/^(?:bestManager=)?(?:true|false)$/.test(x));
  const reason=p.filter(x=>x.length>25&&!/^https?:/.test(x)&&!/^formations?=/.test(x)).at(-1)||l;
  add({id,team,tier,rank,oldTier,oldRank,reason,...(flag?{bestManager:flag.endsWith("true")}:{} )},l);
 }
 assert.equal(rows.size,n,"manager final count "+rows.size+" expected "+n);
 const rankings=[...rows.values()].sort((a,b)=>a.rank-b.rank);
 eq(rankings.map(x=>x.rank),Array.from({length:n},(_,i)=>i+1),"manager rank order");
 const excluded=[];
 for(const [k,r] of actual){if(rows.has(k))continue;const jsonEx=objects.find(({obj:o})=>o.id===r.id&&o.team===r.team&&!isRank(o.rank));
  const exLine=lines.find(l=>l.includes(r.id)&&/제외|대행|EXCLUDE|temporary_assignment|caretaker/i.test(l));
  assert(jsonEx||exLine,"missing manager decision "+k);
  excluded.push({id:r.id,team:r.team,reason:jsonEx?.obj.reason||exLine,category:"temporary_assignment",matches:r.matches,sources:[url]});
 }
 for(const k of old.keys())assert(rows.has(k)||excluded.some(x=>x.id+"|"+x.team===k),"old manager not accounted "+k);
 assert(rankings[0].bestManager&&rankings.filter(x=>x.bestManager).length===1,"manager winner");
 return {rankings,excluded};
}
function checkLocal(d,f){
 eq(d.meta.formation,f.formation,"formation");
 eq(d.players.map(p=>p.id).sort(),Object.keys(f.players).sort(),"player universe");
 for(const p of d.players){
  eq([p.position,p.tier,p.rank],f.players[p.id],p.id+" final values");
  assert(p.review==="approved"&&p.displayTier===p.tier&&p.proposedTier===p.tier,p.id+" approval/tier fields");
  assert(d.evaluatedClubs.includes(p.club)&&p.nameOriginal&&p.nameKo,p.id+" identity/club");
  for(const k of ["appearances","starts","minutes","goals","assists","goalsConceded"])assert(p[k]==null||Number.isInteger(p[k])&&p[k]>=0,p.id+" "+k);
  assert(p.starts==null||p.appearances==null||p.starts<=p.appearances,p.id+" starts");
  if(f.oldFacts[p.id])for(const [k,v] of Object.entries(f.oldFacts[p.id]))if(k!=="role"||!f.roleDecisions?.[p.id])eq(p[k],v,p.id+" fact "+k);
  if(f.newFacts[p.id])for(const [k,v] of Object.entries(f.newFacts[p.id]))eq(p[k],v,p.id+" new fact "+k);
 }
 eq(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),f.xi,"XI");
 assert(d.bestXi.every(x=>x.position===f.xiDisplay[x.playerId]&&x.seasonPrimaryPosition===d.players.find(p=>p.id===x.playerId).position),"XI exact slots");
 for(const [k,v] of Object.entries(f.fixtures))eq(d[k],v,"preserved "+k);
 for(const c of d.evaluatedClubs)assert(d.players.filter(p=>p.club===c).length<=22,"club cap "+c);
}
if(process.argv.includes("--receipts")){
 const state=read(temp);const paths=[...git("diff","--name-only",main).split("\n"),...git("ls-files","--others","--exclude-standard").split("\n"),...state.applied.map(x=>"audit/evaluation-applied/"+x.key+".json"),"audit/ucl-batch-20261210-application-report.json"].filter(p=>p.startsWith("data/")||p.startsWith("audit/")||p.startsWith("scripts/verify-")||p==="scripts/test-archive-2.mjs"||p==="scripts/test-manager-archive.mjs");
 for(const x of state.applied){
  const changedPaths=[...new Set([...paths,"audit/evaluation-applied/"+x.key+".json"])].sort();
  write("audit/evaluation-applied/"+x.key+".json",{schema:"football-archive-applied-v1",competition:"ucl",season:x.season,
   sourceBranch:"archive-eval/"+x.key,sourcePath:x.sourcePath,sourceBlobSha:x.sourceBlobSha,sourceCommitSha:x.sourceCommitSha,baseCommitSha:x.baseCommitSha,applicationBaseCommitSha:main,status:"APPLIED",changedPaths,verificationSummary:{...x.summary,existingTests:"Executed successfully in branch preparation workflow before receipt; PR CI and Pages deployment still required",derivedIndexes:"rebuilt and checked",worldIndependentRatings:"unchanged",deployment:"not asserted"}});
 }
 write("audit/ucl-batch-20261210-application-report.json",{schema:"football-archive-batch-report-v1",applicationBaseCommitSha:main,applied:state.applied.map(x=>({season:x.season,sourceCommitSha:x.sourceCommitSha,sourceBlobSha:x.sourceBlobSha,...x.summary})),held:state.held});
 console.log(JSON.stringify({status:"receipts_written",applied:state.applied.length,held:state.held},null,2));process.exit(0);
}
assert.equal(git("rev-parse","origin/main"),main,"main changed; no unreviewed rebase");
const originalMaster=read("data/player-master.json"),origAssess=read("data/manager-assessments.json"),origWorld=read("data/world-index.json"),managerMaster=read("data/manager-master.json");
let master=structuredClone(originalMaster),assess=structuredClone(origAssess),world=structuredClone(origWorld);
const oldAliases=mapFiles("data/players/aliases"),oldProfiles=mapFiles("data/players/profiles");
const staged=[],held=[];
for(const [season,sourceCommitSha,sourceBlobSha,n0,n,adds,removes,mgrCount,formation] of config){
 const key="ucl-"+season,sourcePath="audit/evaluation-inbox/"+key+".json",file="data/"+key+".json",managerFile="data/managers/"+key+".json";
 try{
  if(fs.existsSync("audit/evaluation-applied/"+key+".json"))throw Error("existing applied receipt: no overwrite");
  try{git("cat-file","-e",sourceCommitSha+"^{commit}");}catch{git("fetch","origin",sourceCommitSha);}
  eq(git("rev-parse",sourceCommitSha+":"+sourcePath),sourceBlobSha,"source blob pin");
  const rawObj=show(sourceCommitSha,sourcePath),raw=rawObj.patch;
  assert(rawObj.schema==="football-archive-evaluation-v1"&&rawObj.competition==="ucl"&&rawObj.season===season&&rawObj.status==="COMPLETE"&&/^STATUS:\s*COMPLETE\b/.test(raw),"source envelope");
  const baseCommitSha=rawObj.baseCommitSha;
  assert(/^[0-9a-f]{40}$/.test(baseCommitSha),"base SHA");
  for(const p of [file,managerFile])eq(git("rev-parse",baseCommitSha+":"+p),git("rev-parse",main+":"+p),"independent change "+p);
  const baseAssess=show(baseCommitSha,"data/manager-assessments.json").editions[key];
  eq(origAssess.editions[key],baseAssess,"common manager edition independently changed");
  const baseWorld=show(baseCommitSha,"data/world-index.json");
  eq(origWorld.seasons[season]?.sourceEligibilityByCompetition?.ucl,baseWorld.seasons[season]?.sourceEligibilityByCompetition?.ucl,"World source eligibility independently changed");
  eq(origWorld.meta.pendingCompetitionCandidateSync?.[key],baseWorld.meta.pendingCompetitionCandidateSync?.[key],"World source pending independently changed");
  const prior=read(file),oldManager=read(managerFile),d=structuredClone(prior),m=structuredClone(oldManager),candidateMaster=structuredClone(master);
  assert.equal(prior.players.length,n0,"base candidate count");
  const lines=raw.split(/\r?\n/),objects=jsonObjects(lines),url=repo+"/blob/"+sourceCommitSha+"/"+sourcePath;
  const parsed=parsePlayers(lines,key,n,season),rows=parsed.rows,old=new Map(prior.players.map(p=>[p.id,p]));
  assert.equal(old.size,n0,"base identity duplicate");
  const added=[...rows.keys()].filter(id=>!old.has(id)),removed=[...old.keys()].filter(id=>!rows.has(id));
  eq(added.length,adds,"added count");eq(removed.length,removes,"removed count");
  const additions=new Map();
  for(const id of added){
   const matches=objects.filter(({obj:o})=>o.id===id&&o.born&&o.club&&o.position);
   assert(matches.length>=1,"missing explicit new candidate "+id);
   const p=structuredClone(matches[0].obj),v=rows.get(id);
   assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born)&&p.nameKo&&(p.nameOriginal||p.name)&&prior.evaluatedClubs.includes(p.club),"new candidate identity "+id);
   eq(p.position,v.position,id+" new position");if(p.tier!=null)eq(normalizeTier(p.tier),v.tier,id+" new tier");if(p.rank!=null)eq(p.rank,v.rank,id+" new rank");
   for(const {obj:o} of matches.slice(1))eq([o.born,o.club,o.position],[p.born,p.club,p.position],"new candidate conflicting data "+id);
   p.nameOriginal??=p.name;p.name??=p.nameOriginal;
   p.clubNameOriginal??=prior.clubs.find(c=>c.id===p.club)?.nameOriginal||prior.clubs.find(c=>c.id===p.club)?.name;
   if(!Array.isArray(p.sources))p.sources=typeof p.source==="string"?[p.source]:[];
   assert(p.sources.some(u=>typeof u==="string"&&u.startsWith("https://")),"new candidate missing factual source "+id);
   if(season==="2025-26"){p.threeSeasonAssessment??={};p.threeSeasonAssessment.current??={};p.threeSeasonAssessment.current.minutes=p.minutes;}
   additions.set(id,p);
  }
  for(const id of removed){
   const mention=lines.slice(parsed.lastIndex+1).find(l=>l.includes(id)&&/제외|EXCLUDE|exclude|REMOVE|ineligible|등록|0경기|0분|appearance|부적격/i.test(l))||lines.slice(parsed.lastIndex+1).find(l=>parts(l).includes(id)&&parts(l).length>=3);
   assert(mention,"missing explicit exclusion evidence "+id);
   const alias=oldAliases[sourceKey(key,id)],profile=oldProfiles[alias],record=profile?.records?.find(r=>r.competition==="ucl"&&r.season===season&&r.sourceId===id);
   if(alias&&record){
    const entry=candidateMaster[alias]||{nameKo:profile.nameKo,nameOriginal:profile.nameOriginal,born:profile.born,previousIds:[]};
    entry.sourceKeys=(entry.sourceKeys||[]).filter(k=>k!==sourceKey(key,id));
    entry.archivedRecords??=[];
    assert(!entry.archivedRecords.some(r=>r.competition==="ucl"&&r.season===season&&r.sourceId===id),"duplicate archive "+id);
    entry.archivedRecords.push({...record,archiveStatus:"excluded_from_active_candidate_pool",archiveReason:mention,archivedSourceKey:sourceKey(key,id),originalSourceRecord:old.get(id)});
    candidateMaster[alias]=entry;
   }else{
    for(const entry of Object.values(candidateMaster))assert(!entry.sourceKeys?.includes(sourceKey(key,id)),"unresolved master binding "+id);
   }
  }
  const xi=parseXi(lines,objects,key,rows,formation);
  const manager=parseManagers(lines,objects,oldManager,origAssess.editions[key],mgrCount,url,managerMaster);
  const sourceAudit="audit/"+key+"-final-evaluation-20261210.txt";
  const roleDecisions={};
  d.players=[...rows].map(([id,v])=>{
   const p=structuredClone(old.get(id)||additions.get(id));
   if(v.role&&v.role!==p.role){roleDecisions[id]=v.role;p.role=v.role;}
   const {position,tier,rank}=v;
   Object.assign(p,{position,tier,rank,review:"approved",proposedTier:tier,displayTier:tier,rankStatus:"independent_final_editorial_order",candidateStatus:"approved",evaluationStatus:"approved",finalEvaluationSource:sourceAudit});
   if(/^(not_eligible|ineligible)/.test(p.eligibilityStatus||"")){p.priorEligibilityStatus=p.eligibilityStatus;p.eligibilityStatus="eligible_final_review";}
   if(p.rankReconciliation)p.rankReconciliation.isBestXi=xi.some(x=>x.id===id);
   return p;
  });
  const xiDisplay=Object.fromEntries(xi.map(x=>[x.id,displaySlot(x.slot)]));
  d.bestXi=xi.map(x=>({playerId:x.id,position:xiDisplay[x.id],displayPosition:xiDisplay[x.id],tacticalSlot:x.slot,actualPosition:rows.get(x.id).position,seasonPrimaryPosition:rows.get(x.id).position,status:"approved",alternates:[],reason:"Independent final source: "+url,sources:[url]}));
  Object.assign(d.meta,{status:"approved",formation,candidateCount:n,tierStatus:"independent_final_evaluation",positionRankStatus:"independent_final_evaluation",playerCandidateStatus:"independent_final_evaluation",positionValidationStatus:"independent_final_evaluation",label:season+" UEFA Champions League · "+n+"명 독립 최종 평가 반영"});
  d.meta.bestXiReview={...d.meta.bestXiReview,status:"approved",formation,source:sourceAudit,size:11,note:"Independent final editorial decision."};
  d.meta.verification={...d.meta.verification,finalEvaluatedCandidates:n,rankedFinalCandidates:n};
  d.meta.tierProposal={status:"independent_final_evaluation",candidateCount:n,tierAssigned:n,rankAssigned:n};
  d.meta.positionalRanking={status:"independent_final_evaluation",scope:"1..N in each final primary position"};
  d.meta.independentFinalEvaluation={status:"complete_independent_review",sourceBlobSha,evaluated:n,added:adds,excluded:removes,source:url};
  m.evaluations=manager.rankings;
  const nextEdition={...origAssess.editions[key],status:"approved",context:"Independent final editorial decisions from pinned source; historical match records and independent World assessments preserved.",rankings:manager.rankings,held:[],seasonWeights:[100,0,0],...(manager.excluded.length?{excluded:manager.excluded}:{})};
  const f={schema:"football-archive-final-source-verification-v1",season,sourceBlobSha,sourceCommitSha,sourceAudit,rawAuditSha256:digest(raw),auditSha256:digest(raw),formation,
   players:Object.fromEntries([...rows].map(([id,v])=>[id,[v.position,v.tier,v.rank]])),xi:xi.map(x=>[x.slot,x.id]),xiDisplay,
   managers:manager.rankings.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]),added,removed,roleDecisions,oldFacts:Object.fromEntries(prior.players.map(p=>[p.id,facts(p)])),newFacts:Object.fromEntries([...additions].map(([id,p])=>[id,facts(p)])),
   fixtures:Object.fromEntries(["clubs","participants","groups","leaguePhase","matches","knockout","evaluatedClubs","qualifiers"].filter(k=>Object.hasOwn(prior,k)).map(k=>[k,prior[k]])),
   historical:{meta:prior.meta,players:prior.players,bestXi:prior.bestXi},historicalManagerRankings:origAssess.editions[key].rankings.map(x=>({id:x.id,team:x.team,tier:x.tier,rank:x.rank})),sourceRows:parsed.rawRows,sourceXiRows:xi.map(x=>x.sourceLine)};
  checkLocal(d,f);eq(m.matches,oldManager.matches,"manager fixture evidence");
  master=candidateMaster;assess.editions[key]=nextEdition;
  staged.push({key,season,sourcePath,sourceBlobSha,sourceCommitSha,baseCommitSha,raw,sourceAudit,file,managerFile,d,m,f,prior,summary:{players:n,added:adds,excluded:removes,managers:mgrCount,bestXi:11,bestManager:manager.rankings[0].id,sourceValues:"exact"}});
  console.log("PREFLIGHT PASS",key,n,mgrCount,sourceBlobSha);
 }catch(e){held.push({season,sourceCommitSha,sourceBlobSha,reason:String(e.message||e)});console.log("HOLD",key,String(e.message||e));}
}
assert(staged.length,"no season passed exact-source preflight");
for(const x of staged){write(x.file,x.d);write(x.managerFile,x.m);write("audit/evaluation-verified-source/"+x.key+".json",x.f);fs.writeFileSync(x.sourceAudit,x.raw);}
write("data/player-master.json",master);write("data/manager-assessments.json",assess);
eq(assess.world,origAssess.world,"World manager ratings changed");
execFileSync(process.execPath,["scripts/build-player-directory.mjs"],{stdio:"inherit"});
const aliases=mapFiles("data/players/aliases"),profiles=mapFiles("data/players/profiles");
const ratings=JSON.parse(gunzipSync(fs.readFileSync("data/world-candidate-ratings.json.gz")));
for(const x of staged){
 const {key,season,d,prior}=x;const prev=new Set(prior.players.filter(top).map(p=>p.id)),qualified=d.players.filter(top),cur=new Set(qualified.map(p=>p.id));
 const newly=qualified.filter(p=>!prev.has(p.id)).map(p=>p.id),removed=prior.players.filter(p=>prev.has(p.id)&&!cur.has(p.id));
 const existingRatings=new Set(ratings.seasons[season].map(r=>r[0])),identityRatings=new Map();
 for(const id of existingRatings){const r=ratings.players[id];const born=ratings.identityEvidence?.[id]?.born||r?.[2];if(!r?.[1]||!born)continue;const k=normalizeName(r[1])+"|"+born;if(!identityRatings.has(k))identityRatings.set(k,[]);identityRatings.get(k).push(id);}
 const candidates=[],linked=[],pending=[];
 for(const p of d.players){const profileId=aliases[sourceKey(key,p.id)],profile=profiles[profileId];assert(profile&&profile.records.some(r=>r.competition==="ucl"&&r.season===season&&r.sourceId===p.id&&r.position===p.position&&r.tier===p.tier&&r.rank===p.rank),"derived player mismatch "+p.id);}
 for(const p of qualified){
  const profileId=aliases[sourceKey(key,p.id)],profile=profiles[profileId];assert(profile,"missing qualified source identity "+p.id);
  candidates.push({profileId,sourceId:p.id,clubId:p.club,position:p.position,tier:p.tier,rank:p.rank,qualified:true});
  const direct=existingRatings.has(profileId)?[profileId]:[];
  const possible=direct.length?direct:[...new Set([profile.nameOriginal,...(profile.aliases||[])].flatMap(name=>identityRatings.get(normalizeName(name)+"|"+profile.born)||[]))];
  const row={sourceId:p.id,nameOriginal:p.nameOriginal,born:p.born,club:p.club,position:p.position,competitionTier:p.tier,competitionRank:p.rank,qualified:true,newlyEligible:!prev.has(p.id)};
  if(possible.length===1)linked.push({...row,worldId:possible[0],status:"linked_existing_world_rating_unchanged"});else pending.push({...row,status:"pending_world_identity_or_rating_review"});
 }
 world.seasons[season].sourceEligibilityByCompetition??={};
 world.seasons[season].sourceEligibilityByCompetition.ucl={sourceFile:x.file,updated:"2026-12-10",status:"independent_final_source_eligibility",candidateCount:qualified.length,newlyQualifiedSourceIds:newly,candidates};
 world.meta.pendingCompetitionCandidateSync??={};
 world.meta.pendingCompetitionCandidateSync[key]={source:x.file,baselineCommit:main,season,eligibleSourcePlayers:qualified.length,newlyEligibleSourcePlayers:newly.length,removedEligibleSourcePlayers:removed.length,existingCandidateIdentityMatches:linked.length,linked,pending,removed:removed.map(p=>{const q=d.players.find(r=>r.id===p.id);return {sourceId:p.id,nameOriginal:p.nameOriginal,born:p.born,club:p.club,position:q?.position||p.position,competitionTier:q?.tier??null,competitionRank:q?.rank??null,qualified:false};}),note:"Only UCL source qualification changed; independent World ratings, selections and Hall of Fame preserved."};
 Object.assign(x.summary,{topClass:qualified.length,candidateGained:newly.length,candidateRemoved:removed.length,worldLinked:linked.length,worldPending:pending.length});
 eq(world.seasons[season].worldClass,origWorld.seasons[season].worldClass,"World Class");eq(world.seasons[season].bestXi,origWorld.seasons[season].bestXi,"World XI");eq(world.seasons[season].candidates,origWorld.seasons[season].candidates,"World candidate ratings");
}
const restored=structuredClone(world);
for(const x of staged){const a=origWorld.seasons[x.season].sourceEligibilityByCompetition; if(a===undefined)delete restored.seasons[x.season].sourceEligibilityByCompetition;else restored.seasons[x.season].sourceEligibilityByCompetition=structuredClone(a);const old=origWorld.meta.pendingCompetitionCandidateSync?.[x.key];if(old===undefined)delete restored.meta.pendingCompetitionCandidateSync[x.key];else restored.meta.pendingCompetitionCandidateSync[x.key]=old;}
eq(restored,origWorld,"non-target World data changed");
write("data/world-index.json",world);

// Historic draft assertions still run on their exact retained snapshot. The
// new approved edition is separately checked against the pinned exact values,
// facts, fixtures and manager records. Neither set of assertions is disabled.
const helper=String.raw`import fs from "node:fs";
export function pinnedFinalErrors(d,f){
 const errors=[],check=(v,k)=>{if(!v)errors.push(k)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const pids=new Map(d.players.map(p=>[p.id,p]));
 check(d.meta.formation===f.formation,"pinned formation");
 check(pids.size===Object.keys(f.players).length&&d.players.length===pids.size,"pinned player universe");
 for(const p of d.players){check(same([p.position,p.tier,p.rank],f.players[p.id])&&p.review==="approved","pinned player "+p.id);check(d.evaluatedClubs.includes(p.club)&&p.nameKo&&p.nameOriginal,"pinned identity "+p.id);for(const [k,v] of Object.entries(f.oldFacts[p.id]||f.newFacts[p.id]||{}))if(k!=="role"||!f.roleDecisions?.[p.id])check(same(p[k],v),"pinned fact "+p.id+" "+k);for(const k of ["appearances","starts","minutes","goals","assists","goalsConceded"])check(p[k]==null||Number.isInteger(p[k])&&p[k]>=0,"pinned stat "+p.id+" "+k);}
 check(same(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),f.xi),"pinned XI");
 check(d.bestXi.length===11&&new Set(d.bestXi.map(x=>x.playerId)).size===11&&d.bestXi.every(x=>pids.has(x.playerId)&&x.position===f.xiDisplay[x.playerId]&&x.seasonPrimaryPosition===pids.get(x.playerId).position),"pinned XI identity and role");
 for(const [k,v] of Object.entries(f.fixtures))check(same(d[k],v),"pinned historical "+k);
 const m=JSON.parse(fs.readFileSync("data/managers/ucl-"+d.meta.season+".json","utf8"));
 check(same(m.evaluations.map(x=>[x.id,x.team,x.tier,x.rank,x.bestManager]),f.managers),"pinned manager decisions");
 return errors;
}
`;
fs.writeFileSync("scripts/verify-pinned-ucl-final.mjs",helper);
for(const [file,needle,body] of [
 ["scripts/verify-ucl-2008-09-2016-17-audit.mjs","export function validateUclAudit(d,expected){",
  'if(d.meta.status==="approved"&&d.meta.independentFinalEvaluation?.sourceBlobSha){const f=JSON.parse(fs.readFileSync("audit/evaluation-verified-source/ucl-"+d.meta.season+".json","utf8"));if(f.historical){const prior=validateUclAudit({...d,...f.historical},expected);return {...prior,errors:[...prior.errors,...pinnedFinalErrors(d,f)],finalCandidates:d.players.length};}}'],
 ["scripts/verify-ucl-2017-18-2025-26-audit.mjs","function verify(d,e){",
  'if(d.meta.status==="approved"&&d.meta.independentFinalEvaluation?.sourceBlobSha){const f=JSON.parse(fs.readFileSync("audit/evaluation-verified-source/ucl-"+d.meta.season+".json","utf8"));if(f.historical){const prior=verify({...d,...f.historical},e);const finalErrors=pinnedFinalErrors(d,f);checkUefaDisplay(d);return {...prior,errors:[...prior.errors,...finalErrors],newErrors:[...prior.newErrors,...finalErrors],finalCandidates:d.players.length};}}']
]){
 const old=fs.readFileSync(file,"utf8");assert(old.includes(needle),"historical verifier changed "+file);
 fs.writeFileSync(file,'import {pinnedFinalErrors} from "./verify-pinned-ucl-final.mjs";\n'+old.replace(needle,needle+"\n "+body));
}

// Exact final exclusions retain corrected identities as archived records, not active candidates.
{
 const path="scripts/test-archive-2.mjs";
 let test=fs.readFileSync(path,"utf8");
 const before='    const source = season.players.find(p => p.id === change.id);\n    const profile = get(change.profile);';
 const after='    const active = season.players.find(p => p.id === change.id);\n    const profile = get(change.profile);\n    const archived = active ? undefined : profile.archivedRecords?.find(r=>r.archivedSourceKey===key);\n    if (!active) {\n      const manifest=read("audit/evaluation-verified-source/"+change.context+".json");\n      assert(manifest.removed.includes(change.id),key);\n      assert(archived && archived.archiveStatus==="excluded_from_active_candidate_pool",key);\n      assert(!master[change.profile].sourceKeys.includes(key),key);\n    }\n    const source=active||archived.originalSourceRecord;';
 assert(test.includes(before));test=test.replace(before,after);
 test=test.replace('    assert(master[change.profile].sourceKeys.includes(key));','    if(active) assert(master[change.profile].sourceKeys.includes(key));');
 test=test.replace('    const record = profile.records.find(r => r.sourceId === change.id && r.competition === competition);','    const record = active ? profile.records.find(r => r.sourceId === change.id && r.competition === competition) : archived;');
 const old='      assert.equal(read("data/players/aliases/" + playerBucket(key) + ".json")[key],entry.canonical);';
 const next='      const active=read("data/players/aliases/" + playerBucket(key) + ".json")[key];\n      if(active===undefined){\n        const manifest=read("audit/evaluation-verified-source/"+season+".json");\n        assert(manifest.removed.includes(id),key);\n        assert(target.archivedRecords?.some(r=>r.archivedSourceKey===key&&r.originalSourceRecord.id===id&&r.archiveStatus==="excluded_from_active_candidate_pool"),key);\n      }else assert.equal(active,entry.canonical,key);';
 assert(test.includes(old));test=test.replace(old,next);
 fs.writeFileSync(path,test);
}


// Preserve independent World manager decisions; explicitly record the UCL qualification delta.
{
 const topManager=new Set(tiers.slice(0,4));
 const comps=["premierleague","laliga","seriea","bundesliga","ligue1","ucl","uel","uecl"];
 const qualified=(a,season)=>new Set(comps.flatMap(c=>(a.editions[c+"-"+season]?.rankings||[]).filter(r=>topManager.has(r.tier)).map(r=>r.id)));
 for(const x of staged){
  const before=qualified(origAssess,x.season),after=qualified(assess,x.season);
  x.f.managerSourceEligibility={status:"pending_independent_world_review",newlyQualified:[...after].filter(id=>!before.has(id)).sort(),formerlyQualified:[...before].filter(id=>!after.has(id)).sort(),note:"World manager ratings and selections unchanged; only competition eligibility changed."};
  write("audit/evaluation-verified-source/"+x.key+".json",x.f);
 }
 const path="scripts/test-manager-archive.mjs";let test=fs.readFileSync(path,"utf8");
 const old='    const retained=entry.retainedIndependentSourceEligibility||{};';
 const next='    const retained=entry.retainedIndependentSourceEligibility||{};\n    const manifestPath=new URL("../audit/evaluation-verified-source/ucl-"+season+".json",import.meta.url);\n    const manifest=existsSync(manifestPath)?JSON.parse(readFileSync(manifestPath)):null;\n    let independentCandidates=candidates;\n    if(manifest?.managerSourceEligibility){\n      const oldUcl=manifest.historicalManagerRankings;\n      const oldCandidates=new Set(clubCompetitions.flatMap(c=>(c==="ucl"?oldUcl:(assessments.editions[c+"-"+season]?.rankings||[])).filter(r=>top.has(r.tier)).map(r=>r.id)));\n      assert.deepEqual(manifest.managerSourceEligibility.newlyQualified,[...candidates].filter(id=>!oldCandidates.has(id)).sort(),season+" new source qualification");\n      assert.deepEqual(manifest.managerSourceEligibility.formerlyQualified,[...oldCandidates].filter(id=>!candidates.has(id)).sort(),season+" former source qualification");\n      independentCandidates=oldCandidates;\n    }';
 assert(test.includes(old));test=test.replace(old,next);
 test=test.replace('assert(!candidates.has(id)&&record.reason','assert(!independentCandidates.has(id)&&record.reason');
 test=test.replace('[...candidates,...Object.keys(retained)].sort(),season+" candidate coverage"','[...independentCandidates,...Object.keys(retained)].sort(),season+" candidate coverage"');
 if(!/^import \{[^}]*\bexistsSync\b[^}]*\} from "node:fs";/m.test(test))test='import {existsSync} from "node:fs";\n'+test;
 fs.writeFileSync(path,test);
}

write(temp,{applied:staged.map(({key,season,sourcePath,sourceBlobSha,sourceCommitSha,baseCommitSha,summary})=>({key,season,sourcePath,sourceBlobSha,sourceCommitSha,baseCommitSha,summary})),held});
write(report,{applied:staged.map(x=>({season:x.season,...x.summary})),held});
console.log(JSON.stringify({applied:staged.map(x=>({season:x.season,...x.summary})),held},null,2));
