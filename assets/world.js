import {readJson} from "./json-data.mjs?v=20261205-perf";
import {escape, gridTable, normalizeName, pitch, positions, profileLink, seasonLink, tierBadge, originalLabel} from "./archive.mjs?v=20261205-stability";
import {crest, loadEmblems, teamName} from "./emblems.mjs?v=20261205-stability";
import {teamMarkup} from "./season.mjs?v=20261205-stability";

const content = document.getElementById("world-content");
const showContent = html => {
  content.innerHTML = html;
  content.setAttribute("aria-busy","false");
};
const selector = document.getElementById("world-season");
const seasonButtons = [...document.querySelectorAll("[data-world-season-step]")];
let availableSeasons = [];
let db, teams, season, view, position = "ALL";
let worldClassReview, worldClassReview2, worldClassReview3;
const club = label => teams[normalizeName(label)] || {id:label,name:label};
const team = label => teamMarkup(club(label), season,{link:true});
const person = id => db.players[id] || {};
const name = id => {
  const player = person(id);
  return `<a class="player-link" href="${escape(profileLink(id,"world"))}">${escape(originalLabel(player.nameOriginal))}</a>`;
};
let teamRequest;
function loadTeams() {
  teamRequest ||= readJson("./data/players/world-teams.json").then(value => { teams = value; }).catch(error => {
    teamRequest = null;
    throw error;
  });
  return teamRequest;
}

function loadManagers(target,selectedSeason,options) {
  import("./manager-world.mjs?v=20261209-tier").then(({mountWorldManagers}) => {
    if (target.isConnected) return mountWorldManagers(target,selectedSeason,options);
  }).catch(() => { target.textContent = "세계 감독 평가를 불러올 수 없습니다."; }).finally(() => {
    if (target.isConnected) content.setAttribute("aria-busy","false");
  });
}

function route() {
  const query = new URLSearchParams(location.search);
  season = Object.hasOwn(db.seasons,query.get("season")) ? query.get("season") : Object.keys(db.seasons).sort().at(-1);
  view = ["xi","managers"].includes(query.get("view")) ? query.get("view") : "class";
  draw();
}

function navigate(nextSeason, nextView) {
  history.pushState(null,"",seasonLink("world",nextSeason,nextView));
  route();
}

function draw() {
  const {worldClass,bestXi,candidates} = db.seasons[season];
  selector.value = season;
  const seasonIndex = availableSeasons.indexOf(season);
  for (const button of seasonButtons) {
    const target = availableSeasons[seasonIndex + Number(button.dataset.worldSeasonStep)];
    button.disabled = !target;
    button.title = (Number(button.dataset.worldSeasonStep) < 0 ? "이전 시즌" : "다음 시즌") + (target ? " · " + target : "");
  }
  document.getElementById("world-heading").textContent = ({class:"World Class",xi:"World Best XI",managers:"World Class Manager"})[view];
  document.getElementById("world-subtitle").textContent = season.replace("-","–") + (view === "managers" ? " · 클럽 감독 평가" : " · 단일 시즌 평가");
  document.querySelectorAll("[data-world-tab]").forEach(button => {
    const active = button.dataset.worldTab === view;
    button.classList.toggle("active",active);
    button.setAttribute("aria-pressed",String(active));
  });
  if (view === "managers") {
    content.innerHTML = '<div data-world-managers><p class="empty">감독 평가를 불러오는 중입니다.</p></div>';
    loadManagers(content.firstElementChild,season);
    return;
  }
  if (!teams) {
    content.innerHTML = '<p class="empty">세계 선수 기록을 불러오는 중입니다.</p>';
    const placeholder = content.firstElementChild;
    loadTeams().then(() => { if (placeholder.isConnected) draw(); }).catch(() => {
      if (placeholder.isConnected) showContent('<p class="empty">세계 선수 기록을 불러올 수 없습니다.</p>');
    });
    return;
  }
  if (view === "xi") {
    const tier = new Map([...(candidates || []).map(row => [row.playerId,row.worldTier]),...worldClass.rankings.map(row => [row.playerId,row.tier])]);
    const slots = bestXi.slots.map(row => {
      const p = person(row.playerId), c = club(row.club);
      return {...row,label:row.slot || row.position,name:originalLabel(p.nameOriginal),
        team:teamName(c),tier:tier.get(row.playerId),crest:crest(c,season),href:profileLink(row.playerId,"world")};
    });
    showContent(`<section class="panel season-best-xi"><div class="section-heading"><h2>World Best XI</h2>
      <span class="formation-label">${escape(bestXi.formation)}</span></div><div class="xi-stage"><div class="xi-stage-spacer" aria-hidden="true"></div><div class="xi-stage-pitch">${pitch(bestXi.formation,slots)}</div><aside class="xi-manager" data-world-manager-award aria-label="World Best Manager"><p class="small muted">감독 선정 기록 조회 중</p></aside></div>
      ${slots.length ? `<div class="xi-detail-list"><h3>Best XI 선수 기록</h3>${gridTable(["전술 위치","주 포지션","선수","구단","세계 티어"],
        slots.map(slot => [escape(slot.label),escape(slot.primaryPosition),name(slot.playerId),team(slot.club),tierBadge(slot.tier)]))}</div>` : ""}</section>`);
    loadManagers(content.querySelector("[data-world-manager-award]"),season,{awardOnly:true});
    return;
  }
  const review = worldClassReview?.seasons?.[season] ?? worldClassReview2?.seasons?.[season] ?? worldClassReview3?.seasons?.[season];
  const classRankings = review?.rankings ?? worldClass.rankings;
  const className = row => review
    ? (db.players[row.playerId] ? name(row.playerId) : escape(originalLabel(row.nameOriginal)))
    : name(row.playerId);
  const classBorn = row => review ? row.born : person(row.playerId).born;
  const reviewNotice = review ? '<p class="small muted">독립 평가 단계별 반영 · World Class만 갱신 · Best XI 및 명예의 전당은 기존 자료 유지</p>' : '';
  const controls = `<div class="pills world-filter" aria-label="포지션 필터">${["ALL",...positions].map(pos =>
    `<button type="button" class="pill ${pos === position ? "active" : ""}" data-world-pos="${pos}" aria-pressed="${pos === position}">${pos === "ALL" ? "전체" : pos}</button>`).join("")}</div>`;
  const groups = (position === "ALL" ? positions : [position]).map(pos => {
    const rows = classRankings.filter(v => v.position === pos).sort((a,b) => a.rank - b.rank);
    return !rows.length ? "" : `<section class="panel"><h2>${pos}</h2>${gridTable(["순위","선수","세계 티어","구단","생년월일"],
      rows.map(row => [escape(row.rank),className(row),tierBadge(row.tier),team(row.club),escape(classBorn(row) ?? "—")]),{fixed:true})}</section>`;
  }).join("");
  showContent(reviewNotice + controls + (groups || '<p class="empty">선정 기록 없음</p>'));
}

try {
  const managerView = new URLSearchParams(location.search).get("view") === "managers";
  // A manager deep link can fetch its data alongside the season selector.
  if (managerView) import("./manager-world.mjs?v=20261209-tier").then(({loadWorldManagerData}) => loadWorldManagerData()).catch(() => {});
  [db, worldClassReview, worldClassReview2, worldClassReview3] = await Promise.all([readJson("./data/world-index.json"),readJson("./data/world-class-review.json").catch(() => null),readJson("./data/world-class-review-2.json").catch(() => null),readJson("./data/world-class-review-3.json").catch(() => null),managerView || loadTeams(),loadEmblems()]);
  if (worldClassReview?.schema !== "football-archive-world-class-review-v1") worldClassReview = null;
  if (worldClassReview2?.schema !== "football-archive-world-class-review-v1") worldClassReview2 = null;
  if (worldClassReview3?.schema !== "football-archive-world-class-review-v1") worldClassReview3 = null;
  availableSeasons = Object.keys(db.seasons).sort();
  selector.innerHTML = availableSeasons.slice().reverse().map(s => `<option value="${escape(s)}">${escape(s.replace("-","–"))}</option>`).join("");
  selector.addEventListener("change",() => navigate(selector.value,view));
  for (const button of seasonButtons) button.addEventListener("click",() => {
    const target = availableSeasons[availableSeasons.indexOf(season) + Number(button.dataset.worldSeasonStep)];
    if (target) navigate(target,view);
  });
  document.querySelectorAll("[data-world-tab]").forEach(button => button.addEventListener("click",() => navigate(season,button.dataset.worldTab)));
  content.addEventListener("click",event => {
    const button = event.target.closest("[data-world-pos]");
    if (button) {
      position = button.dataset.worldPos;
      draw();
      content.querySelector('[data-world-pos="' + position + '"]')?.focus();
    }
  });
  window.addEventListener("popstate",route);
  route();
} catch (error) {
  showContent('<p class="empty">세계 선수 기록을 불러올 수 없습니다.</p>');
  console.error(error);
}
