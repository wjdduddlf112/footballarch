import {normalizeName} from "./archive.mjs";

export function buildClubRegistry(master, catalog) {
  const ids = new Map(), names = new Map();
  const clubs = master?.clubs || Object.fromEntries(Object.entries(catalog)
    .map(([id,club]) => [id,{...club,seasonIds:[id]}]));
  for (const [id, club] of Object.entries(clubs)) {
    const records = club.seasonIds.map(oldId => catalog[oldId]).filter(Boolean);
    const images = records.filter(r => r.image).map(r => ({image:r.image,source:r.source}));
    const record = {...club,id,images,...(images[0] || {})};
    for (const oldId of club.seasonIds) ids.set(oldId,record);
    const labels = [id,club.name,club.nameKo,...(club.aliases || []),...(club.nameHistory || []).map(row => row.name),...club.seasonIds];
    for (const raw of labels.filter(Boolean)) {
      const label = normalizeName(raw);
      if (!names.has(label)) names.set(label,record);
      else if (names.get(label)?.id !== id) names.set(label,null);
    }
  }
  return team => ids.get(team?.id) || names.get(normalizeName(team?.name)) || names.get(normalizeName(team?.id));
}
