import {domestic, escape, european, normalizeName, positions, profileLink, seasonLink, originalLabel} from "./archive.mjs?v=20261205-stability";

const groups = [
  ["Domestic Leagues", Object.entries(domestic).map(([id,name]) => [name,seasonLink(id,"2025-26")])],
  ["European Competitions", Object.entries(european).map(([id,name]) => [name,seasonLink(id,"2025-26")])],
  ["World Collection", [["World Class","./world.html"],["World Best XI","./world.html?view=xi"],["World Managers","./world.html?view=managers"],["Hall of Fame","./hall-of-fame.html"]]],
  ["Players", [["Player Database","./players.html"],["Player Comparison","./compare.html"]]],
  ["Managers", [["Manager Database","./managers.html"],["Manager Comparison","./managers.html?view=compare"]]]
];
const link = ([name,url]) => `<a href="${escape(url)}">${escape(name)}</a>`;
const root = document.querySelector("[data-site-navigation]");
if (root) root.innerHTML = `<div class="site-navigation">
  <a class="brand" href="./" aria-label="Football Archive 홈"><img class="brand-symbol brand-logo" src="./assets/football-archive-emblem.svg" alt="" width="42" height="42">
    <span><strong>Football Archive</strong><small>Digital Football Collection</small></span></a>
  <nav aria-label="사이트 메뉴"><a class="global-home" href="./">Home</a>
    ${groups.slice(0,2).map(menu).join("")}<a href="./worldcup.html">FIFA World Cup</a>${groups.slice(2).map(menu).join("")}</nav>
  <button class="pill global-search-button" type="button" aria-haspopup="dialog">선수·감독 검색 <span aria-hidden="true">⌕</span></button></div>
  <dialog class="global-search" aria-labelledby="global-search-title"><div class="section-heading"><h2 id="global-search-title">선수·감독 검색</h2>
    <form method="dialog"><button class="pill">닫기</button></form></div>
    <form class="global-search-form" action="./players.html"><input type="search" name="q" aria-label="선수·감독·구단·국가 검색" placeholder="선수·감독·구단·국가 이름" autocomplete="off">
    <button type="submit" class="pill">전체 결과 보기</button></form><div class="global-suggestions" aria-live="polite"></div></dialog>`;

function menu([name, links]) {
  return `<details><summary>${escape(name)}</summary><div class="nav-links">${links.map(link).join("")}</div></details>`;
}

const dialog = root?.querySelector("dialog");
if (dialog) {
  const input = dialog.querySelector("input"), results = dialog.querySelector(".global-suggestions");
  let queryId = 0;
  root.querySelector(".global-search-button").addEventListener("click", () => { dialog.showModal(); input.focus(); });
  input.addEventListener("input", async () => {
    const id = ++queryId, query = input.value.trim();
    if (query.length < 2) { results.innerHTML = ""; return; }
    results.innerHTML = '<p class="muted">검색 중…</p>';
    try {
      const [players,coaching] = await Promise.all([
        import("./player-data.mjs?v=20261205-stability"),
        import("./manager-data.mjs?v=20261205-stability")
      ]);
      const [directory,managers] = await Promise.all([
        players.loadDirectory(),coaching.loadManagerMaster().catch(() => ({}))
      ]);
      if (id !== queryId) return;
      const matches = players.directorySearch(directory,query,"all",8);
      const needle = normalizeName(query);
      const coaches = [];
      for (const entry of Object.entries(managers)) {
        if (coaching.managerNameMatches(entry[1],needle)) coaches.push(entry);
        if (coaches.length === 5) break;
      }
      const playerRows = matches.map(([id,ko,name,born,country,pos]) =>
        `<a href="${escape(profileLink(id))}"><strong>${escape(originalLabel(name))}</strong><span>선수 · ${escape(born?.slice(0,4))} · ${escape(country)} · ${escape(positions[pos])}</span></a>`);
      const managerRows = coaches.map(([key,person]) => `<a href="${coaching.managerLink(key)}"><strong>${escape(originalLabel(person.nameOriginal))}</strong>
        <span>${person.nameKo ? escape(person.nameKo) + " · " : ""}감독</span></a>`);
      results.innerHTML = playerRows.length || managerRows.length ? playerRows.concat(managerRows).join("") :
        '<p class="muted">검색 결과 없음</p>';
    } catch {
      if (id === queryId) results.innerHTML = '<p class="muted">선수 목록을 불러올 수 없습니다.</p>';
    }
  });
}
const menus = [...(root?.querySelectorAll("nav details") || [])];
for (const active of menus) active.addEventListener("toggle", () => {
  if (active.open) for (const entry of menus) if (entry !== active) entry.open = false;
});
document.addEventListener("click", event => {
  if (!event.target.closest(".site-navigation nav")) for (const entry of menus) entry.open = false;
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") for (const entry of menus) entry.open = false;
});
