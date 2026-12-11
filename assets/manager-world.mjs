import {escape,gridTable} from "./archive.mjs?v=20261205-stability";
import {loadManagerAssessments,loadManagerMaster,managerHonors,managerLink} from "./manager-data.mjs?v=20261205-stability";
import {managerNameMarkup,managerTierBadge,renderManagerAward,assessmentDetails,assessmentContext} from "./manager-season.mjs?v=20261205-stability";
import {teamMarkup} from "./season.mjs?v=20261205-stability";

const team = (id,season) => teamMarkup({id},season,{link:true});
const label = (master,id) => managerNameMarkup(master[id],id);

export function loadWorldManagerData() {
  return Promise.all([loadManagerAssessments(),loadManagerMaster()]);
}

export async function mountWorldManagers(root,season,{awardOnly = false} = {}) {
  try {
    const [{world},master] = await loadWorldManagerData();
    if (!root.isConnected) return;
    const edition = world[season];
    if (awardOnly) {
      renderManagerAward(root,edition,master,id => team(id,season),"World Best Manager");
      return;
    }
    if (!edition) {
      root.innerHTML = '<p class="empty">이 시즌에 확인된 세계 감독 평가가 없습니다.</p>';
      return;
    }
    const pending = [...(edition.held || []),...(edition.reviewPending || []).filter(row => typeof row === "object" && row.id)];
    const rankingTable = rows => gridTable(["순위","감독","구단","티어","평가 근거"],rows.map(row => [
      row.rank,label(master,row.id),team(row.team,season),managerTierBadge(row.tier),`<details><summary>근거</summary>${assessmentDetails(row)}</details>`
    ]));
    root.innerHTML = '<section class="panel manager-compact">' +
      `<p class="small muted">${edition.rankings.length}명 선정${edition.notSelected?.length ? " · "+edition.notSelected.length+"명 미선정" : ""}${pending.length ? " · "+pending.length+"명 보류" : ""}</p><p class="small muted">${escape(assessmentContext(edition.context))}</p>` +
      '<div data-world-selected>' + rankingTable(edition.rankings) + '</div>' +
      (edition.notSelected?.length ? `<details data-world-not-selected><summary>미선정 감독 ${edition.notSelected.length}명</summary>${rankingTable(edition.notSelected)}</details>` : "") +
      (pending.length ? `<details data-world-held><summary>평가 보류 ${pending.length}명</summary>${gridTable(["감독","구단","평가 보류 사유"],pending.map(row => [label(master,row.id),row.team ? team(row.team,season) : "—",assessmentDetails(row)]))}</details>` : "") +
      '</section><div data-world-manager-award></div>';
    renderManagerAward(root.querySelector("[data-world-manager-award]"),edition,master,id => team(id,season),"World Best Manager");
  } catch {
    if (root.isConnected) root.textContent = "세계 감독 평가를 불러올 수 없습니다.";
  }
}

export function mountManagerHall(root,[{world,hallOfFameSnapshot},master]) {
  const render = rows => rows.length ? gridTable(["감독","선정 시즌 수","S","A+","A","A-","World Best Manager","선정 기록"],rows.map(row => [
    label(master,row.id),row.seasons.length,row.tiers.S,row.tiers["A+"],row.tiers.A,row.tiers["A-"],row.bestManager,row.seasons.map(item =>
      '<a href="./world.html?view=managers&amp;season=' + encodeURIComponent(item.season) + '">' +
      escape(item.season) + '</a> ' + team(item.team,item.season) + " " + managerTierBadge(item.tier)).join("<br>")
  ])) : '<p class="empty">서로 다른 5시즌 이상 선정된 감독이 없습니다.</p>';
  root.innerHTML = '<h3>명예의 전당</h3>' + (hallOfFameSnapshot ? '<p class="small muted">기존 명예의 전당 보존 · 전 시즌 독립 평가 완료 후 갱신</p>' : "") + render(hallOfFameSnapshot?.records ?? managerHonors(world,{includeDrafts:true}));
}
