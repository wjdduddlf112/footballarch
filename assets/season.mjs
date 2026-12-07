import {visibleStatFields} from "./stat-display.mjs?v=20261207-minutes";
import {
  archivedSelection, escape, originalLabel, gridTable, normalizeTier, pitch, profileLink, playerStats, tierBadge
} from "./archive.mjs?v=20261205-stability";
import {canonicalClub, clubParts, crest, teamName} from "./emblems.mjs?v=20261205-stability";

export function playerName(player, context, {showKorean = false} = {}) {
  const name = originalLabel(player.nameOriginal,player.originalName,player.name);
  const korean = typeof player.nameKo === "string" ? player.nameKo.trim() : "";
  const subtitle = showKorean && /[\uac00-\ud7a3]/u.test(korean) && korean !== name ? `<small class="player-original" lang="ko">${escape(korean)}</small>` : "";
  return `<a class="player-link" href="${escape(profileLink(player.id, context))}">${escape(name)}${subtitle}</a>`;
}

export function teamMarkup(team, season, {country = false, flags = false, date, link = false, competition} = {}) {
  const parts = country ? [team] : clubParts(team);
  if (parts[0] !== team) return parts.map(part => teamMarkup(part,season,{date,link,competition})).join(" / ");
  const label = `<span class="team-label">${crest(team, season, {country, flag:flags, date})}<span class="team-name" title="${escape(teamName(team))}">${escape(teamName(team))}</span></span>`;
  const club = canonicalClub(team);
  if (!link || country || !club?.seasonIds || !club.id) return label;
  const params = new URLSearchParams({id:club.id});
  if (season) params.set("season",season);
  if (competition) params.set("competition",competition);
  return `<a class="club-link" href="./clubs.html?${escape(params.toString())}">${label}</a>`;
}

export function seasonPlayerTable(rows, {data, competition, context, team, selection, showKorean = false, showTeam = true}) {
  if (!rows.length) return '<p class="empty">선수 기록 없음</p>';
  const wc = competition === "worldcup";
  const stats = rows.map(player => playerStats(player, data, competition));
  const fields = Object.keys(visibleStatFields).filter(field => stats.some(record => record[field] != null));
  const hasBirth = rows.some(player => player.born);
  const hasRank = rows.some(player => player.rank != null) || !selection;
  return gridTable([
    ...(selection ? ["전술 위치", "주 포지션"] : ["포지션"]), "선수", ...(showTeam ? [wc ? "국가대표팀" : "구단"] : []),
    ...(hasBirth ? ["생년월일"] : []), ...(hasRank ? ["순위"] : []), "티어", ...fields.map(key => visibleStatFields[key])
  ], rows.map((player, i) => [
    ...(selection ? [escape(selection[i].label), escape(selection[i].primary)] : [escape(player.position)]),
    playerName(player, context, {showKorean}), ...(showTeam ? [team(player.club)] : []),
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
    return {...slot, href:profileLink(player.id, context), name:originalLabel(player.nameOriginal,player.originalName,player.name),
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
