import {escape,gridTable,tierBadge} from "./archive.mjs";
import {loadManagerAssessments,loadManagerMaster,managerHonors,managerLink} from "./manager-data.mjs";
import {assessmentDetails,awardStatus,managerName,renderManagerAward} from "./manager-season.mjs";
import {teamMarkup} from "./season.mjs";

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
    root.innerHTML = '<section class="panel"><p class="small muted">' + escape(edition.context) + '</p>' +
      gridTable(["순위","감독","구단","티어","판정","근거"],edition.rankings.map(row => [
        row.rank,label(master,row.id),team(row.team,season),tierBadge(row.tier),
        escape(awardStatus[row.status]),assessmentDetails(row)
      ])) + '</section><div data-world-manager-award></div>';
    renderManagerAward(root.querySelector("[data-world-manager-award]"),edition,master,id => team(id,season),"World Best Manager");
  } catch {
    if (root.isConnected && !awardOnly) root.textContent = "세계 감독 평가를 불러올 수 없습니다.";
  }
}

export async function mountManagerHall(root) {
  const [{world},master] = await Promise.all([loadManagerAssessments(),loadManagerMaster()]);
  const inducted = managerHonors(world);
  root.innerHTML = inducted.length ? gridTable(["감독","선정 시즌 수","World Best Manager","선정 기록"],inducted.map(row => [
    label(master,row.id),row.seasons.length,row.bestManager,row.seasons.map(item =>
      '<a href="./world.html?view=managers&amp;season=' + encodeURIComponent(item.season) + '">' +
      escape(item.season) + '</a> ' + team(item.team,item.season) + " " + tierBadge(item.tier)).join("<br>")
  ])) : '<p class="empty">확정 World Class Manager 평가가 5시즌 이상인 감독이 없습니다.</p>';
}
