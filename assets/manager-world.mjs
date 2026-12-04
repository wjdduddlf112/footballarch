import {escape,gridTable} from "./archive.mjs?v=20261203-r5";
import {loadManagerAssessments,loadManagerMaster,managerHonors,managerLink} from "./manager-data.mjs?v=20261203-r5";
import {managerName,managerTierBadge,renderManagerAward,assessmentDetails} from "./manager-season.mjs?v=20261203-r5";
import {teamMarkup} from "./season.mjs?v=20261203-r5";

const team = (id,season) => teamMarkup({id},season,{link:true});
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
      `<p class="small muted">${edition.status === "approved" ? "확정 평가" : "잠정 평가"} · ${edition.rankings.length}명 선정${edition.notSelected?.length ? " · "+edition.notSelected.length+"명 미선정" : edition.reviewPending?.length ? " · "+edition.reviewPending.length+"명 추가 검토 대기" : ""}</p><p class="small muted">${escape(edition.context)}</p>` +
      gridTable(["순위","감독","구단","티어","평가 근거"],edition.rankings.map(row => [
        row.rank,label(master,row.id),team(row.team,season),managerTierBadge(row.tier),`<details><summary>근거</summary>${assessmentDetails(row)}</details>`
       ])) + '</section><div data-world-manager-award></div>';
    renderManagerAward(root.querySelector("[data-world-manager-award]"),edition,master,id => team(id,season),"World Best Manager");
  } catch {
    if (root.isConnected) root.textContent = "세계 감독 평가를 불러올 수 없습니다.";
  }
}

export async function mountManagerHall(root) {
  const [{world},master] = await Promise.all([loadManagerAssessments(),loadManagerMaster()]);
  const render = rows => rows.length ? gridTable(["감독","선정 시즌 수","S","A+","A","A-","World Best Manager","선정 기록"],rows.map(row => [
    label(master,row.id),row.seasons.length,row.tiers.S,row.tiers["A+"],row.tiers.A,row.tiers["A-"],row.bestManager,row.seasons.map(item =>
      '<a href="./world.html?view=managers&amp;season=' + encodeURIComponent(item.season) + '">' +
      escape(item.season) + '</a> ' + team(item.team,item.season) + " " + managerTierBadge(item.tier) +
      (item.status === "draft_unapproved" ? " (잠정)" : "")).join("<br>")
  ])) : '<p class="empty">서로 다른 5시즌 이상 선정된 감독이 없습니다.</p>';
  root.innerHTML = '<h3>확정 명예의 전당</h3>' + render(managerHonors(world)) +
    '<h3>잠정 명예의 전당 (확정·잠정 합산)</h3><p class="small muted">잠정 선정은 사용자 승인 또는 확정 평가가 아닙니다.</p>' +
    render(managerHonors(world,{includeDrafts:true}));
}
