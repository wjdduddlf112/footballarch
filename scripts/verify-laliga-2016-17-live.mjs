import {chromium} from "playwright";
import {checkPlayerProfile} from "./check-player-profile-browser.mjs";
import {waitForPublishedSeason} from "./wait-for-published-season.mjs";
import {setTimeout as sleep} from "node:timers/promises";
import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import {hasFinalSource,verifyFinalSource} from "./verify-final-laliga-source.mjs";
let expectedCount=135;
if(hasFinalSource("2016-17")) {
 verifyFinalSource("2016-17");
 const manifest=JSON.parse(readFileSync(new URL("../audit/evaluation-verified-source/laliga-2016-17.json",import.meta.url)));
 expectedCount=Object.keys(manifest.players).length;
}
const url="https://wjdduddlf112.github.io/footballarch/?league=laliga&season=2016-17&view=overview";
await waitForPublishedSeason("https://wjdduddlf112.github.io/footballarch/","laliga-2016-17");
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
const page=await browser.newPage({viewport:{width:1280,height:860}});
const errors=[];
let observed=null;
page.on("pageerror",e=>errors.push(String(e)));
try{
 for(let n=0;n<14;n++){
   try{
     await page.goto(url,{waitUntil:"domcontentloaded",timeout:30000});
     observed=await page.evaluate(async()=>{
       try{const r=await fetch("./data/laliga-2016-17.json?live-check="+Date.now(),{cache:"no-store"});
         if(!r.ok)return {http:r.status};
         const j=await r.json();return{http:r.status,players:j.players?.length,season:j.meta?.season,status:j.meta?.status};
       }catch(e){return{error:String(e)}}
     });
     console.log("Live GitHub Pages probe "+(n+1)+": "+JSON.stringify(observed));
     if(observed?.players===expectedCount&&observed?.season==="2016-17"&&observed?.status==="draft")break;
   }catch(e){console.log("Site attempt "+n+" error: "+String(e));}
   await sleep(10000);
 }
 assert.equal(observed?.players,expectedCount,"GitHub Pages JSON not deployed for 2016-17");
 assert.equal(observed?.status,"draft");
 const tabs=["overview","formation","top","table","stats"],tabAudit=[];
 for(const t of tabs){
   await page.locator('button[data-tab="'+t+'"]').click();
   await page.waitForTimeout(400);
   const body=await page.locator("#content").innerText();
   assert.ok(body.length>120,"Missing "+t+" content");
   await page.screenshot({path:"/tmp/laliga-2016-17-live-"+t+".png",fullPage:true});
   tabAudit.push({tab:t,chars:body.length,preview:body.slice(0,95)});
 }
 await page.locator('button[data-tab="top"]').click();
 const detail=await checkPlayerProfile(page,"laliga-2016-17");
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({result:"PASS",scope:"PRODUCTION GitHub Pages, 2016-17 La Liga",observed,tabs:tabAudit,detailPreview:detail.slice(0,240),jsErrors:errors},null,2));
}catch(e){console.log(JSON.stringify({result:"FAIL",observed,error:String(e),jsErrors:errors},null,2));throw e;}
finally{await browser.close();}
