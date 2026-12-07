import "./emblem-display.mjs?v=20261207-matte";
import {domestic, escape, european, normalizeName, positions, profileLink, seasonLink, originalLabel} from "./archive.mjs?v=20261205-stability";


const root = document.querySelector("[data-site-navigation]");
const seasons = Array.from({length:28},(_,i)=>{const y=2026-i;return y+"-"+String(y+1).slice(-2);});
const params = () => new URLSearchParams(location.search);
const path = () => location.pathname.split("/").pop() || "index.html";
const getStored = () => {try{return sessionStorage.getItem("archive-navigation-season");}catch{return null;}};
let selected = [params().get("season"),getStored(),"2025-26"].find(s=>seasons.includes(s));
window.archiveNavSeason = selected;
const links = [
 ["Home", "./", "home"],
 ["Domestic leagues", "#domestic", "domestic", Object.entries(domestic)],
 ["European competitions", "#european", "europe", Object.entries(european)],
 ["FIFA World Cup","./worldcup.html","worldcup"],
 ["World Class","./world.html","class"],
 ["World Best XI","./world.html?view=xi","xi"],
 ["World Managers","./world.html?view=managers","worldmanagers"],
 ["Hall of Fame","./hall-of-fame.html","hall"],
 ["Players","./players.html","players"],
 ["Managers","./managers.html","managers"],
 ["Clubs","./clubs.html","clubs"],
 ["Player comparison","./compare.html","compare"],
 ["Manager comparison","./managers.html?view=compare","managercompare"]
];
const navLink = (name,url,key) => '<a data-archive-nav="'+escape(key)+'" href="'+escape(url)+'">'+escape(name)+'</a>';
const menuGroup = (name,key,items) => '<details data-archive-group="'+key+'"><summary>'+escape(name)+'</summary><div class="archive-subnav">'+items.map(([id,name])=>navLink(name,seasonLink(id,selected),id)).join("")+'</div></details>';
if (root) root.innerHTML = '<div class="site-navigation"><button type="button" class="archive-menu-toggle" aria-controls="archive-sidebar" aria-expanded="false" aria-label="메뉴 열기">☰</button><a class="brand" href="./" aria-label="Football Archive 홈"><img class="brand-logo" src="./assets/open-board-brand.webp" alt="" width="48" height="36"><span><strong>Football Archive</strong></span></a><button class="pill global-search-button" type="button" aria-haspopup="dialog">선수·감독 검색 <span aria-hidden="true">⌕</span></button></div>'+
 '<aside id="archive-sidebar" class="archive-sidebar"><a class="archive-sidebar-brand" href="./"><img src="./assets/open-board-brand.webp" alt="" width="64" height="48"><strong>Football Archive</strong></a><div class="archive-nav-season"><label for="archive-nav-season">Archive season</label><strong id="archive-season-label"></strong><div class="archive-season-controls"><button type="button" data-nav-step="-1" aria-label="이전 시즌">&lt;</button><select id="archive-nav-season" aria-label="Archive season">'+seasons.map(s=>'<option value="'+s+'">'+s.replace("-","/")+'</option>').join("")+'</select><button type="button" data-nav-step="1" aria-label="다음 시즌">&gt;</button></div></div><nav aria-label="Archive navigation" class="archive-side-nav">'+navLink(...links[0])+'<span class="archive-nav-group">Competitions</span>'+menuGroup(links[1][0],links[1][2],links[1][3])+menuGroup(links[2][0],links[2][2],links[2][3])+navLink(...links[3])+'<span class="archive-nav-group">World collection</span>'+links.slice(4,8).map(x=>navLink(...x)).join("")+'<span class="archive-nav-group">Database</span>'+links.slice(8).map(x=>navLink(...x)).join("")+'</nav></aside>'+
 '<dialog class="global-search" aria-labelledby="global-search-title"><div class="section-heading"><h2 id="global-search-title">선수·감독 검색</h2><form method="dialog"><button class="pill">닫기</button></form></div><form class="global-search-form" action="./players.html"><input type="search" name="q" aria-label="선수·감독·구단·국가 검색" placeholder="선수·감독·구단·국가 이름" autocomplete="off"><button type="submit" class="pill">전체 결과 보기</button></form><div class="global-suggestions" aria-live="polite"></div></dialog>';
const seasonControl = root?.querySelector("#archive-nav-season");
const sidebar = root?.querySelector("#archive-sidebar");
const menuToggle = root?.querySelector(".archive-menu-toggle");
const isHome = () => path()==="index.html" && !Object.hasOwn(domestic,params().get("league")) && !Object.hasOwn(european,params().get("league"));
function paintNav() {
  if(!seasonControl)return;
  seasonControl.value=selected;
  root.querySelector("#archive-season-label").textContent=selected.replace("-","/");
  root.querySelector('[data-nav-step="-1"]').disabled=selected===seasons.at(-1);
  root.querySelector('[data-nav-step="1"]').disabled=selected===seasons[0];
  const q=params(), p=path(), l=q.get("league"), v=q.get("view");
  let active=isHome()?"home":p==="index.html"?l:p==="world.html"?(v==="xi"?"xi":v==="managers"?"worldmanagers":"class"):p==="hall-of-fame.html"?"hall":p==="managers.html"?(v==="compare"?"managercompare":"managers"):p.replace(".html","");
  for(const a of root.querySelectorAll("[data-archive-nav]")){
    const key=a.dataset.archiveNav;
    if(Object.hasOwn(domestic,key)||Object.hasOwn(european,key)){
      a.href=seasonLink(key, key==="uecl" && selected<"2021-22"?"2021-22":selected);
      a.hidden=key==="uecl"&&selected<"2021-22";
    } else if(key==="class"||key==="xi"||key==="worldmanagers"){
      a.href=seasonLink("world",selected,key==="worldmanagers"?"managers":key);
    }
    if(key===active){a.setAttribute("aria-current","page");const d=a.closest("details");if(d)d.open=true;}else a.removeAttribute("aria-current");
  }
}
function setSelected(value, navigate) {
  if(!seasons.includes(value))return;
  const league=params().get("league");
  if(navigate && league==="uecl" && value<"2021-22")value="2021-22";
  selected=value;window.archiveNavSeason=value;
  try{sessionStorage.setItem("archive-navigation-season",value);}catch{}
  paintNav();
  if(navigate && !isHome() && (path()==="index.html"||path()==="world.html")){
    const u=new URL(location.href);u.searchParams.set("season",value);location.assign(u.href);return;
  }
  window.dispatchEvent(new CustomEvent("archive-nav-season-change",{detail:value}));
}
seasonControl?.addEventListener("change",()=>setSelected(seasonControl.value,true));
root?.querySelectorAll("[data-nav-step]").forEach(b=>b.addEventListener("click",()=>setSelected(seasons[seasons.indexOf(selected)-Number(b.dataset.navStep)],true)));
function syncFromRoute(){const s=params().get("season");if(!isHome()&&seasons.includes(s)&&s!==selected)setSelected(s,false);else paintNav();}
window.addEventListener("popstate",syncFromRoute);
document.addEventListener("change",()=>queueMicrotask(syncFromRoute));
document.addEventListener("click",()=>queueMicrotask(syncFromRoute));
function closeSidebar(){sidebar?.classList.remove("is-open");menuToggle?.setAttribute("aria-expanded","false");}
menuToggle?.addEventListener("click",()=>{const open=sidebar.classList.toggle("is-open");menuToggle.setAttribute("aria-expanded",String(open));});
sidebar?.addEventListener("click",e=>{if(e.target.closest("a"))closeSidebar();});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeSidebar();});
paintNav();

const dialog = root?.querySelector("dialog");
if (dialog) {
  const input = dialog.querySelector("input"), results = dialog.querySelector(".global-suggestions");
  let queryId = 0;
  root.querySelector(".global-search-button").addEventListener("click", () => { dialog.showModal(); input.focus(); });
  input.addEventListener("input", async () => {
    const id = ++queryId, query = input.value.trim();
    if (query.length < 2) { results.innerHTML = ""; return; }
    results.innerHTML = '<p class="muted">검색 중…</p>';
    try {
      const [players,coaching] = await Promise.all([
        import("./player-data.mjs?v=20261205-stability"),
        import("./manager-data.mjs?v=20261205-stability")
      ]);
      const [directory,managers] = await Promise.all([
        players.loadDirectory(),coaching.loadManagerMaster().catch(() => ({}))
      ]);
      if (id !== queryId) return;
      const matches = players.directorySearch(directory,query,"all",8);
      const needle = normalizeName(query);
      const coaches = [];
      for (const entry of Object.entries(managers)) {
        if (coaching.managerNameMatches(entry[1],needle)) coaches.push(entry);
        if (coaches.length === 5) break;
      }
      const playerRows = matches.map(([id,ko,name,born,country,pos]) =>
        `<a href="${escape(profileLink(id))}"><strong>${escape(originalLabel(name))}</strong><span>선수 · ${escape(born?.slice(0,4))} · ${escape(country)} · ${escape(positions[pos])}</span></a>`);
      const managerRows = coaches.map(([key,person]) => `<a href="${coaching.managerLink(key)}"><strong>${escape(originalLabel(person.nameOriginal))}</strong>
        <span>${person.nameKo ? escape(person.nameKo) + " · " : ""}감독</span></a>`);
      results.innerHTML = playerRows.length || managerRows.length ? playerRows.concat(managerRows).join("") :
        '<p class="muted">검색 결과 없음</p>';
    } catch {
      if (id === queryId) results.innerHTML = '<p class="muted">선수 목록을 불러올 수 없습니다.</p>';
    }
  });
}
