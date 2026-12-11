#!/usr/bin/env node
import {verifiedTask04LeagueAssist,verifiedFinalLigue1LeagueAssist} from "./check-verified-league-assists.mjs";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {waitForArchiveBuild} from "./verify-live-season.mjs";
import {profileLink} from "../assets/archive.mjs";
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base=(process.env.TARGET_BASE||"http://127.0.0.1:8877").replace(/\/$/,"");
if (process.env.LIVE === "1") await waitForArchiveBuild(base + "/");
const seasons=Array.from({length:9},(_,i)=>`${2017+i}-${String(2018+i).slice(-2)}`);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:["--no-sandbox"]});
try{
 for(const season of seasons){
  const d=JSON.parse(readFileSync(new URL(`../data/ligue1-${season}.json`,import.meta.url)));
  const dataURL=base+`/data/ligue1-${season}.json?audit=${Date.now()}`;
  let remote;
  for(let attempt=0;attempt<(process.env.LIVE==="1"?36:1);attempt++){
   try{const response=await fetch(dataURL+"&try="+attempt,{cache:"no-store"});assert.ok(response.ok);remote=await response.json();assert.deepEqual(remote,d);break;}catch(e){remote=undefined;if(process.env.LIVE!=="1")throw e;await new Promise(r=>setTimeout(r,5000));}
  }
  assert.ok(remote,season+" exact published JSON");
  assert.ok(d.meta.ligue1Segment3Audit);
  assert.equal(d.players.length,new Set(d.players.map(p=>p.id)).size);
  for(const p of d.players){
   assert.ok(p.leagueAssists==null||verifiedTask04LeagueAssist(p,"ligue1-"+season)||verifiedFinalLigue1LeagueAssist(p,"ligue1-"+season)||(Number.isInteger(p.leagueAssists)&&p.leagueAssists>=0&&["LFP","Opta","Transfermarkt"].includes(p.leagueAssistProvider)&&/^https:\/\//.test(p.leagueAssistSource)));
   if(p.position==="GK"){assert.ok(p.leagueGoals===null||p.leagueGoals>=0);assert.ok(Number.isInteger(p.leagueGoalsConceded)&&p.leagueGoalsConceded>=0);}
  }
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  try{
   await page.goto(base+`/?league=ligue1&season=${season}&audit=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:60000});
   await page.locator(".overview-selection").waitFor({timeout:45000});
   assert.equal(await page.locator(".archive-pitch").count(),0);
   assert.ok((await page.locator("#subheading").innerText()).replaceAll("–","-").includes(season));
   await page.locator('[data-tab="tiers"]').click();
   await page.locator('[data-tier-view="positions"]').click();
   assert.equal(await page.locator("#content tbody tr").count(),d.players.length,season+" ranking rows");
   for(const player of d.players){
    const href=profileLink(player.id,"ligue1-"+season);
    const row=page.locator(`#content tr:has(a[href="${href}"])`);
    const headers=await row.locator("xpath=ancestor::table").locator("thead th").allTextContents();
    const cells=await row.locator("td").allTextContents();
    for(const [col,val] of [["생년월일",player.born],["선발",player.leagueStarts],["출전",player.leagueAppearances],
      ["시간",player.leagueMinutes],["득점",player.leagueGoals],["실점 (GK)",player.position==="GK"?player.leagueGoalsConceded:null],["도움",player.leagueAssists]]){
     if(val!=null)assert.equal(cells[headers.indexOf(col)],String(val),season+" "+player.id+" "+col);
     else if(headers.includes(col))assert.equal(cells[headers.indexOf(col)],"—",season+" "+player.id+" "+col);
    }
   }
   await page.locator('[data-tab="formation"]').click();
   const marks=await page.locator(".pitch .slot-label").allTextContents();
   assert.equal(marks.length,11,season+" pitch slots");
   assert.equal(new Set(marks).size,11,season+" distinct pitch players");
   assert.ok(!marks.includes("선정 대기"),season+" empty pitch slot");
   const wanted=d.bestXi.map(x=>{const p=d.players.find(p=>p.id===x.playerId);return p.nameOriginal||p.originalName||p.name;}).sort();
   assert.deepEqual(marks.sort(),wanted,season+" pitch selection");
   assert.equal(await page.locator(".xi-detail-list tbody tr").count(),11,season+" XI details");
   assert.deepEqual((await page.locator(".xi-detail-list a.player-link").evaluateAll(links=>links.map(link=>new URL(link.href).searchParams.get("id")))).sort(),d.bestXi.map(x=>x.playerId).sort(),season+" XI detail IDs");
   assert.ok((await page.locator(".xi-detail-list thead").innerText()).includes("주 포지션"));
   await page.locator('[data-tab="table"]').click();
   assert.equal(await page.locator("#content table.datagrid tbody tr").count(),d.standings.length,season+" standings");
   await page.locator('[data-tab="stats"]').click();
   assert.ok((await page.locator("#content").innerText()).includes("필터 결과 "+d.players.length+"명"));
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({season,result:"PASS",players:d.players.length,formation:d.meta.formation,distinctPitchPlayers:11,standings:d.standings.length,statsAndSources:"matched",base}));
  }finally{await page.close();}
 }
}finally{await browser.close();}
