import {escape,gridTable,tierBadge,originalLabel} from "./archive.mjs?v=20261205-stability";
import {loadManagerAssessments,loadManagerCoverage,loadManagerEdition,loadManagerMaster,managerCompetitionRecords,managerLink} from "./manager-data.mjs?v=20261205-stability";

const keyFor = (competition,season) => competition + "-" + season;
export const awardStatus = {draft_unapproved:"평가",approved:"평가"};
export const assessmentContext = value => String(value || "").replace(/잠정\s*/g,"").replace(/(?:Draft|Provisional)\s+Assessment/gi,"Assessment").replace(/평가\s*승인\s*대기/g,"").replaceAll("승인 평가","평가");
export const managerName = manager => originalLabel(manager?.nameOriginal);
export const managerKoreanName = manager => {
  const korean = typeof manager?.nameKo === "string" ? manager.nameKo.trim() : "";
  return /[\uac00-\ud7a3]/u.test(korean) && korean !== managerName(manager) ? korean : "";
};
export const managerKoreanSubtitle = manager => {
  const korean = managerKoreanName(manager);
  return korean ? '<small class="player-original" lang="ko">' + escape(korean) + '</small>' : "";
};
// Preserve original-name link and separately readable Korean subtitle.
export const managerNameMarkup = (manager,id,linkClass = "player-link") =>
  '<a class="' + escape(linkClass) + '" href="' + escape(managerLink(id)) + '">' +
  escape(managerName(manager)) + '</a>' + managerKoreanSubtitle(manager);
export const managerTierBadge = value => tierBadge(value);

async function getEdition(competition,season) {
  const coverage = await loadManagerCoverage();
  if (!Object.hasOwn(coverage,keyFor(competition,season))) return null;
  const [edition,master,assessments] = await Promise.all([loadManagerEdition(competition,season),
    loadManagerMaster(),loadManagerAssessments()]);
  return {edition,master,assessment:assessments.editions[keyFor(competition,season)]};
}

export async function mountSeasonManagers(root,competition,season,team) {
  try {
    const archive = await getEdition(competition,season);
    if (!root.isConnected) return;
    if (!archive) {
      root.innerHTML = '<p class="empty">이 시즌에 확인된 감독 기록이 없습니다.</p>';
      return;
    }
    const {edition,master,assessment} = archive;
    const assessments = new Map((assessment?.rankings || []).map(row => [row.team + ":" + row.id,row]));
    const rows = managerCompetitionRecords(edition).sort((a,b) => (assessments.get(a.team+":"+a.id)?.rank ?? Infinity) -
        (assessments.get(b.team+":"+b.id)?.rank ?? Infinity) || a.team.localeCompare(b.team) ||
        a.firstMatch.localeCompare(b.firstMatch));
    const link = `<a href="./managers.html?competition=${escape(competition)}&amp;season=${escape(season)}">감독 디렉터리</a>`;
    const headers = ["순위","감독","팀","경기","승","무","패","득점","실점","티어"];
    const table = records => gridTable(headers,records.map(row => {
      const person = master[row.id], evaluation = assessments.get(row.team+":"+row.id);
      return [escape(evaluation?.rank),managerNameMarkup(person,row.id),
        team(row.team),...[row.matches,row.w,row.d,row.l,row.gf,row.ga].map(escape),managerTierBadge(evaluation?.tier)];
    }));
    const exclusions = new Set((assessment?.excluded || []).map(row => row.team + ":" + row.id));
    const eligible = rows.filter(row => row.eligible && !exclusions.has(row.team + ":" + row.id)), excluded = rows.filter(row => row.eligible && exclusions.has(row.team + ":" + row.id)), other = rows.filter(row => !row.eligible);
    root.innerHTML = `<section class="panel manager-compact"><div class="section-heading"><h2>감독 기록</h2>${link}</div>
      <p class="muted small">확인 경기 ${escape(edition.matches.length)}건${edition.expectedMatches > edition.matches.length ?
        " / " + escape(edition.expectedMatches) + "건" : ""} · 연장전 포함 · 승부차기 별도</p>
      ${table(eligible)}
      ${excluded.length ? '<h3 class="manager-other-heading">평가 제외 감독 (지휘 기록만)</h3>' + table(excluded) : ""}
      ${other.length ? '<h3 class="manager-other-heading">기타 감독 기록 (평가 대상 외)</h3>' + table(other) : ""}
      </section>`;
  } catch {
    if (root.isConnected) root.textContent = "감독 기록을 불러올 수 없습니다.";
  }
}

export async function mountBestManager(root,competition,season,team) {
  try {
    const [assessments,master] = await Promise.all([loadManagerAssessments(),loadManagerMaster()]);
    if (!root.isConnected) return;
    renderManagerAward(root,assessments.editions[keyFor(competition,season)],master,team);
  } catch {
    if (root.isConnected) root.innerHTML = '<h3>Best Manager</h3><p class="small muted">감독 기록을 불러올 수 없습니다.</p>';
  }
}


export function assessmentDetails(row) {
  if (!row) return "—";
  const links = (row.sources || []).map((source,index) =>
    `<a href="${escape(source)}" target="_blank" rel="noopener noreferrer">출처 ${index+1}</a>`).join(" · ");
  const tactic = row.tactic && !/^(시즌 전체 전술|경기별 선발 포메이션 빈도 미확보)/.test(row.tactic) ? '<p class="manager-tactic"><strong>전술</strong> ' + escape(assessmentContext(row.tactic)) + '</p>' : "";
  const reason = assessmentContext(row.reason).replace(/^(?:실제|등록) 지휘 \d+경기 \d+승 \d+무 \d+패, \d+점, \d+득점 \d+실점\.\s*/, "");
  return `<div class="manager-evidence">${tactic}<p class="manager-reason">${escape(reason)}</p>${links ? '<p class="manager-sources">' + links + '</p>' : ""}</div>`;
}

export function renderManagerAward(root,assessment,master,team,title = "Best Manager") {
  if (!root) return;
  const winner = assessment?.rankings.find(row => row.bestManager);
  const person = winner && master[winner.id];
  const sidebar = root.classList.contains("xi-manager");
  if (!winner || !person || !awardStatus[winner.status]) {
    root.innerHTML = `<section class="${sidebar ? "xi-manager-card" : "panel"}"><h3>${escape(title)}</h3><p class="small muted">${root.classList.contains("overview-manager") ? "감독 평가 미작성" : "선정 기록 없음"}</p></section>`;
    return;
  }
  root.innerHTML = `<section class="${sidebar ? "xi-manager-card" : "panel manager-award"}"><h3>${escape(title)}</h3>
    <div class="xi-manager-team">${team(winner.team)}</div>
    ${managerNameMarkup(person,winner.id,"xi-manager-name")}
    <div>${managerTierBadge(winner.tier)}</div>
    
    </section>`;
}
