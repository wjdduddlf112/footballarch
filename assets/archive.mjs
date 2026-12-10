import {installTableSorting} from "./table-sort.mjs?v=20261205-stability";

export const tiers = ["S", "A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D"];
export const positions = ["GK", "CB", "LB", "RB", "DM", "CM", "CAM", "LW", "RW", "ST"];
if (typeof document !== "undefined") installTableSorting({tiers,positions});
export const domestic = {premierleague:"Premier League", laliga:"La Liga", seriea:"Serie A", bundesliga:"Bundesliga", ligue1:"Ligue 1"};
export const european = {ucl:"UEFA Champions League", uel:"UEFA Cup / Europa League", uecl:"UEFA Conference League"};
export const competitions = {...domestic, ...european, worldcup:"FIFA World Cup", world:"World Collection"};
export const worldCupYears = [2002, 2006, 2010, 2014, 2018, 2022, 2026];
export const escape = value => String(value ?? "—").replace(/[&<>"']/g, char => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[char]));
export const normalizeTier = value => typeof value === "string" ? value.replace(/^([ABC])0$/, "$1") : null;
export const normalizeName = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

const gradeClasses = ["s","a-plus","a","a-minus","b-plus","b","b-minus","c-plus","c","c-minus","d"];
export function tierBadge(value) {
  const tier = normalizeTier(value);
  const index = tiers.indexOf(tier);
  return index === -1 ? '<span class="muted">—</span>' :
    `<span class="tier tier-grade-${gradeClasses[index]} ${index < 4 ? "top" : ""}">${escape(tier)}</span>`;
}

export function ageAt(born, reference) {
  if (!validDate(born) || !validDate(reference) || born > reference) return null;
  return Number(reference.slice(0, 4)) - Number(born.slice(0, 4)) - Number(reference.slice(5) < born.slice(5));
}

export function ageReference(competition, season, meta = {}) {
  if (competition === "worldcup") return meta.startDate;
  const start = Number(String(season).slice(0, 4));
  return start ? `${start + 1}-06-30` : null;
}

export function eligible(player) {
  return !/^(not_eligible|ineligible)/.test(String(player.eligibilityStatus || ""));
}

export const statFields = {
  appearances: "출전", starts: "선발", minutes: "시간 (분)", goals: "득점", assists: "도움",
  goalsConceded: "실점 (GK)", officialMinutesIncludingStoppage: "FIFA 시간 (추가시간 포함)"
};

export function playerStats(player, data, competition) {
  const season = data.meta.season;
  const start = String(season).slice(0, 4);
  const current = player.threeSeasonReview?.records?.[season];
  const audit = data.audit?.uclHistoricalPatch || data.audit?.uelHistoricalPatch || data.audit?.ueclHistoricalPatch;
  const held = new Set((audit?.held || []).filter(entry => entry.entity?.type === "player" && entry.entity.id === player.id).flatMap(entry => entry.fields));
  const resolved = data.audit?.playerStatisticsBackfill?.resolvedHeld?.[player.id];
  const field = (key, ...fallbacks) => Object.hasOwn(player,key) ? player[key] : fallbacks.find(value => value != null);
  const scoped = competition in domestic ? {
    appearances: field("leagueAppearances",current?.appearances),
    starts: field("leagueStarts",player.starts,current?.starts),
    minutes: field("leagueMinutes",player.minutes,current?.minutes),
    goals: field("leagueGoals",player["goals" + start],current?.goals),
    assists: field("leagueAssists",player["assists" + start],current?.assists),
    goalsConceded: field("leagueGoalsConceded",current?.goalsConceded)
  } : {
    appearances: player.appearances, starts: player.starts, minutes: player.minutes, goals: player.goals,
    assists: data.audit?.ueclHistoricalPatch ? (audit.fieldSources?.["player:" + player.id]?.["/assists"] ? player.assists : null) :
      audit && !player.assistsProvider && !player.uclAssistProvider && !player.assistProvider ? null : player.assists,
    goalsConceded: player.goalsConceded ?? player.keeperGoalsConceded,
    officialMinutesIncludingStoppage: player.officialMinutesIncludingStoppage
  };
  return Object.fromEntries(Object.entries(scoped).filter(([key, value]) =>
    Number.isFinite(value) && value >= 0 && (!held.has(key) || resolved?.[key] === value) && (key !== "goalsConceded" || player.position === "GK")));
}

export function archivedSelection(data) {
  const byId = new Map((data.players || []).map(player => [player.id, player]));
  return (data.bestXi || []).map(selection => {
    const id = typeof selection === "string" ? selection : selection.playerId ?? selection.id;
    const player = byId.get(id);
    return {id, player, position: selection.tacticalSlot || selection.position || player?.position,
      label: selection.displayPosition || selection.tacticalSlot || selection.position || player?.position,
      primary: selection.seasonPrimaryPosition || player?.position};
  }).filter(slot => slot.player);
}

export function seasonLink(competition, season, view) {
  if (competition === "worldcup") return `./worldcup.html?year=${season}${view ? "&view=" + view : ""}`;
  if (competition === "world") return `./world.html?season=${season}${view ? "&view=" + view : ""}`;
  return `./?league=${competition}&season=${season}${view ? "&view=" + view : ""}`;
}

export function profileLink(id, context) {
  const params = new URLSearchParams({id});
  if (context) params.set("from", context);
  return "./players.html?" + params;
}

const layouts = {
  "3-4-2-1":[["ST"],["LAM","RAM"],["LWB","DM","CM","RWB"],["LCB","CB","RCB"],["GK"]],
  "3-4-3":[["LW","ST","RW"],["LB","DM","CM","RB"],["CB","CB","CB"],["GK"]],
  "3-4-1-2":[["ST","ST"],["CAM"],["LB","CM","DM","RB"],["CB","CB","CB"],["GK"]],
  "3-5-2":[["ST","ST"],["CM","DM","CM"],["LB","RB"],["CB","CB","CB"],["GK"]],
  "4-3-1-2":[["ST","ST"],["CAM"],["CM","DM","CM"],["LB","CB","CB","RB"],["GK"]],
  "4-4-2 diamond":[["ST","ST"],["CAM"],["CM","CM"],["DM"],["LB","CB","CB","RB"],["GK"]],
  "4-4-1-1":[["ST"],["CAM"],["LW","CM","DM","RW"],["LB","CB","CB","RB"],["GK"]],
  "4-4-2":[["ST","ST"],["LW","CM","DM","RW"],["LB","CB","CB","RB"],["GK"]],
  "4-2-3-1":[["ST"],["LW","CAM","RW"],["DM","CM"],["LB","CB","CB","RB"],["GK"]],
  "4-2-2-2":[["ST","ST"],["LW","RW"],["DM","CM"],["LB","CB","CB","RB"],["GK"]],
  "4-1-2-3":[["LW","ST","RW"],["CM","CM"],["DM"],["LB","CB","CB","RB"],["GK"]],
  "4-3-3":[["LW","ST","RW"],["CM","DM","CAM"],["LB","CB","CB","RB"],["GK"]],
  "4-3-3 Attacking":[["LW","ST","RW"],["CAM"],["DM","CM"],["LB","CB","CB","RB"],["GK"]]
};

export function positionLineup(formation, slots) {
  if (slots.length !== 11) return [];
  if (slots.every(slot => Number.isFinite(slot.x) && Number.isFinite(slot.y))) return slots;
  const preset = layouts[formation];
  if (!preset) return [];
  // Reserve exact matches first. A recorded tactical exception then fills a vacant coordinate.
  const unused = [...slots];
  const locations = preset.flatMap((line, row) => line.map((position, col) => ({
    position, x: 100 * (col + .5) / line.length, y: 10 + row * 80 / (preset.length - 1)
  })));
  const assigned = locations.map(location => {
    const i = unused.findIndex(slot => slot.position === location.position);
    return i < 0 ? null : unused.splice(i, 1)[0];
  });
  return locations.map((location, i) => ({...(assigned[i] ?? unused.shift()), x: location.x, y: location.y}));
}

export function pitch(formation, slots) {
  const lineup = positionLineup(formation, slots);
  if (!lineup.length) return '<p class="empty">Best XI 기록 없음</p>';
  return `<div class="archive-pitch pitch" aria-label="${escape(formation)} 전술판">
    <div class="pitch-lines" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    ${lineup.map(slot => `<a class="slot archive-slot" style="left:clamp(11%,${slot.x}%,89%);top:${slot.y}%"
      href="${escape(slot.href)}" title="${escape(slot.name)}" aria-label="${escape([slot.label || slot.position, slot.name, slot.team, normalizeTier(slot.tier)].filter(Boolean).join(" · "))}">
      <span class="slot-crest">${slot.crest || ""}</span><span class="slot-position">${escape(slot.label || slot.position)}</span>
      <span class="slot-label">${escape(slot.name)}</span>${slot.showTeam ? `<small class="slot-team">${escape(slot.team)}</small>` : ""}
      ${tierBadge(slot.tier)}</a>`).join("")}</div>`;
}

export function gridTable(headings, rows, {sortable = true, fixed = false} = {}) {
  const widths = {"선수":190,"구단":248,"국가대표팀":190,"생년월일":116,"주 포지션":85,"전술 위치":86,"포지션":77,"순위":66,"세계 티어":88,"티어":74};
  const columns = fixed ? headings.map(h => widths[h] || 92) : [];
  const layout = fixed ? ' style="table-layout:fixed;min-width:' + columns.reduce((a,b) => a+b,0) + 'px"' : "";
  const group = fixed ? '<colgroup>' + columns.map(w => '<col style="width:' + w + 'px">').join("") + '</colgroup>' : "";
  return `<div class="table-scroll" tabindex="0"><table class="datagrid" ${sortable ? "" : "data-static"}${layout}>${group}<thead><tr>${headings.map(label =>
    `<th scope="col">${escape(label)}</th>`).join("")}</tr></thead><tbody>${rows.map(row =>
    `<tr>${row.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

export function clubStatistics(players, lineup, team, isTop, teamTitle) {
  const groups = new Map();
  const selected = new Set(lineup.map(slot => slot.id));
  for (const player of players) {
    const id = player.club;
    if (!groups.has(id)) groups.set(id, {id, counts: {}, top:0, xi:0});
    const row = groups.get(id);
    const tier = normalizeTier(player.tier) || "—";
    row.counts[tier] = (row.counts[tier] || 0) + 1;
    row.top += Number(isTop(player));
    row.xi += Number(selected.has(player.id));
  }
  return gridTable([teamTitle === "국가별 분포" ? "국가" : "구단", "티어 분포", "Top Class", "Best XI"],
    [...groups.values()].sort((a, b) => b.top - a.top || b.xi - a.xi).map(row => {
      const count = Object.values(row.counts).reduce((sum, n) => sum + n, 0);
      const labels = [...tiers, "—"].filter(tier => row.counts[tier]);
      const detail = labels.map(tier => `${tier} ${row.counts[tier]}명 (${Math.round(row.counts[tier] * 100 / count)}%)`).join(" · ");
      const image = labels.map(tier => `<i class="tier tier-grade-${gradeClasses[tiers.indexOf(tier)] || "unknown"}" style="flex:${row.counts[tier]}"></i>`).join("");
      return [team(row.id), `<div class="stacked" title="${escape(detail)}" aria-label="${escape(detail)}">${image}</div><small>${escape(detail)}</small>`, row.top, row.xi];
    }));
}

export function countBars(entries) {
  const maximum = Math.max(1, ...entries.map(([, count]) => count));
  return entries.map(([label, count]) => `<div class="bar-line"><span>${escape(label)}</span><div class="bar-track"><div class="bar-fill" style="width:${100 * count / maximum}%"></div></div><b>${count}</b></div>`).join("");
}

export function distributions(players, age, team, line, isTop, teamTitle) {
  const known = players.map(age).filter(value => value !== null);
  const ages = [["≤22", n => n <= 22], ["23–27", n => n >= 23 && n <= 27], ["28–32", n => n >= 28 && n <= 32], ["33+", n => n >= 33]];
  return `<div class="stat-grid">
    <section class="panel"><h2>Tier Distribution</h2>${countBars([...tiers, "—"].map(t => [t, players.filter(p => (normalizeTier(p.tier) || "—") === t).length]))}</section>
    <section class="panel"><h2>Position Distribution</h2>${countBars(positions.map(pos => [pos, players.filter(p => p.position === pos).length]))}</section>
    <section class="panel"><h2>Age Breakdown</h2><p class="muted small">평균 ${known.length ? (known.reduce((sum, n) => sum + n, 0) / known.length).toFixed(1) + "세" : "—"} · 생년월일 미확인 ${players.length - known.length}명</p>${countBars(ages.map(([label, match]) => [label, known.filter(match).length]))}</section>
    <section class="panel team-distribution"><h2>${teamTitle}</h2>${clubStatistics(players, line, team, isTop, teamTitle)}</section>
  </div>`;
}

export function matchesAge(value, band) {
  if (band === "all") return true;
  if (value === null) return false;
  return band === "22" ? value <= 22 : band === "23" ? value >= 23 && value <= 27 : band === "28" ? value >= 28 && value <= 32 : value >= 33;
}

// Do not substitute Korean aliases in displayed original names.
export const originalLabel = (...values) => values.find(value => typeof value === "string" && value.trim() && !/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u.test(value))?.trim() || "—";
