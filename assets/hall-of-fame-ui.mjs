import {readJson} from './json-data.mjs?v=20261205-perf';
import {gridTable, normalizeName, normalizeTier, profileLink, originalLabel, tierBadge} from './archive.mjs?v=20261205-stability';
import {canonicalClub, clubParts, loadEmblems, loadPhotos, playerPhoto, teamName} from './emblems.mjs?v=20261205-stability';
import {teamMarkup} from './season.mjs?v=20261205-stability';
import {aggregateWorld, normalizeText, positions, rankHallRecords, worldClassTiers, hallTierCount, bindHallDialog} from './hall-of-fame.mjs?v=20261216-hof-six';

const content = document.getElementById('world-content');
let clubIndex = {};
const clubRecord = label => canonicalClub(clubIndex[normalizeName(label)] || {id:label,name:label});
const clubsFor = label => clubParts(clubRecord(label)).map(canonicalClub);
const emblem = (name,year) => name ? teamMarkup(clubRecord(name),year) : '—';
const escape = value => String(value ?? '—').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const table = gridTable;

function select(id, label, options) {
  return '<label><span>' + escape(label) + '</span><select id="' + id + '">' +
    options.map(([value, text]) => '<option value="' + escape(value) + '">' + escape(text) + '</option>').join('') +
    '</select></label>';
}

function seasonLink(season, view) {
  return '<a href="./world.html?' + new URLSearchParams({season, view}).toString().replace('&', '&amp;') + '">' + escape(season) + '</a>';
}

function renderDetails(record) {
  const wc = new Map(record.entries.map(entry => [entry.season, entry]));
  const xi = new Map(record.bestXi.map(entry => [entry.season, entry]));
  const seasons = [...new Set([...wc.keys(), ...xi.keys()])].sort();
  return '<p>' + escape(originalLabel(record.nameOriginal)) + ' · ' + escape(record.born) + '</p>' +
    '<p>최장 연속 ' + record.longestStreak + '시즌 · 최고 티어 ' + escape(normalizeTier(record.bestTier)) +
    ' · 기준 충족 후 ' + record.afterInduction + '회 추가 선정</p>' +
    table(['시즌', '세계 티어', 'WC 구단', 'WC 주 포지션', 'XI 시즌', 'XI 구단', 'XI 주 포지션', 'XI 전술 슬롯'], seasons.map(season => {
      const w = wc.get(season);
      const x = xi.get(season);
      return [w ? seasonLink(season, 'class') : escape(season), w ? tierBadge(w.tier) : '—', emblem(w?.club,season), escape(w?.position),
        x ? seasonLink(season, 'xi') : '—', emblem(x?.club,season), escape(x?.primaryPosition), escape(x?.slot)];
    }));
}

function renderHall({minimumWorldClassSeasons, summary, inducted, worldClassTop, bestXiTop}) {
  document.getElementById('hall-criterion').textContent = 'World Class 누적 ' + minimumWorldClassSeasons + '시즌 이상 선정 선수';
  const metrics = [
    ['World Class 평가 시즌', summary.worldClassSeasons + ' / ' + summary.totalSeasons],
    ['World Class 선정 선수', summary.worldClassPlayers],
    ['헌액 선수', summary.inducted],
    ['최다 World Class 선정', worldClassTop[0]?.worldClassCount ?? '—'],
    ['최다 Best XI 선정', bestXiTop[0]?.bestXiCount ?? '—'],
  ];
  const metric = ([label, value]) => '<div class="metric"><span class="name">' + escape(label) + '</span><strong class="value">' + escape(value) + '</strong></div>';
  const fullList = [['', '전체']];
  const allClubs = new Map();
  const rowClubs = new Map(inducted.map(record => {
    const clubs = new Map();
    for (const source of record.clubs.flatMap(clubsFor)) {
      allClubs.set(source.id,teamName(source));
      clubs.set(source.id,source);
    }
    return [record.id,clubs];
  }));
  const clubList = [...allClubs].sort((a,b) => a[1].localeCompare(b[1],'ko'));
  const counts = field => [...new Set(inducted.map(record => record[field]))].sort((a, b) => b - a)
    .map(count => [count, count + '회']);
  content.innerHTML = '<section class="panel"><div class="cards">' + metrics.map(metric).join('') + '</div>' +
    '<p class="world-note">Best XI ' + summary.bestXiSeasons + ' / ' + summary.totalSeasons +
    '시즌 · World Class 누적 ' + escape(minimumWorldClassSeasons) + '시즌 이상 선정된 선수를 헌액합니다.</p>' +
    '<div class="world-hof-controls">' +
    '<label><span>선수명 검색</span><input id="hof-search" type="search" placeholder="한글명 또는 원어명"></label>' +
    select('hof-position', '포지션', [...fullList, ...positions.map(p => [p, p])]) +
    select('hof-club', '소속 구단', [...fullList, ...clubList]) +
    select('hof-wc', 'WC', [...fullList, ...counts('worldClassCount')]) +
    select('hof-xi', 'Best XI', [...fullList, ...counts('bestXiCount')]) +
    select('hof-sort', '정렬', [['', '상위 티어 우선'], ['wc', 'WC 누적'], ...worldClassTiers.map(tier => [tier, normalizeTier(tier) + ' 선정 횟수'])]) +
    '</div><div id="hof-results" aria-live="polite"></div></section>' +
    '<dialog id="hof-detail" aria-labelledby="hof-detail-title"><div class="hof-detail-head"><h2 id="hof-detail-title"></h2>' +
    '<form method="dialog"><button class="pill" type="submit">닫기</button></form></div><div id="hof-detail-body"></div></dialog>';

  const control = id => document.getElementById('hof-' + id);
  const results = control('results');
  const dialog = control('detail');
  bindHallDialog(dialog);
  const byId = new Map(inducted.map(record => [record.id, record]));
  const rank = new Map(inducted.map((record,i) => [record.id,i+1]));
  let trigger;
  function drawRows() {
    const needle = normalizeText(control('search').value);
    const position = control('position').value;
    const club = control('club').value;
    const wc = control('wc').value;
    const xi = control('xi').value;
    const tier = control('sort').value;
    const filtered = inducted.filter(r =>
      (!needle || [r.nameKo, r.nameOriginal].some(name => normalizeText(name).includes(needle))) &&
      (!position || r.position === position) && (!club || rowClubs.get(r.id).has(club)) &&
      (!wc || r.worldClassCount === Number(wc)) && (!xi || r.bestXiCount === Number(xi))
    );
    if (tier === 'wc') filtered.sort((a, b) => b.worldClassCount - a.worldClassCount || rankHallRecords(a, b));
    else if (tier) filtered.sort((a, b) => b.tiers[tier] - a.tiers[tier] || rankHallRecords(a, b));
    results.innerHTML = filtered.length ? table(
      ['순위', '포지션', '선수', '생년월일', '주요 소속팀', 'WC', ...worldClassTiers.map(normalizeTier), 'Best XI', '최초 선정', '마지막 선정', '5회 달성 시즌', '선정 이력'],
      filtered.map(r => [
        rank.get(r.id), escape(r.position),
        '<a class="hof-player player-link" href="' + escape(profileLink(r.id,'world')) + '">' + playerPhoto(r.id) +
          '<span><strong>' + escape(originalLabel(r.nameOriginal)) + '</strong></span></a>',
        escape(r.born), '<span class="hall-clubs">' + [...rowClubs.get(r.id)].map(([id,team]) => {
          const seasons = r.entries.filter(e => clubsFor(e.club).some(c => c.id === id)).map(e => e.season).sort();
          const name = teamName(team);
          return '<span title="' + escape([name,...seasons].join(" · ")) + '">' + teamMarkup(team,seasons.at(-1)) + '</span>';
        }).join("") + '</span>',  r.worldClassCount, ...worldClassTiers.map(t => hallTierCount(t, r.tiers[t])), r.bestXiCount,
        escape(r.first), escape(r.last), escape(r.induction), '<button type="button" class="pill" data-hof-player="' + escape(r.id) + '">선정 이력</button>',
      ])
    ) : '<div class="world-empty"><strong>' + (inducted.length ? '검색 결과 없음' : '확정 헌액 기록 없음') +
      '</strong><span>' + (inducted.length ? '검색 또는 필터 조건을 바꿔 보세요.' :
        '확정 World Class 누적 선정이 5회에 도달하면 선수 기록이 표시됩니다.') + '</span></div>';
  }
  control('search').addEventListener('input', drawRows);
  for (const id of ['position', 'club', 'wc', 'xi', 'sort']) control(id).addEventListener('change', drawRows);
  results.addEventListener('click', event => {
    const button = event.target.closest('[data-hof-player]');
    const record = byId.get(button?.dataset.hofPlayer);
    if (!record) return;
    trigger = button;
    control('detail-title').textContent = originalLabel(record.nameOriginal);
    control('detail-body').innerHTML = renderDetails(record);
    dialog.showModal();
  });
  dialog.addEventListener('close', () => trigger?.focus({preventScroll:true}));
  drawRows();
}

const managerView = new URLSearchParams(location.search).get("view") === "managers";
const current = document.querySelector('[data-hall-kind="' + (managerView ? "managers" : "players") + '"]');
current.classList.add("active");
current.setAttribute("aria-current","page");
try {
  if (managerView) {
    document.getElementById("hall-criterion").textContent = "World Class Manager 누적 5시즌 이상 선정 감독";
    const data = import('./manager-data.mjs?v=20261205-stability').then(({loadManagerAssessments,loadManagerMaster}) =>
      Promise.all([loadManagerAssessments(),loadManagerMaster()]));
    const [{mountManagerHall},records] = await Promise.all([import('./manager-world.mjs?v=20261212-hof-ui'),data,loadEmblems()]);
    await mountManagerHall(content,records);
  } else {
    const [archive, clubs] = await Promise.all([
      readJson('./data/world-index.json?v=20261216-hof-six'), readJson('./data/players/world-teams.json').catch(() => ({})),loadEmblems(),loadPhotos()
    ]);
    clubIndex = clubs;
    renderHall(aggregateWorld(archive));
  }
} catch (error) {
  content.textContent = 'Hall of Fame 기록을 불러올 수 없습니다.';
  console.error(error);
} finally {
  content.setAttribute('aria-busy','false');
}
