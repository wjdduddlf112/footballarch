// Football Archive Premier League 2016-17 — STRUCTURAL DRAFT ONLY. Never claim independent historical per-player audit.
import assert from "node:assert/strict";
import {assertAuditedLeagueStats,assertAuditedSnapshot} from "./verify-pl-external-audit.mjs";
import {readFileSync} from "node:fs";
const d=JSON.parse(readFileSync("data/premierleague-2016-17.json","utf8"));
// Explicit reviewed overlay: original external-audit assertions remain in force for all original facts.
const reviewDelta = {
  "pl-2016-17-chelsea-03": {
    "before": [
      "A+",
      1
    ],
    "after": [
      "A+",
      3
    ]
  },
  "pl-2016-17-chelsea-04": {
    "before": [
      "A",
      6
    ],
    "after": [
      "A+",
      5
    ]
  },
  "pl-2016-17-chelsea-05": {
    "before": [
      "A+",
      3
    ],
    "after": [
      "A+",
      1
    ]
  },
  "pl-2016-17-chelsea-10": {
    "before": [
      "A-",
      7
    ],
    "after": [
      "A",
      5
    ]
  },
  "pl-2016-17-chelsea-14": {
    "before": [
      "B+",
      6
    ],
    "after": [
      "A-",
      5
    ]
  },
  "pl-2016-17-chelsea-15": {
    "before": [
      "A+",
      4
    ],
    "after": [
      "A+",
      6
    ]
  },
  "pl-2016-17-tottenham-04": {
    "before": [
      "A+",
      4
    ],
    "after": [
      "A+",
      6
    ]
  },
  "pl-2016-17-tottenham-14": {
    "before": [
      "A-",
      4
    ],
    "after": [
      "A",
      3
    ]
  },
  "pl-2016-17-tottenham-15": {
    "before": [
      "A+",
      2
    ],
    "after": [
      "A+",
      1
    ]
  },
  "pl-2016-17-mancity-03": {
    "before": [
      "B+",
      10
    ],
    "after": [
      "B+",
      11
    ]
  },
  "pl-2016-17-mancity-04": {
    "before": [
      "B+",
      11
    ],
    "after": [
      "A-",
      9
    ]
  },
  "pl-2016-17-audit-proposed-mancity-42593": {
    "before": [
      "B",
      18
    ],
    "after": [
      "B",
      20
    ]
  },
  "pl-2016-17-mancity-11": {
    "before": [
      "A+",
      1
    ],
    "after": [
      "S",
      1
    ]
  },
  "pl-2016-17-mancity-14": {
    "before": [
      "A-",
      3
    ],
    "after": [
      "A-",
      4
    ]
  },
  "pl-2016-17-mancity-16": {
    "before": [
      "A-",
      3
    ],
    "after": [
      "A",
      3
    ]
  },
  "pl-2016-17-mancity-18": {
    "before": [
      "A+",
      5
    ],
    "after": [
      "S",
      3
    ]
  },
  "pl-2016-17-liverpool-04": {
    "before": [
      "B",
      15
    ],
    "after": [
      "B",
      17
    ]
  },
  "pl-2016-17-liverpool-05": {
    "before": [
      "B-",
      20
    ],
    "after": [
      "B-",
      23
    ]
  },
  "pl-2016-17-liverpool-06": {
    "before": [
      "B+",
      3
    ],
    "after": [
      "A-",
      3
    ]
  },
  "pl-2016-17-liverpool-10": {
    "before": [
      "A-",
      5
    ],
    "after": [
      "A-",
      6
    ]
  },
  "pl-2016-17-liverpool-12": {
    "before": [
      "A-",
      5
    ],
    "after": [
      "A-",
      7
    ]
  },
  "pl-2016-17-liverpool-16": {
    "before": [
      "A+",
      1
    ],
    "after": [
      "A+",
      2
    ]
  },
  "pl-2016-17-liverpool-17": {
    "before": [
      "A-",
      7
    ],
    "after": [
      "A",
      7
    ]
  },
  "pl-2016-17-arsenal-02": {
    "before": [
      "A",
      5
    ],
    "after": [
      "A+",
      4
    ]
  },
  "pl-2016-17-arsenal-04": {
    "before": [
      "B",
      19
    ],
    "after": [
      "B",
      21
    ]
  },
  "pl-2016-17-arsenal-05": {
    "before": [
      "B+",
      4
    ],
    "after": [
      "A-",
      5
    ]
  },
  "pl-2016-17-arsenal-07": {
    "before": [
      "B+",
      6
    ],
    "after": [
      "A-",
      6
    ]
  },
  "pl-2016-17-arsenal-12": {
    "before": [
      "A-",
      2
    ],
    "after": [
      "A+",
      2
    ]
  },
  "pl-2016-17-arsenal-14": {
    "before": [
      "B+",
      5
    ],
    "after": [
      "B+",
      6
    ]
  },
  "pl-2016-17-arsenal-16": {
    "before": [
      "A+",
      3
    ],
    "after": [
      "S",
      2
    ]
  },
  "pl-2016-17-arsenal-17": {
    "before": [
      "B+",
      8
    ],
    "after": [
      "A-",
      8
    ]
  },
  "pl-2016-17-manutd-01": {
    "before": [
      "A+",
      1
    ],
    "after": [
      "S",
      1
    ]
  },
  "pl-2016-17-manutd-04": {
    "before": [
      "B+",
      9
    ],
    "after": [
      "B+",
      10
    ]
  },
  "pl-2016-17-manutd-05": {
    "before": [
      "B",
      17
    ],
    "after": [
      "B",
      19
    ]
  },
  "pl-2016-17-manutd-08": {
    "before": [
      "A-",
      2
    ],
    "after": [
      "A",
      2
    ]
  },
  "pl-2016-17-manutd-11": {
    "before": [
      "A-",
      4
    ],
    "after": [
      "A",
      4
    ]
  },
  "pl-2016-17-manutd-13": {
    "before": [
      "B+",
      4
    ],
    "after": [
      "A-",
      4
    ]
  },
  "pl-2016-17-manutd-14": {
    "before": [
      "B-",
      5
    ],
    "after": [
      "B",
      5
    ]
  },
  "pl-2016-17-manutd-15": {
    "before": [
      "B",
      6
    ],
    "after": [
      "B+",
      5
    ]
  },
  "pl-2016-17-manutd-16": {
    "before": [
      "B+",
      5
    ],
    "after": [
      "B+",
      6
    ]
  },
  "pl-2016-17-manutd-19": {
    "before": [
      "A+",
      6
    ],
    "after": [
      "A+",
      5
    ]
  },
  "pl-2016-17-everton-04": {
    "before": [
      "B",
      16
    ],
    "after": [
      "B",
      18
    ]
  },
  "pl-2016-17-everton-05": {
    "before": [
      "B-",
      21
    ],
    "after": [
      "B-",
      24
    ]
  },
  "pl-2016-17-everton-06": {
    "before": [
      "B+",
      5
    ],
    "after": [
      "A-",
      4
    ]
  },
  "pl-2016-17-everton-09": {
    "before": [
      "A-",
      6
    ],
    "after": [
      "A",
      5
    ]
  },
  "pl-2016-17-everton-13": {
    "before": [
      "B+",
      3
    ],
    "after": [
      "A-",
      3
    ]
  },
  "pl-2016-17-everton-18": {
    "before": [
      "A+",
      2
    ],
    "after": [
      "A+",
      4
    ]
  }
};
const newCandidates = {
  "pl-2016-17-mancity-20": {
    "nameOriginal": "Vincent Kompany",
    "born": "1986-04-10",
    "club": "mancity",
    "position": "CB",
    "role": "backup",
    "tier": "B+",
    "rank": 15,
    "leagueAppearances": 11,
    "leagueStarts": 10,
    "leagueMinutes": 820,
    "leagueGoals": 3,
    "leagueAssists": 0
  },
  "pl-2016-17-manutd-20": {
    "nameOriginal": "Chris Smalling",
    "born": "1989-11-22",
    "club": "manutd",
    "position": "CB",
    "role": "backup",
    "tier": "B+",
    "rank": 16,
    "leagueAppearances": 18,
    "leagueStarts": 13,
    "leagueMinutes": 1217,
    "leagueGoals": 1,
    "leagueAssists": 0
  },
  "pl-2016-17-chelsea-17": {
    "nameOriginal": "John Terry",
    "born": "1980-12-07",
    "club": "chelsea",
    "position": "CB",
    "role": "backup",
    "tier": "B-",
    "rank": 22,
    "leagueAppearances": 9,
    "leagueStarts": 6,
    "leagueMinutes": 496,
    "leagueGoals": 1,
    "leagueAssists": 0
  },
  "pl-2016-17-chelsea-18": {
    "nameOriginal": "Kurt Zouma",
    "born": "1994-10-27",
    "club": "chelsea",
    "position": "CB",
    "role": "backup",
    "tier": "C+",
    "rank": 25,
    "leagueAppearances": 9,
    "leagueStarts": 3,
    "leagueMinutes": 250,
    "leagueGoals": 0,
    "leagueAssists": null
  }
};
const expectedXi = ["pl-2016-17-manutd-01","pl-2016-17-chelsea-05","pl-2016-17-tottenham-03","pl-2016-17-chelsea-06","pl-2016-17-tottenham-08","pl-2016-17-chelsea-08","pl-2016-17-mancity-11","pl-2016-17-tottenham-13","pl-2016-17-chelsea-12","pl-2016-17-liverpool-16","pl-2016-17-tottenham-17"];
const priorSnapshotPlayer = p => reviewDelta[p.id] ? {...p,tier:reviewDelta[p.id].before[0],rank:reviewDelta[p.id].before[1]} : p;
const clubs=["chelsea","tottenham","mancity","liverpool","arsenal","manutd","everton"],positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"],grades=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"],caps={"GK":2,"CB":4,"LB":2,"RB":2,"DM":2,"CM":3,"CAM":2,"LW":2,"RW":2,"ST":3},slots={"GK":1,"CB":2,"LB":1,"RB":1,"DM":1,"CM":1,"CAM":1,"LW":1,"RW":1,"ST":1};
assert.equal(d.meta.season,"2016-17");assert.equal(d.meta.qualifyingSeason,"2017-18");assert.equal(d.meta.status,"draft");
assert.equal(d.meta.standingsOnly,false);assert.equal(d.meta.standingsVerified,true);assert.equal(d.meta.europeanQualificationVerified,true);
assert.equal(d.standings.length,20);assert.deepEqual(d.standings.map(x=>x.rank).sort((a,b)=>a-b),Array.from({length:20},(_,i)=>i+1));
assert.equal(d.standings.reduce((s,x)=>s+x.played,0),760);assert.equal(d.standings.find(x=>x.rank===1).club,"chelsea");
assert.deepEqual(d.qualifiers.map(x=>x.club).sort(),[...clubs].sort());
assert.equal(d.qualifiers.filter(x=>x.competition==="UCL").length,5);assert.equal(d.qualifiers.filter(x=>x.competition==="UEL").length,2);
assert.equal(d.qualifiers.find(x=>x.club==="manutd").competition,"UCL");assert.equal(d.qualifiers.find(x=>x.club==="everton").competition,"UEL");
assert.deepEqual(d.standings.filter(x=>x.competition).map(x=>x.club).sort(),[...clubs].sort());
assert.equal(d.meta.formation,"4-2-3-1");assert.equal(d.meta.bestXiReview.status,"proposed_unapproved");
assert.equal(d.meta.formationCoverage.status,"mode_guaranteed");assert.equal(d.meta.formationCoverage.formationMode,"4-2-3-1");
assert.equal(new Set(d.players.map(p=>p.id)).size,d.players.length);assert.equal(d.players.length,d.meta.candidateCount);assert.equal(d.players.length,130);assert.equal(d.players.filter(p=>p.position==="CB").length,25);assert.equal(d.players.filter(p=>p.tier==="S").length,7);assert.equal(d.meta.partialIndependentReview.status,"partial");assert.deepEqual([...d.meta.partialIndependentReview.addedPlayers].sort(),Object.keys(newCandidates).sort());assert.equal(d.meta.partialIndependentReview.newWorldCandidateSourceIds.length,9);
for(const p of d.players){
 if(Object.hasOwn(newCandidates,p.id)){
  for(const [key,expected] of Object.entries(newCandidates[p.id]))assert.deepEqual(p[key],expected,p.id+" new candidate "+key);
  for(const key of ["leagueAppearances","leagueStarts","leagueMinutes","leagueGoals"])assert(Number.isInteger(p[key])&&p[key]>=0,p.id+" invalid "+key);
  assert(p.leagueAppearances>0&&p.leagueStarts<=p.leagueAppearances);
  assert.equal(p.starts,p.leagueStarts);
  if(p.id==="pl-2016-17-chelsea-18"){assert.equal(p.leagueAssists,null);assert.equal(p.currentSeasonStatsStatus,"partial_assists_provider_pending");}else{assert(Number.isInteger(p.leagueAssists)&&p.leagueAssists>=0);assert.equal(p.currentSeasonStatsStatus,"handoff_stats_partial_review");}
  assert.equal(p.partialIndependentReview.status,"provisional_new_candidate");
 }else assertAuditedLeagueStats(p);
 if(reviewDelta[p.id])assert.deepEqual([p.tier,p.rank],reviewDelta[p.id].after,p.id+" reviewed tier/rank");
 assert(clubs.includes(p.club),"invalid club "+p.id);assert(positions.includes(p.position),"position "+p.id);
 assert(grades.includes(p.tier),"tier "+p.id);assert(["starter","backup"].includes(p.role),"role "+p.id);
 assert.equal(p.review,"draft_unapproved");assert(/^\d{4}-\d{2}-\d{2}$/.test(p.born),"DOB format "+p.id);
 assert(p.nameKo&&p.nameOriginal&&p.clubNameOriginal&&p.assessmentRationale&&p.sources?.length);
 
 
 assert.equal(p.positionMajorityVerified,false);
 assert(p.previousSeasons?.["2014-15"]&&p.previousSeasons?.["2015-16"]);
 assert(Number.isInteger(p.rank)&&p.rank>=1);
}
for(const club of clubs){
 const team=d.players.filter(p=>p.club===club);
 assert.equal(team.filter(p=>p.role==="starter").length,11,club+" starter count");assert(team.length<=22,club+" total cap");
 for(const [pos,limit] of Object.entries(caps)){
  const starterSlots = pos==="CB" ? (club==="chelsea"?3:2) : team.filter(p=>p.position===pos&&p.role==="starter").length;
  const cap = pos==="CB" ? starterSlots*2 : limit;
  assert(team.filter(p=>p.position===pos).length<=cap,club+" max "+pos);
  assert(team.filter(p=>p.position===pos&&p.role==="backup").length<=(pos==="CB"?starterSlots:1),club+" backup "+pos);
 }
 const research=JSON.parse(readFileSync("audit/player-research/premierleague-2016-17-"+club+"-fresh-draft.json","utf8"));
 assertAuditedSnapshot(d,research.players,team.filter(p=>!Object.hasOwn(newCandidates,p.id)).map(priorSnapshotPlayer),club);
}
assert.equal(d.players.filter(p=>p.club==="chelsea"&&p.role==="starter"&&p.position==="CB").length,3,"Chelsea 3CB with 3-4-3");assert.equal(d.players.filter(p=>p.club==="chelsea"&&p.position==="CB").length,5);
for(const pos of positions){
 const a=d.players.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);
 a.forEach((p,i)=>{assert.equal(p.rank,i+1,"continuous ranks "+pos);if(i)assert(grades.indexOf(a[i-1].tier)<=grades.indexOf(p.tier),"tier inversion "+pos)});
}
assert.deepEqual(d.bestXi.map(x=>x.playerId),expectedXi);assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
for(const [pos,n] of Object.entries(slots))assert.equal(d.bestXi.filter(x=>x.position===pos).length,n,"Best XI slot "+pos);
for(const xi of d.bestXi){const p=d.players.find(p=>p.id===xi.playerId);assert(p,"XI valid ID");assert.equal(xi.position,p.position);if(p.id==="pl-2016-17-liverpool-16"){assert.equal(p.rank,2);assert(xi.reason.includes("Eriksen"));}else assert(p.rank<=(p.position==="CB"?2:1),"XI must use top role rank "+p.id);}
const report=readFileSync("audit/PLAYER_PREMIERLEAGUE_2016-17_DRAFT_REVIEW.md","utf8");
assert(report.includes("2014-15")&&report.includes("2015-16")&&report.includes("Chelsea")&&report.includes("proposed_unapproved"));
console.log("PASS PL 2016-17 STRUCTURAL DRAFT: 7 actual UEFA entrants, "+d.players.length+" players, 11 starters/team, roles/caps, continuous ranks, 4-2-3-1 XI. HISTORICAL per-player audit not completed.");
