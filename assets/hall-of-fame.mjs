export const positions = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'CAM', 'LW', 'RW', 'ST'];
export const worldClassTiers = ['S', 'A+', 'A', 'A-'];
export const worldTiers = [...worldClassTiers, 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D'];
const legacyMinimum = 5;
const normalizeWorldTier = tier => typeof tier === 'string' ? tier.replace(/^([ABC])0$/, '$1') : tier;
const formations = {
  '4-4-2': ['LB LCB RCB RB', 'LM LCM RCM RM', 'LST RST'],
  '4-3-1-2': ['LB LCB RCB RB', 'LCM DM RCM', 'CAM', 'LST RST'],
  '4-2-2-2': ['LB LCB RCB RB', 'LDM RDM', 'LAM RAM', 'LST RST'],
  '4-2-3-1': ['LB LCB RCB RB', 'LDM RDM', 'LAM CAM RAM', 'ST'],
  '4-3-3': ['LB LCB RCB RB', 'LCM DM RCM', 'LW ST RW'],
};
const statusValues = ['not_started', 'evidence_pending', 'draft_unapproved', 'approved', 'published_review'];
const seasonFormat = /^(\d{4})-(\d{2})$/;

export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .trim().replace(/[^\p{L}\p{N}]+/gu, ' ');
}

function validSeason(season) {
  const match = season.match(seasonFormat);
  return !!match && (Number(match[1]) + 1) % 100 === Number(match[2]);
}

function validBirth(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function readIdentities(db, issues) {
  const players = new Map(Object.entries(db.players));
  const aliases = new Map();
  const held = new Set();
  for (const [id, mapping] of Object.entries(db.playerAliases ?? {})) {
    const from = players.get(id);
    const to = players.get(mapping?.playerId);
    if (id !== mapping?.playerId && from && to && !Object.hasOwn(db.playerAliases, mapping.playerId) &&
        validBirth(from.born) && from.born === to.born && typeof mapping.evidence === 'string' && mapping.evidence.trim()) {
      aliases.set(id, mapping.playerId);
    } else {
      held.add(id);
      issues.push({code: 'unverified_alias', playerId: id});
    }
  }
  const sameBio = new Map();
  for (const [id, bio] of players) {
    if (aliases.has(id) || held.has(id)) continue;
    if (typeof bio?.nameOriginal !== 'string' || !bio.nameOriginal.trim() || !validBirth(bio.born)) {
      held.add(id);
      issues.push({code: 'incomplete_identity', playerId: id});
      continue;
    }
    const key = normalizeText(bio.nameOriginal) + '/' + bio.born;
    const matches = sameBio.get(key) ?? [];
    matches.push(id);
    sameBio.set(key, matches);
  }
  for (const matches of sameBio.values()) {
    if (matches.length < 2) continue;
    for (const id of matches) held.add(id);
    issues.push({code: 'identity_needs_reconciliation', playerIds: matches});
  }
  return id => {
    const canonical = aliases.get(id) ?? id;
    return players.has(canonical) && !held.has(id) && !held.has(canonical) ? canonical : null;
  };
}

function readWorldClass(season, entry, resolve, issues, requireComplete) {
  const {worldClass, candidates} = entry;
  if (!Array.isArray(worldClass.rankings) || !Array.isArray(candidates) || !candidates.length) {
    issues.push({code: 'missing_world_class_inputs', season});
    return null;
  }
  const evaluated = new Map();
  let invalid = false;
  for (const row of candidates) {
    const id = resolve(row?.playerId);
    const pending = !requireComplete && row?.worldTier == null && row?.worldClass == null;
    if (!id && pending) continue;
    if (!id || evaluated.has(id)) {
      issues.push({code: id ? 'duplicate_candidate' : 'unresolved_candidate', season, playerId: row?.playerId});
      invalid = true;
      continue;
    }
    if (!pending && (!worldTiers.includes(normalizeWorldTier(row.worldTier)) || row.worldClass !== worldClassTiers.includes(normalizeWorldTier(row.worldTier)))) {
      issues.push({code: 'invalid_candidate_evaluation', season, playerId: row?.playerId});
      invalid = true;
    }
    evaluated.set(id, row);
  }
  const selections = new Map();
  for (const row of worldClass.rankings) {
    const id = resolve(row?.playerId);
    const candidate = evaluated.get(id);
    if (!id || !candidate?.worldClass || normalizeWorldTier(candidate.worldTier) !== normalizeWorldTier(row.tier) ||
        candidate.primaryPosition !== row.position || !positions.includes(row.position) ||
        typeof row.club !== 'string' || !row.club.trim()) {
      issues.push({code: 'invalid_world_class_selection', season, playerId: row?.playerId});
      invalid = true;
    } else if (selections.has(id)) {
      issues.push({code: 'duplicate_world_class_selection', season, playerId: id});
      invalid = true;
    } else {
      selections.set(id, {season, tier: normalizeWorldTier(row.tier), position: row.position, club: row.club});
    }
  }
  for (const [id, row] of evaluated) {
    if (row.worldClass === true && !selections.has(id)) {
      issues.push({code: 'missing_world_class_selection', season, playerId: id});
      invalid = true;
    }
  }
  return invalid ? null : selections;
}

function readBestXi(season, bestXi, resolve, issues) {
  const lines = formations[bestXi.formation];
  if (!lines || !Array.isArray(bestXi.slots) || bestXi.slots.length !== 11) {
    issues.push({code: 'invalid_xi_formation_or_size', season});
    return null;
  }
  const requiredSlots = new Set(['GK', ...lines.join(' ').split(' ')]);
  const slotRows = new Map();
  const selections = new Map();
  const coordinates = new Set();
  let invalid = false;
  for (const row of bestXi.slots) {
    const id = resolve(row?.playerId);
    const slot = row?.slot ?? row?.position;
    if (!id || selections.has(id) || !requiredSlots.delete(slot) || slot !== row.position ||
        !positions.includes(row.primaryPosition) || (slot === 'GK') !== (row.primaryPosition === 'GK') ||
        typeof row.club !== 'string' || !row.club.trim() ||
        ![row.x, row.y].every(v => Number.isFinite(v) && v > 0 && v < 100) ||
        coordinates.has(row.x + '/' + row.y)) {
      issues.push({code: 'invalid_xi_slot_or_duplicate', season, playerId: row?.playerId, slot});
      invalid = true;
      continue;
    }
    coordinates.add(row.x + '/' + row.y);
    slotRows.set(slot, row);
    selections.set(id, {season, club: row.club, primaryPosition: row.primaryPosition, slot});
  }
  if (invalid) return null;
  let previousMinY = slotRows.get('GK').y;
  for (const line of lines) {
    const rows = line.split(' ').map(slot => slotRows.get(slot));
    if (rows.some((row, index) => row.y >= previousMinY || (index > 0 && row.x <= rows[index - 1].x))) {
      issues.push({code: 'invalid_xi_pitch_layout', season});
      return null;
    }
    previousMinY = Math.min(...rows.map(row => row.y));
  }
  return selections;
}

// Rank by the number of selections at each higher tier first, independently of qualification.
export function compareHallTierCounts(a, b) {
  const counts = (row, tier) => row.tiers[tier] ?? (tier === 'A' ? row.tiers.A0 : 0) ?? 0;
  for (const tier of worldClassTiers) {
    const difference = counts(b, tier) - counts(a, tier);
    if (difference) return difference;
  }
  return 0;
}

export function hallTierCount(tier, count) {
  const grade = {S:'s', 'A+':'a-plus', A0:'a', A:'a', 'A-':'a-minus'}[tier];
  const value = Number(count) || 0;
  return value ? '<span class="tier hof-tier-count tier-grade-' + grade + '">' + value + '</span>' :
    '<span class="hof-tier-zero">0</span>';
}

// Native dialog backdrop taps must close even on mobile; internal padding and scroll gestures must not.
export function bindHallDialog(dialog) {
  let beganOutside = false;
  const outside = event => {
    const r = dialog.getBoundingClientRect();
    return event.target === dialog &&
      (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom);
  };
  dialog.addEventListener('pointerdown', event => { beganOutside = outside(event); });
  dialog.addEventListener('pointercancel', () => { beganOutside = false; });
  dialog.addEventListener('click', event => {
    if (beganOutside && outside(event) && dialog.open) dialog.close();
    beganOutside = false;
  });
}

export function rankHallRecords(a, b) {
  return compareHallTierCounts(a, b) ||
    b.bestXiCount - a.bestXiCount ||
    a.nameOriginal.localeCompare(b.nameOriginal, 'en', {sensitivity: 'base'}) || a.id.localeCompare(b.id);
}

function longestStreak(entries) {
  let longest = 0;
  let current = 0;
  let previous = null;
  for (const {season} of entries) {
    const year = Number(season.slice(0, 4));
    current = year === previous + 1 ? current + 1 : 1;
    longest = Math.max(longest, current);
    previous = year;
  }
  return longest;
}

export function aggregateWorld(db, {includeDrafts = false} = {}) {
  if (db?.schemaVersion !== 1 || ![db.seasons, db.players].every(v => v && typeof v === 'object' && !Array.isArray(v))) {
    throw new Error('Invalid WORLD schema');
  }
  const minimum = db.meta?.hallOfFame?.minimumWorldClassSeasons ?? legacyMinimum;
  if (!Number.isSafeInteger(minimum) || minimum < 1) throw new Error('Invalid Hall of Fame qualification threshold');
  const issues = [];
  const resolve = readIdentities(db, issues);
  const wc = new Map();
  const xi = new Map();
  const seasonStatus = [];
  for (const [season, entry] of Object.entries(db.seasons).sort(([a], [b]) => a.localeCompare(b))) {
    const wcStatus = entry?.worldClass?.status;
    const xiStatus = entry?.bestXi?.status;
    if (!validSeason(season) || !statusValues.includes(wcStatus) || !statusValues.includes(xiStatus)) {
      issues.push({code: 'invalid_season_or_status', season});
      seasonStatus.push({season, worldClass: 'held', bestXi: 'held'});
      continue;
    }
    const accept = status => status === 'approved' || status === 'published_review' ||
      (includeDrafts && status === 'draft_unapproved');
    const wcRows = accept(wcStatus) ? readWorldClass(season, entry, resolve, issues, wcStatus === 'approved') : null;
    let xiRows = accept(xiStatus) ? readBestXi(season, entry.bestXi, resolve, issues) : null;
    if (xiRows && db.meta?.bestXi?.requiresWorldClass &&
        (!wcRows || [...xiRows.keys()].some(id => !wcRows.has(id)))) {
      issues.push({code: 'best_xi_outside_world_class', season});
      xiRows = null;
    }
    seasonStatus.push({
      season,
      worldClass: accept(wcStatus) && !wcRows ? 'held' : wcStatus,
      bestXi: accept(xiStatus) && !xiRows ? 'held' : xiStatus,
    });
    for (const [rows, store] of [[wcRows, wc], [xiRows, xi]]) {
      for (const [id, row] of rows ?? []) {
        if (!store.has(id)) store.set(id, []);
        store.get(id).push(row);
      }
    }
  }
  const records = [...new Set([...wc.keys(), ...xi.keys()])].map(id => {
    const {nameKo, nameOriginal, born} = db.players[id];
    const entries = wc.get(id) ?? [];
    const bestXi = xi.get(id) ?? [];
    const tiers = Object.fromEntries(worldClassTiers.map(tier => [tier, 0]));
    const byPosition = {};
    for (const entry of entries) {
      tiers[entry.tier]++;
      byPosition[entry.position] = (byPosition[entry.position] ?? 0) + 1;
    }
    const position = Object.keys(byPosition).sort((a, b) => byPosition[b] - byPosition[a] || positions.indexOf(a) - positions.indexOf(b))[0] ?? null;
    const clubs = [...new Set(entries.flatMap(entry => entry.club.split(' / ')))].sort((a, b) => a.localeCompare(b, 'en'));
    const qualified = entries.length >= minimum;
    return {
      id, nameKo, nameOriginal, born, position, byPosition, clubs, entries, bestXi, tiers,
      worldClassCount: entries.length, bestXiCount: bestXi.length,
      first: entries[0]?.season ?? null, last: entries.at(-1)?.season ?? null,
      longestStreak: longestStreak(entries),
      bestTier: worldClassTiers.find(tier => tiers[tier]) ?? null,
      qualified, induction: entries[minimum - 1]?.season ?? null,
      afterInduction: qualified ? entries.length - minimum : 0,
    };
  }).sort(rankHallRecords);
  const worldClassPlayers = records.filter(record => record.worldClassCount);
  const inducted = worldClassPlayers.filter(record => record.qualified);
  const worldClassTop = [...worldClassPlayers].sort((a,b) => b.worldClassCount - a.worldClassCount || rankHallRecords(a,b)).slice(0, 20);
  const bestXiTop = records.filter(record => record.bestXiCount)
    .sort((a, b) => b.bestXiCount - a.bestXiCount || rankHallRecords(a, b)).slice(0, 20);
  const countBy = (list, property) => list.reduce((counts, record) => {
    const value = record[property];
    counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
  const counted = status => status === 'approved' || status === 'published_review' ||
    (includeDrafts && status === 'draft_unapproved');
  return {
    minimumWorldClassSeasons: minimum, records, inducted, worldClassTop, bestXiTop, seasonStatus, issues,
    summary: {
      totalSeasons: seasonStatus.length,
      worldClassSeasons: seasonStatus.filter(s => counted(s.worldClass)).length,
      bestXiSeasons: seasonStatus.filter(s => counted(s.bestXi)).length,
      worldClassSelections: worldClassPlayers.reduce((sum, r) => sum + r.worldClassCount, 0),
      bestXiSelections: records.reduce((sum, r) => sum + r.bestXiCount, 0),
      worldClassPlayers: worldClassPlayers.length,
      inducted: inducted.length,
      byPosition: countBy(inducted, 'position'),
      byWorldClassCount: countBy(worldClassPlayers, 'worldClassCount'),
    },
  };
}
