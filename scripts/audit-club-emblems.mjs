import {existsSync,readFileSync,readdirSync,writeFileSync} from "node:fs";
import {buildClubRegistry} from "../assets/club-identity.mjs";
import {loadEmblems,teamEdition,crest} from "../assets/emblems.mjs";

const artifacts = new URL("../",import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file,artifacts)));
const dataFiles = readdirSync(new URL("data/",artifacts)).filter(file =>
  /^(?:premierleague|laliga|bundesliga|seriea|ligue1|ucl|uel|uecl)-\d{4}-\d{2}\.json$/.test(file)).sort();
globalThis.fetch = async url => ({ok:true,json:async()=>read(url)});
const catalog = read("data/clubs.json");
const canonical = buildClubRegistry(read("data/club-master.json"),catalog);
await loadEmblems();
const decode = text => text.replaceAll("&amp;","&").replaceAll("&quot;",'"').replaceAll("&#39;","'").replaceAll("&lt;","<").replaceAll("&gt;",">");
const rows = [];
for (const file of dataFiles) {
  const data = read("data/" + file);
  const used = new Set([...data.standings || [],...data.players || []].map(row => row.club));
  for (const game of data.matches || []) { used.add(game.home); used.add(game.away); }
  for (const team of data.clubs) {
    const markup = crest(team,data.meta.season);
    const url = markup.match(/ src="([^"]+)"/)?.[1];
    const candidates = markup.match(/ data-candidates="([^"]+)"/)?.[1];
    rows.push({edition:file.slice(0,-5),country:team.country,season:data.meta.season,id:team.id,canonicalId:canonical(team)?.id || team.id,
      used:used.has(team.id),historical:!!teamEdition(team,data.meta.season),urls:url ? [decode(url),...(candidates ? JSON.parse(decode(candidates)) : [])] : []});
  }
}

const unique = [...new Set(rows.flatMap(row => row.urls))];
const local = url => url.startsWith("./");
const localMissing = unique.filter(url => local(url) && !existsSync(new URL(url,artifacts)));
const loadResults = {};
if (process.env.SITE) {
  const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  try {
    const page = await browser.newPage();
    await page.goto(process.env.SITE,{waitUntil:"domcontentloaded"});
    for (let start=0; start<unique.length; start+=12) {
      const batch = await page.evaluate(async urls => Object.fromEntries(await Promise.all(urls.map(async url => {
        const image = new Image();
        image.src = url;
        const ok = await Promise.race([image.decode().then(() => image.naturalWidth > 0).catch(() => false),
          new Promise(resolve => setTimeout(() => resolve(false),5500))]);
        if (!ok) return [url,null];
        const {naturalWidth:width,naturalHeight:height} = image;
        if (!url.startsWith("./")) return [url,{width,height}];
        const canvas = document.createElement("canvas"), factor = Math.min(1,128/Math.max(width,height));
        const w = canvas.width = Math.max(1,Math.round(width*factor));
        const h = canvas.height = Math.max(1,Math.round(height*factor));
        const ctx = canvas.getContext("2d",{willReadFrequently:true});
        ctx.drawImage(image,0,0,w,h);
        const {data} = ctx.getImageData(0,0,w,h);
        let left = w, top = h, right = -1, bottom = -1;
        for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
          if (data[(y*w+x)*4+3] < 40) continue;
          left = Math.min(left,x); right = Math.max(right,x);
          top = Math.min(top,y); bottom = Math.max(bottom,y);
        }
        const mark = Math.max(0,right-left+1,bottom-top+1) / Math.max(w,h);
        return [url,{width,height,visibleFraction:Math.round(mark*1000)/1000}];
      }))),unique.slice(start,start+12));
      Object.assign(loadResults,batch);
    }
  } finally {
    await browser.close();
  }
}
const checked = Object.keys(loadResults).length;
const failures = rows.filter(row => checked ? !row.urls.some(url => loadResults[url]) : !row.urls.length);
const http = process.env.REMOTE_REPORT ? JSON.parse(readFileSync(process.env.REMOTE_REPORT)) : {};
const remote = unique.filter(url => !local(url));
const summary = {
  rows:rows.length,candidateRows:rows.filter(row => row.urls.length).length,
  historicalRows:rows.filter(row => row.historical).length,localCandidates:unique.filter(local).length,
  existingLocalFiles:unique.filter(local).length-localMissing.length,remoteCandidates:unique.filter(url=>!local(url)).length,
  browserDecodedLocal:checked ? unique.filter(url => local(url)&&loadResults[url]).length : null,
  browserDecodedRemote:checked ? unique.filter(url => !local(url)&&loadResults[url]).length : null,
  rowsWithBrowserDecodedImage:checked ? rows.length-failures.length : null,
  rowsWithNoCandidate:rows.filter(row => !row.urls.length).length,
  usedRows:rows.filter(row => row.used).length,
  usedRowsWithNoCandidate:rows.filter(row => row.used && !row.urls.length).length,
  rowsWithDecodedSource:checked && Object.keys(http).length ?
    rows.filter(row => row.urls.some(url => loadResults[url] || http[url]?.decoded)).length : null,
  remoteHttpOK:Object.keys(http).length ? remote.filter(url => http[url]?.httpOk).length : null,
  remoteDecoded:Object.keys(http).length ? remote.filter(url => http[url]?.decoded).length : null,
  browserFallbackRows:checked ? failures.length : null
};
console.log(JSON.stringify(summary));
if (process.argv[2]) writeFileSync(process.argv[2],JSON.stringify({summary,localMissing,
  failingUrls:unique.filter(url => checked&&!loadResults[url]),
  missingByEdition:failures.map(({edition,id,canonicalId,country,season,used})=>({edition,id,canonicalId,country,season,used})),
  lowResolutionLocal:unique.filter(url => local(url) && !url.endsWith(".svg") && loadResults[url] &&
    Math.min(loadResults[url].width,loadResults[url].height) < 36).map(url => ({url,...loadResults[url]})),
  largeInternalMargins:unique.filter(url => local(url) && loadResults[url]?.visibleFraction < .72)
    .map(url => ({url,...loadResults[url]})),
  remoteDependent:rows.filter(row => row.urls.length && !row.urls.some(local))
    .map(({edition,id,canonicalId,urls}) => ({edition,id,canonicalId,urls})),
  remoteUrls:remote,
  remoteFailures:remote.filter(url => http[url] && !http[url].decoded).map(url => ({url,...http[url]}))},null,2)+"\n");
