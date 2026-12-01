import {escape, normalizeName} from "./archive.mjs";
import {createClubResolver} from "./club-identity.mjs";

let assets = {teams:{}, competitions:{}, photos:{}};
let clubs = {}, portraits = {};
const nations = new Map();
let clubResolver = createClubResolver({}, {ambiguousIds:["maccabi"]});
let loading, photoRequest;
async function json(file) {
  const response = await fetch("./data/" + file + ".json");
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}

let clubRequest, nationRequest;
export function loadEmblems({catalog = true} = {}) {
  loading ||= json("emblems").then(value => { assets = value; }).catch(() => { loading = null; });
  if (!catalog) return loading;
  clubRequest ||= Promise.all([json("clubs"),json("club-master")]).then(([value,registry]) => {
    clubs = value;
    clubResolver = createClubResolver(clubs,registry);
  }).catch(() => { clubRequest = null; });
  nationRequest ||= json("countries").then(value => {
    nations.clear();
    for (const [id,c] of Object.entries(value)) {
      for (const label of [id,c.nameKo,...c.names]) nations.set(normalizeName(label),{id,...c});
    }
  }).catch(() => { nationRequest = null; });
  return Promise.all([loading,clubRequest,nationRequest]);
}

export function loadPhotos() {
  photoRequest ||= json("portraits").then(value => { portraits = value; }).catch(() => { photoRequest = null; });
  return photoRequest;
}

function reference(team) { return clubResolver.resolve(team); }
export function clubParts(team) { return clubResolver.parts(team); }
export function clubKey(team) {
  return clubResolver.idFor(team) || "unresolved:" + normalizeName(team?.id) + ":" + normalizeName(team?.name || team?.nameOriginal || team?.nameKo);
}
export function resolveClub(team) { return reference(team) || team; }
export function teamName(team) {
  const parts = clubParts(team);
  if (parts.length > 1 || parts[0] !== team) return parts.map(p => reference(p)?.nameKo || p?.nameKo || p?.name || p?.id || "—").join(" / ");
  return reference(team)?.nameKo || team?.nameKo || team?.name || team?.id || "—";
}

const startYear = season => Number(String(season).slice(0,4));
export function editionFor(entries, season) {
  return (entries || []).find(entry => startYear(season) >= entry.from && startYear(season) <= entry.through);
}

export function teamEdition(team,season,country) {
  if (country) return;
  const saved = reference(team);
  const rawId = clubResolver.isAmbiguous(team?.id) || (saved && clubs[team?.id] && clubResolver.idFor({id:team.id}) !== saved.id) ? null : team?.id;
  for (const key of [rawId,team?.name,team?.nameOriginal,saved?.id,saved?.name,...(saved?.aliases || [])].filter(Boolean)) {
    const name = normalizeName(key);
    const entry = editionFor(assets.teams[assets.aliases?.[name] || name],season);
    if (entry) return entry;
  }
}
export function competitionEdition(id,season) { return editionFor(assets.competitions[id],season); }

const missingPhoto = '<span class="player-photo photo-placeholder" aria-label="등록 사진 없음"></span>';
function fallback(short) {
  return '<span class="crest-fallback" aria-hidden="true">' + escape(short) + '</span>';
}
function image(urls,short,classes,size,{tone,title} = {}) {
  const [src,...rest] = [...new Set(urls.filter(url => typeof url === "string" && /^(?:https:\/\/|\.\/assets\/)/.test(url)))];
  if (!src) return classes === "player-photo" ? missingPhoto : fallback(short);
  return `<img class="${classes}" width="${size}" height="${size}" src="${escape(src)}" alt="" loading="lazy" decoding="async"
    ${tone ? 'data-emblem-tone="' + escape(tone) + '"' : ""} ${title ? 'title="' + escape(title) + '"' : ""}
    data-image-fallback="${escape(short)}"${rest.length ? ' data-candidates="' + escape(JSON.stringify(rest)) + '"' : ""}>`;
}

export function crest(team,season,{country = false} = {}) {
  const short = team?.abbr || String(team?.id || team?.name || "·").slice(0,3).toUpperCase();
  if (country) {
    const entry = nations.get(normalizeName(team?.id)) || nations.get(normalizeName(team?.name));
    const flag = entry?.flag || team?.flag;
    return image([entry?.image,flag && entry?.id !== "SCG" && "https://flagcdn.com/w80/" + flag + ".png"],short,"archive-flag",32);
  }
  const parts = clubParts(team);
  if (parts.length > 1) return '<span class="multi-crest">' + parts.map(p => crest(p,season)).join("") + '</span>';
  if (parts[0] !== team) return crest(parts[0],season);
  const historical = teamEdition(team,season), saved = reference(team);
  const raw = !clubResolver.isAmbiguous(team?.id) && clubResolver.idFor({id:team?.id}) === saved?.id ? clubs[team?.id] : null;
  const cached = url => url && url === raw?.source && raw.image ? raw.image : url && url === saved?.source && saved.image ? saved.image : url;
  const urls = [historical?.image,cached(team?.crestUrl),team?.crestUrl,...(team?.crestBackupUrls || []).flatMap(url => [cached(url),url]),saved?.image,raw?.image].filter(url => !clubResolver.blocked(team,url));
  return image(urls,short,"archive-crest",32,{tone:historical?.tone});
}

export function nationality(name) {
  if (!name) return "—";
  const c = nations.get(normalizeName(name));
  return c ? '<span class="team-label">' + crest(c,null,{country:true}) + escape(c.nameKo) + '</span>' : escape(name);
}
export function competitionLogo(id,season,meta = {}) {
  const e = competitionEdition(id,season);
  return image([e?.image,meta?.logoUrl,meta?.competitionLogoUrl,...(meta?.logoBackupUrls || []),assets.competitionFallbacks?.[id]?.image],
    id.toUpperCase(),"competition-logo",76,{tone:e?.tone});
}
export function cupSymbol(year) {
  const e = assets.cupSymbols?.[year];
  return e ? image([e.image],year,"cup-symbol",128,{title:year + " FIFA World Cup"}) : "";
}
export function playerPhoto(id) {
  const photo = portraits[id] || assets.photos[id];
  return photo ? image([photo.image],"","player-photo",120,{title:photo.credit + " · " + photo.license}) : missingPhoto;
}
export function photoCredit(id) {
  const p = portraits[id] || assets.photos[id];
  return p ? `<a class="photo-credit" href="${escape(p.source)}" target="_blank" rel="noopener noreferrer">사진 · ${escape(p.credit)} · ${escape(p.license)}</a>` : "";
}
if (typeof document !== "undefined") document.addEventListener("error", event => {
  const img = event.target;
  if (img?.tagName !== "IMG" || !Object.hasOwn(img.dataset,"imageFallback")) return;
  const candidates = JSON.parse(img.dataset.candidates || "[]");
  if (candidates.length) {
    const next = candidates.shift();
    img.dataset.candidates = JSON.stringify(candidates);
    img.removeAttribute("data-emblem-tone");
    img.src = next;
  } else {
    img.outerHTML = img.classList.contains("player-photo") ? missingPhoto : fallback(img.dataset.imageFallback);
  }
},true);
