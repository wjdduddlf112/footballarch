#!/usr/bin/env node
import {verifyFinalLigue1Season} from './verify-ligue1-final.mjs';
if(verifyFinalLigue1Season('2017-18'))process.exit(0);
import {verifiedTask04LeagueAssist} from "./check-verified-league-assists.mjs";
import {readFileSync} from "node:fs";
import {verifiedKeeperGoals} from "./check-verified-league-goals.mjs";
const d=JSON.parse(readFileSync(new URL("../data/ligue1-2017-18.json",import.meta.url)));
const players=d.players||[];
const clubs=["psg","monaco","lyon","marseille","rennes","bordeaux"];
const positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"];
const errors=[],check=(ok,condition)=>{if(!ok)errors.push(condition)};
const norm=s=>String(s||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/gi,"").toLowerCase();
check(d.meta.leagueId==="ligue1"&&d.meta.season==="2017-18"&&d.meta.qualifyingSeason==="2018-19","season identifiers");
check(d.meta.status==="draft"&&d.meta.standingsOnly===false&&d.meta.playerIntegration?.state==="draft_unapproved","DRAFT lock");
check(d.meta.bestXiReview?.status==="proposed_unapproved","Best XI unapproved");
check(d.standings?.length===20&&d.meta.standingsVerified===true,"20 preserved standings");
check(d.qualifiers?.length===6&&d.qualifiers.every(q=>clubs.includes(q.club)&&q.status==="verified_actual_participant"),"actual 2018-19 UEFA entrants");
check(players.length===110&&players.filter(p=>p.role==="starter").length===66&&players.filter(p=>p.role==="backup").length===44,"110 distinct player / 66 XI / 44 backup");
check(new Set(players.map(p=>p.id)).size===players.length,"IDs unique");
check(new Set(players.map(p=>norm(p.nameOriginal))).size===players.length,"unique player across six UEFA clubs");
check(players.every(p=>clubs.includes(p.club)&&positions.includes(p.position)&&(p.tier===null||tiers.includes(p.tier))),"valid positions / clubs / tiers");
check(players.every(p=>p.nameKo&&p.nameOriginal&&p.clubNameOriginal&&(p.born===null&&p.birthDateVerification==="date_unverified"||/^\d{4}-\d{2}-\d{2}$/.test(p.born||""))),"names and DOB format");
check(players.every(p=>p.leagueAppearances>=0&&p.leagueStarts>=0&&p.leagueStarts<=p.leagueAppearances&&p.leagueMinutes>=0),"appearance / starts / minutes");
check(players.every(p=>(p.leagueAssists===null||verifiedTask04LeagueAssist(p,"ligue1-2017-18")||(Number.isInteger(p.leagueAssists)&&p.leagueAssists>=0&&["LFP","Opta","Transfermarkt"].includes(p.leagueAssistProvider)&&/^https:\/\//.test(p.leagueAssistSource||"")))),"unverified assists not invented");
check(players.every(p=>verifiedKeeperGoals(p,"ligue1-2017-18")),"keeper goals unknown or independently sourced");
check(players.every(p=>p.sources?.some(s=>s.includes("/t/t2017-18"))),"season sources");
check(players.every(p=>p.threeSeasonReview?.assessmentSeasons?.join(",")==="2015-16,2016-17,2017-18"),"weighted 3-year windows");
check(players.every(p=>p.tier===null?p.review==="evidence_pending":p.review==="draft_unapproved"),"unapproved tier flags");
const ungraded=players.filter(p=>p.tier===null);
check(ungraded.length===0,"no ungraded players (all starters/backup have current games)");
for(const club of clubs){
 const a=players.filter(p=>p.club===club),xi=a.filter(p=>p.role==="starter");
 check(xi.length===11,club+" 11 starters");
 for(const pos of ["GK","LB","RB"])check(xi.filter(p=>p.position===pos).length===1,club+" "+pos+" 1 starter");
 check(xi.filter(p=>p.position==="CB").length===2,club+" 2 CB");
 for(const pos of positions)check(a.filter(p=>p.position===pos&&p.role==="backup").length<=1,club+" "+pos+" backup count");
}
for(const pos of positions){
 const a=players.filter(p=>p.position===pos&&p.tier!==null).sort((x,y)=>x.rank-y.rank);
 check(a.length>0&&a.every((p,i)=>p.rank===i+1),pos+" contiguous ranking");
 check(a.every((p,i)=>i===0||tiers.indexOf(a[i-1].tier)<=tiers.indexOf(p.tier)),pos+" graded rank tier ordering");
}
const eleven=d.bestXi||[];
check(eleven.length===11&&new Set(eleven.map(p=>p.playerId)).size===11,"exactly 11 unique Best XI");
check(eleven.every(b=>players.some(p=>p.id===b.playerId&&p.position===(b.seasonPrimaryPosition??b.position))),"Best XI correct actual positions");
for(const t of tiers)check(d.meta.provisionalTierCounts?.[t]===players.filter(p=>p.tier===t).length,t+" count matches");
check(d.meta.provisionalTierCounts?.unrated===ungraded.length,"unrated count matches");
check(d.meta.worldClassCount===players.filter(p=>["S","A+"].includes(p.tier)).length,"World class count");
check(d.meta.leagueTopClassCount===players.filter(p=>["S","A+","A","A-"].includes(p.tier)).length,"League Top class count");
check(players.every(p=>/^\d{4}-\d{2}-\d{2}$/.test(p.born||"")),"birth dates populated (independence not established for all)");
console.log(JSON.stringify({result:errors.length?"FAIL":"PASS",scope:"Structural checks only; historical three-season and match-level positions remain partly unverified.",clubs:6,players:players.length,starters:66,backups:44,graded:players.length-ungraded.length,ungraded:ungraded.length,world:d.meta.worldClassCount,top:d.meta.leagueTopClassCount,errors},null,2));
if(errors.length)process.exitCode=1;

const auditPlayers=d.players;
const expectedSlots=d.meta.formation==="4-3-3"?["CB","CB","CM","CM","DM","GK","LB","LW","RB","RW","ST"]:["CAM","CB","CB","CM","DM","GK","LB","LW","RB","RW","ST"];
const auditProblems=[];
if(JSON.stringify(d.bestXi.map(x=>x.tacticalSlot??x.position).sort())!==JSON.stringify(expectedSlots))auditProblems.push("formation slots");
if(d.bestXi.some(x=>!auditPlayers.some(p=>p.id===x.playerId&&p.position===x.seasonPrimaryPosition)||x.tacticalSlot!==x.position||!x.reason))auditProblems.push("XI primary/tactical slot and rationale");
if(auditPlayers.some(p=>p.starts!==p.leagueStarts||p.leagueStarts==null))auditProblems.push("starts consistency");
if(auditPlayers.some(p=>p.position==="GK"&&(!Number.isInteger(p.leagueGoalsConceded)||p.leagueGoalsConceded<0)))auditProblems.push("keeper conceded");
if(auditPlayers.some(p=>{const r=p.threeSeasonReview?.records?.[d.meta.season];return !r||r.appearances!==p.leagueAppearances||r.starts!==p.leagueStarts||r.minutes!==p.leagueMinutes||r.goals!==p.leagueGoals||r.assists!==p.leagueAssists||p.position==="GK"&&r.goalsConceded!==p.leagueGoalsConceded;}))auditProblems.push("current season record sync");
if(auditProblems.length){console.error(auditProblems);process.exitCode=1;}
