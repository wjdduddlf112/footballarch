import {createServer} from "node:http";
import {readFile,stat,writeFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import {gzipSync} from "node:zlib";
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || "playwright");

const [tree,output] = process.argv.slice(2);
if (!tree || !output) throw new Error("Usage: node scripts/measure-frontend.mjs <checkout> <output.json>");
const root = resolve(tree);
const types = {".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",".mjs":"text/javascript",
  ".json":"application/json",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp",".jpg":"image/jpeg",".jpeg":"image/jpeg",".avif":"image/avif",".ico":"image/x-icon"};
const files = new Map();
const server=createServer(async (request,response) => {
  try {
    const address=new URL(request.url,"http://localhost");
    const path=resolve(root,"."+decodeURIComponent(address.pathname)+(address.pathname.endsWith("/")?"index.html":""));
    if (!path.startsWith(root+sep)) {response.writeHead(403).end();return;}
    if (!files.has(path)) {
      const [raw,info]=await Promise.all([readFile(path),stat(path)]);
      const type=types[extname(path)]||"application/octet-stream";
      const compress=/text\/|json|svg/.test(type)&&raw.length>512;
      files.set(path,{raw,body:compress?gzipSync(raw):raw,type,compress,etag:'"'+info.size+'-'+Math.floor(info.mtimeMs)+'"'});
    }
    const {body,type,compress,etag}=files.get(path);
    const headers={"content-type":type,"cache-control":"public, max-age=600",etag};
    if(request.headers["if-none-match"]===etag) {response.writeHead(304,headers).end();return;}
    if(compress) headers["content-encoding"]="gzip";
    response.writeHead(200,{...headers,"content-length":body.length}).end(body);
  } catch {response.writeHead(404).end();}
}).listen(0,"127.0.0.1");
await new Promise(r=>server.once("listening",r));
const base="http://127.0.0.1:"+server.address().port+"/";
const browser=await chromium.launch({args:["--disable-background-networking"]});
const routes={
  home:[""," .home-intro + .collection-section"],
  season:["?league=premierleague&season=2000-01",".overview-selection"],
  playerDirectory:["players.html","#directory-results .directory-results"],
  playerProfile:["players.html?id=world-cristianoronaldo-1985-02-05",".profile-header h1"],
  playerCompare:["compare.html?p1=world-cristianoronaldo-1985-02-05&p2=world-lionel-messi-1987-06-24","#compare-controls .compare-person"],
  emptyCompare:["compare.html","#compare-controls .compare-slot"],
  europeanSeason:["?league=ucl&season=2006-07",".overview-selection"],
  managerDirectory:["managers.html","#manager-results tbody tr"],
  managerProfile:["managers.html?id=m-fjelstul-168","#manager-content .manager-evaluation"],
  managerCompare:["managers.html?view=compare&a=m-fjelstul-168","#manager-comparison tbody tr"],
  club:["clubs.html?id=manchester-united&season=2004-05&competition=premierleague",".club-season-record tbody tr"],
  worldcup:["worldcup.html?year=2022","#content .panel"],
  world:["world.html?season=2023-24","#world-content tbody tr"],
  worldManagers:["world.html?season=2023-24&view=managers","[data-world-selected] tbody tr"],
  worldXi:["world.html?season=2023-24&view=xi","#world-content .archive-slot"],
  hall:["hall-of-fame.html","#world-content .hof-player"],
  hallManagers:["hall-of-fame.html?view=managers","#world-content tbody tr"]
};
const samples=process.env.BENCHMARK_RESUME === "1" ?
  JSON.parse(await readFile(output,"utf8")).filter(sample=>!sample.error) : [];
const environments={
  desktop:{viewport:{width:1440,height:900},rtt:40,speed:1800000,cpu:1},
  mobile:{viewport:{width:390,height:844},rtt:120,speed:650000,cpu:4}
};
async function measure(mode,name,iteration) {
  const {viewport,rtt,speed,cpu}=environments[mode];
  const context=await browser.newContext({viewport,isMobile:mode==="mobile",hasTouch:mode==="mobile",deviceScaleFactor:1});
  await context.route(url=>url.protocol.startsWith("http")&&url.origin!==new URL(base).origin,route=>route.abort());
  // Chromium interception disables the HTTP cache even when routes only match external URLs.
  // Cold-route metrics are independent of this; applied data caches can still serve the repeat navigation.
  const page=await context.newPage();
  const pending=new Set();
  let lastTraffic=Date.now();
  page.on("request",r=>{pending.add(r);lastTraffic=Date.now();});
  for(const event of ["requestfinished","requestfailed"])page.on(event,r=>{pending.delete(r);lastTraffic=Date.now();});
  const session=await context.newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions",{offline:false,latency:rtt,downloadThroughput:speed,uploadThroughput:speed});
  await session.send("Emulation.setCPUThrottlingRate",{rate:cpu});
  const [path,selector]=routes[name];
  await context.addInitScript(({selector,trace})=>{
    performance.setResourceTimingBufferSize(2400);
    window.lab={ready:null,largest:0,layout:[],long:[],parsing:[],frames:[]};
    const readyObserver=new MutationObserver(()=>{
      if (!document.querySelector(selector)) return;
      lab.ready=performance.now();
      readyObserver.disconnect();
    });
    readyObserver.observe(document,{childList:true,subtree:true});
    const listen=(type,f)=>new PerformanceObserver(list=>list.getEntries().forEach(f)).observe({type,buffered:true});
    listen("largest-contentful-paint",e=>{lab.largest=e.startTime;});
    listen("layout-shift",e=>{if(!e.hadRecentInput)lab.layout.push([e.startTime,e.value,trace && e.sources?.map(s=>({node:s.node?.nodeName,id:s.node?.id,cls:s.node?.className?.baseVal??s.node?.className,prev:s.previousRect?.toJSON(),curr:s.currentRect?.toJSON()}))]);});
    listen("longtask",e=>lab.long.push([e.startTime,e.duration]));
    if (trace && PerformanceObserver.supportedEntryTypes.includes("long-animation-frame")) listen("long-animation-frame",e=>lab.frames.push({start:e.startTime,d:e.duration,blocking:e.blockingDuration,render:e.renderStart,style:e.styleAndLayoutStart,scripts:e.scripts.map(s=>[s.sourceURL,s.sourceFunctionName,s.duration,s.invokerType])}));
    Response.prototype.json=async function() {
      const raw=await this.text(), start=performance.now();
      try {return JSON.parse(raw);} finally {lab.parsing.push([this.url,performance.now()-start]);}
    };
  },{selector,trace:process.env.BENCHMARK_TRACE === "1"});
  try {
    await page.goto(base+path,{waitUntil:"commit"});
    await page.waitForFunction(()=>lab.ready !== null,undefined,{timeout:18000});
    if (name==="managerDirectory") await page.locator("#manager-results table:not([aria-busy])").waitFor({timeout:18000});
    lastTraffic=Date.now();
    const deadline=Date.now()+18000;
    while(pending.size||Date.now()-lastTraffic<700){
      if(Date.now()>deadline)throw new Error("Network did not settle");
      await page.waitForTimeout(75);
    }
    const result=await page.evaluate(()=>{
      const all=[...performance.getEntriesByType("navigation"),...performance.getEntriesByType("resource")].filter(e=>e.name.startsWith(location.origin));
      const json=all.filter(e=>new URL(e.name).pathname.endsWith(".json"));
      let cls=0, sum=0, start=-Infinity,last=-Infinity;
      for (const [time,value] of lab.layout) { if(time-last>=1000||time-start>=5000){start=time;sum=0;}sum+=value;last=time;cls=Math.max(cls,sum); }
      const fcp=performance.getEntriesByName("first-contentful-paint")[0]?.startTime||0;
      const tbt=lab.long.filter(([start])=>start>=fcp).reduce((x,[,length])=>x+Math.max(0,length-50),0);
      return {ready:lab.ready,requests:all.length,kib:all.reduce((x,e)=>x+e.transferSize,0)/1024,
        jsonRequests:json.length,jsonDownload:json.reduce((x,e)=>x+e.duration,0),
        jsonParse:lab.parsing.reduce((x,[,ms])=>x+ms,0),lcp:lab.largest,cls,tbt,layout:lab.layout,frames:lab.frames,parsing:lab.parsing,long:lab.long,dom:document.querySelectorAll("*").length,
        resources:all.map(e=>[new URL(e.name).pathname,e.transferSize,Math.round(e.duration)])};
    });
    await session.send("HeapProfiler.collectGarbage");
    result.heap=(await session.send("Runtime.getHeapUsage")).usedSize/1048576;
    if(name==="season") {
      const jump=async target=>page.evaluate(async target=>{
        const start=performance.now(), control=document.querySelector("#season");
        control.value=target;control.dispatchEvent(new Event("change",{bubbles:true}));
        while(!document.querySelector(".overview-selection")||document.querySelector("#season").value!==target) {
          if(performance.now()-start>12000)throw new Error("season timeout");
          await new Promise(requestAnimationFrame);
        }
        return performance.now()-start;
      },target);
      result.seasonCold=await jump("2001-02");
      result.seasonWarm=await jump("2000-01");
      const started=await page.evaluate(()=>{const t=performance.now();history.back();return t;});
      await page.waitForFunction(()=>document.querySelector("#season").value==="2001-02"&&document.querySelector(".overview-selection"));
      result.seasonBack=await page.evaluate(t=>performance.now()-t,started);
    }
    if(["playerDirectory","managerDirectory","home"].includes(name)) {
      if(name==="home") {
        await page.locator(".global-search-button").click();
        await page.locator(".global-search input").fill("Ronaldo");
        await page.locator(".global-suggestions a").first().waitFor();
      }
      const selector=name==="playerDirectory"?"#directory-query":name==="managerDirectory"?"#manager-content input[name=q]":".global-search input";
      const target=name==="playerDirectory"?"#directory-results":name==="managerDirectory"?"#manager-results":".global-suggestions";
      const names=name==="managerDirectory"?["Hiddink","Ferguson","Mourinho","Ancelotti","Hiddink"]:
        ["Ronaldo","Cristiano","Lionel Messi","Park Ji Sung","Ronaldo"];
      result.search=await page.evaluate(async ({selector,target,names})=>{
        const input=document.querySelector(selector), output=document.querySelector(target);
        const times=[];
        for(const value of names){
          const start=performance.now();
          times.push(await new Promise((complete,reject)=>{
            const observer=new MutationObserver(()=>{
              if (output.textContent.includes("검색 중"))return;
              clearTimeout(timer);
              observer.disconnect();
              complete(performance.now()-start);
            });
            const timer=setTimeout(()=>{observer.disconnect();reject(new Error("Search results timed out"));},12000);
            observer.observe(output,{childList:true,subtree:true});
            input.value=value;
            input.dispatchEvent(new Event("input",{bubbles:true}));
          }));
        }
        return times;
      },{selector,target,names});
    }
    samples.push({mode,name,iteration,...result});
    console.log(mode,name,iteration,Math.round(result.ready),result.requests,Math.round(result.kib));
  } catch(error) {
    samples.push({mode,name,iteration,error:String(error)});
    console.log(mode,name,iteration,String(error).slice(0,300));
  } finally { await context.close(); }
}
try {
  for(const mode of (process.env.BENCHMARK_MODE?.split(",") || Object.keys(environments))) for(let i=1;i<=Number(process.env.BENCHMARK_REPEATS || 3);i++) {
    for(const name of (process.env.BENCHMARK_ROUTES?.split(",") || Object.keys(routes))) {
      if (samples.some(sample=>sample.mode===mode && sample.name===name && sample.iteration===i)) continue;
      await measure(mode,name,i);
      await writeFile(output,JSON.stringify(samples,null,2));
    }
  }
} finally {await browser.close();server.close();}
