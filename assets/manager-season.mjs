import {escape,gridTable,tierBadge} from "./archive.mjs";
import {loadManagerAssessments,loadManagerCoverage,loadManagerEdition,loadManagerMaster,managerCompetitionRecords,managerLink} from "./manager-data.mjs";

const keyFor = (competition,season) => competition + "-" + season;
export const awardStatus = {draft_unapproved:"평가",approved:"평가"};
export const assessmentContext = value => String(value || "").replaceAll("잠정 평가","평가").replaceAll("승인 평가","평가");
export const managerName = manager => manager.nameKo || manager.nameOriginal;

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
    root.innerHTML = `<section class="panel"><div class="section-heading"><h2>감독 기록</h2>${link}</div>
      <p class="muted small">확인 경기 ${escape(edition.matches.length)}건${edition.expectedMatches > edition.matches.length ?
        " / " + escape(edition.expectedMatches) + "건" : ""} · 연장전 포함 · 승부차기 별도</p>
      ${assessment ? '<p class="muted small">' + escape(assessmentContext(assessment.context)) + '</p>' : ""}
      ${gridTable(["순위","감독","팀","경기","승","무","패","득점","실점","포메이션","평가 대상","티어","평가 근거"],
        rows.map(row => {
          const person = master[row.id], assessment = assessments.get(row.team+":"+row.id);
          return [escape(assessment?.rank),`<a href="${managerLink(row.id)}">${escape(managerName(person))}</a>`,
            team(row.team),...[row.matches,row.w,row.d,row.l,row.gf,row.ga,row.formations[0]?.[0]].map(escape),
            row.eligible ? "대상" : "—",tierBadge(assessment?.tier),assessmentDetails(assessment)];
        }))}</section>`;
  } catch {
    if (root.isConnected) root.textContent = "감독 기록을 불러올 수 없습니다.";
  }
}

export async function mountBestManager(root,competition,season,team) {
  try {
    const archive = await getEdition(competition,season);
    if (!root.isConnected) return;
    if (!archive) { renderManagerAward(root,null,{},team); return; }
    const {assessment,master} = archive;
    renderManagerAward(root,assessment,master,team);
  } catch {
    if (root.isConnected) root.innerHTML = '<h3>Best Manager</h3><p class="small muted">감독 기록을 불러올 수 없습니다.</p>';
  }
}


export function assessmentDetails(row) {
  if (!row) return "—";
  const links = row.sources.map((source,index) =>
    `<a href="${escape(source)}" target="_blank" rel="noopener noreferrer">출처 ${index+1}</a>`).join(" · ");
  return `<div class="manager-evidence"><p class="manager-tactic"><strong>전술</strong> ${escape(row.tactic)}</p><p class="manager-reason">${escape(row.reason)}</p><p class="manager-sources">${links}</p></div>`;
}

export function renderManagerAward(root,assessment,master,team,title = "Best Manager") {
  if (!root) return;
  const winner = assessment?.rankings.find(row => row.bestManager);
  const person = winner && master[winner.id];
  const sidebar = root.classList.contains("xi-manager");
  if (!winner || !person || !awardStatus[winner.status]) {
    root.innerHTML = `<section class="${sidebar ? "xi-manager-card" : "panel"}"><h3>${escape(title)}</h3><p class="small muted">선정 기록 없음</p></section>`;
    return;
  }
  root.innerHTML = `<section class="${sidebar ? "xi-manager-card" : "panel manager-award"}"><h3>${escape(title)}</h3>
    <div class="xi-manager-team">${team(winner.team)}</div>
    <a class="xi-manager-name" href="${managerLink(winner.id)}">${escape(managerName(person))}</a>
    <div>${tierBadge(winner.tier)}</div>
    ${sidebar ? "" : assessmentDetails(winner)}
    </section>`;
}
