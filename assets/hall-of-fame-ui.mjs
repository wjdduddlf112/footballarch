import {aggregateWorld, normalizeText, positions, rankHallRecords, worldClassTiers} from './hall-of-fame.mjs';

const content = document.getElementById('world-content');
const status = document.getElementById('world-status');
const escape = value => String(value ?? '—').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function table(headers, rows) {
  return '<div class="table-scroll"><table class="datagrid"><thead><tr>' +
    headers.map(label => '<th scope="col">' + escape(label) + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(cell => '<td>' + cell + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>';
}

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
  return '<p>' + escape(record.nameOriginal) + ' · ' + escape(record.born) + '</p>' +
    '<p>최장 연속 ' + record.longestStreak + '시즌 · 최고 티어 ' + escape(record.bestTier) +
    ' · 기준 충족 후 ' + record.afterInduction + '회 추가 선정</p>' +
    table(['시즌', '세계 티어', 'WC 구단', 'WC 주 포지션', 'XI 시즌', 'XI 구단', 'XI 주 포지션', 'XI 전술 슬롯'], seasons.map(season => {
      const w = wc.get(season);
      const x = xi.get(season);
      return [w ? seasonLink(season, 'class') : escape(season), escape(w?.tier), escape(w?.club), escape(w?.position),
        x ? seasonLink(season, 'xi') : '—', escape(x?.club), escape(x?.primaryPosition), escape(x?.slot)];
    }));
}

function renderHall({summary, inducted, worldClassTop, bestXiTop, issues}) {
  const complete = summary.worldClassSeasons === summary.totalSeasons && summary.bestXiSeasons === summary.totalSeasons && summary.totalSeasons > 0 && !issues.length;
  status.textContent = complete ? '시즌 평가 반영' : '시즌 기록 집계 중';
  const metrics = [
    ['World Class 평가 시즌', summary.worldClassSeasons + ' / ' + summary.totalSeasons],
    ['World Class 선정 선수', summary.worldClassPlayers],
    ['헌액 선수', summary.inducted],
    ['최다 World Class 선정', worldClassTop[0]?.worldClassCount ?? '—'],
    ['최다 Best XI 선정', bestXiTop[0]?.bestXiCount ?? '—'],
  ];
  const metric = ([label, value]) => '<div class="metric"><span class="name">' + escape(label) + '</span><strong class="value">' + escape(value) + '</strong></div>';
  const fullList = [['', '전체']];
  const clubs = [...new Set(inducted.flatMap(record => record.clubs))].sort((a, b) => a.localeCompare(b, 'en'));
  const counts = field => [...new Set(inducted.map(record => record[field]))].sort((a, b) => b - a)
    .map(count => [count, count + '회']);
  content.innerHTML = '<section class="panel"><div class="cards">' + metrics.map(metric).join('') + '</div>' +
    '<p class="world-note">Best XI ' + summary.bestXiSeasons + ' / ' + summary.totalSeasons +
    '시즌 · World Class 누적 5시즌 이상을 헌액에 집계합니다.</p>' +
    (issues.length ? '<p class="world-note">집계 검증 항목 ' + issues.length + '건이 보류 중입니다.</p>' : '') +
    '<div class="world-hof-controls">' +
    '<label><span>선수명 검색</span><input id="hof-search" type="search" placeholder="한글명 또는 원어명"></label>' +
    select('hof-position', '포지션', [...fullList, ...positions.map(p => [p, p])]) +
    select('hof-club', '소속 구단', [...fullList, ...clubs.map(club => [club, club])]) +
    select('hof-wc', 'World Class', [...fullList, ...counts('worldClassCount')]) +
    select('hof-xi', 'Best XI', [...fullList, ...counts('bestXiCount')]) +
    select('hof-sort', '정렬', [['', 'World Class 누적'], ...worldClassTiers.map(tier => [tier, tier + ' 선정 횟수'])]) +
    '</div><div id="hof-results" aria-live="polite"></div></section>' +
    '<dialog id="hof-detail" aria-labelledby="hof-detail-title"><div class="hof-detail-head"><h2 id="hof-detail-title"></h2>' +
    '<form method="dialog"><button class="pill" type="submit">닫기</button></form></div><div id="hof-detail-body"></div></dialog>';

  const control = id => document.getElementById('hof-' + id);
  const results = control('results');
  const dialog = control('detail');
  const byId = new Map(inducted.map(record => [record.id, record]));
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
      (!position || r.position === position) && (!club || r.clubs.includes(club)) &&
      (!wc || r.worldClassCount === Number(wc)) && (!xi || r.bestXiCount === Number(xi))
    );
    if (tier) filtered.sort((a, b) => b.tiers[tier] - a.tiers[tier] || rankHallRecords(a, b));
    results.innerHTML = filtered.length ? table(
      ['순번', '포지션', '선수', '생년월일', 'World Class', ...worldClassTiers, 'Best XI', '최초 선정', '마지막 선정', '헌액 기준 충족'],
      filtered.map((r, index) => [
        index + 1, escape(r.position),
        '<button class="hof-player" type="button" data-hof-player="' + escape(r.id) + '">' +
          '<strong>' + escape(r.nameKo || r.nameOriginal) + '</strong><span class="world-player-original">' +
          escape(r.nameOriginal) + '</span></button>',
        escape(r.born), r.worldClassCount, ...worldClassTiers.map(t => r.tiers[t]), r.bestXiCount,
        escape(r.first), escape(r.last), escape(r.induction),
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
    control('detail-title').textContent = record.nameKo || record.nameOriginal;
    control('detail-body').innerHTML = renderDetails(record);
    dialog.showModal();
  });
  dialog.addEventListener('close', () => trigger?.focus());
  drawRows();
}

try {
  const response = await fetch('./data/world-index.json', {cache: 'no-store'});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  renderHall(aggregateWorld(await response.json()));
} catch (error) {
  status.textContent = '데이터 로드 실패';
  content.textContent = '새로고침하거나 WORLD 데이터 파일을 확인하세요.';
  console.error(error);
}
