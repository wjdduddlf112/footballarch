import assert from 'node:assert/strict';
import fs from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const site=(process.env.SITE||'http://127.0.0.1:8765').replace(/\/$/,'');
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const y of [2002,2006,2010,2014,2018,2022,2026]){
 const d=JSON.parse(fs.readFileSync(`data/worldcup-${y}.json`,'utf8'));
 for(const v of ['overview','groups','knockout','best','top','players','stats']){
  await page.goto(site+'/worldcup.html?year='+y+'&view='+v,{waitUntil:'domcontentloaded'});
  await page.locator('#content section, #content .cards').first().waitFor();
  assert.equal(await page.locator('#wc-heading').textContent(),y+' FIFA World Cup');
  assert.ok(!(await page.locator('#content').textContent()).includes('데이터 로드 실패'));
  if(v==='best'){const pitch=page.locator('#content .panel > div').first();assert.equal(await pitch.locator('button[data-player]').count(),11);for(const x of d.bestXi)assert.equal(await pitch.locator('[data-player="'+x.playerId+'"]').count(),1);}
  if(v==='players'){
   const p=d.players.find(p=>p.position==='GK');const button=page.locator('#playerRows [data-player="'+p.id+'"]');
   await button.click();await page.locator('dialog[open]').waitFor();
   if(y!==2026){assert.ok((await page.locator('#playerRows thead').textContent()).includes('GK CONCEDED'));assert.ok((await page.locator('dialog').textContent()).includes('ASSISTS PROVIDER'));}
   await page.locator('dialog button').click();
  }
  if(v==='groups'&&y===2018){assert.ok((await page.locator('#content').textContent()).includes('FAIR PLAY'));}
  if(v==='knockout'&&y===2002){assert.ok((await page.locator('#content').textContent()).includes('GG 117'));}
 }
 console.log(y,'7 screens, 11 XI slots, player popup passed');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
