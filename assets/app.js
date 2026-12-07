import {createJsonCache,loadSeasonData} from "./json-data.mjs?v=20261205-perf";
import {
  ageAt, ageReference, archivedSelection, originalLabel, domestic, distributions, eligible, escape as esc,
  european, matchesAge, normalizeName, normalizeTier, positions, seasonLink, tiers
} from "./archive.mjs?v=20261205-stability";
import {canonicalClub, competitionLogo, loadEmblems, teamName} from "./emblems.mjs?v=20261205-stability";
import {seasonBestXi, seasonPlayerTable, teamMarkup, topClass} from "./season.mjs?v=20261205-stability";


const $ = id => document.getElementById(id);
const competitionGroups = {domestic:Object.entries(domestic), europe:Object.entries(european)};
const seasons = Array.from({length:28}, (_, i) => {
  const y = 1999 + i;
  return y + "-" + String((y + 1) % 100).padStart(2, "0");
});
const tabs = ["overview","formation","top","tiers","table","stats","managers"];
const defaults = () => ({position:"all", club:"all", from:"S", to:"D", tier:"all", age:"all", search:"", groupBy:"positions", qualifiedOnly:false});
let st, data, loading, request = 0, filtersByTab = new Map(), tournamentState = {}, scorers;
let preferredScroll = 0;
const verifiedPaths = Object.fromEntries(["laliga", "seriea", "bundesliga"].map(id => [id, "./data/" + id + "-standings-verified-1999-2026.json"]));
const loadStandings = createJsonCache(3);
let tournament, sortedPlayers;

function parseLocation() {
  const q = new URLSearchParams(location.search);
  const league = q.get("league");
  const domain = Object.hasOwn(european, league) ? "europe" : "domestic";
  return {
    home:!Object.hasOwn(domestic, league) && !Object.hasOwn(european, league),
    domain, league:Object.hasOwn(domestic, league) || Object.hasOwn(european, league) ? league : "laliga",
    season:seasons.includes(q.get("season")) ? q.get("season") : "1999-00",
    tab:q.get("view") === "ranking" ? "tiers" : tabs.includes(q.get("view")) ? q.get("view") : "overview"
  };
}

const epoch = () => st.season.replace("-", "–");
const context = () => st.league + "-" + st.season;
const label = () => st.league === "uel" ? Number(st.season.slice(0, 4)) < 2009 ? "UEFA Cup" : "UEFA Europa League" :
  competitionGroups[st.domain].find(([id]) => id === st.league)[1];
const club = id => data?.teamIndex.get(id) || {id, name:id};
const team = id => teamMarkup(club(id), st.season,{link:true,competition:st.league});
const age = player => ageAt(player.born, ageReference(st.league, st.season, data.meta));
const filter = () => {
  if (!filtersByTab.has(st.tab)) filtersByTab.set(st.tab, defaults());
  return filtersByTab.get(st.tab);
};
const players = () => sortedPlayers ??= (data.players || []).filter(eligible).sort((a,b) =>
  positions.indexOf(a.position) - positions.indexOf(b.position) || (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
  originalLabel(a.nameOriginal,a.originalName,a.name).localeCompare(originalLabel(b.nameOriginal,b.originalName,b.name),"en"));
const escOptions = (options, selected) => options.map(([value, text]) =>
  `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(text)}</option>`).join("");

async function load() {
  const id = ++request;
  loading = true;
  data = null;
  sortedPlayers = null;
  scorers = null;
  render();
  const archivePath = verifiedPaths[st.league];
  const [seasonData, archive, tournamentModule] = await Promise.all([
    loadSeasonData("./data/" + context() + ".json").catch(() => null),
    archivePath && loadStandings(archivePath).catch(() => null),
    st.domain === "europe" && import("./tournament.mjs?v=20261205-stability").catch(() => null),
    loadEmblems()
  ]);
  if (id !== request) return;
  tournament = tournamentModule;
  data = seasonData ? {...seasonData,meta:{...seasonData.meta}} : null;
 const verified=archive?.seasons?.[st.season];
 if(verified?.standings?.length>=18){
   if(!data)data={meta:{leagueId:st.league,league:label(),season:st.season,status:"standings_only",standingsOnly:true},clubs:[],qualifiers:[],standings:[],players:[],bestXi:[]};
   const earlier=new Map((data.standings||[]).map(r=>[r.club,r]));
   const verifiedEuropean=(verified.europeanParticipationStatus||"").startsWith("verified");const trustedSeasonQualifiers=Boolean(seasonData?.meta?.europeanQualificationVerified&&(seasonData.qualifiers||[]).length);const curatedEuropean=verifiedEuropean||(!trustedSeasonQualifiers&&["seriea","bundesliga"].includes(st.league));
   const european=verified.europeanParticipation||{};
   data.standings=verified.standings.map(r=>({...r,...(r.outcome==='retained'&&r.relegationPlayoff===true&&earlier.get(r.club)?.relegationPlayoffResult?.result==='won'?{relegationPlayoffResult:earlier.get(r.club).relegationPlayoffResult}:{}),competition:curatedEuropean?(european[r.club]||null):(earlier.get(r.club)?.competition||null)}));
   if(curatedEuropean){
    data.qualifiers=Object.entries(european).map(([club,competition])=>({club,competition,route:verified.europeanParticipationNotes?.[club]||""}));
    data.meta.europeanQualificationVerified=verifiedEuropean;
    data.meta.europeanQualificationSource=verified.europeanParticipationSources?.[0];
   }
   const byClub=new Map((archive.clubs||[]).map(c=>[c.id,c]));
   for(const c of data.clubs||[])byClub.set(c.id,{...(byClub.get(c.id)||{}),...c});
   data.clubs=Array.from(byClub.values());
   data.meta.standingsVerified=true;
   data.meta.standingsSource=verified.validation?.independentFinalTable||verified.validation?.source||archive.meta.finalTablesSource||archive.meta.source;
   data.meta.relegation={status:"verified",clubs:data.standings.filter(r=>r.outcome==="relegated"||r.outcome==="relegated_administrative").map(r=>r.club),appliesTo:(Number(st.season.slice(0,4))+1)+"-"+String((Number(st.season.slice(0,4))+2)%100).padStart(2,"0")};
 }
  if (data) {
    data.teamIndex = new Map((data.clubs || []).map(team => [team.id, team]));
    for (const state of filtersByTab.values()) if (!data.teamIndex.has(state.club)) state.club = "all";
  }
  loading = false;
  render();
  if (preferredScroll) window.scrollTo(0, preferredScroll);
  preferredScroll = 0;
}

function switchView(tab, replace = false) {
  st.tab = tab;
  history[replace ? "replaceState" : "pushState"](null, "", seasonLink(st.league, st.season, tab));
  render();
  window.scrollTo(0, 0);
}

function changeSeason(season) {
  if (!seasons.includes(season) || season === st.season) return;
  preferredScroll = window.scrollY;
  tournamentState = {};
  st.season = season;
  history.pushState(null, "", seasonLink(st.league, st.season, st.tab));
  load();
}

function switchCompetition(id) {
  filtersByTab.clear();
  tournamentState = {};
  st.league = id;
  st.domain = Object.hasOwn(european, id) ? "europe" : "domestic";
  if (id === "uecl" && st.season < "2021-22") st.season = "2021-22";
  st.tab = "overview";
  history.pushState(null, "", seasonLink(st.league, st.season, st.tab));
  load();
}

function syncHeader() {
  const navSeasons = st.league === "uecl" ? seasons.slice(seasons.indexOf("2021-22")) : seasons;
  const available = navSeasons.includes(st.season) ? navSeasons : seasons;
  $("domain").value = st.domain;
  if ($("league").dataset.group !== st.domain) {
    $("league").innerHTML = escOptions(competitionGroups[st.domain], st.league);
    $("league").dataset.group = st.domain;
  }
  const range = available[0];
  if ($("season").dataset.range !== range) {
    $("season").innerHTML = escOptions(available.map(s => [s,s.replace("-", "–")]), st.season);
    $("season").dataset.range = range;
  }
  $("league").value = st.league;
  $("season").value = st.season;
  $("heading").textContent = label();
  $("subheading").textContent = epoch();
  $("page-logo").innerHTML = competitionLogo(st.league, st.season, data?.meta);
  $("floatingSeasonLabel").textContent = epoch();
  document.querySelectorAll("[data-season-step]").forEach(button => {
    const target = available[available.indexOf(st.season) + Number(button.dataset.seasonStep)];
    button.disabled = !target;
    button.dataset.targetSeason = target || "";
    button.title = (button.dataset.seasonStep === "-1" ? "이전 시즌" : "다음 시즌") + (target ? " · " + target : "");
  });
  document.querySelector("[data-tab=table]").textContent = st.domain === "europe" ? "Tournament" : "League Table";
  document.querySelectorAll("[data-tab]").forEach(button => {
    const active = button.dataset.tab === st.tab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

const metric = (name, value) => `<div class="metric"><span class="name">${esc(name)}</span><strong class="value">${value}</strong></div>`;
const panel = (title, markup, action = "") => `<section class="panel"><div class="section-heading"><h2>${title}</h2>${action}</div>${markup}</section>`;
const go = (tab, title) => `<button type="button" class="pill" data-go="${tab}">${title}</button>`;
const statsTeam = id => team(id);

function seasonXi(detail) {
  return seasonBestXi({data, competition:st.league, context:context(), season:st.season, team, findTeam:club, detail});
}

function overview() {
  const all = players();
  const table = data.standings || [];
  const europeanSeason = st.domain === "europe";
  const final = europeanSeason ? tournament?.tournamentModel(data).ties.find(tie => tie.phase === "final") : null;
  const champion = europeanSeason ? final?.winner : table.find(row => championStatus(row).includes("champion-badge"))?.club;
  const runner = europeanSeason ? final?.winner ? (final.winner === final.home ? final.away : final.home) : null
    : st.league === "seriea" && st.season === "2004-05" ? null : table.find(row => row.rank === 2)?.club;
  const champions = [champion ? metric("우승", team(champion)) : "", runner ? metric("준우승", team(runner)) : "",
    metric("평가 선수", all.length),
    europeanSeason ? metric("대회 경기", (data.matches || []).filter(match => match.played !== false && !match.cancelled).length) : metric("리그 참가 구단", table.length)];
  const rankings = positions.map(pos => [pos,all.filter(p => p.position === pos).length]).filter(([,count]) => count);
  const qualified = (data.qualifiers || []).map(entry => `<button class="qual-item" type="button" data-club-go="${esc(entry.club)}">${teamMarkup(club(entry.club),st.season)} <small>${esc(entry.competition)}</small></button>`).join("");
  const top = all.filter(topClass);
  return `<div class="cards season-summary">${champions.join("")}</div><div class="overview-selection"><div class="overview-manager" data-best-manager><p class="muted small">감독 평가 조회 중</p></div>${panel("Best XI",'<p class="muted small">시즌 선정 선수와 전술 배치</p>',go("formation","Best XI 보기"))}</div>
    ${panel(st.domain === "europe" ? "European Top Class" : "League Top Class", playerTable(top.slice(0,8),true), go("top", "전체 보기"))}
    ${panel("포지션별 선수 순위", '<div class="pills">' + rankings.map(([pos, count]) => `<button class="pill" data-pos-go="${pos}">${pos} · ${count}명</button>`).join("") + "</div>", go("tiers","All Tiers"))}
    ${europeanSeason ? panel("Tournament", "<p class='muted'>라운드, 조별 순위, 경기 결과와 토너먼트 대진표</p>", go("table","경기 보기")) : panel("League Table", table.length ? standings(table.slice(0,5)) : '<p class="empty">순위표 기록 없음</p>', go("table","전체 순위"))}
    ${!europeanSeason && qualified ? panel("European Qualification", '<div class="qual-list">' + qualified + "</div>") : ""}
    ${panel("Statistics", "<p class='muted'>티어, 포지션, 연령 및 " + (europeanSeason ? "참가 구단" : "구단") + "별 분포</p>", go("stats","통계 보기"))}`;
}

function filterPlayers(all) {
  const f = filter(), needle = normalizeName(f.search);
  const from = tiers.indexOf(f.from), to = tiers.indexOf(f.to);
  return all.filter(p => {
    const tier = normalizeTier(p.tier), i = tiers.indexOf(tier);
    return (f.position === "all" || f.position === p.position) && (f.club === "all" || f.club === p.club) &&
      (f.tier === "all" || f.tier === tier) && (i < 0 ? from === 0 && to === tiers.length - 1 : i >= from && i <= to) &&
      matchesAge(age(p), f.age) && (!needle || [p.nameKo,p.name,p.nameOriginal,p.originalName,club(p.club).name,club(p.club).nameKo]
        .some(value => normalizeName(value).includes(needle)));
  });
}

function filters(all, stats = false, top = false) {
  const f = filter();
  const clubs = [...new Set(all.map(p => p.club))].sort((a,b) => teamName(club(a)).localeCompare(teamName(club(b))));
  const select = (name, title, items) => `<label>${title}<select data-filter="${name}" aria-label="${title}">${escOptions(items, f[name])}</select></label>`;
  return `<div class="toolbar archive-toolbar">
    ${select("position","포지션",[["all","전체"],...positions.map(pos => [pos,pos])])}
    ${select("club","구단",[["all","전체"],...clubs.map(id => [id,teamName(club(id))])])}
    ${top ? select("tier","티어",[["all","전체"],...tiers.slice(0,4).map(t => [t,t])]) :
      select("from","최고 티어",tiers.map(t => [t,t])) + select("to","최저 티어",tiers.map(t => [t,t]))}
    ${stats ? select("age","나이",[["all","전체"],["22","22세 이하"],["23","23–27세"],["28","28–32세"],["33","33세 이상"]]) :
      `<label>선수 검색<input data-filter="search" type="search" value="${esc(f.search)}"></label>`}
    <button class="pill" type="button" data-action="reset">초기화</button></div>`;
}

function playerTable(rows, showKorean = false) {
  return seasonPlayerTable(rows, {data, competition:st.league, context:context(), team, showKorean});
}

function allTiers() {
  const all = players(), subset = filterPlayers(all), {groupBy} = filter();
  const choices = [["positions","포지션별 순위"],["clubs","구단별"],["tiers","티어별"]];
  const markup = choices.map(([id,title]) => `<button type="button" class="pill ${groupBy === id ? "active" : ""}" data-tier-view="${id}" aria-pressed="${groupBy === id}">${title}</button>`).join("");
  return panel("All Tiers", filters(all) + '<div class="pills">' + markup + '</div>', playerCount(subset,all)) +
    `<div data-player-results>${groupedRows(subset,groupBy)}</div>`;
}

const playerCount = (subset,all) => `<small data-player-count>${subset.length} / ${all.length}명</small>`;
function groupedRows(subset,groupBy) {
  const key = groupBy === "positions" ? p => p.position : groupBy === "clubs" ? p => p.club : p => normalizeTier(p.tier);
  const groups = new Map();
  for (const player of subset) {
    const value = key(player);
    if (!groups.has(value)) groups.set(value,[]);
    groups.get(value).push(player);
  }
  const keys = groupBy === "positions" ? positions : groupBy === "clubs" ? [...groups.keys()] : [...tiers,null];
  return keys.filter(value => groups.has(value)).map(value =>
    panel(groupBy === "clubs" ? team(value) : esc(value || "티어 기록 없음"),playerTable(groups.get(value)))).join("") ||
    '<p class="empty">조건에 맞는 선수 없음</p>';
}

function topPage() {
  const all = players().filter(topClass), subset = filterPlayers(all);
  return panel(st.domain === "europe" ? "European Top Class" : "League Top Class",
    filters(all, false, true) + `<div data-player-results>${playerTable(subset,true)}</div>`,playerCount(subset,all));
}

function stats() {
  const all = players(), subset = filterPlayers(all);
  return panel("Statistics", `<p class="muted small">평가 대상 ${all.length}명 · 필터 결과 ${subset.length}명 · 나이 기준 ${ageReference(st.league, st.season, data.meta)}</p>` +
    filters(all,true)) + distributions(subset, age, statsTeam, archivedSelection(data), topClass, "구단별 분포");
}
function comp(name){return name ? '<span class="comp">'+esc(name)+'</span>' : '—'}
function championStatus(r){
 if(st.domain!=="domestic"||!data?.standings?.length)return "";
 const isSerieA=st.league==="seriea",yr=st.season;
 const stripped=isSerieA&&r.club==="juventus"&&(yr==="2004-05"||yr==="2005-06");
 if(stripped)return '<span class="champion-stripped" title="우승 박탈 (칼초폴리)" aria-label="우승 박탈">박탈</span>';
 const winner=isSerieA&&yr==="2004-05"?false:isSerieA&&yr==="2005-06"?r.club==="inter":r.rank===1;
 return winner?'<span class="champion-badge" title="리그 공식 우승" aria-label="리그 공식 우승">C</span>':"";
}
function standings(rows = data.standings || [], full = false){
 if(!rows.length)return '<section class="panel"><div class="section-heading"><h2>Final League Table</h2></div><div class="empty"><strong>순위표 검증 중입니다.</strong></div></section>';
 const hasEuropean=full&&rows.some(r=>r.competition);
 const visible=rows.filter(r=>!hasEuropean||!filter().qualifiedOnly||r.competition);
   const filterBtn=hasEuropean?'<button class="pill '+(filter().qualifiedOnly?"active":"")+'" data-action="qualonly">'+(filter().qualifiedOnly?"✓ European clubs":"European clubs only")+'</button>':"";
 let content=full ? '<section class="panel"><div class="section-heading"><h2>Final League Table</h2>'+filterBtn+'</div>' : "";
 content+='<div class="table-scroll"><table class="datagrid"><thead><tr><th>#</th><th>CLUB</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>PTS</th><th>NEXT SEASON</th></tr></thead><tbody>';
 content+=visible.map(r=>{
  const down=r.outcome==="relegated"||r.outcome==="relegated_administrative";
  const adminStay=r.outcome==="retained_administrative";
  const euroStatus=r.competition?comp(r.competition):"";
  const stat=down?'<span class="relegation-chip">↓ '+(r.outcome==="relegated_administrative"?"행정 강등":"강등")+'</span>':adminStay?'<span class="retention-chip">잔류 · 행정</span>':r.relegationPlayoffResult?.result==="won"?'<span class="retention-chip">잔류 · 플레이오프 '+esc(r.relegationPlayoffResult.aggregateFor)+'–'+esc(r.relegationPlayoffResult.aggregateAgainst)+'</span>':euroStatus;
  return '<tr class="'+(down?"table-relegated":"")+'"><td><b>'+esc(r.rank)+'</b></td><td><div style="display:flex;align-items:center;gap:8px">'+team(r.club)+championStatus(r)+'</div></td><td>'+esc(r.played)+'</td><td>'+esc(r.wins)+'</td><td>'+esc(r.draws)+'</td><td>'+esc(r.losses)+'</td><td>'+esc(r.goalsFor)+'</td><td>'+esc(r.goalsAgainst)+'</td><td>'+esc(r.gd)+'</td><td><b>'+esc(r.points)+'</b></td><td>'+stat+'</td></tr>';
 }).join("");
 return content+'</tbody></table></div>'+(full ? '</section>' : '');
}

function renderTournament() {
  const target = $("content"), key = context(), sequence = request;
  if (!tournament) { target.innerHTML = '<p class="empty">경기 기록을 불러오지 못했습니다.</p>'; return; }
  const draw = () => tournament.mountTournament(target, data, {
    team:(id,date) => teamMarkup(club(id),st.season,{date}), teamName:id => {
      const entry = club(id), canonical = canonicalClub(entry);
      return [entry.name,entry.nameKo,canonical.name,canonical.nameKo,...canonical.aliases || []].filter(Boolean).join(" ");
    },
    state:tournamentState, scorers:scorers || {}
  });
  if (scorers) { draw(); return; }
  target.innerHTML = '<p class="empty">경기 기록을 불러오는 중입니다.</p>';
  tournament.scorerData(key).then(records => {
    if (st.tab !== "table" || sequence !== request) return;
    scorers = records;
    draw();
  });
}


/* Open Board home, adapted from Unslop by Damir Sokolovsky (CC BY 4.0). */
const homeTemplate = "<section class=\"stadium\"><div class=\"stadium-top\"><span class=\"meta\">Digital football collection</span></div><div class=\"stadium-mid\"><img alt=\"Football Archive gold football pitch and archive page emblem\" class=\"emblem\" src=\"./assets/open-board-brand.webp\"/><div><h1>Football Archive</h1><p class=\"description\">The seasons. The players. The game.</p></div></div><div class=\"stadium-foot\"><span class=\"meta\">Selected archive season</span><strong class=\"selected\">2025/26</strong></div></section><div class=\"competitions\"><section class=\"group\" id=\"domestic\"><div class=\"sectionhead\"><span class=\"index\">01</span><h2>Domestic leagues</h2><span class=\"meta hoverhint\">Hover to reveal</span></div><div class=\"rows\"><a class=\"league\" data-league=\"premierleague\" data-reveal-league=\"premierleague\" href=\"./?league=premierleague&amp;season=2025-26\"><span class=\"code\">ENG</span><span class=\"lname\">Premier League</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg><span aria-hidden=\"true\" class=\"reveal\"></span></a><a class=\"league\" data-league=\"laliga\" data-reveal-league=\"laliga\" href=\"./?league=laliga&amp;season=2025-26\"><span class=\"code\">ESP</span><span class=\"lname\">La Liga</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg><span aria-hidden=\"true\" class=\"reveal\"></span></a><a class=\"league\" data-league=\"seriea\" data-reveal-league=\"seriea\" href=\"./?league=seriea&amp;season=2025-26\"><span class=\"code\">ITA</span><span class=\"lname\">Serie A</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg><span aria-hidden=\"true\" class=\"reveal\"></span></a><a class=\"league\" data-league=\"bundesliga\" data-reveal-league=\"bundesliga\" href=\"./?league=bundesliga&amp;season=2025-26\"><span class=\"code\">GER</span><span class=\"lname\">Bundesliga</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg><span aria-hidden=\"true\" class=\"reveal\"></span></a><a class=\"league\" data-league=\"ligue1\" data-reveal-league=\"ligue1\" href=\"./?league=ligue1&amp;season=2025-26\"><span class=\"code\">FRA</span><span class=\"lname\">Ligue 1</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg><span aria-hidden=\"true\" class=\"reveal\"></span></a></div></section><section class=\"group\" id=\"european\"><div class=\"sectionhead\"><span class=\"index\">02</span><h2>European competitions</h2></div><div class=\"rows\"><a class=\"league\" data-league=\"ucl\" data-reveal-league=\"ucl\" href=\"./?league=ucl&amp;season=2025-26\"><span class=\"code\">UCL</span><span class=\"lname\">Champions League</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg><span aria-hidden=\"true\" class=\"reveal\"></span></a><a class=\"league\" data-league=\"uel\" data-reveal-league=\"uel\" href=\"./?league=uel&amp;season=2025-26\"><span class=\"code\">UEL</span><span class=\"lname\">UEFA Cup / Europa League</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg><span aria-hidden=\"true\" class=\"reveal\"></span></a><a class=\"league\" data-league=\"uecl\" data-reveal-league=\"uecl\" href=\"./?league=uecl&amp;season=2025-26\"><span class=\"code\">UECL</span><span class=\"lname\">Conference League</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg><span aria-hidden=\"true\" class=\"reveal\"></span></a></div></section><section class=\"group\" id=\"international\"><div class=\"sectionhead\"><span class=\"index\">03</span><h2>International competitions</h2></div><div class=\"rows\"><a class=\"league\" data-reveal-league=\"worldcup\" href=\"./worldcup.html\"><span class=\"code\">FIFA</span><span class=\"lname\">World Cup</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg><span aria-hidden=\"true\" class=\"reveal\"></span></a></div></section></div><section class=\"worldsection\" id=\"world\"><div class=\"sectionhead\"><span class=\"index\">04</span><h2>World collection</h2><span class=\"meta worldyear\">2025/26</span></div><div class=\"worldgrid\"><a class=\"worldcard\" data-world=\"class\" href=\"./world.html?view=class\"><span class=\"symbol\">WC</span><div><h3>World Class</h3><p>Seasonal player evaluations</p></div><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a><a class=\"worldcard\" data-world=\"xi\" href=\"./world.html?view=xi\"><span class=\"symbol\">XI</span><div><h3>World Best XI</h3><p>The selected eleven</p></div><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a><a class=\"worldcard\" data-world=\"managers\" href=\"./world.html?view=managers\"><span class=\"symbol\">WM</span><div><h3>World Managers</h3><p>Seasonal manager evaluations</p></div><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a><a class=\"worldcard\" href=\"./hall-of-fame.html\"><span class=\"symbol\">HOF</span><div><h3>Hall of Fame</h3><p>Recognition across seasons</p></div><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a></div></section><section class=\"db\" id=\"database\"><div class=\"sectionhead\"><span class=\"index\">05</span><h2>Database</h2></div><div class=\"directorygrid\"><a class=\"directory\" href=\"./players.html\"><span>Player database</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a><a class=\"directory\" href=\"./players.html?search=1\"><span>Player search</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a><a class=\"directory\" href=\"./compare.html\"><span>Player comparison</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a><a class=\"directory\" href=\"./managers.html\"><span>Manager database</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a><a class=\"directory\" href=\"./managers.html?view=compare\"><span>Manager comparison</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a><a class=\"directory\" href=\"./clubs.html\"><span>Club database</span><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h13m-5-5 5 5-5 5\"></path></svg></a></div></section>";
function home() { return '<div class="open-board-home">'+homeTemplate+'</div>'; }
function refreshHomeSeason() {
  if(!st?.home) return;
  const season=window.archiveNavSeason || "2025-26";
  const year=Number(season.slice(0,4));
  const content=$("content");
  content.querySelectorAll(".selected,.worldyear").forEach(e=>e.textContent=season.replace("-","/"));
  content.querySelectorAll("[data-league]").forEach(a=>{
    a.href=seasonLink(a.dataset.league,season);
    a.hidden=a.dataset.league==="uecl"&&year<2021;
  });
  content.querySelectorAll("[data-world]").forEach(a=>a.href=seasonLink("world",season,a.dataset.world));
  content.querySelectorAll("[data-reveal-league]").forEach(a=>{
    const id=a.dataset.revealLeague;
    const logoSeason=id==="worldcup"?"2022":season;
    const reveal=a.querySelector(".reveal");
    if(reveal) reveal.innerHTML=competitionLogo(id,logoSeason);
    const img=reveal?.querySelector("img");
    if(img){const mark=()=>a.classList.toggle("has-reveal",img.naturalWidth>0);img.addEventListener("load",mark);img.addEventListener("error",()=>a.classList.remove("has-reveal"));mark();}
    else a.classList.remove("has-reveal");
  });
}
window.addEventListener("archive-nav-season-change",refreshHomeSeason);

function render() {
  document.body.classList.toggle("is-home", st.home);
  const content = $("content");
  if (st.home) {
    document.title = "Football Archive — Digital Football Collection";
    content.innerHTML = home();
    refreshHomeSeason();
    return;
  }
  document.title = label() + " " + st.season + " · Football Archive";
  syncHeader();
  if (loading || !data) {
    content.innerHTML = loading ? '<p class="empty">시즌 기록을 불러오는 중입니다.</p>' : '<p class="empty">이 시즌의 수록 기록이 없습니다.</p>';
    return;
  }
  if (st.tab === "table" && st.domain === "europe") { renderTournament(); return; }
  const managerPanel = '<div data-manager-season><p class="empty">확인된 감독 기록을 조회합니다.</p></div>';
  content.innerHTML = ({overview, formation:() => seasonXi(true), top:topPage,
    tiers:allTiers, table:() => standings(undefined,true), stats, managers:() => managerPanel})[st.tab]();
  const managers = content.querySelector("[data-manager-season]");
  const bestManager = content.querySelector("[data-best-manager]");
  const managerPanelRoot = managers || bestManager;
  if (managerPanelRoot) import("./manager-season.mjs?v=20261205-stability").then(module => {
    if (!managerPanelRoot.isConnected) return;
    if (managers) return module.mountSeasonManagers(managers,st.league,st.season,team);
    return module.mountBestManager(bestManager,st.league,st.season,team);
  }).catch(() => { managerPanelRoot.textContent = "감독 기록을 불러오지 못했습니다."; });
}

function filterChange(control) {
  const name = control.dataset.filter, f = filter();
  f[name] = control.value;
  if (tiers.indexOf(f.from) > tiers.indexOf(f.to)) {
    if (name === "from") f.to = f.from;
    else f.from = f.to;
  }
  if (name === "search") {
    const top = st.tab === "top", all = top ? players().filter(topClass) : players(), subset = filterPlayers(all);
    $("content").querySelector("[data-player-results]").innerHTML = top ? playerTable(subset,true) : groupedRows(subset,f.groupBy);
    $("content").querySelector("[data-player-count]").textContent = `${subset.length} / ${all.length}명`;
    return;
  }
  render();
  document.querySelector('[data-filter="' + name + '"]')?.focus({preventScroll:true});
}

$("content").addEventListener("change", event => {
  if (event.target.dataset.filter && event.target.tagName === "SELECT") filterChange(event.target);
});
$("content").addEventListener("input", event => {
  if (event.target.dataset.filter === "search") filterChange(event.target);
});

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const {tab, go, posGo, clubGo, tierView, action, targetSeason} = button.dataset;
  if (targetSeason) changeSeason(targetSeason);
  if (tab || go) switchView(tab || go);
  if (posGo || clubGo) {
    st.tab = "tiers";
    Object.assign(filter(), defaults(), posGo ? {position:posGo} : {club:clubGo, groupBy:"clubs"});
    switchView(st.tab);
  }
  if (tierView) { filter().groupBy = tierView; render(); }
  if (action === "reset") { filtersByTab.delete(st.tab); render(); $("content").querySelector("[data-action=reset]")?.focus(); }
  if (action === "qualonly") { filter().qualifiedOnly = !filter().qualifiedOnly; render(); }
});

$("domain").addEventListener("change", event => switchCompetition(competitionGroups[event.target.value][0][0]));
$("league").addEventListener("change", event => switchCompetition(event.target.value));
$("season").addEventListener("change", event => changeSeason(event.target.value));
function route() {
  const next = parseLocation();
  if (!st || st.league !== next.league) filtersByTab.clear();
  if (next.home) {
    ++request;
    st = next;
    render();
    loadEmblems({catalog:false}).then(() => {
      if (!st.home) return;
      refreshHomeSeason();
    });
  } else if (st && !st.home && st.league === next.league && st.season === next.season && data) {
    st = next;
    render();
  } else {
    st = next;
    tournamentState = {};
    load();
  }
}
window.addEventListener("popstate", route);
route();

window.addEventListener("scroll", () => document.body.classList.toggle("has-scrolled", window.scrollY > 260), {passive:true});
