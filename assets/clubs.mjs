import {competitions,escape,gridTable,seasonLink} from "./archive.mjs?v=20261203-r4";
import {canonicalClub,loadEmblems,nationality,teamName} from "./emblems.mjs?v=20261203-r4";
import {loadManagerDirectory,loadManagerMaster,managerLink} from "./manager-data.mjs?v=20261203-r4";
import {managerName} from "./manager-season.mjs?v=20261203-r4";
import {teamMarkup} from "./season.mjs?v=20261203-r4";

const root = document.getElementById("club-content");
const query = new URLSearchParams(location.search);
try {
  const [master,index] = await Promise.all([loadManagerMaster(),loadManagerDirectory(),loadEmblems()]);
  const requested = query.get("id");
  const club = canonicalClub({id:requested});
  if (!club.seasonIds) {
    root.innerHTML = '<p class="empty">구단 기록을 찾을 수 없습니다.</p>';
  } else {
    const aliases = new Set(club.seasonIds);
    const records = Object.entries(index.records).flatMap(([id,rows]) => rows
      .filter(row => row.teamType === "club" && aliases.has(row.team)).map(row => ({...row,id})))
      .sort((a,b) => b.firstMatch.localeCompare(a.firstMatch) || a.competition.localeCompare(b.competition));
    const appointments = Object.entries(master).flatMap(([id,manager]) => (manager.appointments || [])
      .filter(term => aliases.has(term.team)).map(term => ({...term,id}))).sort((a,b) => b.start.localeCompare(a.start));
    const title = teamName(club);
    const coach = id => `<a href="${managerLink(id)}">${escape(managerName(master[id]))}</a>`;
    document.title = title + " · Football Archive";
    root.innerHTML = `<header class="pagehead"><div><h1>${teamMarkup(club,records[0]?.season)}</h1><p>${escape(title)}
      ${club.country ? " · " + nationality(club.country) : ""}${club.city ? " · " + escape(club.city) : ""}</p></div></header>
      ${appointments.length ? '<section class="panel"><h2>확인된 부임·퇴임</h2>' +
        gridTable(["감독","부임일","퇴임일","유형"],appointments.map(row => [
          coach(row.id),escape(row.start),escape(row.end),row.role === "caretaker" ? "임시" : "정식"
        ])) + '</section>' : ""}
      <section class="panel"><h2>감독 경기 이력</h2><p class="muted small">시즌과 대회별로 확인한 지휘 경기입니다.</p>
      ${records.length ? gridTable(["감독","시즌 · 대회","경기 확인 기간","경기","승","무","패"],records.map(row => [
        coach(row.id),`<a href="${escape(seasonLink(row.competition,row.season,"managers"))}">${escape(row.season + " · " + competitions[row.competition])}</a>`,
        escape(row.firstMatch + " – " + row.lastMatch),row.matches,row.w,row.d,row.l
      ])) : '<p class="empty">확인된 감독 경기 기록이 없습니다.</p>'}</section>`;
  }
} catch {
  root.innerHTML = '<p class="empty">구단 기록을 불러올 수 없습니다.</p>';
}
