/** Summarize published World Collection selections without inferring individual evaluation status. */
export function worldHistory(player, latestSeason = "2025-26") {
  const valid = season => typeof season === "string" && /^\d{4}-\d{2}$/.test(season) &&
    Number(season.slice(5)) === (Number(season.slice(0,4)) + 1) % 100;
  const records = new Set((player.records || []).filter(r => r.competition !== "worldcup" && valid(r.season)).map(r => r.season));
  const selections = new Map();
  for (const item of player.selections || []) {
    if (!valid(item.season) || (!item.worldClass && !item.xi)) continue;
    const prev = selections.get(item.season);
    selections.set(item.season,{...prev,...item,worldClass:!!(prev?.worldClass || item.worldClass),xi:item.xi || prev?.xi});
  }
  const wc = [...selections.values()].filter(item => item.worldClass).map(item => item.season).sort();
  const xi = [...selections.values()].filter(item => item.xi).length;
  let longest = 0, run = 0, previous = -Infinity;
  for (const season of wc) {
    const year = Number(season.slice(0,4));
    run = year === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest,run);
    previous = year;
  }
  const years = [...records,...selections.keys()].map(s => Number(s.slice(0,4)));
  // The latest published World Collection season, not an assumed future evaluation.
  const archiveEnd = Number(latestSeason.slice(0,4));
  const spells = player.clubCareer?.spells || player.earlyCareer?.spells || [];
  const openSpell = spells.some(s => Object.hasOwn(s,"through") && s.through === null && Number.isInteger(s.from) && s.from <= archiveEnd + 1);
  const cupYears = (player.records || []).filter(r => r.competition === "worldcup" && /^\d{4}$/.test(String(r.season))).map(r => Number(r.season));
  const active = player.retired !== true && player.status !== "retired" && (openSpell || player.active === true || player.status === "active");
  const confirmedThrough = Math.max(...cupYears.map(y=>Math.min(y-1,archiveEnd)), ...((player.clubCareer?.spells || []).filter(s=>Number.isInteger(s.through)).map(s=>Math.min(s.through-1,archiveEnd))));
  const timeline = [];
  if (years.length) {
    const end = Math.max(...years, confirmedThrough, active ? archiveEnd : -Infinity);
    for (let year = Math.min(...years); year <= end; year++) {
      const season = String(year) + "-" + String((year + 1) % 100).padStart(2,"0");
      const selection = selections.get(season);
      timeline.push({season,selection,state:selection?.xi ? "xi" : selection?.worldClass ? "wc" : records.has(season) ? "unlisted" : "unknown"});
    }
  }
  return {wc:wc.length,xi,longest,first:wc[0],last:wc.at(-1),timeline,selections};
}
