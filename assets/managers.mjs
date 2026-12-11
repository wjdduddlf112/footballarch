import {competitions,escape,gridTable,normalizeName,normalizeTier,profileLink,originalLabel} from "./archive.mjs?v=20261205-stability";
import {canonicalClub,loadEmblems,nationality,nationalityName,teamName} from "./emblems.mjs?v=20261205-stability";
import {loadManagerAssessments,loadManagerDirectory,loadManagerMaster,managerHonors,managerLink,managerNameMatches,managerSearchRows} from "./manager-data.mjs?v=20261205-stability";
import {teamMarkup} from "./season.mjs?v=20261205-stability";
import {assessmentDetails,managerTierBadge,managerNameMarkup,managerKoreanName,managerKoreanSubtitle} from "./manager-season.mjs?v=20261205-stability";

const content = document.getElementById("manager-content");
const params = new URLSearchParams(location.search);
const displayName = manager => originalLabel(manager.nameOriginal);
const heading = (name,details = "") => `<header class="pagehead"><div><h1>${escape(name)}</h1>${details}</div></header>`;
const panel = (title,body) => `<section class="panel"><h2>${escape(title)}</h2>${body}</section>`;
const clubLabel = row => row.teamType === "national" ? nationalityName(row.team) : teamName(canonicalClub({id:row.team}));
const clubLink = id => "./clubs.html?id=" + encodeURIComponent(id);
const team = row => row.teamType === "national" ? nationality(row.team) :
  `<a href="${clubLink(row.team)}">${teamMarkup({id:row.team},row.season)}</a>`;
const percent = n => (100*n).toFixed(1) + "%";
const stats = row => [row.matches,row.w,row.d,row.l,row.gf,row.ga,percent(row.winRate),row.pointsPerGame.toFixed(2)].map(escape);
const statHeaders = ["경기","승","무","패","득점","실점","승률","경기당 승점"];
const method = '<p class="muted small">연장전 스코어는 포함합니다. 승부차기는 무승부와 별개로 기록합니다. 컵대회의 경기당 승점은 3–1–0 환산값입니다.</p>';
const sourceLink = (url,text) => /^https:\/\//.test(url || "") ?
  `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(text)}</a>` : escape(text);

function profile(manager,index,world,hallOfFameSnapshot) {
  const portrait = manager.portrait;
  const photo = portrait?.image?.startsWith("./assets/") ?
    `<img class="player-photo" src="${escape(portrait.image)}" width="120" height="120" fetchpriority="high" decoding="async" alt="" data-image-fallback="">` :
    '<span class="player-photo photo-placeholder" aria-label="등록 사진 없음"></span>';
  const details = `<div class="profile-header">${photo}<div>
    <p class="muted">${escape(manager.born)} · ${manager.nationalities.map(nationality).join(" · ") || "—"}</p>
    ${portrait ? sourceLink(portrait.source,(portrait.playerPortrait ? "선수 프로필 사진 · " : "") + portrait.credit + " · " + portrait.license) : ""}
    <p><a href="./managers.html?view=compare&amp;a=${encodeURIComponent(manager.id)}">감독 비교</a>
    ${manager.playerId ? ` · <a href="${escape(profileLink(manager.playerId))}">선수 프로필</a>` : ""}</p></div></div>`;
  const table = gridTable(["시즌 · 대회","팀","경기 확인 기간","경기","승","무","패","득점","실점","티어","순위"],manager.records.map(row => [
    escape(row.season + " · " + competitions[row.competition]),
    team(row),escape(row.firstMatch + " – " + row.lastMatch),...stats(row).slice(0,6),
    managerTierBadge(row.assessment?.tier),escape(row.assessment?.rank)
  ]));
  const source = [...new Set(manager.records.map(row => index.editions[row.competition+"-"+row.season].source.url))];
  const credits = source.map(url => {
    const edition = Object.values(index.editions).find(e => e.source.url === url);
    return `<li>${sourceLink(url,edition.source.credit)} · ${sourceLink(edition.source.license,"이용 조건")}</li>`;
  }).join("");
  const appointments = [...(manager.appointments || [])].sort((a,b) => b.start.localeCompare(a.start));
  const terms = appointments.length ? panel("확인된 부임·퇴임",gridTable(["팀","부임","퇴임","유형","출처"],appointments.map(term => [
    term.teamType === "national" ? nationality(term.team) : teamMarkup({id:term.team},null,{date:term.start}),
    escape(term.start),escape(term.end),term.role === "caretaker" ? "임시" : "정식",sourceLink(term.source,"기록")
  ]))) : "";
  const ranked = Object.entries(world).flatMap(([season,entry]) => entry.rankings
    .filter(row => row.id === manager.id).map(row => ({...row,season})));
  const inducted = (hallOfFameSnapshot?.records ?? managerHonors(world,{includeDrafts:true})).find(row => row.id === manager.id);
  const worldHonors = ranked.length ? panel("World Managers",gridTable(["시즌","구단","티어","순위","수상"],ranked.map(row => [
    escape(row.season),team({...row,teamType:"club"}),managerTierBadge(row.tier),row.rank,
    row.bestManager ? "World Best Manager" : "—"
  ])) + (inducted ? '<p><a href="./hall-of-fame.html?view=managers">Manager Hall of Fame</a></p>' : "")) : "";
  const evidenceRows = [
    ...manager.records.filter(row => row.assessment).map(row => ({season:row.season,competition:competitions[row.competition],team:clubLabel(row),evaluation:row.assessment})),
    ...ranked.map(row => ({season:row.season,competition:"World Managers",team:clubLabel({...row,teamType:"club"}),evaluation:row}))
  ];
  const evidence = evidenceRows.length ? panel("시즌별 평가 근거",'<div class="manager-evidence-list">' + evidenceRows.map(row =>
    `<details class="manager-evaluation"><summary><span>${escape(row.season)} · ${escape(row.competition)} · ${escape(row.team)}</span>${managerTierBadge(row.evaluation.tier)}${row.evaluation.bestManager ? '<span class="manager-award-label">Best Manager</span>' : ""}</summary>${assessmentDetails(row.evaluation)}</details>`
  ).join("") + "</div>") : "";
  content.innerHTML = heading(displayName(manager),managerKoreanSubtitle(manager) + details) +
    terms + panel("감독 경력",'<div class="manager-compact">' + method + table + "</div>") + worldHonors + evidence +
    panel("자료 출처","<ul>" + credits + manager.sources.map(url => "<li>" + sourceLink(url,"감독 자료") + "</li>").join("") + "</ul>");
}

function option(value,label,selected) {
  return `<option value="${escape(value)}"${selected === value ? " selected" : ""}>${escape(label)}</option>`;
}

function directory(managers) {
  const all = managers.flatMap(item => item.records);
  const unique = items => [...new Set(items)];
  const field = (name,label,values) => `<label>${label}<select name="${name}">${option("","전체","")}${values.map(([value,label]) =>
    option(value,label,name === "tier" ? normalizeTier(params.get(name)) : params.get(name))).join("")}</select></label>`;
  const values = (list,display = value => value) => unique(list).sort().map(value => [value,display(value)]);
  content.innerHTML = heading("감독 데이터베이스") + panel("감독 검색",
    `<div class="toolbar archive-toolbar"><label>이름<input name="q" type="search" value="${escape(params.get("q") || "")}"></label>
    ${field("nation","국적",values(managers.flatMap(m => m.nationalities),nationalityName))}
    ${field("club","팀",[...new Map(all.map(row => [row.team,row]))].map(([id,row]) => [id,clubLabel(row)]).sort((a,b) => a[1].localeCompare(b[1],"ko")))}
    ${field("season","시즌",values(all.map(row => row.season)).reverse())}
    ${field("competition","대회",values(all.map(row => row.competition),name => competitions[name]))}
    ${field("tier","티어",values(all.map(row => normalizeTier(row.assessment?.tier)).filter(Boolean)))}</div>
    <div id="manager-results" aria-live="polite"></div><p><a href="./managers.html?view=compare">감독 비교</a></p>`);
  const controls = content.querySelector(".archive-toolbar");
  const result = content.querySelector("#manager-results");
  const countries = new Map();
  const countryMarkup = name => {
    if (!countries.has(name)) countries.set(name,nationality(name));
    return countries.get(name);
  };
  const row = manager => {
    // Prepare the normalized name alongside the row, before a typical first query.
    managerNameMatches(manager,"");
    return [managerNameMarkup(manager,manager.id),
      manager.nationalities.map(countryMarkup).join(" · ") || "—",escape(manager.records.length)];
  };
  function renderRows(candidates) {
    const headings = ["감독","국적","수록 팀·대회 기록"];
    const batchSize = 24;
    result.innerHTML = `<p class="muted small">${candidates.length}명</p>` +
      (candidates.length ? gridTable(headings,[]) : '<p class="empty">검색 결과 없음</p>');
    content.setAttribute("aria-busy","false");
    const table = result.querySelector("table");
    if (!table) return;

    // Row groups are visually contained off screen. Explicit roles retain the
    // native table relationships in browsers that infer semantics from CSS.
    table.setAttribute("role","table");
    table.tHead.setAttribute("role","rowgroup");
    const header = table.tHead.rows[0];
    header.setAttribute("role","row");
    for (const cell of header.cells) cell.setAttribute("role","columnheader");

    function makeRows(group) {
      const html = group.map(manager => '<tr role="row">' + row(manager).map(cell =>
        '<td role="cell">' + cell + "</td>").join("") + "</tr>").join("");
      return `<tbody role="rowgroup" style="--manager-group-height:${group.length * 45}px">${html}</tbody>`;
    }

    const first = candidates.slice(0,batchSize);
    table.tBodies[0].outerHTML = makeRows(first);
    if (candidates.length <= batchSize) return;

    table.setAttribute("aria-busy","true");
    let offset = batchSize;
    function appendRows() {
      if (!table.isConnected) return;
      table.insertAdjacentHTML("beforeend",makeRows(candidates.slice(offset,offset+batchSize)));
      offset += batchSize;
      if (offset < candidates.length) requestAnimationFrame(appendRows);
      else {
        table.removeAttribute("aria-busy");
        table.dispatchEvent(new Event("datagrid:rows-ready",{bubbles:true}));
      }
    }
    requestAnimationFrame(appendRows);
  }

  const render = () => {
    const filter = Object.fromEntries([...controls.querySelectorAll("input,select")].map(el => [el.name,el.value]));
    const query = normalizeName(filter.q);
    const candidates = managers.filter(manager =>
      (!query || managerNameMatches(manager,query)) &&
      (!filter.nation || manager.nationalities.includes(filter.nation)) && manager.records.some(row =>
        (!filter.club || row.team === filter.club) && (!filter.season || row.season === filter.season) &&
        (!filter.competition || row.competition === filter.competition) &&
        (!filter.tier || normalizeTier(row.assessment?.tier) === normalizeTier(filter.tier))));
    renderRows(candidates);
  };
  controls.addEventListener("input",render);
  requestAnimationFrame(render);
}

function comparison(managers,world) {
  const fields = ["a","b"];
  const byId = new Map(managers.map(manager => [manager.id,manager]));
  const options = option("","선택","") + managers.map(manager => {
    const korean = managerKoreanName(manager);
    return option(manager.id,displayName(manager) + (korean ? " (" + korean + ")" : ""));
  }).join("");
  content.innerHTML = heading("감독 비교") + panel("감독 선택",
    '<div class="toolbar archive-toolbar manager-compare-controls">' + fields.map((key,i) => `<label>감독 ${i+1}<select name="${key}">${options}</select></label>`).join("") +
      '</div><div id="manager-comparison" aria-live="polite"></div>');
  const selects = fields.map(key => {
    const select = content.querySelector(`[name=${key}]`);
    const id = params.get(key);
    if (byId.has(id)) select.value = id;
    return select;
  });
  const output = content.querySelector("#manager-comparison");
  const render = () => {
    const selected = selects.map(select => byId.get(select.value)).filter(Boolean);
    output.innerHTML = selected.length ? method + gridTable(["감독","시즌 · 대회","팀",...statHeaders,"티어","순위","수상"],
      selected.flatMap(manager => manager.records.map(row => [
        managerNameMarkup(manager,manager.id),
        escape(row.season + " · " + competitions[row.competition]),team(row),...stats(row),managerTierBadge(row.assessment?.tier),escape(row.assessment?.rank),row.assessment?.bestManager ? "Best Manager" : "—"
      ]))) + panel("World Managers",gridTable(["감독","시즌","구단","티어","순위","수상"],selected.flatMap(manager => Object.entries(world).flatMap(([season,entry]) => entry.rankings.filter(row => row.id === manager.id).map(row => [
        managerNameMarkup(manager,manager.id),escape(season),team({...row,season,teamType:"club"}),managerTierBadge(row.tier),row.rank,row.bestManager ? "World Best Manager" : "—"
      ]))))) : '<p class="empty">비교할 감독을 선택하세요.</p>';
  };
  content.querySelector(".archive-toolbar").addEventListener("change",render);
  render();
}

const managerId = params.get("id"), comparing = params.get("view") === "compare";
Promise.all([loadManagerMaster(),loadManagerDirectory(),comparing || managerId ? loadManagerAssessments() : null,loadEmblems()]).then(([master,index,assessments]) => {
  if (comparing) comparison(managerSearchRows(master,index.records),assessments.world);
  else if (params.has("id")) {
    const records = index.records[managerId];
    if (Object.hasOwn(master,managerId) && records?.length) profile({id:managerId,...master[managerId],records},index,assessments.world,assessments.hallOfFameSnapshot);
    else content.innerHTML = '<p class="empty">감독 기록을 찾을 수 없습니다.</p>';
  } else directory(managerSearchRows(master,index.records));
}).catch(() => { content.innerHTML = '<p class="empty">감독 기록을 불러올 수 없습니다.</p>'; }).finally(() => {
  if (comparing || params.has("id") || !content.querySelector("#manager-results")) content.setAttribute("aria-busy","false");
});
