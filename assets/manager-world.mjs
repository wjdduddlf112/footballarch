import {escape,gridTable} from "./archive.mjs?v=20261205-stability";
import {loadManagerAssessments,loadManagerMaster,managerHonors,managerLink} from "./manager-data.mjs?v=20261205-stability";
import {managerNameMarkup,managerTierBadge,renderManagerAward,assessmentDetails,assessmentContext} from "./manager-season.mjs?v=20261205-stability";
import {teamMarkup} from "./season.mjs?v=20261205-stability";
import {canonicalClub,clubParts,teamName} from "./emblems.mjs?v=20261205-stability";
import {compareHallTierCounts,hallTierCount,bindHallDialog} from "./hall-of-fame.mjs?v=20261212-hof-ui";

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

export function mountManagerHall(root,[{world},master]) {
  const rows = managerHonors(world,{includeDrafts:true}).sort((a,b) =>
    compareHallTierCounts(a,b) || b.seasons.length - a.seasons.length ||
    b.bestManager - a.bestManager || a.id.localeCompare(b.id));
  const clubs = row => {
    const unique = new Map();
    for (const item of row.seasons) {
      if (!item.team) continue;
      const original = canonicalClub({id:item.team,name:item.team});
      for (const part of clubParts(original).map(canonicalClub)) {
        const key = part.id || part.name;
        if (!key) continue;
        if (!unique.has(key)) unique.set(key,{part,seasons:[]});
        unique.get(key).seasons.push(item.season);
      }
    }
    return '<span class="hof-manager-clubs">' + [...unique.values()].map(({part,seasons}) =>
      '<span title="' + escape([teamName(part),...seasons].join(' · ')) + '">' +
      teamMarkup(part,seasons[0],{link:true}) + '</span>').join('') + '</span>';
  };
  root.innerHTML = '<section class="panel"><h3>명예의 전당</h3><p class="small muted">현재 감독 평가에는 검토 중인 잠정 기록이 포함되어 있습니다. 상위 티어 선정 횟수 우선 정렬.</p>' +
    (rows.length ? gridTable(["순위","감독","주요 소속팀","WC","S","A+","A","A-","Best Manager","선정 이력"],rows.map((row,index) => [
      index+1,label(master,row.id),clubs(row),row.seasons.length,
      ...["S","A+","A","A-"].map(t => hallTierCount(t,row.tiers[t])),row.bestManager,
      '<button type="button" class="pill" data-hof-manager="' + escape(row.id) + '">선정 이력</button>'
    ])) : '<p class="empty">서로 다른 5시즌 이상 선정된 감독이 없습니다.</p>') +
    '</section><dialog id="hof-detail" aria-labelledby="hof-detail-title"><div class="hof-detail-head"><h2 id="hof-detail-title"></h2><form method="dialog"><button class="pill" type="submit">닫기</button></form></div><div id="hof-detail-body"></div></dialog>';
  const dialog = root.querySelector("#hof-detail");
  bindHallDialog(dialog);
  const byId = new Map(rows.map(row => [row.id,row]));
  let trigger;
  root.addEventListener("click",event => {
    const button = event.target.closest("[data-hof-manager]");
    const row = byId.get(button?.dataset.hofManager);
    if (!row) return;
    trigger = button;
    dialog.querySelector("#hof-detail-title").textContent = master[row.id]?.nameOriginal || row.id;
    dialog.querySelector("#hof-detail-body").innerHTML = gridTable(["시즌","구단","티어","Best Manager"],row.seasons.map(item => [
      '<a href="./world.html?view=managers&amp;season=' + encodeURIComponent(item.season) + '">' + escape(item.season) + '</a>',
      item.team ? team(item.team,item.season) : "—",managerTierBadge(item.tier),item.bestManager ? "✓" : "—"
    ]),{sortable:false});
    dialog.showModal();
  });
  dialog.addEventListener("close",() => trigger?.focus({preventScroll:true}));
}
