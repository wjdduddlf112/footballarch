import {competitions,escape,gridTable,seasonLink,eligible} from "./archive.mjs?v=20261203-r5";
import {canonicalClub,loadEmblems,nationality,teamName} from "./emblems.mjs?v=20261203-r5";
import {loadManagerDirectory,loadManagerMaster,managerLink} from "./manager-data.mjs?v=20261203-r5";
import {managerName} from "./manager-season.mjs?v=20261203-r5";
import {teamMarkup,seasonPlayerTable} from "./season.mjs?v=20261203-r5";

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
    const coach = id => `<a href="${managerLink(id)}">${escape(managerName(master[id]))}</a>`;
    const title = teamName(club);
    const requestedSeason = query.get("season");
    const requestedCompetition = query.get("competition");
    const period = /^\d{4}-\d{2}$/.test(requestedSeason || "") ? requestedSeason : records[0]?.season;
    const available = [...new Map(records.map(row => [row.competition+":"+row.season,row])).values()];
    const event = requestedCompetition && Object.hasOwn(competitions,requestedCompetition) && requestedCompetition !== "worldcup"
      ? requestedCompetition : available.find(row => row.season === period)?.competition;
    const clubURL = (season,competition) => "./clubs.html?" + new URLSearchParams({id:club.id,season,competition}).toString();
    let seasonData = null;
    if (event && period) {
      try {
        const response = await fetch("./data/"+event+"-"+period+".json",{cache:"no-cache"});
        if (response.ok) seasonData = await response.json();
      } catch {}
    }
    const roster = (seasonData?.players || []).filter(row => aliases.has(row.club) && eligible(row));
    const standing = seasonData?.standings?.find(row => aliases.has(row.club));
    const coaches = records.filter(row => row.season === period && row.competition === event);
    const selected = event && period ? '<section class="panel"><div class="section-heading"><h2>' + escape(period+" · "+competitions[event]) + '</h2><a href="'+escape(seasonLink(event,period))+'">대회 보기</a></div>' +
      (standing ? gridTable(["순위","경기","승","무","패","득점","실점","승점"],[[standing.rank,standing.played,standing.wins,standing.draws,standing.losses,standing.goalsFor,standing.goalsAgainst,standing.points].map(escape)]) : "") +
      '<h3>평가 선수</h3>' + (roster.length ? seasonPlayerTable(roster,{data:seasonData,competition:event,context:event+"-"+period,team:id=>teamMarkup({id},period)}) : '<p class="muted small">이 시즌에 수록된 평가 선수 기록이 없습니다.</p>') +
      '<h3>감독</h3>' + (coaches.length ? gridTable(["감독","경기","승","무","패"],coaches.map(row=>[coach(row.id),row.matches,row.w,row.d,row.l])) : '<p class="muted small">이 시즌에 수록된 감독 기록이 없습니다.</p>') + '</section>' : "";
    const seasonNav = available.length ? '<section class="panel"><h2>시즌 · 대회 기록</h2><div class="club-season-nav">' + available.map(row => '<a class="pill" href="'+escape(clubURL(row.season,row.competition))+'">'+escape(row.season+" · "+competitions[row.competition])+'</a>').join("") + '</div></section>' : "";
    document.title = title + " · Football Archive";
    root.innerHTML = `<header class="pagehead"><div><h1>${teamMarkup(club,period)}</h1><p>${escape(title)}
      ${club.country ? " · " + nationality(club.country) : ""}${club.city ? " · " + escape(club.city) : ""}</p></div></header>
      ${selected}${seasonNav}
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
