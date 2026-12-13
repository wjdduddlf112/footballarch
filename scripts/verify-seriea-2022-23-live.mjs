// Browser smoke test against real public GitHub Pages, separate from local checkout checks.
import {chromium} from "playwright";
import {checkPlayerProfile} from "./check-player-profile-browser.mjs";
import {waitForPublishedSeason} from "./wait-for-published-season.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {verifyFinalSerieA} from "./verify-seriea-final-source.mjs";
// The independently verified historical manifest, not the current data or obsolete draft count, defines expected coverage.
assert.equal(verifyFinalSerieA("2022-23"),true);
const manifest=JSON.parse(readFileSync(new URL("../audit/evaluation-verified-source/seriea-2022-23.json",import.meta.url),"utf8"));
const expectedPlayers=Object.keys(manifest.players).length;
const url="https://wjdduddlf112.github.io/footballarch/?league=seriea&season=2022-23";
await waitForPublishedSeason("https://wjdduddlf112.github.io/footballarch/","seriea-2022-23");
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const errors=[],badResponses=[],checks=[];
page.on("pageerror",e=>errors.push(String(e)));
page.on("response",r=>{if(r.url().startsWith("https://wjdduddlf112.github.io/footballarch/")&&r.status()>=400)badResponses.push([r.url(),r.status()]);});
try{
 await page.goto(url,{waitUntil:"domcontentloaded",timeout:60000});
 const source=await page.evaluate(async()=>{
  const r=await fetch("./data/seriea-2022-23.json",{cache:"no-store"});
  const d=await r.json();
  return {http:r.status,season:d.meta.season,players:d.players.length,qualifiers:d.qualifiers.length,status:d.meta.status,xi:d.bestXi.length};
 });
 assert.deepEqual(source,{http:200,season:"2022-23",players:expectedPlayers,qualifiers:7,status:"draft_unapproved",xi:11});
 await page.waitForSelector('button[data-tab="overview"]',{timeout:30000});
 for(const tab of ["overview","formation","top","tiers","table","stats"]){
   const button=page.locator('button[data-tab="'+tab+'"]');
   await button.first().click();
   await page.waitForTimeout(250);
   const text=await page.locator("#content").innerText();
   assert.ok(text.length>80,tab+" blank");
   assert.ok(!text.includes("데이터를 불러오는 중입니다"),tab+" loading");
   checks.push({tab,characters:text.length});
 }
 await page.locator('button[data-tab="formation"]').first().click();
 assert.match(await page.locator("#content").innerText(),/오시멘|Osimhen|김민재|Kim Min-jae/);
 await page.locator('button[data-tab="top"]').first().click();
 const detail=await checkPlayerProfile(page,"seriea-2022-23");
 await page.screenshot({path:"/tmp/seriea-2022-23-live-player.png",fullPage:true});
 assert.deepEqual(errors,[],"Runtime JavaScript error");
 assert.deepEqual(badResponses,[],"Public page resource error");
 console.log(JSON.stringify({passed:true,scope:"PUBLIC GITHUB PAGES LIVE BROWSER",url,source,checks,playerDetailPreview:detail.slice(0,120),errors,badResponses},null,2));
}catch(e){
 console.error(JSON.stringify({passed:false,url,error:String(e),checks,errors,badResponses},null,2));
 throw e;
}finally{
 await browser.close();
}
