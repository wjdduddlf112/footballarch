// Premier League 1999-00 DRAFT data structural gate (not a historical fact audit).
// Run: node scripts/verify-pl-1999-00-draft.mjs
import {readFileSync} from "node:fs";
const d=JSON.parse(readFileSync("data/premierleague-1999-00.json","utf8"));
const errors=[],expected=["manutd","arsenal","leeds","liverpool","chelsea","leicester","astonvilla","bradford"];
const positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const grades=new Set(["S","A+","A","A-","B+","B","B-","C+","C","C-","D"]);
const expectedEurope={manutd:"UCL",arsenal:"UCL",leeds:"UCL",liverpool:"UEFA Cup",chelsea:"UEFA Cup",leicester:"UEFA Cup",astonvilla:"Intertoto Cup",bradford:"Intertoto Cup"};
if(d.meta?.leagueId!=="premierleague"||d.meta?.season!=="1999-00"||d.meta?.status!=="draft")errors.push("Invalid season, league or review status");
if(d.players?.length!==145)errors.push("Expected 145 final-decision season records");
if(d.standings?.length!==20||d.standings.some((r,i)=>r.rank!==i+1))errors.push("Historical PL league table invalid");
const qualifiers=new Set(d.qualifiers.map(q=>q.club));
if(qualifiers.size!==8||expected.some(k=>!qualifiers.has(k))||d.qualifiers.some(q=>expectedEurope[q.club]!==q.competition))errors.push("European entrant list incorrect");
if(d.standings.some(r=>(r.competition||null)!==(expectedEurope[r.club]||null)))errors.push("Standings European badges inconsistent");
const clubIds=new Set(d.clubs.map(c=>c.id));
const playerIds=new Set(),nameClubKeys=new Set(),counts={},posRanks={};
for(const p of d.players){
 if(playerIds.has(p.id))errors.push("Duplicate player ID "+p.id);playerIds.add(p.id);
 const nc=p.club+":"+p.nameOriginal;
 if(nameClubKeys.has(nc))errors.push("Duplicate player name/club "+nc);nameClubKeys.add(nc);
 if(!qualifiers.has(p.club)||!clubIds.has(p.club))errors.push("Nonqualifying or missing player club "+p.id);
 if(!positions.includes(p.position))errors.push("Bad position "+p.id);
 if(!p.name||!p.nameKo||!p.nameOriginal||!p.clubNameOriginal)errors.push("Missing names "+p.id);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(p.born||"")||new Date(p.born+"T00:00:00Z").toISOString().slice(0,10)!==p.born)errors.push("Bad DOB "+p.id);
 if(p.tier!=null&&!grades.has(p.tier))errors.push("Bad tier "+p.id);
 if(p.tier==null&&p.review!=="evidence_pending")errors.push("Unrated player not pending "+p.id);
 if(p.tier!=null&&p.review!=="draft_unapproved")errors.push("Rated player not draft "+p.id);
 if(p.rank!=null){(posRanks[p.position]??=[]).push(p.rank);if(!Number.isInteger(p.rank)||p.rank<1)errors.push("Invalid rank "+p.id);}
 const k=p.club;counts[k]=(counts[k]||0)+1;if(counts[k]>22)errors.push("Club cap "+k);
 if(p.transferRecord){const primary=d.players.find(r=>r.id===p.evaluationReference);if(!primary||primary.nameOriginal!==p.nameOriginal||primary.born!==p.born||primary.club===p.club||primary.rank==null||p.rank!=null||p.tier!==primary.tier)errors.push("Invalid transfer reference "+p.id);}
 else if(p.rank==null)errors.push("Missing final decision rank "+p.id);
 for(const key of ["leagueAppearances","leagueStarts","leagueMinutes","leagueGoals","leagueAssists","leagueGoalsConceded"])if(p[key]!=null&&(!Number.isInteger(p[key])||p[key]<0))errors.push("Invalid stat "+key+" "+p.id);
 if(p.leagueStarts!=null&&p.leagueAppearances!=null&&p.leagueStarts>p.leagueAppearances)errors.push("Starts exceed appearances "+p.id);
}
for(const [pos,ranks] of Object.entries(posRanks)){
 if(new Set(ranks).size!==ranks.length)errors.push("Duplicate rank within "+pos);
 if(ranks.slice().sort((a,b)=>a-b).some((v,i)=>v!==i+1))errors.push("Rank gap within "+pos);
 const gradeRanks=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
 const entries=d.players.filter(p=>p.position===pos&&p.rank!=null).sort((a,b)=>a.rank-b.rank);
 if(entries.some((p,i)=>i&&gradeRanks.indexOf(p.tier)<gradeRanks.indexOf(entries[i-1].tier)))errors.push("Rank tier ordering mismatch "+pos);
}
if(d.players.filter(p=>p.tier!=null).length!==145||d.players.filter(p=>p.rank!=null).length!==144)errors.push("1999-00 individual tier/rank count changed");
if(d.players.filter(p=>p.starts==null).length!==0)errors.push("1999-00 league starts evidence not populated for each candidate");
if(d.players.filter(p=>p.tier==null).some(p=>p.rank!=null))errors.push("Unrated player has a rank");
const allocated=new Set();for(const p of d.players.filter(p=>p.role==="backup")){const s=d.players.find(x=>x.id===p.backupFor);if(!s||s.club!==p.club||s.role!=="starter"||p.tacticalSlot!==s.tacticalSlot||allocated.has(s.id))errors.push("Invalid backup slot "+p.id);else allocated.add(s.id);}
if(d.bestXi?.length!==11||new Set(d.bestXi.map(p=>p.playerId)).size!==11||d.bestXi.some(x=>!playerIds.has(x.playerId)||!positions.includes(x.position)))errors.push("Best XI invalid references");
if(d.meta?.bestXiReview?.status!=="proposed_unapproved")errors.push("Best XI not marked proposed");
for(const club of expected){const starters=d.players.filter(p=>p.club===club&&p.role==="starter");if(starters.length!==11)errors.push("Starter count "+club);const slots=["astonvilla","leicester"].includes(club)?{GK:1,CB:3,RWB:1,CM:3,LWB:1,ST:2}:{GK:1,CB:2,LB:1,RB:1,CM:2,LW:1,RW:1,ST:2};for(const [slot,count] of Object.entries(slots))if(starters.filter(p=>p.tacticalSlot===slot).length!==count)errors.push("Invalid representative formation "+club+" "+slot);}
const slotCount={GK:1,CB:2,LB:1,RB:1,CM:2,LW:1,RW:1,ST:2};
for(const [position,count] of Object.entries(slotCount))if(d.bestXi.filter(p=>p.position===position).length!==count)errors.push("Best XI not 4-4-2 at "+position);
const result={passed:errors.length===0,scope:"structural_validation_only",historicalIndividualEvidence:"partially_pending",browserValidation:"NOT_TESTED",players:d.players.length,provisionalGrades:d.players.filter(p=>p.tier).length,unrated:d.players.filter(p=>!p.tier).length,provisionalRanks:d.players.filter(p=>p.rank!=null).length,bestXi:d.bestXi.length,errors};
process.stdout.write(JSON.stringify(result,null,2)+"\n");
if(errors.length)process.exitCode=1;
