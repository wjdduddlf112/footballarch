import {normalizeName} from "./archive.mjs?v=20261205-stability";
import {canonicalClub,clubParts,teamName} from "./emblems.mjs?v=20261205-stability";
import {teamMarkup} from "./season.mjs?v=20261205-stability";

// Presentation only: known reserve/academy sides share their parent club's summary.
const parentNames = [
  [["Barcelona B","Barcelona C","FC Barcelona B","FC Barcelona C","FC Barcelona Atlètic","Barcelona Atlètic"],"FC Barcelona","barcelona"],
  [["Sporting CP B"],"Sporting CP","sporting"],
  [["Real Madrid C","Real Madrid Castilla"],"Real Madrid CF","realmadrid"],
  [["Atlético Madrid B"],"Atlético Madrid"],
  [["Athletic Bilbao B"],"Athletic Club"],
  [["FC Bayern Munich II"],"FC Bayern München","bayern"],
  [["Paris Saint-Germain Academy"],"Paris Saint-Germain FC"],
  ...["1. FC Kaiserslautern","Albacete Balompié","CA Osasuna","CD Leganés","CD Logroñés","Borussia Dortmund","Borussia Mönchengladbach","Chemnitzer FC","Eintracht Frankfurt","FC Hansa Rostock","FC Schalke 04","Hamburger SV","Hertha BSC","Karlsruher SC","RCD Espanyol","RCD Mallorca","Real Oviedo","Real Sociedad","Sporting de Gijón","SV Werder Bremen","VfB Stuttgart"].map(name => [[name + " B",name + " II"],name])
];
const parentByName = new Map(parentNames.flatMap(([names,name,id]) => names.map(alias => [normalizeName(alias),{name,...(id ? {id} : {})}])));
export function parentCareerTeam(team) {
  return parentByName.get(normalizeName(team.name)) || team;
}

export function displayCareerSpells(spells) {
  const sorted = spells.slice().sort((a,b) => a.from-b.from);
  // Combine overlapping/adjacent spells only for parent-club summaries containing reserve sides.
  const merged = [];
  for (const spell of sorted) {
    const prev = merged.at(-1);
    if (prev && !prev.loan && !spell.loan && (prev.through == null || spell.from <= prev.through)) {
      prev.through = prev.through == null || spell.through == null ? null : Math.max(prev.through,spell.through);
    } else merged.push({...spell});
  }
  return merged;
}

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
    const parent = parentCareerTeam(team);
    const entry = add(parent,spell.lastSeason ?? null);
    if (entry) {
      entry.spells.push(spell);
      if (parent !== team) entry.hasReserve = true;
    }
  }
  const first = c => Math.min(...c.spells.map(s => s.from),...[...c.seasons].map(s => Number(s.slice(0,4))));
  return [...clubs.values()].sort((a,b) => first(a)-first(b) || a.id.localeCompare(b.id)).map(c => ({
    id:c.id, label:teamMarkup(c.team,c.season),
    observed:seasonPeriods(c.seasons),
    history:(c.hasReserve ? displayCareerSpells(c.spells) : c.spells.slice().sort((a,b) => a.from-b.from))
      .map(s => (s.through == null ? s.from + "–" : s.from === s.through ? String(s.from) : s.from + "–" + s.through) + (s.loan ? " · 임대" : ""))
  }));
}
