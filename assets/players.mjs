import {competitions, escape, gridTable, positions, profileLink, seasonLink, statFields, tierBadge, tiers} from "./archive.mjs";
import {loadEmblems, playerPhoto} from "./emblems.mjs";
import {directorySearch, loadDirectory, loadPlayer} from "./player-data.mjs";
import {teamMarkup} from "./season.mjs";

const content = document.getElementById("player-content");
const page = document.body.dataset.playerPage;
const params = new URLSearchParams(location.search);
const option = (value,label,selected) => `<option value="${escape(value)}"${selected === value ? " selected" : ""}>${escape(label)}</option>`;
const section = (title,markup) => `<section class="panel"><h2>${escape(title)}</h2>${markup}</section>`;
const labelCompetition = record => record.competition === "uel" && record.season < "2009-10" ? "UEFA Cup" :
  record.competition === "uel" ? "UEFA Europa League" : competitions[record.competition];
const recordLabel = record => record.season.replace("-","–") + " · " + labelCompetition(record);
const recordKey = record => [record.competition,record.season,record.sourceId].join(":");
const team = record => teamMarkup({id:record.teamId,name:record.team,nameKo:record.teamKo,flag:record.flag},record.season,{country:record.competition === "worldcup", flags:true});
const recordIndex = (player, scope) => player.records.filter(record => scope === "all" || record.competition === scope);
const achievement = record => [record.top ? "Top Class" : null, record.xi ? "Best XI · " + record.xi : null].filter(Boolean).join(" · ") || "—";
const imageOrPlaceholder = p => playerPhoto(p.id) || `<span class="photo-placeholder" aria-hidden="true">${escape(p.primary || "FA")}</span>`;

function heading(title, description) {
  document.title = title + " · Football Archive";
  return `<header class="pagehead"><div><h1>${escape(title)}</h1><p>${escape(description)}</p></div></header>`;
}
function competitionOptions(records, selected = "all") {
  return option("all","전체 대회",selected) +
    [...new Set(records.map(record => record.competition))].map(id => option(id,competitions[id],selected)).join("");
}
function directoryList(results, page) {
  const take = 24, start = (page - 1) * take;
  return `<p class="muted small">선수 ${results.length.toLocaleString("ko")}명</p><div class="directory-results">
    ${results.slice(start,start+take).map(([id,ko,name,born,country,pos]) => `<a href="${escape(profileLink(id))}">
    ${playerPhoto(id)}<span><strong>${escape(ko)}</strong><span class="player-original">${escape(name)}</span></span>
    <small>${escape(born)} · ${escape(country)} · ${escape(positions[pos])}</small></a>`).join("")}</div>
    ${!results.length ? '<p class="empty">검색 결과 없음</p>' : ""}${results.length > take ?
    `<div class="directory-pagination"><button type="button" class="pill" data-page="${page-1}" ${page === 1 ? "disabled" : ""}>이전</button>
    <span>${page} / ${Math.ceil(results.length / take)}</span><button type="button" class="pill" data-page="${page+1}" ${start + take >= results.length ? "disabled" : ""}>다음</button></div>` : ""}`;
}

async function directory() {
  const [data] = await Promise.all([loadDirectory(),loadEmblems()]);
  content.innerHTML = heading("Player Database","수록 선수의 시즌과 대회별 기록을 찾아보세요.") + section("선수 검색", `<div class="toolbar archive-toolbar">
    <label>선수·구단·국가<input type="search" id="directory-query" value="${escape(params.get("q") || "")}" autocomplete="off"></label>
    <label>포지션<select id="directory-position">${option("all","전체",params.get("position") || "all")}${positions.map(pos => option(pos,pos,params.get("position"))).join("")}</select></label>
    </div><div id="directory-results" aria-live="polite"></div>`);
  const input = content.querySelector("input"), position = content.querySelector("select"), output = content.querySelector("#directory-results");
  let current = Number(params.get("page")) || 1;
  let results;
  function draw(update) {
    if (update || !results) results = directorySearch(data,input.value,position.value);
    current = Math.max(1,Math.min(current,Math.ceil(results.length / 24)));
    output.innerHTML = directoryList(results,current);
    const url = new URL(location.href);
    for (const [key,value] of [["q",input.value],["position",position.value === "all" ? "" : position.value],["page",current > 1 ? current : ""]]) {
      if (value) url.searchParams.set(key,value);
      else url.searchParams.delete(key);
    }
    history.replaceState(null,"",url);
  }
  function reset() { current = 1; draw(true); }
  input.addEventListener("input",reset);
  position.addEventListener("change",reset);
  output.addEventListener("click",event => {
    const btn = event.target.closest("[data-page]");
    if (btn) { current = Number(btn.dataset.page); draw(false); output.scrollIntoView({block:"nearest"}); }
  });
  draw(true);
  if (params.has("search")) input.focus();
}

function careerTable(rows, {withSource = true} = {}) {
  const fields = Object.keys(statFields).filter(field => rows.some(row => row.stats[field] != null));
  return gridTable(["시즌 · 대회","소속팀","주 포지션","나이","티어","순위",...fields.map(field => statFields[field]),"선정",...(withSource ? ["출처"] : [])],
    rows.map(row => [`<a href="${escape(seasonLink(row.competition,row.season))}">${escape(recordLabel(row))}</a>`,team(row),escape(row.position),
      escape(row.age),tierBadge(row.tier),escape(row.rank),...fields.map(field => escape(row.stats[field])),escape(achievement(row)),
      ...(withSource ? [row.source ? `<a href="${escape(row.source)}" target="_blank" rel="noopener noreferrer">기록</a>` : "—"] : [])]));
}

function careerTimeline(rows) {
  const byCompetition = [...new Set(rows.map(row => row.competition))];
  return `<div class="career-timeline">${byCompetition.map(id => {
    const series = rows.filter(row => row.competition === id).slice().reverse();
    return `<div><h3>${escape(competitions[id])}</h3><div class="timeline-strip">${series.map(r =>
      `<a href="${escape(seasonLink(r.competition,r.season))}" title="${escape([recordLabel(r),r.team,r.position,r.tier].join(" · "))}">
      <span>${escape(r.season.slice(0,4))}</span>${tierBadge(r.tier)}<small>${escape(r.position)}</small></a>`).join("")}</div></div>`;
  }).join("")}</div>`;
}

function worldSelections(player) {
  const rows = player.selections.map(item => [
    `<a href="${escape(seasonLink("world",item.season,item.worldClass ? "class" : "xi"))}">${escape(item.season)}</a>`,
    teamMarkup(item.club,item.season),tierBadge(item.tier),escape(item.position),escape(item.rank),
    escape([item.worldClass ? "World Class" : null,item.xi ? "World Best XI · " + item.xi : null].filter(Boolean).join(" · "))
  ]);
  return rows.length ? section("World Collection", gridTable(["시즌","구단","티어","주 포지션","순위","선정"],rows)) : "";
}

async function profile() {
  const [player] = await Promise.all([loadPlayer(params.get("id"),params.get("from")),loadEmblems()]);
  if (!player) { content.innerHTML = heading("선수 기록 없음","선수 데이터베이스에서 이름을 검색할 수 있습니다.") + '<a class="pill" href="./players.html">Player Database</a>'; return; }
  const label = player.nameKo || player.nameOriginal;
  const teams = [...new Map(player.records.filter(r => r.competition !== "worldcup").map(r => [r.team,r])).values()];
  const peak = player.records.filter(r => r.tier).reduce((best,row) => Math.min(best,tiers.indexOf(row.tier)),Infinity);
  const compare = new URLSearchParams({p1:player.id});
  document.title = label + " · Football Archive";
  content.innerHTML = `<header class="panel profile-header">${imageOrPlaceholder(player)}<div><h1>${escape(label)}</h1>
      <p>${escape(player.nameOriginal)}</p><p class="muted">${escape(player.born)} · ${escape(player.country)} · ${escape(player.primary)}</p>
      ${player.aliases.length ? `<p class="small">다른 표기 ${escape(player.aliases.join(" · "))}</p>` : ""}
      <div class="pills"><a class="pill" href="./compare.html?${compare}">비교에 추가</a>${player.hallOfFame ? '<a class="pill" href="./hall-of-fame.html">Hall of Fame</a>' : ""}</div>
    </div></header>` +
    (teams.length ? section("수록 소속팀", '<div class="participant-grid">' + teams.map(team).join("") + "</div>") : "") +
    (player.records.length ? section("수록 커리어", `<p class="muted small">Football Archive에 수록된 시즌과 대회 기록</p>
      <label class="inline-control">대회 <select id="profile-competition">${competitionOptions(player.records)}</select></label>
      <div id="profile-career"></div>`) : "") +
    (Number.isFinite(peak) && peak >= 0 ? section("최고 티어 시즌", '<div class="pills">' + player.records.filter(r => r.tier === tiers[peak]).map(r =>
      `<a class="pill" href="${escape(seasonLink(r.competition,r.season))}">${escape(recordLabel(r))} · ${escape(r.team)}</a>`).join("") + "</div>") : "") + worldSelections(player);
  const filter = document.getElementById("profile-competition");
  const draw = () => {
    const rows = recordIndex(player,filter.value);
    document.getElementById("profile-career").innerHTML = careerTimeline(rows) + careerTable(rows);
  };
  if (filter) { filter.addEventListener("change",draw); draw(); }
}

const compareState = Array.from({length:4}, (_,i) => ({
  player:null,id:params.get("p" + (i+1)),competition:params.get("c" + (i+1)) || "all",
  record:params.get("s" + (i+1)) || "career", version:0
}));
let compareCount = Math.max(2,...compareState.map((entry,i) => entry.id ? i+1 : 0));
let searchData;
const selectedRecord = entry => entry.player?.records.find(row => recordKey(row) === entry.record);

function compareControl(entry, i) {
  const player = entry.player;
  const record = selectedRecord(entry);
  return `<section class="panel compare-slot" data-slot="${i}"><div class="section-heading"><h2>선수 ${i+1}</h2>
    ${i >= 2 ? '<button type="button" class="pill" data-remove>제거</button>' : ""}</div>
    ${player ? `<div class="compare-person">${imageOrPlaceholder(player)}<a href="${escape(profileLink(player.id))}">${escape(player.nameKo || player.nameOriginal)}<small class="player-original">${escape(player.nameOriginal)}</small></a></div>` : ""}
    <label>선수 선택<input type="search" data-find placeholder="선수 이름 검색" autocomplete="off"></label><div class="compare-suggestions" aria-live="polite"></div>
    ${player ? `<label>대회<select data-competition>${competitionOptions(player.records,entry.competition)}</select></label>
    <label>기록 범위<select data-record>${option("career","수록 커리어",entry.record)}
    ${recordIndex(player,entry.competition).map(r => option(recordKey(r),recordLabel(r) + " · " + r.team,entry.record)).join("")}</select></label>
    ${record ? `<div class="muted small">${team(record)}</div>` : ""}` : ""}
  </section>`;
}

function persistComparison() {
  const q = new URLSearchParams();
  compareState.slice(0,compareCount).forEach((e,i) => {
    if (!e.id) return;
    q.set("p" + (i+1),e.id);
    if (e.competition !== "all") q.set("c" + (i+1),e.competition);
    if (e.record !== "career") q.set("s" + (i+1),e.record);
  });
  history.replaceState(null,"",location.pathname + (q.size ? "?" + q : ""));
}

function compareResults() {
  const entries = compareState.slice(0,compareCount).filter(e => e.player);
  if (entries.length < 2) return '<p class="empty">비교할 선수를 두 명 이상 선택하세요.</p>';
  const rows = entries.map(selectedRecord);
  const headings = ["비교 항목",...entries.map(e => e.player.nameKo || e.player.nameOriginal)];
  const row = (title,fn) => [title,...entries.map((e,i) => fn(e,rows[i]))];
  const detail = [
    row("범위",(e,r) => escape(r ? recordLabel(r) : e.competition === "all" ? "수록 커리어" : competitions[e.competition])),
    row("소속팀",(_,r) => r ? team(r) : "—"),
    row("주 포지션",(e,r) => escape(r?.position ?? e.player.primary)),
    row("나이",(_,r) => escape(r?.age)),
    row("티어",(_,r) => tierBadge(r?.tier)),
    row("포지션 순위",(_,r) => escape(r?.rank)),
    ...Object.entries(statFields).filter(([key]) => rows.some(r => r?.stats[key] != null)).map(([key,label]) =>
      row(label,(_,r) => escape(r?.stats[key]))),
    row("대회 선정 이력",(e,r) => r ? escape(achievement(r)) : recordIndex(e.player,e.competition).length + "개 시즌·대회 기록"),
    row("World Class",(e,r) => escape(r ? e.player.selections.some(s => s.season === r.season && s.worldClass) ? "선정" : "—" :
      e.player.selections.filter(s => s.worldClass).length + "시즌")),
    row("World Best XI",(e,r) => escape(r ? e.player.selections.some(s => s.season === r.season && s.xi) ? "선정" : "—" :
      e.player.selections.filter(s => s.xi).length + "시즌"))
  ];
  const timeline = entries.map((e,i) => {
    const record = rows[i];
    if (record) return "";
    const records = recordIndex(e.player,e.competition);
    return section(e.player.nameKo || e.player.nameOriginal, careerTimeline(records) + careerTable(records,{withSource:false}));
  }).join("");
  return section("선수 비교", gridTable(headings,detail)) + timeline;
}

function renderComparison() {
  document.getElementById("compare-controls").innerHTML = compareState.slice(0,compareCount).map(compareControl).join("");
  document.getElementById("compare-results").innerHTML = compareResults();
  document.querySelector("[data-add]").disabled = compareCount >= 4;
  persistComparison();
}

async function compare() {
  content.innerHTML = heading("Player Comparison","같은 선수의 다른 시즌이나 여러 선수의 대회 기록을 나란히 확인할 수 있습니다.") +
    '<div id="compare-controls" class="compare-grid"></div><button class="pill add-player" data-add type="button">선수 추가</button><div id="compare-results" aria-live="polite"></div>';
  await Promise.all([loadEmblems(),...compareState.map(async e => {
    if (!e.id) return;
    try { e.player = await loadPlayer(e.id); } catch { e.player = null; }
    if (!e.player) return;
    if (e.competition !== "all" && !e.player.records.some(r => r.competition === e.competition)) e.competition = "all";
    if (!selectedRecord(e) || (e.competition !== "all" && selectedRecord(e).competition !== e.competition)) e.record = "career";
  })]);
  renderComparison();
  content.addEventListener("input",async event => {
    if (!event.target.hasAttribute("data-find")) return;
    const slot = event.target.closest("[data-slot]"), entry = compareState[Number(slot.dataset.slot)];
    const query = event.target.value.trim(), version = ++entry.version;
    const output = slot.querySelector(".compare-suggestions");
    if (query.length < 2) { output.innerHTML = ""; return; }
    output.innerHTML = '<p class="muted small">검색 중…</p>';
    try {
      searchData ||= await loadDirectory();
      if (entry.version !== version || !output.isConnected) return;
      const matches = directorySearch(searchData,query).slice(0,8);
      output.innerHTML = matches.length ? matches.map(([id,ko,name,born]) => `<button type="button" data-select-player="${escape(id)}">
        <strong>${escape(ko)}</strong> <small>${escape(name)} · ${escape(born?.slice(0,4))}</small></button>`).join("") :
        '<p class="muted small">검색 결과 없음</p>';
    } catch { if (output.isConnected) output.textContent = "선수 검색 실패"; }
  });
  content.addEventListener("change",event => {
    if (!event.target.matches("[data-competition],[data-record]")) return;
    const slot = event.target.closest("[data-slot]");
    const entry = compareState[Number(slot.dataset.slot)];
    if (event.target.hasAttribute("data-competition")) { entry.competition = event.target.value; entry.record = "career"; }
    if (event.target.hasAttribute("data-record")) entry.record = event.target.value;
    renderComparison();
    content.querySelector(`[data-slot="${slot.dataset.slot}"] [${event.target.hasAttribute("data-record") ? "data-record" : "data-competition"}]`)?.focus({preventScroll:true});
  });
  content.addEventListener("click",async event => {
    const btn = event.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-add")) {
      if (compareCount < 4) { compareCount++; renderComparison(); content.querySelector(`[data-slot="${compareCount-1}"] input`)?.focus(); }
      return;
    }
    const slot = btn.closest("[data-slot]");
    if (!slot) return;
    const i = Number(slot.dataset.slot), entry = compareState[i];
    if (btn.hasAttribute("data-remove")) {
      const [removed] = compareState.splice(i,1);
      removed.version++;
      compareState.push({player:null,id:null,competition:"all",record:"career",version:0});
      compareCount--;
      renderComparison();
      return;
    }
    if (!btn.dataset.selectPlayer) return;
    const version = ++entry.version, id = btn.dataset.selectPlayer;
    try {
      const player = await loadPlayer(id);
      if (version !== entry.version || !player) return;
      Object.assign(entry,{id,player,competition:"all",record:"career"});
      renderComparison();
      content.querySelector(`[data-slot="${compareState.indexOf(entry)}"] [data-record]`)?.focus({preventScroll:true});
    } catch { if (slot.isConnected) slot.querySelector(".compare-suggestions").textContent = "선수 기록을 불러올 수 없습니다."; }
  });
}

try {
  if (page === "compare") await compare();
  else if (params.get("id")) await profile();
  else await directory();
} catch (error) {
  content.innerHTML = '<p class="empty">선수 기록을 불러올 수 없습니다.</p>';
  console.error(error);
}
