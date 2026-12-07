// PL 2002-03 DRAFT structural verification; this is NOT a complete historical source audit.
// Run: node scripts/verify-pl-2002-03-draft.mjs
import {readFileSync} from "node:fs";
const data=JSON.parse(readFileSync("data/premierleague-2002-03.json","utf8"));
const errors=[],eligible={manutd:"UCL",arsenal:"UCL",newcastle:"UCL",chelsea:"UCL",liverpool:"UEFA Cup",blackburn:"UEFA Cup",southampton:"UEFA Cup",mancity:"UEFA Cup"};
const positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const expectedXI={GK:1,CB:2,LB:1,RB:1,CM:2,LW:1,RW:1,ST:2};
const qualifierClubs=new Set(data.qualifiers.map(q=>q.club));
if(data.meta.season!=="2002-03"||data.meta.leagueId!=="premierleague"||data.meta.status!=="draft")errors.push("Wrong season metadata");
if(data.standings.length!==20||data.standings.some((x,i)=>x.rank!==i+1))errors.push("Final league table rows incorrect");
if(qualifierClubs.size!==8||Object.keys(eligible).some(c=>!qualifierClubs.has(c))||data.qualifiers.some(q=>eligible[q.club]!==q.competition))errors.push("Historical actual European entrant mismatch");
if(data.standings.some(x=>(x.competition||null)!==(eligible[x.club]||null)))errors.push("Historical European badges mismatch");
if(data.players.length!==155)errors.push("Expected 155 supplied final-decision nominees");
const seenIDs=new Set(),seenPlayers=new Set(),caps={},teamStarterCount={},ranked={};
for(const p of data.players){
 if(seenIDs.has(p.id))errors.push("Duplicate ID "+p.id);seenIDs.add(p.id);
 const k=p.club+"/"+p.nameOriginal;if(seenPlayers.has(k))errors.push("Duplicate player/club "+k);seenPlayers.add(k);
 if(!qualifierClubs.has(p.club))errors.push("Ineligible club "+k);
 if(!positions.includes(p.position))errors.push("Invalid position "+k);
 if(!p.nameKo||!p.nameOriginal||!p.clubNameOriginal)errors.push("Missing native/original names "+k);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(p.born||"")||new Date(p.born+"T00:00:00Z").toISOString().slice(0,10)!==p.born)errors.push("Invalid DOB "+k);
 if(!Number.isInteger(p.leagueStarts)||p.leagueStarts<0||p.leagueStarts>38)errors.push("Missing league starts "+k);
 if(!tiers.includes(p.tier)||p.review!=="draft_unapproved"||!p.assessmentRationale)errors.push("Unreviewed tier "+k);
 if(!Number.isInteger(p.rank)||p.rank<1)errors.push("Unranked candidate "+k);
 (ranked[p.position]??=[]).push(p);
 const cp=p.club;caps[cp]=(caps[cp]||0)+1;if(caps[cp]>22)errors.push("Club cap "+cp); if(!p.tacticalSlotId||!p.tacticalSlot)errors.push("Missing tactical slot "+p.id); if(p.role==="backup"){const s=data.players.find(x=>x.id===p.backupFor);if(!s||s.role!=="starter"||s.club!==p.club||s.tacticalSlotId!==p.tacticalSlotId||s.tacticalSlot!==p.tacticalSlot)errors.push("Invalid backup reference "+p.id);} else if(p.role!=="starter")errors.push("Invalid role "+p.id); for(const k of ["leagueAppearances","leagueStarts","leagueMinutes","leagueGoals","leagueAssists"])if(p[k]!=null&&(!Number.isInteger(p[k])||p[k]<0))errors.push("Invalid stat "+k+" "+p.id);if(p.leagueAppearances!=null&&p.leagueStarts>p.leagueAppearances)errors.push("Starts exceed appearances "+p.id);
 if(p.role==="starter")teamStarterCount[p.club]=(teamStarterCount[p.club]||0)+1;
}
for(const [pos,ps] of Object.entries(ranked)){
 const sorted=ps.sort((a,b)=>a.rank-b.rank);
 if(sorted.some((p,i)=>p.rank!==i+1))errors.push("Position rank gap "+pos);
 if(sorted.some((p,i)=>i&&tiers.indexOf(p.tier)<tiers.indexOf(sorted[i-1].tier)))errors.push("Tier and rank contradiction "+pos);
}
if(Object.keys(eligible).some(c=>teamStarterCount[c]!==11))errors.push("Team starting XI count incorrect");
for(const c of Object.keys(eligible)){const ps=data.players.filter(p=>p.club===c),ss=ps.filter(p=>p.role==="starter"),bs=ps.filter(p=>p.role==="backup");if(new Set(ss.map(p=>p.tacticalSlotId)).size!==11||new Set(bs.map(p=>p.tacticalSlotId)).size!==bs.length)errors.push("Slot capacity "+c);const required=c==="mancity"?{GK:1,CB:3,LWB:1,RWB:1,CM:2,CAM:1,ST:2}:c==="manutd"?{GK:1,CB:2,LB:1,RB:1,CM:2,LW:1,RW:1,SS:1,ST:1}:{GK:1,CB:2,LB:1,RB:1,CM:2,LW:1,RW:1,ST:2};for(const [pos,n] of Object.entries(required))if(ss.filter(p=>p.tacticalSlot===pos).length!==n)errors.push("Representative slot "+c+" "+pos);if(ss.filter(p=>["DM","CM"].includes(p.tacticalSlot)).length!==2)errors.push("Central slots "+c);}
if(data.bestXi.length!==11||new Set(data.bestXi.map(x=>x.playerId)).size!==11||data.bestXi.some(x=>!seenIDs.has(x.playerId)))errors.push("Best XI invalid refs");
for(const [pos,n] of Object.entries(expectedXI))if(data.bestXi.filter(x=>x.position===pos).length!==n)errors.push("4-4-2 XI slot mismatch "+pos);
if(data.meta.bestXiReview?.status!=="proposed_unapproved")errors.push("Best XI erroneously treated as approved");
const wc=data.players.filter(p=>["S","A+"].includes(p.tier)).length,top=data.players.filter(p=>["S","A+","A","A-"].includes(p.tier)).length;
// Final supplied decision: S/A+ and Competition Top Class totals; not World selection.
if(wc!==20||top!==60)errors.push("World Class/League Top Class distribution mismatch");
const expectedCounts={manutd:19,arsenal:21,newcastle:18,chelsea:19,liverpool:18,blackburn:20,southampton:20,mancity:20};
const expectedPositions={GK:15,CB:27,LB:14,RB:14,DM:10,CM:19,CAM:2,LW:9,RW:16,ST:29};
for(const [club,n] of Object.entries(expectedCounts))if(caps[club]!==n)errors.push("Club count "+club);
for(const [pos,n] of Object.entries(expectedPositions))if(ranked[pos]?.length!==n)errors.push("Position count "+pos);
for(const p of data.players){if(p.position==="GK"&&p.leagueGoalsConceded!=null&&(!Number.isInteger(p.leagueGoalsConceded)||p.leagueGoalsConceded<0))errors.push("Invalid GK goals conceded "+p.id);if(p.clubStints){for(const k of ["leagueAppearances","leagueStarts","leagueGoals"])if(p.clubStints.reduce((s,x)=>s+x[k],0)!==p.seasonLeagueTotals[k])errors.push("Invalid transfer totals "+p.id);if(!p.clubStints.some(x=>x.club===p.club&&x.leagueAppearances===p.leagueAppearances&&x.leagueStarts===p.leagueStarts&&x.leagueGoals===p.leagueGoals))errors.push("Invalid primary transfer stint "+p.id);}}
for(const x of data.bestXi){const p=data.players.find(p=>p.id===x.playerId);if(x.actualPosition!==p?.position||x.displayPosition!==x.position)errors.push("XI actual/display slot mismatch "+x.playerId);}
const result={passed:errors.length===0,scope:"structural_only_not_full_historical_audit",season:"2002-03",candidates:data.players.length,graded:data.players.filter(p=>p.tier).length,ranked:data.players.filter(p=>p.rank!=null).length,worldClass:wc,leagueTopClass:top,bestXI:data.bestXi.length,actualBrowserTest:"NOT_EXECUTED_BY_THIS_SCRIPT",errors};
process.stdout.write(JSON.stringify(result,null,2)+"\n");
if(errors.length)process.exitCode=1;
