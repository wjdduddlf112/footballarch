import {
  archivedSelection, escape, gridTable, normalizeTier, pitch, profileLink, statFields, playerStats, tierBadge
} from "./archive.mjs";
import {clubParts, crest, teamName} from "./emblems.mjs";

export function playerName(player, context) {
  const name = player.nameKo || player.name || player.nameOriginal;
  return `<a class="player-link" href="${escape(profileLink(player.id, context))}">${escape(name)}</a>
    ${player.nameOriginal || player.originalName ? `<small class="player-original">${escape(player.nameOriginal || player.originalName)}</small>` : ""}`;
}

export function teamMarkup(team, season, {country = false, flags = false, date} = {}) {
  const parts = country ? [team] : clubParts(team);
  if (parts[0] !== team) return parts.map(part => teamMarkup(part,season,{date})).join(" / ");
  return `<span class="team-label">${crest(team, season, {country, flag:flags, date})}<span class="team-name">${escape(teamName(team))}</span></span>`;
}

export function seasonPlayerTable(rows, {data, competition, context, team, selection}) {
  if (!rows.length) return '<p class="empty">선수 기록 없음</p>';
  const wc = competition === "worldcup";
  const stats = rows.map(player => playerStats(player, data, competition));
  const fields = Object.keys(statFields).filter(field => stats.some(record => record[field] != null));
  const hasBirth = rows.some(player => player.born);
  const hasRank = rows.some(player => player.rank != null) || !selection;
  return gridTable([
    ...(selection ? ["전술 위치", "주 포지션"] : ["포지션"]), "선수", wc ? "국가대표팀" : "구단",
    ...(hasBirth ? ["생년월일"] : []), ...(hasRank ? ["순위"] : []), "티어", ...fields.map(key => statFields[key])
  ], rows.map((player, i) => [
    ...(selection ? [escape(selection[i].label), escape(selection[i].primary)] : [escape(player.position)]),
    playerName(player, context), team(player.club),
    ...(hasBirth ? [escape(player.born)] : []), ...(hasRank ? [escape(player.rank)] : []),
    tierBadge(player.tier), ...fields.map(key => escape(stats[i][key]))
  ]),{fixed:true});
}

export function seasonBestXi({data, competition, context, season, team, findTeam, detail = false}) {
  const formation = data.meta.formation ?? data.bestXiReview?.formation ?? data.meta.bestXiReview?.formation;
  const selection = archivedSelection(data);
  const wc = competition === "worldcup";
  const slots = selection.map(slot => {
    const player = slot.player, club = findTeam(player.club);
    return {...slot, href:profileLink(player.id, context), name:player.nameKo || player.name,
      tier:player.tier, team:teamName(club), crest:crest(club, season, {country:wc}), showTeam:wc};
  });
  return `<section class="panel season-best-xi"><div class="section-heading">
      <h2>${wc ? "World Cup Best XI" : "Season Best XI"}</h2>
      ${formation ? `<span class="formation-label">${escape(formation)}</span>` : ""}
    </div>${detail ? `<div class="xi-stage"><div class="xi-stage-spacer" aria-hidden="true"></div><div class="xi-stage-pitch">${pitch(formation, slots)}</div><aside class="xi-manager" data-best-manager aria-label="Best Manager"><p class="small muted">감독 선정 기록 조회 중</p></aside></div>` : pitch(formation, slots)}
    ${detail && selection.length ? `<div class="xi-detail-list"><h3>Best XI 선수 기록</h3>
      ${seasonPlayerTable(selection.map(slot => slot.player), {data, competition, context, team, selection})}</div>` : ""}</section>`;
}

export function topClass(player) {
  return ["S", "A+", "A", "A-"].includes(normalizeTier(player.tier));
}
