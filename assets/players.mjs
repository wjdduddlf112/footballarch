import {competitions, escape, gridTable, positions, profileLink, seasonLink, statFields, tierBadge, tiers, originalLabel} from "./archive.mjs?v=20261205-stability";
import {canonicalClub, loadEmblems, loadPhotos, nationality, nationalityName, photoCredit, playerPhoto, teamName} from "./emblems.mjs?v=20261205-stability";
import {directorySearch, loadDirectory, loadPlayer, prepareDirectorySearch} from "./player-data.mjs?v=20261205-stability";
import {teamMarkup} from "./season.mjs?v=20261205-stability";
import {careerClubs} from "./club-careers.mjs?v=20261205-stability";
import {worldHistory} from "./world-history.mjs?v=20261206-history";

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
const imageOrPlaceholder = p => playerPhoto(p.id);
const playerNationality = p => p.nationalities?.length ? p.nationalities.map(nationality).join(" · ") : nationality(p.country);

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
    ${results.slice(start,start+take).map(([id,ko,name,born,country,pos]) => `<a data-portrait-id="${escape(id)}" href="${escape(profileLink(id))}">
    ${playerPhoto(id)}<span><strong>${escape(originalLabel(name))}</strong></span>
    <small>${escape(born)} · ${escape(nationalityName(country))} · ${escape(positions[pos])}</small></a>`).join("")}</div>
    ${!results.length ? '<p class="empty">검색 결과 없음</p>' : ""}${results.length > take ?
    `<div class="directory-pagination"><button type="button" class="pill" data-page="${page-1}" ${page === 1 ? "disabled" : ""}>이전</button>
    <span>${page} / ${Math.ceil(results.length / take)}</span><button type="button" class="pill" data-page="${page+1}" ${start + take >= results.length ? "disabled" : ""}>다음</button></div>` : ""}`;
}

async function directory() {
  const [data] = await Promise.all([loadDirectory(),loadEmblems({catalog:false,countries:true})]);
  content.innerHTML = heading("Player Database","수록 선수의 시즌과 대회별 기록을 찾아보세요.") + section("선수 검색", `<div class="toolbar archive-toolbar">
    <label>선수·구단·국가<input type="search" id="directory-query" value="${escape(params.get("q") || "")}" autocomplete="off"></label>
    <label>포지션<select id="directory-position">${option("all","전체",params.get("position") || "all")}${positions.map(pos => option(pos,pos,params.get("position"))).join("")}</select></label>
    </div><div id="directory-results" aria-live="polite"></div>`);
  const input = content.querySelector("input"), position = content.querySelector("select"), output = content.querySelector("#directory-results");
  let current = Number(params.get("page")) || 1;
  let results, photos;
  function draw(update) {
    if (update || !results) results = directorySearch(data,input.value,position.value);
    current = Math.max(1,Math.min(current,Math.ceil(results.length / 24)));
    output.innerHTML = directoryList(results,current);
    if (results.length && !photos) photos = loadPhotos().then(() => {
      for (const link of output.querySelectorAll("[data-portrait-id]")) {
        const placeholder = link.querySelector(".photo-placeholder");
        if (placeholder) placeholder.outerHTML = playerPhoto(link.dataset.portraitId);
      }
    });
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
  prepareDirectorySearch(data);
  if (params.has("search")) input.focus();
}

function careerTable(rows, {withSource = true, world = null} = {}) {
  const fields = Object.keys(statFields).filter(field => rows.some(row => row.stats[field] != null));
  return gridTable(["시즌 · 대회","소속팀","주 포지션","나이","티어","순위",...fields.map(field => statFields[field]),"선정",...(world ? ["World 선정"] : []),...(withSource ? ["출처"] : [])],
    rows.map(row => [`<a href="${escape(seasonLink(row.competition,row.season))}">${escape(recordLabel(row))}</a>`,team(row),escape(row.position),
      escape(row.age),tierBadge(row.tier),escape(row.rank),...fields.map(field => escape(row.stats[field])),escape(achievement(row)),
      ...(world ? [row.competition === "worldcup" ? "—" : worldSeasonAward(world.selections.get(row.season))] : []),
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

function worldSeasonAward(item) {
  if (!item) return "—";
  return `<a class="world-award ${item.xi ? "world-award-xi" : "world-award-wc"}" href="${escape(seasonLink("world",item.season,item.xi ? "xi" : "class"))}">${escape(item.xi ? (item.worldClass ? "WC · XI" : "XI") : "WC")}</a>`;
}

function worldSummary(history) {
  return `<div class="world-history-stats" aria-label="World Collection 업적">${[
    ["World Class",history.wc],["World Best XI",history.xi],["최장 연속 WC",history.longest]
  ].map(([label,n]) => `<div><small>${escape(label)}</small><strong>${n}<small> 시즌</small></strong></div>`).join("")}</div>`;
}

function worldTimeline(history) {
  const labels = {xi:"World Best XI",wc:"World Class",unlisted:"선정 기록 없음",unknown:"수록 기록 없음"};
  const marks = {xi:"XI",wc:"WC",unlisted:"–",unknown:"?"};
  const legend = `<div class="world-history-legend">${Object.keys(labels).map(state =>
    `<span><i class="world-history-key world-history-${state}" aria-hidden="true"></i>${escape(labels[state])}</span>`).join("")}</div>`;
  const range = history.wc ? `<p class="small muted world-history-range">최초 선정 <strong>${escape(history.first)}</strong> · 마지막 선정 <strong>${escape(history.last)}</strong></p>` :
    '<p class="small muted world-history-range">World Class 선정 기록 없음</p>';
  return range + legend + (history.timeline.length ?
    `<div class="world-history-grid">${history.timeline.map(({season,state,selection}) => {
      const label = season + " · " + labels[state] + (selection?.tier ? " · " + selection.tier : "");
      const inner = `<span>${escape(season)}</span><strong>${marks[state]}</strong>${selection?.tier ? `<small>${escape(selection.tier)}</small>` : ""}`;
      const attrs = `class="world-history-cell world-history-${state}" title="${escape(label)}" aria-label="${escape(label)}"`;
      return selection ? `<a ${attrs} href="${escape(seasonLink("world",season,selection.xi ? "xi" : "class"))}">${inner}</a>` : `<div ${attrs}>${inner}</div>`;
    }).join("")}</div>` : '<p class="empty">수록된 클럽 시즌 기록 없음</p>') +
    '<p class="small muted world-history-note">World Best XI는 World Class와 중복 집계될 수 있습니다. 선정 기록 없음은 개별 평가 완료 또는 미선정을 단정하지 않습니다. 월드컵은 별도 대회입니다.</p>';
}

function worldSelections(player, history) {
  const rows = [...history.selections.values()].sort((a,b) => b.season.localeCompare(a.season)).map(item => [
    `<a href="${escape(seasonLink("world",item.season,item.worldClass ? "class" : "xi"))}">${escape(item.season)}</a>`,
    teamMarkup(item.club,item.season),tierBadge(item.tier),escape(item.position),escape(item.rank),
    escape([item.worldClass ? "World Class" : null,item.xi ? "World Best XI · " + item.xi : null].filter(Boolean).join(" · "))
  ]);
  return section("World Class History", worldTimeline(history) + (rows.length ? gridTable(["시즌","구단","티어","주 포지션","순위","선정"],rows) : ""));
}

async function profile() {
  const [player] = await Promise.all([loadPlayer(params.get("id"),params.get("from")),loadEmblems(),loadPhotos()]);
  if (!player) { content.innerHTML = heading("선수 기록 없음","선수 데이터베이스에서 이름을 검색할 수 있습니다.") + '<a class="pill" href="./players.html">Player Database</a>'; return; }
  const label = originalLabel(player.nameOriginal);
  const world = worldHistory(player);
  const teams = careerClubs(player,player.records,true);
  const peak = player.records.filter(r => r.tier).reduce((best,row) => Math.min(best,tiers.indexOf(row.tier)),Infinity);
  const compare = new URLSearchParams({p1:player.id});
  document.title = label + " · Football Archive";
  content.innerHTML = `<header class="panel profile-header">${playerPhoto(player.id,{eager:true})}<div><h1>${escape(label)}</h1>
      ${photoCredit(player.id)}<p class="muted">${escape(player.born)} · ${playerNationality(player)} · ${escape(player.primary)}</p>
      ${player.birthCountry ? `<p class="small muted">출생 국가 ${nationality(player.birthCountry)}</p>` : ""}
      
      <div class="pills"><a class="pill" data-profile-compare href="./compare.html?${compare}">비교에 추가</a>${player.hallOfFame ? '<a class="pill" href="./hall-of-fame.html">Hall of Fame</a>' : ""}</div>
    </div>${worldSummary(world)}</header>` + worldSelections(player,world) +
    (player.nationalTeams.length ? section("국가대표팀", player.nationalTeams.map(nationality).join(" · ")) : "") +
    (teams.length ? section("소속 구단", '<div class="participant-grid">' + clubsMarkup(teams) + "</div>" +
      (player.clubCareer?.source ? '<p><a href="' + escape(player.clubCareer.source) + '">확인한 커리어 출처</a></p>' : "")) : "") +
    (player.records.length ? section("수록 커리어", `<p class="muted small">Football Archive에 수록된 시즌과 대회 기록</p>
      <label class="inline-control">대회 <select id="profile-competition">${competitionOptions(player.records)}</select></label>
      <div id="profile-career"></div>`) : "") +
    (Number.isFinite(peak) && peak >= 0 ? section("최고 티어 시즌", '<div class="pills">' + player.records.filter(r => r.tier === tiers[peak]).map(r =>
      `<a class="pill" href="${escape(seasonLink(r.competition,r.season))}">${escape(recordLabel(r))} · ${escape(teamName({id:r.teamId,name:r.team,nameKo:r.teamKo}))}</a>`).join("") + "</div>") : "") + earlyCareer(player);
  const filter = document.getElementById("profile-competition");
  const draw = () => {
    const rows = recordIndex(player,filter.value);
    document.getElementById("profile-career").innerHTML = careerTimeline(rows) + careerTable(rows,{world});
  };
  if (filter) { filter.addEventListener("change",draw); draw(); }

  const compareLink = content.querySelector("[data-profile-compare]");
  import("./manager-data.mjs?v=20261205-stability").then(async ({loadManagerMaster,managerLink}) => {
    const managers = await loadManagerMaster();
    const links = Object.entries(managers).filter(([,manager]) => manager.playerId === player.id)
      .map(([id]) => `<a class="pill" href="${escape(managerLink(id))}">감독 프로필</a>`).join("");
    if (links) compareLink.insertAdjacentHTML("afterend",links);
  }).catch(() => {});
}

const compareState = Array.from({length:4}, (_,i) => ({
  player:null,id:params.get("p" + (i+1)),competition:params.get("c" + (i+1)) || "all",
  record:params.get("s" + (i+1)) || "career", version:0
}));
let compareCount = Math.max(2,...compareState.map((entry,i) => entry.id ? i+1 : 0));
const selectedRecord = entry => entry.player?.records.find(row => recordKey(row) === entry.record);

function compareControl(entry, i) {
  const player = entry.player;
  const record = selectedRecord(entry);
  return `<section class="panel compare-slot" data-slot="${i}"><div class="section-heading"><h2>선수 ${i+1}</h2>
    ${i >= 2 ? '<button type="button" class="pill" data-remove>제거</button>' : ""}</div>
    ${player ? `<div class="compare-person">${imageOrPlaceholder(player)}<a href="${escape(profileLink(player.id))}">${escape(originalLabel(player.nameOriginal))}</a></div>` : ""}
    <label>선수 선택<input type="search" data-find placeholder="선수 이름 검색" autocomplete="off"></label><div class="compare-suggestions" aria-live="polite"></div>
    ${player ? `<label>대회<select data-competition>${competitionOptions(player.records,entry.competition)}</select></label>
    <label>기록 범위<select data-record>${option("career","수록 커리어",entry.record)}
    ${recordIndex(player,entry.competition).map(r => option(recordKey(r),recordLabel(r) + " · " + teamName({id:r.teamId,name:r.team,nameKo:r.teamKo}),entry.record)).join("")}</select></label>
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

function earlyCareer(player) {
  const history = player.earlyCareer;
  if (!history) return "";
  const rows = history.spells.map(s => [escape(s.from + "–" + s.through),
    teamMarkup({name:s.clubPage},s.from) + (s.loan ? " · 임대" : ""), escape(s.caps), escape(s.goals)]);
  const seasons = history.seasons || [];
  return section("1999–00 이전 커리어", '<p class="muted small">1999년 이전에 시작한 성인 구단 경력입니다. 출전·득점은 표시된 소속 기간 전체의 리그 기록입니다.</p>' +
    gridTable(["소속 기간","구단","리그 출전","리그 득점"],rows) +
    (seasons.length ? '<details><summary>평가 시작 전 시즌별 리그 기록</summary>' + gridTable(["시즌","구단","출전","득점"],
      seasons.map(r => [escape(r.season),teamMarkup({name:r.club},r.season),escape(r.appearances),escape(r.goals)])) + "</details>" : "") +
    '<a class="small" href="' + escape(history.source) + '" target="_blank" rel="noopener noreferrer">커리어 출처</a>');
}

function clubsMarkup(clubs) {
  return clubs.map(club => {
    const href = canonicalClub({id:club.id})?.seasonIds ? './clubs.html?id=' + encodeURIComponent(club.id) : null;
    const caption = href ? '<a href="' + href + '">' + club.label + '</a>' : club.label;
    return '<span class="career-club" data-club-id="' + escape(club.id) + '">' + caption +
      (club.history.length ? '<small>확인 기간 ' + escape(club.history.join(", ")) + '</small>' : "") +
      (club.observed.length ? '<small>아카이브 ' + escape(club.observed.join(", ")) + '</small>' : "") + '</span>';
  }).join("");
}

function careerSummary(entry) {
  const player = entry.player, records = recordIndex(player,entry.competition);
  const all = entry.competition === "all";
  const years = new Set(records.filter(r => r.competition !== "worldcup").map(r => r.season));
  if (all) for (const s of player.selections) years.add(s.season);
  const cups = [...new Set(records.filter(r => r.competition === "worldcup").map(r => r.season))].sort();
  const periods = [...years].sort();
  const clubsHtml = clubsMarkup(careerClubs(player,records,all));
  const totalXI = comps => new Set(records.filter(r => r.xi && comps.includes(r.competition)).map(r => r.competition + r.season)).size;
  const selections = player.selections.filter(s => all || years.has(s.season));
  const sel = selections.filter(s => s.worldClass);
  const peak = tiers.find(t => sel.some(s => s.tier === t));
  return {
    "국적":playerNationality(player),"생년월일":escape(player.born),"주요 소속팀":clubsHtml || "—",
    "국가대표팀":player.nationalTeams.map(nationality).join(" · ") || "—","주 포지션":escape(player.primary),
    "수록 시즌 범위":escape([periods.length && [...new Set([periods[0],periods.at(-1)])].join(" ~ "),
      cups.length && "월드컵 " + cups.join(", ")].filter(Boolean).join(" · ") || null),
    "수록 시즌 수":periods.length + "시즌" + (cups.length ? " · 월드컵 " + cups.length + "대회" : ""),
    "최고 World 티어":tierBadge(peak),"World Class":sel.length + "시즌","World Best XI":selections.filter(s => s.xi).length + "시즌",
    "국내 리그 Best XI":totalXI(["laliga","seriea","premierleague","bundesliga","ligue1"]),
    "유럽대항전 Best XI":totalXI(["ucl","uel","uecl"]),"월드컵 Best XI":totalXI(["worldcup"]),
    "Hall of Fame":player.hallOfFame ? "헌액" : "미헌액"
  };
}

function compareResults() {
  const entries = compareState.slice(0,compareCount).filter(e => e.player);
  if (entries.length < 2) return '<p class="empty">비교할 선수를 두 명 이상 선택하세요.</p>';
  const careers = entries.filter(e => !selectedRecord(e)), singles = entries.filter(selectedRecord);
  function matrix(title,group,details) {
    const keys = [...new Set(details.flatMap(Object.keys))];
    return section(title,gridTable(["비교 항목",...group.map(e => originalLabel(e.player.nameOriginal))],
      keys.map(k => [escape(k),...details.map(d => d[k] ?? "—")]),{sortable:false}));
  }
  let html = careers.length && singles.length ? matrix("비교 범위",entries,entries.map(e => ({
    "기록":selectedRecord(e) ? escape(recordLabel(selectedRecord(e))) : "수록 커리어"
  }))) : "";
  if (careers.length) html += matrix("수록 커리어 비교",careers,careers.map(careerSummary));
  if (singles.length) html += matrix("단일 시즌 비교",singles,singles.map(e => {
    const r = selectedRecord(e);
    return {"시즌 · 대회":escape(recordLabel(r)),"소속팀":team(r),"나이":escape(r.age),"주 포지션":escape(r.position),
      "티어":tierBadge(r.tier),"포지션 순위":escape(r.rank),...Object.fromEntries(Object.entries(statFields)
        .filter(([key]) => r.stats[key] != null).map(([key,label]) => [label,escape(r.stats[key])])),
      "대회 선정 이력":escape(achievement(r)),"World Class":e.player.selections.some(s => s.season === r.season && s.worldClass) ? "선정" : "—",
      "World Best XI":e.player.selections.some(s => s.season === r.season && s.xi) ? "선정" : "—"};
  }));
  return html + careers.map(e => {
    const records = recordIndex(e.player,e.competition);
    return section(originalLabel(e.player.nameOriginal),careerTimeline(records) + careerTable(records,{withSource:false}));
  }).join("");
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
  const hasSelectedPlayers = compareState.some(entry => entry.id);
  await Promise.all([hasSelectedPlayers && loadEmblems(),hasSelectedPlayers && loadPhotos(),...compareState.map(async e => {
    if (!e.id) return;
    try { e.player = await loadPlayer(e.id); } catch { e.player = null; }
    if (!e.player) return;
    e.id = e.player.id;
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
      const searchData = await loadDirectory();
      if (entry.version !== version || !output.isConnected) return;
      const matches = directorySearch(searchData,query,"all",8);
      output.innerHTML = matches.length ? matches.map(([id,ko,name,born]) => `<button type="button" data-select-player="${escape(id)}">
        <strong>${escape(originalLabel(name))}</strong> <small> ${escape(born?.slice(0,4))}</small></button>`).join("") :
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
      const [player] = await Promise.all([loadPlayer(id),loadEmblems(),loadPhotos()]);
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
