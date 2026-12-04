import {execFileSync, spawnSync} from "node:child_process";
import {appendFileSync, existsSync} from "node:fs";
import {pathToFileURL} from "node:url";

const playerTest = "scripts/test-archive-2.mjs";
const managerTest = "scripts/test-manager-archive.mjs";
const hallTest = "scripts/test-hall-of-fame.mjs";
const seasonPattern = /^data\/(bundesliga|laliga|ligue1|premierleague|seriea|ucl|uel|uecl)-(\d{4}-\d{2})\.json$/;
const catalog = /^(?:data\/(?:portraits(?:-external)?|emblems)\.json|assets\/(?:collection\/|.*\.(?:avif|gif|ico|jpe?g|png|svg|webp)$))/i;
const manager = /^data\/manager(?:s\/|-)/;
const edition = /^data\/(?:worldcup-\d{4}|(?:bundesliga|laliga|ligue1|premierleague|seriea|ucl|uel|uecl)-\d{4}-\d{2})\.json$/;
const scopeFiles = /^(?:\.github\/workflows\/verify-archive-2\.yml|scripts\/(?:test-)?ci-archive\.mjs)$/;
const imageTests = "historical asset|published image|emblem fallbacks|portraits|portrait references";

const seasonYear = season => Number(season.slice(0, 4));
const between = (season, from, to) => seasonYear(season) >= from && seasonYear(season) <= to;
const seasonLabel = year => `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
const seasons = (from, to) => Array.from({length: to - from + 1}, (_, offset) => seasonLabel(from + offset));

// The retained manual workflows also contain production checks and evidence
// probes. This list runs their repeatable local assertions against the PR tree.
const historical = [
  ...seasons(1999, 2008).map(s => ["bundesliga", s, `verify-bundesliga-${s}-draft.mjs`, `verify-bundesliga-${s}-live.mjs`]),
  ...seasons(2009, 2011).map(s => ["bundesliga", s, `validate_bundesliga_${s.replace("-", "_")}.py`, `browser_smoke_bundesliga_${s.replace("-", "_")}.cjs`]),
  ...seasons(1999, 2002).map(s => ["premierleague", s, `verify-pl-${s}-draft.mjs`, `verify-pl-${s}-live.mjs`]),
  ...seasons(2011, 2025).map(s => ["premierleague", s, `verify-pl-${s}-draft.mjs`]),
  ...seasons(2006, 2011).map(s => ["ucl", s, `verify-ucl-${s}-draft.mjs`, `verify-ucl-${s}-live.mjs`]),
];

export function plan(paths, full = false) {
  const changed = pattern => paths.some(path => pattern.test(path));
  const pipeline = changed(scopeFiles);
  const commonCode = changed(/^(?:[^/]+\.html$|assets\/(?!collection\/).+\.(?:[cm]?js|css|json)$|\.nojekyll$)/);
  const allSeasons = full || commonCode || changed(/^scripts\/verify-(?:live-season|ligue1-live)\.mjs$/);
  const core = full || pipeline || commonCode;
  const seasonData = changed(edition);
  const uefa = paths.flatMap(path => {
    const match = path.match(seasonPattern);
    return match && ["ucl", "uel", "uecl"].includes(match[1]) ? [match[2]] : [];
  });
  const ligue1 = paths.flatMap(path => {
    const match = path.match(seasonPattern);
    return match?.[1] === "ligue1" ? [match[2]] : [];
  });
  // Unknown inputs under data/ keep the broad dependency coverage. Known
  // catalog/manager inputs have independent assertions and derived outputs.
  const playerData = paths.some(path => path.startsWith("data/") && !manager.test(path) && !catalog.test(path));
  const player = core || playerData || changed(/^scripts\/(?:build-player-directory|test-(?:archive-2|hall-of-fame)|audit-global-player-structure|verify-held-same-date-groups|verify-player-integration)\.mjs$|^scripts\/import-player-nationalities\.py$/);
  const managers = core || seasonData || changed(manager) || changed(/^data\/(?:world-index|club-master|clubs|countries)\.json$|^scripts\/(?:.*manager.*\.mjs|import-.*manager.*\.py)$/);
  const images = core || changed(catalog);
  const world = core || playerData || changed(/^scripts\/(?:audit-world-candidate-evidence|verify-world-integration)\.mjs$|^audit\/world-candidate-evidence/);
  const bestXi = core || uefa.length > 0 || changed(/^scripts\/verify-(?:uefa-best-xi-completeness|ucl-early-best-xi-browser)\.mjs$|^audit\/uefa-xi-selection-discrepancies-2-0-2\.json$/);
  const archive = new Map();
  const browsers = new Map();
  const add = (steps, ...command) => steps.set(JSON.stringify(command), command);
  const check = script => add(archive, script.endsWith(".py") ? "python3" : "node", "scripts/" + script);
  const browser = (script, engine = "chromium") => add(browsers, script, engine);

  if (pipeline || full) add(archive, "node", "--test", "scripts/test-ci-archive.mjs");
  if (player || managers || images) {
    if (player) check("build-player-directory.mjs");
    if (managers) check("build-manager-directory.mjs");
    const derived = [...(player ? ["data/players"] : []),
      ...(managers ? ["data/managers/index.json", "data/managers/coverage.json"] : [])];
    if (derived.length) add(archive, "git", "diff", "--exit-code", "--", ...derived);
    const tests = [...(player ? [playerTest, hallTest] : []), ...(managers ? [managerTest] : [])];
    if (tests.length) add(archive, "node", "--test", ...tests);
    if (images && !player) add(archive, "node", "--test", "--test-name-pattern=" + imageTests, playerTest);
  }
  if (core || seasonData || changed(/^scripts\/audit-global-player-structure\.mjs$/)) check("audit-global-player-structure.mjs");
  if (player) check("verify-held-same-date-groups.mjs");
  if (world) {
    check("verify-world-integration.mjs");
    check("audit-world-candidate-evidence.mjs");
    add(archive, "git", "diff", "--exit-code", "--", "audit/world-candidate-evidence-summary-2-1-0.json");
  }
  if (bestXi) check("verify-uefa-best-xi-completeness.mjs");
  if (commonCode || full) {
    for (const path of paths.filter(path => /^assets\/.+\.[cm]?js$/.test(path) && existsSync(path))) {
      add(archive, "node", "--check", path);
    }
  }
  if (core || changed(/^scripts\/smoke-archive-2\.mjs$/) || (player && !seasonData)) {
    browser("smoke-archive-2.mjs");
    browser("smoke-archive-2.mjs", "webkit");
  }
  if (core || changed(manager) || changed(/^scripts\/smoke-manager-archive\.mjs$/)) {
    browser("smoke-manager-archive.mjs");
    browser("smoke-manager-archive.mjs", "webkit");
  }

  for (const [competition, season, structure, smoke] of historical) {
    const year = seasonYear(season);
    const relatedEvidence = competition === "premierleague" &&
      paths.some(path => path.startsWith(`audit/player-research/premierleague-${season}-`) ||
        path === `audit/PLAYER_PREMIERLEAGUE_${season.replace("-", "_")}_DRAFT_REVIEW.md`);
    const standings = competition === "bundesliga" && year <= 2008 &&
      paths.includes("data/bundesliga-standings-verified-1999-2026.json");
    const selected = allSeasons || relatedEvidence || standings || paths.includes(`data/${competition}-${season}.json`) ||
      paths.includes("scripts/" + structure) || (smoke && paths.includes("scripts/" + smoke));
    if (selected) {
      check(structure);
      if (competition === "bundesliga" && year <= 2008) {
        check("verify-bundesliga.mjs");
        check("verify-player-integration.mjs");
      }
    }
    const checksPrevious = competition === "ucl" || (competition === "bundesliga" && year > 1999);
    if (smoke && (selected || (checksPrevious && paths.includes(`data/${competition}-${seasonLabel(year - 1)}.json`)))) browser(smoke);
  }
  if (changed(/^data\/bundesliga-clubs-|^audit\/bundesliga-rsssf-|^scripts\/verify-bundesliga\.mjs$/)) {
    check("verify-bundesliga.mjs");
  }

  for (const [from, to] of [[2008, 2016], [2017, 2025]]) {
    const range = seasons(from, to);
    for (const competition of ["ucl", "uel"]) {
      const script = `verify-${competition}-${range[0]}-${range.at(-1)}-audit.mjs`;
      if (core || uefa.some(season => between(season, from, to)) ||
          paths.includes("scripts/" + script) || changed(/^scripts\/uel-historical-patch-core\.mjs$/)) check(script);
    }
  }
  for (const season of seasons(2012, 2019)) {
    const script = `verify-uefa-${season}-live.mjs`;
    if (allSeasons || uefa.includes(season) || paths.includes("scripts/" + script)) browser(script);
  }
  for (const [segment, from, to] of [[2, 2008, 2016], [3, 2017, 2025]]) {
    const script = `verify-ligue1-segment${segment}-browser.mjs`;
    const segmentChanged = paths.includes("scripts/" + script);
    if (allSeasons || segmentChanged) browser(script);
    for (const season of seasons(from, to)) {
      const structure = `verify-ligue1-${season}.mjs`;
      if (allSeasons || segmentChanged) check(structure);
    }
  }
  for (const season of ["2000-01", "2003-04", "2004-05", "2007-08", "2008-09", "2009-10", "2015-16"]) {
    const script = `verify-ligue1-${season}-browser.mjs`;
    if (core || ligue1.includes(season) || paths.includes("scripts/" + script)) browser(script);
  }
  if (pipeline) {
    for (const script of ["verify-bundesliga-2002-03-draft.mjs", "verify-bundesliga-2005-06-draft.mjs"]) check(script);
    for (const script of ["verify-ucl-2006-07-live.mjs", "browser_smoke_bundesliga_2009_10.cjs",
      "verify-pl-2000-01-live.mjs", "verify-bundesliga-2002-03-live.mjs", "verify-bundesliga-2005-06-live.mjs",
      ...seasons(2012, 2019).map(season => `verify-uefa-${season}-live.mjs`)]) browser(script);
  }
  return {archive: [...archive.values()], browsers: [...browsers.values()]};
}

function run(command, env = process.env) {
  console.log("Running", command.join(" "));
  const result = spawnSync(command[0], command.slice(1), {stdio: "inherit", env});
  if (result.error) throw result.error;
  return result.status === 0;
}

function main() {
  const [phase, input] = process.argv.slice(2);
  if (phase === "plan") {
    const paths = input === "--full" ? [] :
      execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"], {encoding: "utf8"})
        .split("\0").filter(Boolean);
    const selected = plan(paths, input === "--full");
    console.log(JSON.stringify(selected, null, 2));
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,
      `archive=${selected.archive.length > 0}\nbrowsers=${selected.browsers.length > 0}\nplan=${JSON.stringify(selected)}\n`);
    return;
  }
  if (!["archive", "browsers"].includes(phase)) throw new Error("Expected plan, archive, or browsers");
  const selected = JSON.parse(process.env.ARCHIVE_PLAN);
  const env = {...process.env, SITE_URL: "http://127.0.0.1:8765/", TARGET_BASE: "http://127.0.0.1:8765"};
  const commands = phase === "archive" ? selected.archive :
    selected.browsers.map(([script, engine]) => ["node", "scripts/" + script, engine]);
  const failures = [];
  for (const command of commands) {
    const passed = phase === "archive" ? run(command) :
      run(command.slice(0, 2), {...env, PLAYWRIGHT_ENGINE: command[2]});
    if (!passed) failures.push(command.join(" "));
    // Do not audit generated outputs after a build or consistency check failed.
    if (!passed && phase === "archive") break;
  }
  if (failures.length) throw new Error("Failed checks:\n" + failures.join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
