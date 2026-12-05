const collator = new Intl.Collator("ko",{numeric:true,sensitivity:"base"});
const active = new Map();

export function installTableSorting({tiers,positions}) {
  function value(cell,label) {
    const item = cell.querySelector(".player-link strong") || cell.querySelector(".player-link,.tier") ||
      (cell.querySelectorAll(".team-label").length === 1 ? cell.querySelector(".team-label") : null);
    const copy = (item || cell).cloneNode(true);
    copy.querySelectorAll(".crest-fallback,.photo-placeholder,.player-original,.world-player-original,[aria-hidden],.champion-badge").forEach(el => el.remove());
    const raw = (cell.dataset.sortValue ?? copy.textContent).trim();
    if (!raw || /^[-—–]$/.test(raw)) return null;
    if (label.includes("티어") && tiers.includes(raw)) return tiers.indexOf(raw);
    if ((label.includes("포지션") || label.includes("전술 위치")) && positions.includes(raw)) return positions.indexOf(raw);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return Date.parse(raw);
    if (/^-?\d[\d,]*(\.\d+)?(?:회|시즌)?$/.test(raw)) return Number(raw.replace(/[,회]|시즌/g,""));
    return raw;
  }
  function key(table) {
    const section = table.closest("section,dialog");
    return location.pathname + location.search.replace(/&?(?:q|position|page)=[^&]*/g,"") + "|" +
      (section?.querySelector("h2,h3")?.textContent || "") + "|" + table.tHead.textContent;
  }
  function apply(table,{index,dir}) {
    const heads = [...table.tHead.rows[0].cells], head = heads[index];
    if (!head) return;
    heads.forEach(th => th.removeAttribute("aria-sort"));
    head.setAttribute("aria-sort",dir === 1 ? "ascending" : "descending");
    const bodies = [...table.tBodies];
    const rows = bodies.flatMap(body => [...body.rows]).map(row => ({row,v:value(row.cells[index],head.textContent)}));
    rows.sort((a,b) => a.v == null || b.v == null ? Number(a.v == null)-Number(b.v == null) :
      dir * (typeof a.v === "number" && typeof b.v === "number" ? a.v-b.v : collator.compare(a.v,b.v)));
    // Preserve the size of each body while applying the sort to the whole table.
    const counts = bodies.map(body => body.rows.length);
    let offset = 0;
    bodies.forEach((body,i) => {
      const end = offset + counts[i];
      body.append(...rows.slice(offset,end).map(r => r.row));
      offset = end;
    });
  }
  function setup(table) {
    if (!table.tHead || table.dataset.sortedReady || table.hasAttribute("data-static")) return;
    table.dataset.sortedReady = "1";
    for (const head of table.tHead.rows[0].cells) {
      if (["선정 이력","출처"].includes(head.textContent)) continue;
      const button = document.createElement("button");
      button.type = "button"; button.className = "sort-column"; button.textContent = head.textContent;
      button.setAttribute("aria-label",head.textContent);
      const icon = document.createElementNS("http://www.w3.org/2000/svg","svg");
      icon.setAttribute("class","sort-icon"); icon.setAttribute("viewBox","0 0 16 16");
      icon.setAttribute("aria-hidden","true"); icon.setAttribute("focusable","false");
      for (const [direction,points] of [["up","4 6 8 2 12 6"],["down","4 10 8 14 12 10"]]) {
        const chevron = document.createElementNS(icon.namespaceURI,"polyline");
        chevron.setAttribute("class","sort-" + direction);
        chevron.setAttribute("points",points);
        icon.append(chevron);
      }
      button.append(icon);
      head.replaceChildren(button); head.scope = "col";
    }
    const state = active.get(key(table));
    if (state) apply(table,state);
  }
  document.addEventListener("click",e => {
    const button = e.target.closest(".sort-column");
    if (!button) return;
    const head = button.closest("th"), table = head.closest("table");
    const state = {index:head.cellIndex,dir:head.getAttribute("aria-sort") === "ascending" ? -1 : 1};
    active.set(key(table),state); apply(table,state);
  });
  document.addEventListener("datagrid:rows-ready", ({target:table}) => {
    if (!table.matches("table.datagrid") || !table.tHead) return;
    const state = active.get(key(table));
    if (state) apply(table,state);
  });
  const check = node => {
    if (node.nodeType !== 1 || node.tagName === "TR") return;
    if (node.matches("table.datagrid")) setup(node);
    else node.querySelectorAll("table.datagrid").forEach(setup);
  };
  new MutationObserver(changes => changes.forEach(change => change.addedNodes.forEach(check)))
    .observe(document.documentElement,{childList:true,subtree:true});
  check(document.documentElement);
}

