import {normalizeName} from "./archive.mjs?v=20261205-stability";
import {canonicalClub,clubParts,teamName} from "./emblems.mjs?v=20261205-stability";
import {teamMarkup} from "./season.mjs?v=20261205-stability";

function seasonPeriods(seasons) {
  const runs = [];
  for (const season of [...seasons].sort()) {
    const last = runs.at(-1);
    if (last && Number(last.at(-1).slice(0,4)) + 1 === Number(season.slice(0,4))) last.push(season);
    else runs.push([season]);
  }
  return runs.map(run => run.length === 1 ? run[0] : run[0] + " ~ " + run.at(-1));
}

export function careerClubs(player,records,includeHistory) {
  const clubs = new Map();
  function add(team,season) {
    const identity = canonicalClub(team);
    const id = identity?.id || normalizeName(team.name);
    if (!id) return;
    if (!clubs.has(id)) clubs.set(id,{id,team,season,seasons:new Set(),spells:[]});
    const club = clubs.get(id);
    if (season && (!club.season || String(season) > String(club.season))) Object.assign(club,{team,season});
    return club;
  }
  for (const r of records.filter(r => r.competition !== "worldcup")) {
    add({id:r.teamId,name:r.team,nameKo:r.teamKo},r.season)?.seasons.add(r.season);
  }
  if (includeHistory) for (const row of player.selections) {
    for (const team of clubParts(row.club)) if (teamName(team) !== "—") add(team,row.season)?.seasons.add(row.season);
  }
  if (includeHistory) for (const spell of player.clubCareer?.spells || player.earlyCareer?.spells || []) {
    const team = {id:spell.clubId,name:spell.clubPage || spell.club};
    const entry = add(team,spell.lastSeason ?? null);
    entry?.spells.push(spell);
  }
  const first = c => Math.min(...c.spells.map(s => s.from),...[...c.seasons].map(s => Number(s.slice(0,4))));
  return [...clubs.values()].sort((a,b) => first(a)-first(b) || a.id.localeCompare(b.id)).map(c => ({
    id:c.id, label:teamMarkup(c.team,c.season),
    observed:seasonPeriods(c.seasons),
    history:c.spells.sort((a,b) => a.from-b.from)
      .map(s => (s.through == null ? s.from + "–" : s.from === s.through ? String(s.from) : s.from + "–" + s.through) + (s.loan ? " · 임대" : ""))
  }));
}
