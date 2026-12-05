import {readJson} from "./json-data.mjs?v=20261205-perf";
import {escape, normalizeName, originalLabel} from "./archive.mjs?v=20261205-stability";
import {buildClubRegistry,splitClubLabel} from "./club-identity.mjs?v=20261205-stability";

let assets = {teams:{}, competitions:{}, photos:{}};
let portraits = {}, externalPortraits = {}, reference = () => undefined;
const nations = new Map();
let loading, photoRequest;
const json = file => readJson("./data/" + file + ".json");

let clubRequest, nationRequest;
export function loadEmblems({catalog = true,countries = catalog} = {}) {
  loading ||= json("emblems").then(value => { assets = value; }).catch(() => { loading = null; });
  if (catalog) clubRequest ||= Promise.all([json("clubs"),json("club-master").catch(() => null)]).then(([catalog,master]) => {
    reference = buildClubRegistry(master,catalog);
  }).catch(() => { clubRequest = null; });
  if (countries) nationRequest ||= json("countries").then(value => {
    nations.clear();
    for (const [id,c] of Object.entries(value)) {
      for (const label of [id,c.nameKo,...c.names]) nations.set(normalizeName(label),{id,...c});
    }
  }).catch(() => { nationRequest = null; });
  return Promise.all([loading,catalog && clubRequest,countries && nationRequest]);
}

export function loadPhotos() {
  photoRequest ||= Promise.all([
    json("portraits").then(value => { portraits = value; }).catch(() => { photoRequest = null; }),
    json("portraits-external").then(value => { externalPortraits = value; }).catch(() => { externalPortraits = {}; })
  ]);
  return photoRequest;
}

export function canonicalClub(team) {
  return reference(team) || team;
}

export function clubParts(team) { return splitClubLabel(team,reference); }

export function teamName(team) {
  if (team?.name?.includes(" / ")) return clubParts(team).map(part =>
    originalLabel(reference(part)?.name,part.nameOriginal,part.name)).join(" / ");
  const nation = nations.get(normalizeName(team?.id)) || nations.get(normalizeName(team?.name));
  return originalLabel(reference(team)?.name,team?.nameOriginal,nation?.names?.[0],team?.name,team?.id);
}

const startYear = season => Number(String(season).slice(0,4));
export function editionFor(entries,season,date) {
  const year = startYear(season);
  if (date) {
    const dated = entries?.find(entry => (entry.fromDate || entry.throughDate) &&
      date >= (entry.fromDate || entry.from + "-07-01") &&
      date <= (entry.throughDate || (entry.through + 1) + "-06-30"));
    if (dated) return dated;
  }
  return entries?.find(entry => year >= entry.from && year <= entry.through &&
    (!date || (date >= (entry.fromDate || "") && date <= (entry.throughDate || "9999"))));
}

export function teamEdition(team,season,country,date) {
  if (country) return;
  for (const key of [canonicalClub(team)?.id,team?.id,team?.name,team?.nameOriginal,...(reference(team)?.seasonIds || [])].filter(Boolean)) {
    const name = normalizeName(key);
    const versions = assets.teams[assets.aliases?.[name] || name] || assets.teams[key] || assets.externalTeamEditions?.[key];
    const entry = editionFor(versions,season,date);
    if (entry) return entry;
  }
}
export function competitionEdition(id,season) { return editionFor(assets.competitions[id],season); }

const missingPhoto = '<span class="player-photo photo-placeholder" aria-label="등록 사진 없음"></span>';
function fallback(short, classes) {
  return '<span class="' + escape(classes) + ' crest-fallback" aria-hidden="true">' + escape(short) + '</span>';
}
function image(urls,short,classes,size,{tone,title,eager = false} = {}) {
  const [src,...rest] = [...new Set(urls.filter(url => typeof url === "string" && /^(?:https:\/\/|\.\/assets\/)/.test(url)))];
  if (!src) return classes === "player-photo" ? missingPhoto : fallback(short,classes);
  return `<img class="${classes}" width="${size}" height="${size}" src="${escape(src)}" alt="" loading="${eager ? "eager" : "lazy"}" decoding="async" ${eager ? 'fetchpriority="high"' : ""}
    ${tone ? 'data-emblem-tone="' + escape(tone) + '"' : ""} ${title ? 'title="' + escape(title) + '"' : ""}
    data-image-fallback="${escape(short)}"${rest.length ? ' data-candidates="' + escape(JSON.stringify(rest)) + '"' : ""}>`;
}

export function crest(team,season,{country = false,date} = {}) {
  const short = team?.abbr || String(team?.id || team?.name || "·").slice(0,3).toUpperCase();
  if (country) {
    const entry = nations.get(normalizeName(team?.id)) || nations.get(normalizeName(team?.name));
    const flag = entry?.flag || team?.flag;
    return image([entry?.image,flag && entry?.id !== "SCG" && "https://flagcdn.com/w80/" + flag + ".png"],short,"archive-flag",32);
  }
  if (team?.name?.includes(" / ")) {
    const parts = clubParts(team);
    if (parts[0] !== team) return parts.length === 1 ? crest(parts[0],season,{date}) :
      '<span class="multi-crest">' + parts.map(part => crest(part,season,{date})).join("") + '</span>';
  }
  const historical = teamEdition(team,season,country,date), saved = reference(team);
  const contextual = assets.contextualClubImages?.[team?.id]?.[team?.country]?.[season];
  const available = saved?.images || [];
  const cached = url => available.find(asset => asset.source === url)?.image || url;
  const blocked = assets.blockedClubImages?.[saved?.id] || [];
  // Never replace an identified historical edition with a badge from another era.
  if (historical?.external) return image([historical.image],short,"archive-crest",32,{title:historical.title});
  const candidates = [historical?.image,cached(team?.crestUrl),team?.crestUrl,
    ...(team?.crestBackupUrls || []).flatMap(url => [cached(url),url]),contextual?.image,...available.map(a => a.image)];
  return image(candidates.filter(url => !blocked.includes(url)),short,"archive-crest",32,{tone:historical?.tone});
}

export function nationalityName(name) {
  return originalLabel(nations.get(normalizeName(name))?.names?.[0],name);
}

export function nationality(name) {
  if (!name) return "—";
  const c = nations.get(normalizeName(name));
  return c ? '<span class="team-label">' + crest(c,null,{country:true}) + escape(originalLabel(c.names?.[0])) + '</span>' : escape(originalLabel(name));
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
export function playerPhoto(id,{eager = false} = {}) {
  const photo = portraits[id] || assets.photos[id];
  if (photo) return image([photo.image],"","player-photo",120,{title:photo.credit + " · " + photo.license,eager});
  const linked = externalPortraits[id];
  return linked ? image([linked.image],"","player-photo",120,{title:linked.provider + " · 외부 원본",eager}) : missingPhoto;
}
export function photoCredit(id) {
  const p = portraits[id] || assets.photos[id];
  if (p) return `<a class="photo-credit" href="${escape(p.source)}" target="_blank" rel="noopener noreferrer">사진 · ${escape(p.credit)} · ${escape(p.license)}</a>`;
  const linked = externalPortraits[id];
  return linked ? `<a class="photo-credit" href="${escape(linked.source)}" target="_blank" rel="noopener noreferrer">사진 출처 · ${escape(linked.provider)} · 외부 원본 (사용권 미확인)</a>` : "";
}
if (typeof document !== "undefined") {
  document.addEventListener("load", event => {
    const image = event.target;
    if (image?.tagName === "IMG" && Object.hasOwn(image.dataset,"imageFallback")) image.dataset.imageReady = "";
  },true);
  document.addEventListener("error", event => {
    const img = event.target;
    if (img?.tagName !== "IMG" || !Object.hasOwn(img.dataset,"imageFallback")) return;
    const candidates = JSON.parse(img.dataset.candidates || "[]");
    if (candidates.length) {
      const next = candidates.shift();
      img.dataset.candidates = JSON.stringify(candidates);
      img.removeAttribute("data-emblem-tone");
      delete img.dataset.imageReady;
      img.src = next;
    } else {
      img.outerHTML = img.classList.contains("player-photo") ? missingPhoto : fallback(img.dataset.imageFallback,img.className);
    }
  },true);
}
