import {escape,gridTable} from "./archive.mjs?v=20261203-r2";
import {loadManagerAssessments,loadManagerMaster,managerHonors,managerLink} from "./manager-data.mjs?v=20261203-r2";
import {assessmentContext,managerName,managerTierBadge,renderManagerAward} from "./manager-season.mjs?v=20261203-r2";
import {teamMarkup} from "./season.mjs?v=20261203-r2";

const team = (id,season) => teamMarkup({id},season);
const label = (master,id) => '<a href="' + managerLink(id) + '">' + escape(managerName(master[id])) + "</a>";

export async function mountWorldManagers(root,season,{awardOnly = false} = {}) {
  try {
    const [{world},master] = await Promise.all([loadManagerAssessments(),loadManagerMaster()]);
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
    root.innerHTML = '<section class="panel manager-compact">' +
      gridTable(["순위","감독","구단","티어"],edition.rankings.map(row => [
        row.rank,label(master,row.id),team(row.team,season),managerTierBadge(row.tier)
       ])) + '<details class="manager-context"><summary>평가 범위 및 검수 상태</summary><p class="muted small">' + escape(assessmentContext(edition.context)) + '</p></details></section><div data-world-manager-award></div>';
    renderManagerAward(root.querySelector("[data-world-manager-award]"),edition,master,id => team(id,season),"World Best Manager");
  } catch {
    if (root.isConnected) root.textContent = "세계 감독 평가를 불러올 수 없습니다.";
  }
}

export async function mountManagerHall(root) {
  const [{world},master] = await Promise.all([loadManagerAssessments(),loadManagerMaster()]);
  const inducted = managerHonors(world);
  root.innerHTML = inducted.length ? gridTable(["감독","선정 시즌 수","World Best Manager","선정 기록"],inducted.map(row => [
    label(master,row.id),row.seasons.length,row.bestManager,row.seasons.map(item =>
      '<a href="./world.html?view=managers&amp;season=' + encodeURIComponent(item.season) + '">' +
      escape(item.season) + '</a> ' + team(item.team,item.season) + " " + managerTierBadge(item.tier)).join("<br>")
  ])) : '<p class="empty">확정 World Class Manager 평가가 5시즌 이상인 감독이 없습니다.</p>';
}
