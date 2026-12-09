import {createJsonCache} from "./json-data.mjs?v=20261205-perf";
import {escape, gridTable, normalizeName} from "./archive.mjs?v=20261205-stability";

const names = {
  first_group_stage:"1차 조별리그", second_group_stage:"2차 조별리그", group_stage:"조별리그", league_phase:"리그 페이즈",
  preliminary_round:"예비 라운드", first_round:"1라운드", second_round:"2라운드", third_round:"3라운드",
  fourth_round:"4라운드", knockout_playoffs:"녹아웃 플레이오프", round_of_32:"32강", round_of_16:"16강",
  quarter_final:"8강", semi_final:"4강", third_place:"3·4위전", final:"결승"
};
export const round = value => ({
  group:"group_stage", quarter_finals:"quarter_final", semi_finals:"semi_final",
  knockout_play_off:"knockout_playoffs"
})[value] || value;
export const roundTitle = value => names[round(value)] || String(value).replaceAll("_", " ");
export const matchKey = match => [match.date, match.home, match.away].join("|");

const list = value => Array.isArray(value) ? value : [];
export function tournamentModel(data) {
  const gamesPerTeam = new Map();
  const matches = list(data.matches).slice().sort((a,b) => String(a.date).localeCompare(String(b.date))).map(match => {
    if (!match.group) return match;
    const days = [match.home,match.away].map(id => {
      const key = [round(match.round),match.group,id].join("|");
      const number = (gamesPerTeam.get(key) || 0) + 1;
      gamesPerTeam.set(key,number);
      return number;
    });
    return match.matchday == null && days[0] === days[1] ? {...match,matchday:days[0]} : match;
  });
  const groups = list(data.groups);
  const byId = new Map(matches.filter(match => match.id).map(match => [match.id, match]));
  const byKey = new Map(matches.map(match => [matchKey(match), match]));
  const phases = [...new Set(matches.map(match => round(match.round)))];
  const byPair = new Map();
  const pairKey = (stage, home, away) => JSON.stringify([stage, ...[home, away].sort()]);
  for (const match of matches) {
    const key = pairKey(round(match.round), match.home, match.away);
    if (!byPair.has(key)) byPair.set(key, []);
    byPair.get(key).push(match);
  }
  const ties = list(data.knockout).flatMap(stage => list(stage.ties ?? [stage]).map(entry => {
    const phase = round(stage.stage);
    const explicit = list(entry.matchIds).map(id => byId.get(id)).filter(Boolean);
    const fixtures = list(entry.legs ?? [entry.firstLeg, entry.secondLeg].filter(Boolean));
    const actual = byPair.get(pairKey(phase, entry.home, entry.away)) || [];
    const legs = [...new Map([...actual, ...explicit, ...fixtures.map(match => byKey.get(matchKey(match)) || match)]
      .map(match => [matchKey(match), match])).values()]
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return {...entry, phase, legs};
  }));
  // World Cup and seasons storing only match rows still have one match per knockout pairing.
  if (!ties.length) {
    for (const match of matches) {
      const phase = round(match.round);
      if (["round_of_32","round_of_16","quarter_final","semi_final","third_place","final"].includes(phase)) {
        const winner = match.winner || (match.homeGoals > match.awayGoals ? match.home : match.awayGoals > match.homeGoals ? match.away : null);
        ties.push({...match, phase, legs:[match], winner});
      }
    }
  }
  const rounds = [...new Set([...phases, ...ties.map(tie => tie.phase)])].sort((a, b) => {
    const order = Object.keys(names);
    return (order.indexOf(a) + 1 || Infinity) - (order.indexOf(b) + 1 || Infinity);
  });
  return {matches, ties, rounds, groups, leaguePhase:data.leaguePhase};
}

const pair = value => Array.isArray(value) ? value : value && typeof value === "object" ? [value.home, value.away] : [];
const result = m => pair(m.score).length ? pair(m.score) : [m.homeGoals, m.awayGoals];
const score = ([a,b]) => a != null && b != null ? `${a}–${b}` : "—";
const penalties = m => pair(m.penaltyShootout ?? m.penalties ?? (m.homePenalties != null ? [m.homePenalties, m.awayPenalties] : null));
const awarded = m => m.forfeit || m.awardedResult || m.status === "forfeit" || m.scoreStatus === "awarded";
const isCancelled = m => m.cancelled || String(m.status || "").startsWith("cancelled");
export function matchNotes(m) {
  const pk = score(penalties(m));
  const regular = score(pair(m.scoreAtRegulation));
  const played = score(pair(m.actualScore || m.scoreAtAbandonment));
  return [
    isCancelled(m) && "취소", awarded(m) && "몰수", m.abandoned && "중단",
    m.goldenGoal || m.goldenGoalMinute ? "골든골" + (m.goldenGoalMinute ? " " + m.goldenGoalMinute + "′" : "") :
      (m.extraTime || m.durationNominalMinutes > 90) && "연장",
    regular !== "—" && (m.extraTime || m.goldenGoal || m.goldenGoalMinute) && "90분 " + regular,
    pk !== "—" && "승부차기 " + pk, played !== "—" && "실제 경기 " + played,
    m.startedDate && m.startedDate !== m.date && m.startedDate + " 시작 · " + m.date + " 속개",
    m.scheduledDate && m.scheduledDate !== m.date && m.scheduledDate + " 예정"
  ].filter(Boolean);
}

function teamGoalDetails(match, scorer) {
  if (!scorer) return "";
  if (!scorer.goals.length) return '<p class="match-no-goals">경기 중 득점 없음</p>';
  const goalLabel = goal => `<b>${escape(goal.minute)}′</b> ${escape(goal.name)}${goal.penalty ? " · PK" : ""}${goal.ownGoal ? " · 자책골" : ""}`;
  const column = (id, side) => `<ul class="match-goals-${side}" aria-label="${side === "home" ? "왼쪽 팀" : "오른쪽 팀"} 득점">${scorer.goals.filter(goal => goal.team === id).map(goal => `<li>${goalLabel(goal)}</li>`).join("")}</ul>`;
  const unknown = scorer.goals.filter(goal => goal.team !== match.home && goal.team !== match.away);
  return `<div class="match-goals-by-team">${column(match.home,"home")}${column(match.away,"away")}</div>` +
    (unknown.length ? `<ul class="match-goals-unknown" aria-label="팀 미확인 득점">${unknown.map(goal => `<li>${goalLabel(goal)}</li>`).join("")}</ul>` : "");
}

function matchDetails(match, scorer, team, teamScorers = false) {
  const source = scorer?.source || match.source;
  const venue = [match.venue || match.stadium,match.city].filter(Boolean).join(" · ");
  const report = !teamScorers && /^https:\/\//.test(source || "");
  if (!scorer && !venue && !report && !match.scorerNote) return "";
  const details = teamScorers ? teamGoalDetails(match, scorer) : scorer ? scorer.goals.length ? `<ol>${scorer.goals.map(goal =>
    `<li><b>${escape(goal.minute)}′</b> ${escape(goal.name)} · ${team(goal.team)}${goal.penalty ? " · PK" : ""}${goal.ownGoal ? " · 자책골" : ""}</li>`).join("")}</ol>` :
    '<p>경기 중 득점 없음</p>' : "";
  return `<details class="match-details"><summary aria-label="경기 상세">상세</summary>
    <div class="match-detail-content">${venue ? `<p>${escape(venue)}${match.neutral ? " · 중립" : ""}</p>` : ""}
    ${details}${match.scorerNote ? `<p>${escape(match.scorerNote)}</p>` : ""}${report ? `<a href="${escape(source)}" target="_blank" rel="noopener noreferrer">경기 기록 출처</a>` : ""}</div></details>`;
}

export function matchMarkup(m,team,scorers = {},leg = "",teamScorers = false) {
  const notes = matchNotes(m);
  const date = m.date || m.scheduledDate;
  return `<article class="match-row" data-match-id="${escape(m.id || matchKey(m))}">
    <div class="match-date">${leg ? `<span>${escape(leg)}</span>` : ""}<time datetime="${escape(date)}" title="${escape(date)}">${escape(date?.slice(5).replace("-","."))}</time></div>
    <div class="match-score">${team(m.home,date)}<strong>${escape(isCancelled(m) ? "—" : score(result(m)))}</strong>${team(m.away,date)}</div>
    ${matchDetails(m,scorers[matchKey(m)],team,teamScorers)}
    ${notes.length ? `<div class="match-notes">${escape(notes.join(" · "))}</div>` : ""}</article>`;
}

function tieMarkup(tie,team,scorers,teamScorers = false) {
  if (isCancelled(tie)) return `<article class="tie" data-cancelled-tie>${team(tie.home)} · ${team(tie.away)} · UEFA 결정에 따른 취소${tie.winner ? " · 진출 " + team(tie.winner) : ""}</article>`;
  const winner = tie.winner ? "진출 " + team(tie.winner) : "";
  if (tie.legs.length === 1 && !tie.aggregate) {
    return `<article class="single-tie">${matchMarkup(tie.legs[0],team,scorers,"",teamScorers)}${winner ? `<p class="tie-status">${winner}</p>` : ""}</article>`;
  }
  const aggregate = tie.aggregate ?? [tie.homeGoals,tie.awayGoals];
  const pk = score(penalties(tie));
  const summary = [tie.legs.length > 1 && "합산",pk !== "—" && "승부차기 " + pk,
    tie.awayGoalsRule === true && "원정 다득점",tie.disqualification && "실격",winner].filter(Boolean);
  return `<article class="tie"><div class="tie-head"><div class="match-score">${team(tie.home)}<strong>${score(pair(aggregate))}</strong>${team(tie.away)}</div>
    ${summary.length ? `<p class="tie-status">${summary.join(" · ")}</p>` : ""}</div>
    ${tie.legs.map((match,i) => matchMarkup(match,team,scorers,i === 0 ? "1차전" : i === 1 ? "2차전" : "재경기",teamScorers)).join("")}</article>`;
}

// Trace each finalist backwards by actual winners, not by match date or array order.
function worldCupBracketSides(model, phases) {
  const finals = model.ties.filter(tie => tie.phase === "final");
  if (finals.length !== 1) return null;
  const final = finals[0];
  const rounds = phases.filter(phase => phase !== "final");
  const buildSide = finalist => {
    let entrants = [finalist];
    const columns = [];
    for (const phase of rounds.slice().reverse()) {
      const pool = model.ties.filter(tie => tie.phase === phase);
      const matches = entrants.map(id => pool.filter(tie => tie.winner === id));
      if (matches.some(group => group.length !== 1)) return null;
      const ties = matches.map(group => group[0]);
      if (new Set(ties).size !== ties.length) return null;
      columns.unshift({phase,ties});
      entrants = ties.flatMap(tie => [tie.home,tie.away]);
    }
    return columns;
  };
  const left = buildSide(final.home), right = buildSide(final.away);
  if (!left || !right) return null;
  for (let i=0; i<rounds.length; i++) {
    const all = [...left[i].ties,...right[i].ties];
    if (new Set(all).size !== all.length || all.length !== model.ties.filter(tie => tie.phase === rounds[i]).length) return null;
  }
  return {left,right,final};
}

function bracket(model, team, fullBracket = false) {
  const bracketRounds = fullBracket ? ["round_of_32","round_of_16","quarter_final","semi_final","final"] : ["quarter_final","semi_final","final"];
  const phases = model.rounds.filter(phase => bracketRounds.includes(phase));
  if (phases.length < 2) return "";
  const renderTie = tie => {
    const total = pair(tie.aggregate || [tie.homeGoals, tie.awayGoals]);
    return `<div class="bracket-tie">${[tie.home, tie.away].map((id, i) =>
      `<div class="${id === tie.winner ? "bracket-winner" : ""}">${team(id)}<b>${escape(total[i])}</b></div>`).join("")}</div>`;
  };
  const renderTies = phase => model.ties.filter(tie => tie.phase === phase).map(renderTie).join("");
  const thirdPlace = fullBracket ? renderTies("third_place") : "";
  const bronze = thirdPlace ? `<div class="bracket-third-place"><h3>${roundTitle("third_place")}</h3>${thirdPlace}</div>` : "";
  const sides = fullBracket ? worldCupBracketSides(model, phases) : null;
  if (sides) {
    const column = (entry, side) => `<section class="bracket-wing bracket-wing-${side}"><h3>${roundTitle(entry.phase)}</h3><div>${entry.ties.map(tie => `<div class="bracket-node">${renderTie(tie)}</div>`).join("")}</div></section>`;
    const center = `<section class="bracket-center"><div class="bracket-center-stage"><div class="bracket-final"><h3>${roundTitle("final")}</h3>${renderTie(sides.final)}${bronze}</div></div></section>`;
    return `<section class="panel"><h2>토너먼트 대진표</h2><div class="bracket bracket-mirrored" tabindex="0" aria-label="좌우 대칭 토너먼트 대진표">${sides.left.map(entry => column(entry,"left")).join("")}${center}${sides.right.slice().reverse().map(entry => column(entry,"right")).join("")}</div></section>`;
  }
  return `<section class="panel"><h2>토너먼트 대진표</h2><div class="bracket" tabindex="0" aria-label="토너먼트 대진표">
    ${phases.map(phase => `<section><h3>${roundTitle(phase)}</h3><div>${renderTies(phase)}${phase === "final" ? bronze : ""}</div></section>`).join("")}</div></section>`;
}

const groupTitle = group => group.name || "Group " + (group.code ?? group.id ?? "");
function standings(table, team) {
  const fairPlay = table.some(row => row.fairPlayPoints != null);
  return gridTable(["#","팀","P","W","D","L","GF","GA","GD","PTS",...(fairPlay ? ["Fair Play"] : []),"진출"], table.map(row => [
    escape(row.rank), team(row.club), escape(row.played), escape(row.wins ?? row.won), escape(row.draws ?? row.drawn),
    escape(row.losses ?? row.lost), escape(row.goalsFor ?? row.gf), escape(row.goalsAgainst ?? row.ga),
    escape(row.gd ?? row.goalDifference), escape(row.points), ...(fairPlay ? [escape(row.fairPlayPoints)] : []),
    escape(row.status ? ({qualified:"진출", advanced:"진출", eliminated:"탈락", knockout_playoffs:"플레이오프",
      round_of_16:"16강", round_of_32:"32강", first_knockout_round:"녹아웃", second_group_stage:"2차 조별리그",
      quarter_final:"8강", quarter_finals:"8강", conference_league_transfer:"콘퍼런스리그 이관", europa_league:"Europa League 녹아웃 플레이오프", uefa_cup:"UEFA Cup 이관", in_progress:"진행 중", transferred_to_uefa_cup:"UEFA Cup", transferred_to_europa_league:"Europa League"})[row.status] || row.status.replaceAll("_", " ") : row.qualified || row.advanced ? "진출" : "—")
  ]));
}

function optionList(options, selected) {
  return options.map(([id, label]) => `<option value="${escape(id)}"${id === selected ? " selected" : ""}>${escape(label)}</option>`).join("");
}

const readScorers = createJsonCache(4);
export async function scorerData(key) {
  try {
    const manifest = await readScorers("./data/scorers/index.json");
    return manifest[key]?.covered ? await readScorers("./data/scorers/" + key + ".json") : {};
  } catch {
    return {};
  }
}

export function mountTournament(container, data, {team, teamName, initial, state = {}, scorers = {}, fullBracket = false, teamScorers = false}) {
  const model = tournamentModel(data);
  if (!model.matches.length) {
    container.innerHTML = '<section class="panel"><p class="empty">경기 기록 없음</p></section>';
    return;
  }
  const qualifier = initial === "groups" ? model.rounds.find(r => r.includes("group") || r === "league_phase") :
    initial === "knockout" ? model.rounds.find(r => model.ties.some(tie => tie.phase === r)) : null;
  const all = ["all", "전체"];
  state.round = model.rounds.includes(state.round) || state.round === "all" ? state.round : qualifier || model.rounds[0];
  state.group ||= "all";
  state.day ||= "all";
  state.search ||= "";
  const groupsForRound = () => model.groups.filter(group => {
    const phase = group.round ? round(group.round) : model.rounds.includes("second_group_stage") ?
      (group.stage === 2 ? "second_group_stage" : "first_group_stage") : "group_stage";
    return phase === state.round;
  });
  const stageMatches = () => model.matches.filter(m => state.round === "all" || round(m.round) === state.round);
  const stageGroups = () => [...new Set(stageMatches().map(m => m.group).filter(Boolean))].sort();
  const stageDays = () => [...new Set(stageMatches().map(m => m.matchday).filter(Boolean))].sort((a,b) => a-b).map(String);
  function update() {
    const matches = stageMatches(), needle = normalizeName(state.search);
    const subset = matches.filter(m => (state.group === "all" || state.group === m.group) &&
      (state.day === "all" || state.day === String(m.matchday)) &&
      (!needle || [m.home, m.away].some(id => normalizeName(teamName(id)).includes(needle) || normalizeName(id).includes(needle))));
    const eligibleKeys = new Set(subset.map(matchKey));
    const ties = model.ties.filter(tie => (state.round === "all" || tie.phase === state.round) &&
      (isCancelled(tie) ? !needle || [tie.home,tie.away].some(id => normalizeName(teamName(id)).includes(needle)) :
        state.round !== "all" && tie.legs.some(m => eligibleKeys.has(matchKey(m)))));
    const covered = new Set(ties.flatMap(tie => tie.legs.map(matchKey)));
    const visible = subset.filter(m => !covered.has(matchKey(m)));
    const groupTables = !needle && state.day === "all" ? groupsForRound().filter(g => state.group === "all" || state.group === (g.code ?? g.id)) : [];
    const leagueTable = state.round === "league_phase" && !needle && state.day === "all" ? model.leaguePhase?.table : null;
    const limit = state.limit || 40;
    container.querySelector(".tournament-results").innerHTML =
      (leagueTable?.length ? `<section class="panel"><h2>리그 페이즈</h2>${standings(leagueTable, team)}</section>` : "") +
      groupTables.map(group => `<details class="panel" ${groupTables.length === 1 ? "open" : ""}><summary>${escape(groupTitle(group))}</summary>${standings(group.table || group.standings || [], team)}${group.tieBreakNote ? `<p class="small muted">${escape(group.tieBreakNote)}</p>` : ""}</details>`).join("") +
      `<section class="panel"><div class="section-heading"><h2>경기 결과</h2><span class="muted small">${subset.length} / ${model.matches.length}경기</span></div>
        <div class="match-cards">${ties.map(tie => tieMarkup(tie, team, scorers, teamScorers)).join("")}${visible.slice(0, limit).map(m => matchMarkup(m, team, scorers, "", teamScorers)).join("")}</div>
        ${visible.length > limit ? '<button class="pill" type="button" data-more>경기 더 보기</button>' : ""}
        ${!subset.length ? '<p class="empty">조건에 맞는 경기 없음</p>' : ""}</section>`;
    container.querySelector("[data-more]")?.addEventListener("click", () => { state.limit = limit + 40; update(); });
  }
  function draw() {
    if (!stageGroups().includes(state.group)) state.group = "all";
    if (!stageDays().includes(state.day)) state.day = "all";
    container.innerHTML = `<section class="panel tournament-controls"><h2>경기 탐색</h2><div class="toolbar">
      <label>라운드<select data-match-filter="round">${optionList([all, ...model.rounds.map(r => [r, roundTitle(r)])], state.round)}</select></label>
      ${stageGroups().length ? `<label>조<select data-match-filter="group">${optionList([all, ...stageGroups().map(g => [g,g])], state.group)}</select></label>` : ""}
      ${stageDays().length ? `<label>매치데이<select data-match-filter="day">${optionList([all, ...stageDays().map(day => [day,day])], state.day)}</select></label>` : ""}
      <label>팀 검색<input type="search" data-match-search value="${escape(state.search)}"></label>
      <button class="pill" type="button" data-match-reset>초기화</button></div></section>
      <div class="tournament-results"></div>${bracket(model, team, fullBracket)}`;
    container.querySelectorAll("[data-match-filter]").forEach(input => input.addEventListener("change", () => {
      state[input.dataset.matchFilter] = input.value;
      if (input.dataset.matchFilter === "round") state.group = state.day = "all";
      state.limit = 40;
      draw();
      container.querySelector('[data-match-filter="' + input.dataset.matchFilter + '"]')?.focus();
    }));
    const searchInput = container.querySelector("[data-match-search]");
    searchInput.addEventListener("input", () => { state.search = searchInput.value; state.limit = 40; update(); });
    container.querySelector("[data-match-reset]").addEventListener("click", () => {
      Object.assign(state, {round: "all", group: "all", day: "all", search: "", limit: 40});
      draw();
      container.querySelector("[data-match-reset]")?.focus();
    });
    update();
  }
  draw();
}
