import {existsSync,readFileSync} from "node:fs";
const finalPath="audit/evaluation-verified-source/laliga-2020-21.json";
const finalSource=existsSync(finalPath)?JSON.parse(readFileSync(finalPath,"utf8")):null;
const expectedCount=finalSource?Object.keys(finalSource.players).length:128;
import {chromium} from "playwright";
import {checkPlayerProfile} from "./check-player-profile-browser.mjs";
import {waitForPublishedSeason} from "./wait-for-published-season.mjs";
import {setTimeout as sleep} from "node:timers/promises";
import {strict as assert} from "node:assert";
const url="https://wjdduddlf112.github.io/footballarch/?league=laliga&season=2020-21&view=overview";
await waitForPublishedSeason("https://wjdduddlf112.github.io/footballarch/","laliga-2020-21");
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
       try{const r=await fetch("./data/laliga-2020-21.json?live-check="+Date.now(),{cache:"no-store"});
         if(!r.ok)return {http:r.status};
         const j=await r.json();return{http:r.status,players:j.players?.length,season:j.meta?.season,status:j.meta?.status,sourceBlobSha:j.meta?.independentFinalEvaluation?.sourceBlobSha??null};
       }catch(e){return{error:String(e)}}
     });
     console.log("Live GitHub Pages probe "+(n+1)+": "+JSON.stringify(observed));
     if(observed?.players===expectedCount&&observed?.season==="2020-21"&&observed?.status==="draft"&&(!finalSource||observed?.sourceBlobSha===finalSource.sourceBlobSha))break;
   }catch(e){console.log("Site attempt "+n+" error: "+String(e));}
   await sleep(10000);
 }
 assert.equal(observed?.players,expectedCount,"GitHub Pages JSON not deployed for 2020-21");
 assert.equal(observed?.status,"draft");
 if(finalSource)assert.equal(observed?.sourceBlobSha,finalSource.sourceBlobSha);
 const tabs=["overview","formation","top","table","stats"],tabAudit=[];
 for(const t of tabs){
   await page.locator('button[data-tab="'+t+'"]').click();
   await page.waitForTimeout(400);
   const body=await page.locator("#content").innerText();
   assert.ok(body.length>120,"Missing "+t+" content");
   await page.screenshot({path:"/tmp/laliga-2020-21-live-"+t+".png",fullPage:true});
   tabAudit.push({tab:t,chars:body.length,preview:body.slice(0,95)});
 }
 await page.locator('button[data-tab="top"]').click();
 const detail=await checkPlayerProfile(page,"laliga-2020-21");
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({result:"PASS",scope:"PRODUCTION GitHub Pages, 2020-21 La Liga",observed,tabs:tabAudit,detailPreview:detail.slice(0,240),jsErrors:errors},null,2));
}catch(e){console.log(JSON.stringify({result:"FAIL",observed,error:String(e),jsErrors:errors},null,2));throw e;}
finally{await browser.close();}
