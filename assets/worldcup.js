import {loadSeasonData} from "./json-data.mjs?v=20261205-perf";
import {
  ageAt, archivedSelection, distributions, escape, matchesAge, normalizeName, normalizeTier,
  positions, seasonLink, tiers, worldCupYears
} from "./archive.mjs?v=20261205-stability";
import {competitionLogo, cupSymbol, loadEmblems, teamName} from "./emblems.mjs?v=20261205-stability";
import {seasonBestXi, seasonPlayerTable, teamMarkup, topClass} from "./season.mjs?v=20261207-minutes";


const themes = {
  2002:{hosts:[["KOR","대한민국"],["JPN","일본"]]},
  2006:{hosts:[["GER","독일"]]},
  2010:{hosts:[["RSA","남아프리카공화국"]]},
  2014:{hosts:[["BRA","브라질"]]},
  2018:{hosts:[["RUS","러시아"]]},
  2022:{hosts:[["QAT","카타르"]]},
  2026:{hosts:[["CAN","캐나다"],["MEX","멕시코"],["USA","미국"]]}
};
const tabs = ["overview","best","top","players","groups","knockout","stats","managers"];
const content = document.getElementById("content");
const defaults = () => ({position:"all", club:"all", tier:"all", age:"all", search:""});
const filters = new Map();
const states = {groups:{}, knockout:{}};
let year, view, data, teams, orderedPlayers, request = 0, goals, tournament;
const context = () => "worldcup-" + year;
const team = id => teamMarkup(teams.get(id) || {id}, year, {country:true, flags:true});
const age = player => ageAt(player.born, data.meta.startDate);
const dateLabel = value => escape(String(value ?? "").replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1.$2.$3"));
const state = () => {
  if (!filters.has(view)) filters.set(view, defaults());
  return filters.get(view);
};
const section = (name, inner, action = "") => `<section class="panel"><div class="section-heading"><h2>${escape(name)}</h2>${action}</div>${inner}</section>`;
const button = (name, view) => `<button class="pill" type="button" data-view="${view}">${escape(name)}</button>`;
const card = (name, value) => `<div class="metric"><span class="name">${escape(name)}</span><strong class="value">${value}</strong></div>`;
const options = (items, selected) => items.map(([id, label]) =>
  `<option value="${escape(id)}"${id === selected ? " selected" : ""}>${escape(label)}</option>`).join("");
const playerTable = (rows, showKorean = false) => seasonPlayerTable(rows, {data, team, competition:"worldcup", context:context(), showKorean});

function xi(detail) {
  return seasonBestXi({data, team, findTeam:id => teams.get(id), season:year, competition:"worldcup", context:context(), detail});
}

// Decorative vector interpretations of the actual award forms (not official trophy photographs).
// Visual references: https://planetafobal.com/notas/adidas-presenta-los-premios-del-mundial-2022/
// https://www.fifa.com/en/articles/lionel-messi-argentina-wins-golden-ball-award-best-player-fifa-world-cup-qatar-2022
function awardWatermark(label) {
  const kind = label === "Golden Boot" ? "boot" : /Glove|Yashin/i.test(label) ? "glove" : label === "Best Young Player" ? "young" : "ball";
  const tone = label === "Silver Ball" || kind === "young" ? "silver" : label === "Bronze Ball" ? "bronze" : "gold";
  const ball = '<circle cx="50" cy="23" r="19"/><path d="M50 10 61 18 57 31 43 31 39 18Z M50 10 50 4 M61 18 67 14 M57 31 62 37 M43 31 38 37 M39 18 33 14" fill="none" stroke="#151515" stroke-width="1.6" stroke-linejoin="round"/>';
  const shapes = {
    ball: ball + '<path d="M36 29 Q48 43 53 58 Q59 75 53 87 L62 89 Q70 69 63 51 Q59 40 55 38 L46 40 Q53 59 53 73 Q49 51 36 29Z"/><ellipse cx="53" cy="89" rx="23" ry="6"/>',
    young: ball + '<path d="M44 41 H56 Q54 63 68 82 H32 Q46 63 44 41Z"/><rect x="26" y="82" width="48" height="7" rx="1.5"/>',
    boot: '<path d="M19 17 27 24 35 23 41 36 Q48 46 68 55 L85 61 Q95 66 90 74 L83 78 54 71 28 55 10 42 Q6 38 11 30Z"/><path d="M13 42 28 54 54 69 83 76 90 72 87 81 78 84 73 80 63 79 59 82 48 77 47 72 35 66 31 69 23 62 24 57 13 49Z"/><path d="M39 38 32 47 M47 45 40 54 M55 51 48 59" stroke="#151515" stroke-width="2.7" fill="none" stroke-linecap="round"/><path d="M56 73 63 77 60 89 54 89Z"/><rect x="42" y="88" width="30" height="6" rx="1.5"/>',
    glove: '<path d="M39 80 38 65 Q36 59 26 50 L15 39 Q10 32 16 28 Q22 25 30 34 L39 41 34 17 Q33 10 39 8 Q45 7 46 14 L50 30 47 8 Q47 1 54 2 Q59 3 59 10 L62 29 62 9 Q63 4 68 6 Q73 8 73 14 L73 33 76 18 Q77 13 82 15 Q87 17 86 23 L83 48 Q80 65 67 71 L65 80Z"/><path d="M39 42 Q51 44 57 56 M54 34 74 46 M53 40 70 52" stroke="#151515" stroke-width="2" fill="none" stroke-linecap="round"/><rect x="39" y="78" width="27" height="8" rx="1"/><rect x="33" y="86" width="39" height="8" rx="1.5"/>'
  };
  return `<svg class="worldcup-award-watermark award-tone-${tone}" viewBox="0 0 100 100" aria-hidden="true" focusable="false" fill="currentColor">${shapes[kind]}</svg>`;
}

function overview() {
  const hosts = themes[year].hosts.map(([id,nameKo]) => teamMarkup({id,nameKo},year,{country:true})).join("");
  const awards = data.awards;
  const awardTable = [
    ["Golden Ball", awards.goldenBall], ["Golden Boot", [awards.goldenBoot, awards.goldenBootGoals != null ? awards.goldenBootGoals + "골" : ""].filter(Boolean).join(" · ")],
    [awards.bestGoalkeeperAwardName || (year <= 2006 ? "Lev Yashin Award" : "Golden Glove"), awards.bestGoalkeeper],
    ["Silver Ball", awards.silverBall], ["Bronze Ball", awards.bronzeBall], ["Best Young Player", awards.bestYoungPlayer]
  ].filter(([, value]) => value);
  const shortlist = data.players.filter(topClass);
  const countries = data.participants.map(id => typeof id === "string" ? id : id.club ?? id.id);
  return `<section class="panel worldcup-edition"><div class="worldcup-edition-logo">${competitionLogo("worldcup",year)}</div>
      <div class="worldcup-edition-info"><p class="worldcup-hosts">${hosts}</p><p>${dateLabel(data.meta.startDate)} – ${dateLabel(data.meta.endDate)}</p></div>${cupSymbol(year)}
    </section>
    <div class="cards season-summary">${data.placements.slice(0,4).map((id,i) => card(["우승","준우승","3위","4위"][i],team(id))).join("")}
    ${card("참가국", countries.length)}${card("경기",data.matches.length)}</div>
    ${section("개인상", '<div class="worldcup-awards-surface"><div class="worldcup-awards-grid">' + awardTable.map(([label, value]) => `<div class="worldcup-award">${awardWatermark(label)}<span>${escape(label)}</span><strong>${escape(value)}</strong></div>`).join("") + '</div></div>')}
    <div class="overview-selection"><div class="overview-manager" data-best-manager><p class="muted small">감독 평가 조회 중</p></div>${section("Best XI",'<p class="muted small">대회 선정 선수와 전술 배치</p>',button("Best XI 보기","best"))}</div>
    ${section("World Cup Top Class", playerTable(shortlist.slice(0,8),true), button("전체 보기","top"))}
    ${section("포지션별 선수 순위", '<div class="pills">' + positions.map(pos => `<button type="button" class="pill" data-position-link="${pos}">${pos}</button>`).join("") + "</div>", button("All Tiers","players"))}
    ${section("대회 결과", '<div class="pills">' + button("조별리그","groups") + button("토너먼트","knockout") + "</div>")}
    ${section("참가국", '<div class="participant-grid">' + countries.map(team).join("") + '</div>')}
    ${section("Statistics", "", button("통계 보기","stats"))}`;
}

function filterRows(all) {
  const f = state(), search = normalizeName(f.search);
  return all.filter(p => (f.position === "all" || f.position === p.position) &&
    (f.club === "all" || f.club === p.club) && (f.tier === "all" || f.tier === normalizeTier(p.tier)) &&
    matchesAge(age(p), f.age) && (!search || [p.nameKo,p.nameOriginal,p.nationalTeam,p.clubAtTournament].some(x => normalizeName(x).includes(search))));
}

function filterControls(all) {
  const f = state();
  const status = view === "stats";
  const select = (name,label,items) => `<label>${label}<select data-filter="${name}">${options([["all","전체"],...items],f[name])}</select></label>`;
  const byName = new Map(all.map(p => [p.club,teamName(teams.get(p.club))]));
  return `<div class="toolbar archive-toolbar">
    ${select("position","포지션",positions.map(pos => [pos,pos]))}
    ${select("club","국가대표팀",[...byName].sort((a,b) => a[1].localeCompare(b[1],"ko")))}
    ${select("tier","티어",(view === "top" ? tiers.slice(0,4) : tiers).map(tier => [tier,tier]))}
    ${status ? select("age","나이",[["22","22세 이하"],["23","23–27세"],["28","28–32세"],["33","33세 이상"]]) :
      `<label>선수 검색<input data-filter="search" type="search" value="${escape(f.search)}"></label>`}
    <button class="pill" type="button" data-reset>초기화</button></div>`;
}

function stats() {
  const all = orderedPlayers, subset = filterRows(all);
  return section("Statistics", `<p class="muted small">평가 대상 ${all.length}명 · 필터 결과 ${subset.length}명 · 개막일 기준 ${dateLabel(data.meta.startDate)}</p>` +
    filterControls(all)) + distributions(subset, age, team, archivedSelection(data), topClass, "국가별 분포");
}

const directoryPlayers = () => view === "top" ? orderedPlayers.filter(topClass) : orderedPlayers;
function playerDirectory() {
  const all = directoryPlayers(), visible = filterRows(all);
  return section(view === "top" ? "World Cup Top Class" : "All Tiers · 포지션별 순위",
    filterControls(all) + `<div data-player-results>${playerTable(visible,true)}</div>`,
    `<small data-player-count>${visible.length} / ${all.length}명</small>`);
}

function render() {
  document.querySelectorAll(".main-nav [data-view]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.view === view);
    btn.setAttribute("aria-pressed", String(btn.dataset.view === view));
  });
  if (!data) return;
  if (view === "groups" || view === "knockout") {
    const seq = request, active = view;
    const draw = () => tournament.mountTournament(content, data, {team, teamName:id => {
      const entry = teams.get(id);
      return [entry?.name,entry?.nameKo,id].filter(Boolean).join(" ");
    }, initial:view, state:states[view], scorers:goals, fullBracket:true, teamScorers:true});
    if (goals) { draw(); return; }
    content.innerHTML = '<p class="empty">경기 기록을 불러오는 중입니다.</p>';
    const key = context();
    import("./tournament.mjs?v=20261210-mirrored-bracket").then(async module => {
      const records = await module.scorerData(key);
      if (seq !== request || view !== active) return;
      tournament = module;
      goals = records;
      draw();
    }).catch(() => {
      if (seq === request && view === active) content.innerHTML = '<p class="empty">경기 기록을 불러오지 못했습니다.</p>';
    });
    return;
  }
  const managerPanel = '<div data-manager-season><p class="empty">확인된 감독 기록을 조회합니다.</p></div>';
  content.innerHTML = ({overview, best:() => xi(true), top:playerDirectory,
    players:playerDirectory, stats, managers:() => managerPanel})[view]();
  const managers = content.querySelector("[data-manager-season]");
  const bestManager = content.querySelector("[data-best-manager]");
  const managerPanelRoot = managers || bestManager;
  if (managerPanelRoot) import("./manager-season.mjs?v=20261205-stability").then(module => {
    if (!managerPanelRoot.isConnected) return;
    if (managers) return module.mountSeasonManagers(managers,"worldcup",year,team);
    return module.mountBestManager(bestManager,"worldcup",year,team);
  }).catch(() => { managerPanelRoot.textContent = "감독 기록을 불러오지 못했습니다."; });
}

function navigate(next) {
  view = next;
  history.pushState(null, "", seasonLink("worldcup",year,view));
  render();
  window.scrollTo(0,0);
}

function filterChange(control) {
  const field = control.dataset.filter;
  state()[field] = control.value;
  if (field === "search") {
    const all = directoryPlayers(), visible = filterRows(all);
    content.querySelector("[data-player-results]").innerHTML = playerTable(visible,true);
    content.querySelector("[data-player-count]").textContent = `${visible.length} / ${all.length}명`;
    return;
  }
  render();
  content.querySelector('[data-filter="' + field + '"]')?.focus({preventScroll:true});
}

document.addEventListener("click", event => {
  const change = event.target.closest("[data-view],[data-position-link],[data-reset],[data-year-step]");
  if (!change) return;
  if (change.dataset.view) navigate(change.dataset.view);
  if (change.dataset.positionLink) {
    filters.set("players", {...defaults(), position:change.dataset.positionLink});
    navigate("players");
  }
  if (change.hasAttribute("data-reset")) { filters.delete(view); render(); content.querySelector("[data-reset]")?.focus(); }
  if (change.dataset.yearStep) changeYear(worldCupYears[worldCupYears.indexOf(year) + Number(change.dataset.yearStep)]);
});
content.addEventListener("change", event => { if (event.target.tagName === "SELECT" && event.target.dataset.filter) filterChange(event.target); });
content.addEventListener("input", event => { if (event.target.dataset.filter === "search") filterChange(event.target); });
document.getElementById("year").innerHTML = options(worldCupYears.map(y => [y, y + " · " + themes[y].hosts.map(([,name]) => name).join("·")]));
document.getElementById("year").addEventListener("change", event => changeYear(Number(event.target.value)));

function changeYear(next) {
  if (!worldCupYears.includes(next)) return;
  history.pushState(null,"",seasonLink("worldcup",next,view));
  loadRoute();
}

async function loadRoute() {
  const q = new URLSearchParams(location.search), next = Number(q.get("year"));
  const old = year;
  year = worldCupYears.includes(next) ? next : worldCupYears[0];
  view = tabs.includes(q.get("view")) ? q.get("view") : "overview";
  if (year === old && data) { render(); return; }
  const seq = ++request, scroll = window.scrollY;
  data = null;
  goals = null;
  states.groups = {};
  states.knockout = {};
  document.body.dataset.cupYear = year;
  document.getElementById("year").value = year;
  document.querySelector(".pagehead h1").textContent = year + " FIFA World Cup";
  document.title = year + " FIFA World Cup · Football Archive";
  document.querySelectorAll("[data-year-step]").forEach(btn => {
    btn.disabled = !worldCupYears[worldCupYears.indexOf(year) + Number(btn.dataset.yearStep)];
  });
  content.innerHTML = '<p class="empty">대회 기록을 불러오는 중입니다.</p>';
  try {
    const [result] = await Promise.all([loadSeasonData("./data/" + context() + ".json"), loadEmblems()]);
    if (seq !== request) return;
    data = result;
    orderedPlayers = [...data.players].sort((a,b) =>
      positions.indexOf(a.position) - positions.indexOf(b.position) || (a.rank ?? Infinity) - (b.rank ?? Infinity));
    teams = new Map(data.clubs.map(entry => [entry.id,entry]));
    for (const filter of filters.values()) if (!teams.has(filter.club)) filter.club = "all";
    render();
    window.scrollTo(0,scroll);
  } catch (error) {
    if (seq !== request) return;
    content.innerHTML = '<p class="empty">대회 기록을 불러올 수 없습니다.</p>';
    console.error(error);
  }
}
window.addEventListener("popstate",loadRoute);
loadRoute();
