import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {test} from "node:test";
import {plan} from "./ci-archive.mjs";

const has = (steps, script) => steps.some(command => command.includes("scripts/" + script) || command.includes(script));

test("one Premier League edition selects its validation and the cross-archive dependencies", () => {
  const {archive, browsers} = plan(["data/premierleague-2000-01.json"]);
  assert(has(archive, "verify-pl-2000-01-draft.mjs"));
  assert(has(archive, "build-player-directory.mjs"));
  assert(has(archive, "test-manager-archive.mjs"));
  assert(has(browsers, "verify-pl-2000-01-live.mjs"));
  assert(!has(archive, "verify-pl-2001-02-draft.mjs"));
  assert(!has(browsers, "smoke-archive-2.mjs"));
});

test("La Liga changes run the common PR checks and leave the season's existing workflow available", () => {
  const {archive, browsers} = plan(["data/laliga-2007-08.json"]);
  assert(has(archive, "test-archive-2.mjs"));
  assert(has(archive, "build-player-directory.mjs"));
  assert(existsSync(".github/workflows/verify-laliga-2007-08-draft.yml"));
  assert.deepEqual(browsers, []);
});

test("player and manager master changes run different index and reference checks", () => {
  const player = plan(["data/player-master.json"]);
  assert(has(player.archive, "build-player-directory.mjs"));
  assert(has(player.archive, "test-archive-2.mjs"));
  assert(has(player.archive, "audit-world-candidate-evidence.mjs"));
  assert(has(player.browsers, "smoke-archive-2.mjs"));
  assert(!has(player.archive, "build-manager-directory.mjs"));

  const manager = plan(["data/manager-master.json", "data/manager-assessments.json"]);
  assert(has(manager.archive, "build-manager-directory.mjs"));
  assert(has(manager.archive, "test-manager-archive.mjs"));
  assert(has(manager.browsers, "smoke-manager-archive.mjs"));
  assert(!has(manager.archive, "build-player-directory.mjs"));
  assert(!has(manager.browsers, "smoke-archive-2.mjs"));
});

test("catalog and document changes keep the browser and builders idle", () => {
  for (const path of ["data/portraits.json", "assets/collection/portraits/example.webp"]) {
    const {archive, browsers} = plan([path]);
    assert(has(archive, "test-archive-2.mjs"));
    assert(archive.some(command => command.some(part => part.startsWith("--test-name-pattern"))));
    assert(!has(archive, "build-player-directory.mjs"));
    assert.deepEqual(browsers, []);
  }
  assert.deepEqual(plan(["README.md", "docs/FOOTBALL_ARCHIVE_2.md"]), {archive: [], browsers: []});
});

test("shared code and combined changes keep the union of dependencies without duplicate commands", () => {
  const {archive, browsers} = plan(["assets/app.js", "data/bundesliga-2002-03.json"]);
  assert(has(archive, "verify-bundesliga-2002-03-draft.mjs"));
  assert(has(archive, "verify-bundesliga-2005-06-draft.mjs"));
  assert(has(archive, "verify-uefa-best-xi-completeness.mjs"));
  assert(has(browsers, "verify-uefa-2019-20-live.mjs"));
  for (const script of ["smoke-archive-2.mjs", "smoke-manager-archive.mjs"]) {
    assert.deepEqual(browsers.filter(command => command[0] === script).map(command => command[1]), ["chromium", "webkit"]);
  }
  assert.equal(archive.filter(command => command.includes("scripts/verify-bundesliga.mjs")).length, 1);
  assert.equal(browsers.filter(command => command.includes("verify-bundesliga-2002-03-live.mjs")).length, 1);
});

test("changes to historical evidence or shared browser helpers route to their consumers", () => {
  const evidence = plan(["audit/player-research/premierleague-2018-19-players.json"]);
  assert(has(evidence.archive, "verify-pl-2018-19-draft.mjs"));
  assert(!has(evidence.archive, "verify-pl-2017-18-draft.mjs"));

  const helper = plan(["scripts/verify-live-season.mjs"]);
  assert(has(helper.browsers, "verify-ucl-2007-08-live.mjs"));
  assert(has(helper.browsers, "verify-bundesliga-2005-06-live.mjs"));
  assert(has(helper.browsers, "verify-ligue1-segment3-browser.mjs"));
});

test("every consolidated command refers to an existing script", () => {
  const {archive, browsers} = plan([], true);
  for (const [, ...args] of archive) {
    for (const path of args.filter(path => path.startsWith("scripts/"))) assert(existsSync(path), path);
  }
  for (const [script] of browsers) assert(existsSync("scripts/" + script), script);
});
