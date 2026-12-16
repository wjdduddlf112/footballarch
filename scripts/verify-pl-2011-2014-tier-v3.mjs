import {readHistoricalWorld} from "./world-history-snapshot.mjs";

import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
const folder="audit/competition-tier-reclassification-v3/";
const reportPath=folder+"premierleague-2011-2014-application.json";
const seasons=["2011-12","2012-13","2013-14"];
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const protect=({tier,rank,...rest})=>rest;
const top=t=>["S","A+","A","A-"].includes(t);
export const hasPL2011V3=s=>seasons.includes(s)&&existsSync(reportPath);
export function verifyPL2011V3(s,m,d){
 const lp=folder+"premierleague-2011-2014-consolidated-ledger.json",hp=folder+"premierleague-2011-2014-holds-fresh-research.json";
 assert.equal(blob(readFileSync(lp)),"afdb3482ffae27f71e13f62105e27f5dbc27befb");assert.equal(blob(readFileSync(hp)),"e27ec327933aaf6d8d62b6e8e32168143ce26ee8");
 const l=read(lp),h=read(hp),r=read(reportPath),a=r.seasons[s],rows=l.seasons[s].rows,map=new Map(rows.map(x=>[x.id,x]));
 assert.equal(h.remainingHolds,0);assert.equal(r.base,l.baseSha);assert.equal(r.status,"APPLIED_ON_WORK_BRANCH");assert.equal(r.worldRatingsModified,false);assert.equal(r.worldSelectionsModified,false);assert.equal(r.hallOfFameModified,false);
 assert.equal(rows.length,map.size);assert.equal(map.size,d.players.length);assert.equal(d.players.length,Object.keys(m.players).length);
 assert.equal(a.protectedSeason,hash({...d,players:undefined}));assert.deepEqual(d.bestXi.map(x=>[x.tacticalSlot,x.playerId]),m.xi);
 const out=new Map(),lost=[],gained=[];
 const world=readHistoricalWorld(),eid="premierleague-"+s,sync=world.meta.pendingCompetitionCandidateSync[eid],hist=world.meta.competitionCandidateSourceSnapshots[eid],elig=world.seasons[s].sourceEligibilityByCompetition.premierleague;
 assert.equal(sync.sourceApplicationLedger,reportPath);assert.equal(elig.sourceApplicationLedger,reportPath);assert.equal(hist.snapshotSourceCommit,world.meta.baselineCommit);assert.equal(sync.sourceSnapshotCommit,world.meta.baselineCommit);
 const prev=[...hist.previousSync.linked,...hist.previousSync.pending],cur=[...sync.linked,...sync.pending];
 assert.equal(new Set(cur.map(x=>x.sourceId)).size,cur.length);assert.equal(cur.length,sync.eligibleSourcePlayers);assert.equal(elig.candidateCount,cur.length);assert.equal(elig.candidates.length,cur.length);
 for(const p of d.players){
  const q=map.get(p.id),f=h.rows.find(x=>x.season===s&&x.id===p.id);assert(q&&q.reason);
  assert.deepEqual([q.position,q.before.tier,q.before.rank],m.players[p.id]);assert.equal(a.protectedPlayers[p.id],hash(protect(p)));
  if(f){assert.equal(q.status,"hold");assert.equal(f.status,"EDITORIAL_DECISION");assert(f.sources.length&&f.rationale);}
  else assert.equal(q.status,"individual_tier_judgment");
  assert.deepEqual([p.position,p.tier,p.rank],[q.position,f?.newTier??q.after.tier,h.changes.find(x=>x.id===p.id&&x.season===s)?.rank??q.projectedRank]);
  if(q.before.tier!==p.tier)out.set(["data/"+eid+".json",p.id,p.club].join("\t"),q.before.tier);
  const x=prev.find(v=>v.sourceId===p.id),y=cur.find(v=>v.sourceId===p.id),z=elig.candidates.find(v=>v.sourceId===p.id);
  if(top(q.before.tier)){assert(x);assert.deepEqual([x.competitionTier,x.competitionRank,x.position,x.club,x.qualified],[q.before.tier,q.before.rank,p.position,p.club,true]);}else assert(!x);
  if(top(p.tier)){assert(y&&z);assert.deepEqual([y.competitionTier,y.competitionRank,y.position,y.club,y.qualified],[p.tier,p.rank,p.position,p.club,true]);assert.deepEqual([z.tier,z.rank,z.position,z.clubId,z.qualified],[p.tier,p.rank,p.position,p.club,true]);}else assert(!y&&!z);
  if(top(q.before.tier)&&!top(p.tier))lost.push(p.id);if(!top(q.before.tier)&&top(p.tier))gained.push(p.id);
 }
 assert.deepEqual(elig.newlyQualifiedSourceIds.slice().sort(),gained.sort());assert.deepEqual(elig.removedQualifiedSourceIds.slice().sort(),lost.sort());
 assert.equal(a.counts.reviewed,d.players.length);assert.equal(a.counts.held,0);assert.equal(a.counts.topAfter,cur.length);assert.equal(a.counts.topBefore,prev.length);assert.equal(sync.removed.length,lost.length);
 return out;
}
export function verifiedPL2011WorldSnapshotTiers(){
 const out=new Map();if(!existsSync(reportPath))return out;
 for(const s of seasons){const eid="premierleague-"+s;for(const [k,v] of verifyPL2011V3(s,read("audit/evaluation-verified-source/"+eid+".json"),read("data/"+eid+".json"))){assert(!out.has(k));out.set(k,v);}}
 return out;
}
