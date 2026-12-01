import {escape, normalizeName} from "./archive.mjs";

let assets = {teams:{}, competitions:{}, photos:{}};
let loading;

export function loadEmblems() {
  loading ||= fetch("./data/emblems.json").then(response => {
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }).then(value => { assets = value; }).catch(() => {});
  return loading;
}

export function teamName(team) {
  return team?.nameKo || team?.name || team?.id || "—";
}

const startYear = season => Number(String(season).slice(0, 4));

export function editionFor(entries, season) {
  return (entries || []).find(entry => startYear(season) >= entry.from && startYear(season) <= entry.through);
}

export function teamEdition(team, season, country) {
  const keys = country ? [team?.id] : [team?.id, team?.name, team?.nameOriginal];
  for (const key of keys.filter(Boolean)) {
    const id = assets.aliases?.[normalizeName(key)] || (country ? key : normalizeName(key));
    const entry = editionFor(assets.teams[id], season);
    if (entry) return entry;
  }
}

export function competitionEdition(competition, season) {
  return editionFor(assets.competitions[competition], season);
}

function image(url, fallback, classes, size, tone) {
  return `<img class="${classes}" width="${size}" height="${size}" src="${escape(url)}" alt="" loading="lazy" decoding="async" ${tone ? `data-emblem-tone="${escape(tone)}" ` : ""}data-image-fallback="${escape(fallback)}">`;
}

export function crest(team, season, {country = false, flag = false} = {}) {
  const short = team?.abbr || (country ? team?.id : String(team?.id || team?.name || "").replace(/[^A-Za-z0-9]/g,"").slice(0,3).toUpperCase()) || "·";
  const entry = teamEdition(team, season, country);
  if (entry) return image(entry.image, short, "archive-crest", 32, entry.tone);
  if (country && team?.flag && flag) return image("https://flagcdn.com/w80/" + team.flag + ".png", short, "archive-flag", 32);
  return `<span class="crest-fallback" aria-hidden="true">${escape(short)}</span>`;
}

export function competitionLogo(competition, season) {
  const entry = competitionEdition(competition, season);
  return entry ? image(entry.image, competition.toUpperCase(), "competition-logo", 76, entry.tone) : "";
}

export function playerPhoto(id) {
  const photo = assets.photos[id];
  return photo ? image(photo.image, "", "player-photo", 120) : "";
}

if (typeof document !== "undefined") document.addEventListener("error", event => {
  const img = event.target;
  if (img?.tagName !== "IMG" || !Object.hasOwn(img.dataset, "imageFallback")) return;
  const fallback = document.createElement("span");
  fallback.className = "crest-fallback";
  fallback.textContent = img.dataset.imageFallback;
  fallback.setAttribute("aria-hidden", "true");
  if (fallback.textContent) img.replaceWith(fallback);
  else img.remove();
}, true);
