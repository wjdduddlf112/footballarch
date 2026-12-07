import {loadSeasonData} from "./json-data.mjs?v=20261205-perf";
import {competitions,domestic,european,escape,gridTable,seasonLink,eligible} from "./archive.mjs?v=20261205-stability";
import {canonicalClub,loadEmblems,nationality,teamName} from "./emblems.mjs?v=20261205-stability";
import {loadManagerDirectory,loadManagerMaster,managerLink} from "./manager-data.mjs?v=20261205-stability";
import {managerNameMarkup} from "./manager-season.mjs?v=20261207-minutes";
import {teamMarkup,seasonPlayerTable} from "./season.mjs?v=20261205-stability";

const root = document.getElementById("club-content");
const query = new URLSearchParams(location.search);
try {
  const requested = query.get("id"), requestedSeason = query.get("season"), requestedCompetition = query.get("competition");
  const seasons = Array.from({length:27},(_,i) => {
    const year = 1999+i;
    return year+"-"+String((year+1)%100).padStart(2,"0");
  });
  // When both URL fields are valid, the roster is independent of the manager index.
  const rosterData = seasons.includes(requestedSeason) && (Object.hasOwn(domestic,requestedCompetition) || Object.hasOwn(european,requestedCompetition)) ?
    loadSeasonData("./data/"+requestedCompetition+"-"+requestedSeason+".json").catch(() => null) : null;
  const [master,index] = await Promise.all([loadManagerMaster(),loadManagerDirectory(),loadEmblems()]);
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
    const coach = id => managerNameMarkup(master[id],id);
    const title = teamName(club);
    const available = [...new Map(records.map(row => [row.competition+":"+row.season,row])).values()];
    // Manager coverage is incomplete, so missing manager records must not hide a season or European competition.
    const countryLeague = {ENG:"premierleague",WAL:"premierleague",ESP:"laliga",ITA:"seriea",GER:"bundesliga",FRA:"ligue1"}[club.country];
    const domesticIds = new Set(available.filter(row=>Object.hasOwn(domestic,row.competition)).map(row=>row.competition));
    if (countryLeague) domesticIds.add(countryLeague);
    if (Object.hasOwn(domestic,requestedCompetition)) domesticIds.add(requestedCompetition);
    const events = {...Object.fromEntries(Object.entries(domestic).filter(([id])=>!domesticIds.size || domesticIds.has(id))),...european};
    const period = seasons.includes(requestedSeason) ? requestedSeason : available[0]?.season || seasons.at(-1);
    const event = Object.hasOwn(events,requestedCompetition) ? requestedCompetition :
      available.find(row => row.season === period && Object.hasOwn(domestic,row.competition))?.competition ||
      available.find(row => row.season === period && Object.hasOwn(events,row.competition))?.competition ||
      available.find(row => Object.hasOwn(domestic,row.competition))?.competition ||
      available.find(row => Object.hasOwn(events,row.competition))?.competition || countryLeague || Object.keys(events)[0];
    const clubURL = (season,competition) => "./clubs.html?" + new URLSearchParams({id:club.id,season,competition}).toString();
    const seasonData = rosterData || (event && period ? loadSeasonData("./data/"+event+"-"+period+".json").catch(() => null) : null);
    const season = await seasonData;
    const roster = (season?.players || []).filter(row => aliases.has(row.club) && eligible(row));
    const standing = season?.standings?.find(row => aliases.has(row.club));
    const coaches = records.filter(row => row.season === period && row.competition === event);
    const selected = event && period ? '<section class="panel club-season-record"><div class="section-heading"><h2>' + escape(period+" · "+competitions[event]) + '</h2><a href="'+escape(seasonLink(event,period))+'">대회 보기</a></div>' +
      (!standing && !roster.length && !coaches.length ? '<p class="empty">선택한 시즌·대회의 구단 기록이 수록되어 있지 않습니다.</p>' : "") +
      (standing ? gridTable(["순위","경기","승","무","패","득점","실점","승점"],[[standing.rank,standing.played,standing.wins,standing.draws,standing.losses,standing.goalsFor,standing.goalsAgainst,standing.points].map(escape)]) : "") +
      '<h3>평가 선수</h3>' + (roster.length ? seasonPlayerTable(roster,{data:season,competition:event,context:event+"-"+period,showTeam:false,team:id=>teamMarkup({id},period)}) : '<p class="muted small">이 시즌에 수록된 평가 선수 기록이 없습니다.</p>') +
      '<h3>감독</h3>' + (coaches.length ? gridTable(["감독","경기","승","무","패"],coaches.map(row=>[coach(row.id),row.matches,row.w,row.d,row.l])) : '<p class="muted small">이 시즌에 수록된 감독 기록이 없습니다.</p>') + '</section>' : "";
    const pos = seasons.indexOf(period);
    const step = (delta,label,mark) => {
      const target = seasons[pos+delta];
      return target ? '<a class="title-season-arrow club-step" aria-label="'+label+'" href="'+escape(clubURL(target,event))+'">'+mark+'</a>' :
        '<button class="title-season-arrow" disabled aria-label="'+label+'">'+mark+'</button>';
    };
    const option = (value,label,selected) => '<option value="'+escape(value)+'"'+(selected ? ' selected' : '')+'>'+escape(label)+'</option>';
    const seasonNav = '<div class="club-season-controls" aria-label="구단 시즌 및 대회 선택">'+
      '<label>시즌<select id="club-season">'+seasons.slice().reverse().map(season => option(season,season,season===period)).join("")+'</select></label>'+
      '<label>대회<select id="club-competition">'+Object.entries(events).map(([id,label]) => option(id,label,id===event)).join("")+'</select></label>'+
      '<div class="season-nav">'+step(-1,"이전 시즌","&lt;")+step(1,"다음 시즌","&gt;")+'</div></div>';
    document.title = title + " · Football Archive";
    root.innerHTML = `<header class="pagehead"><div><h1>${teamMarkup(club,period)}</h1><p>${club.country ? nationality(club.country) : ""}${club.city ? (club.country ? " · " : "") + escape(club.city) : ""}</p></div></header>
      ${seasonNav}${selected}
      ${appointments.length ? '<section class="panel"><h2>확인된 부임·퇴임</h2>' +
        gridTable(["감독","부임일","퇴임일","유형"],appointments.map(row => [
          coach(row.id),escape(row.start),escape(row.end),row.role === "caretaker" ? "임시" : "정식"
        ])) + '</section>' : ""}
      <section class="panel"><h2>감독 경기 이력</h2><p class="muted small">시즌과 대회별로 확인한 지휘 경기입니다.</p>
      ${records.length ? gridTable(["감독","시즌 · 대회","경기 확인 기간","경기","승","무","패"],records.map(row => [
        coach(row.id),`<a href="${escape(seasonLink(row.competition,row.season,"managers"))}">${escape(row.season + " · " + competitions[row.competition])}</a>`,
        escape(row.firstMatch + " – " + row.lastMatch),row.matches,row.w,row.d,row.l
      ])) : '<p class="empty">확인된 감독 경기 기록이 없습니다.</p>'}</section>`;
    root.querySelector("#club-season").addEventListener("change",e => location.assign(clubURL(e.target.value,event)));
    root.querySelector("#club-competition").addEventListener("change",e => location.assign(clubURL(period,e.target.value)));
  }
} catch {
  root.innerHTML = '<p class="empty">구단 기록을 불러올 수 없습니다.</p>';
}
