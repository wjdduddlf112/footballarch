import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = new URL(process.env.SITE || "http://127.0.0.1:8765/");
const executablePath = process.env.CHROMIUM_EXECUTABLE;
const browser = await chromium.launch({executablePath,headless:true});
const read = file => JSON.parse(readFileSync(new URL("../data/" + file + ".json",import.meta.url)));
const route = path => new URL(path,root).href;
const errors = [];
let checked = 0;

async function open(page,path,ready) {
  await page.goto(route(path),{waitUntil:"domcontentloaded"});
  await page.locator(ready).first().waitFor({timeout:20000});
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),path + " overflow");
  assert.doesNotMatch(await page.locator("main").innerText(),/\b(?:DRAFT|SAMPLE|A0|B0|C0)\b/);
  checked++;
}

async function compare(page) {
  await open(page,"compare.html","[data-find]");
  const pick = async (i, name) => {
    const slot = page.locator(`[data-slot="${i}"]`);
    await slot.locator("[data-find]").fill(name);
    await slot.locator("[data-select-player]").first().click();
    await slot.locator("[data-record]").waitFor();
    return slot;
  };
  const a = await pick(0,"Ronaldinho"), b = await pick(1,"Thierry Henry");
  const record = async (slot, pattern) => {
    const select = slot.locator("[data-record]");
    const value = await select.locator("option").filter({hasText:pattern}).first().getAttribute("value");
    await select.selectOption(value);
  };
  await record(a,/2005–06 · La Liga/);
  await record(b,/2005–06 · Premier League/);
  assert.match(await page.locator("#compare-results").innerText(),/2005–06 · La Liga/);
  assert.match(await page.locator("#compare-results").innerText(),/2005–06 · Premier League/);
  await pick(1,"Ronaldinho");
  await record(b,/2003–04 · La Liga/);
  assert.match(await page.locator("#compare-results").innerText(),/2003–04 · La Liga/);
  await page.reload();
  await page.locator("#compare-results table").first().waitFor();
  assert.match(await page.locator("#compare-results").innerText(),/2003–04 · La Liga/);
  await page.locator("[data-add]").click();
  await pick(2,"Messi");
  await page.locator("[data-add]").click();
  await pick(3,"Cristiano Ronaldo");
  assert(await page.locator("[data-add]").isDisabled());
  assert.equal(await page.locator("#compare-results table").first().locator("th").count(),5);
  await page.locator('[data-slot="2"] [data-remove]').click();
  assert.equal(await page.locator(".compare-slot").count(),3);
}

async function viewport(width) {
  const page = await browser.newPage({viewport:{width,height:900}});
  const requests = [];
  page.on("pageerror",error => errors.push(error.message));
  page.on("response",response => {
    if (new URL(response.url()).origin === root.origin && response.status() >= 400 && !response.url().endsWith("/favicon.ico")) errors.push(response.status() + " " + response.url());
  });
  page.on("request",request => requests.push(request.url()));
  await open(page,"",".collection-grid");
  assert.equal(await page.locator(".collection-grid").count(),5);
  assert(!requests.some(url => /data\/(players\/search|[a-z]+-\d{4})/.test(url)));
  await page.locator(".global-search-button").click();
  await page.locator(".global-search input").fill("티에리 앙리");
  await page.locator(".global-suggestions a").first().click();
  await page.locator(".profile-header").waitFor();
  assert.match(await page.locator("h1").innerText(),/티에리 앙리/);

  for (const league of ["premierleague","laliga","seriea","bundesliga","ligue1"]) {
    await open(page,"?league=" + league + "&season=2005-06",".archive-pitch");
    assert.equal(await page.locator(".archive-slot").count(),11);
    await page.locator('[data-tab="formation"]').click();
    assert.equal(await page.locator(".xi-detail-list tbody tr").count(),11);
    await page.locator('[data-tab="tiers"]').click();
    await page.locator('[data-filter="position"]').selectOption("LB");
    await page.locator('[data-tab="stats"]').click();
    assert.equal(await page.locator('[data-filter="position"]').inputValue(),"all");
    if (league === "premierleague") {
      assert.match(await page.locator("#content").innerText(),/평가 대상 142명 · 필터 결과 142명/);
      await page.locator('[data-filter="position"]').selectOption("LB");
      assert.match(await page.locator("#content").innerText(),/필터 결과 14명/);
      await page.locator("[data-action=reset]").click();
      assert.match(await page.locator("#content").innerText(),/필터 결과 142명/);
    }
    await page.locator('[data-tab="tiers"]').click();
    assert.equal(await page.locator('[data-filter="position"]').inputValue(),"LB");
    await page.locator("#season").selectOption("2006-07");
    await page.locator('[data-filter="position"]').waitFor();
    assert.equal(await page.locator('[data-filter="position"]').inputValue(),"LB");
    await page.goBack();
    assert.match(page.url(),/season=2005-06/);
  }

  for (const [league,season,group] of [["ucl","1999-00","first_group_stage"],["ucl","2025-26","league_phase"],
    ["uel","1999-00","first_round"],["uel","2021-22","group_stage"],["uel","2024-25","league_phase"],["uecl","2021-22","group_stage"],["uecl","2025-26","league_phase"]]) {
    await open(page,`?league=${league}&season=${season}&view=table`,"[data-match-id]");
    await page.locator('[data-match-filter="round"]').selectOption(group);
    assert(await page.locator(".bracket-tie").count() >= 7);
    if (group === "league_phase") {
      await page.locator('[data-match-filter="day"]').selectOption("1");
      assert(await page.locator("[data-match-id]").count() > 0);
    }
    await page.locator('[data-match-filter="round"]').selectOption("quarter_final");
    assert.equal(await page.locator(".tie").count(),4);
    await page.locator("[data-match-reset]").click();
    assert.equal(await page.locator('[data-match-filter="round"]').inputValue(),"all");
  }

  for (const year of [2002,2006,2010,2014,2018,2022,2026]) {
    const data = read("worldcup-" + year);
    await open(page,"worldcup.html?year=" + year,".archive-pitch");
    assert.equal(await page.locator(".archive-slot").count(),11);
    assert.equal(await page.locator(".slot-team").count(),11);
    await page.locator('.main-nav [data-view="best"]').click();
    assert.equal(await page.locator(".xi-detail-list tbody tr").count(),11);
    await page.locator('.main-nav [data-view="groups"]').click();
    await page.locator('[data-match-filter="group"]').selectOption("A");
    assert.equal(await page.locator(".match-row").count(),6);
    await page.locator('.main-nav [data-view="knockout"]').click();
    await page.locator('[data-match-filter="round"]').selectOption("final");
    await page.locator(".match-details summary").first().click();
    if (year <= 2022) assert(await page.locator(".match-details[open] li").count() > 0 || year === 2006);
    await page.locator('.main-nav [data-view="stats"]').click();
    assert.match(await page.locator("#content").innerText(),new RegExp("필터 결과 " + data.players.length + "명"));
  }
  await open(page,"world.html?season=2005-06",".player-link");
  await page.locator('[data-world-tab="xi"]').click();
  assert.equal(await page.locator(".archive-slot").count(),11);
  await open(page,"hall-of-fame.html",".hof-player");
  assert.equal(await page.locator(".hof-player").count(),78);
  await page.locator("[data-hof-player]").first().click();
  assert(await page.locator("dialog[open] table").isVisible());
  await open(page,"players.html?q=Ronaldinho",".directory-results a");
  await page.locator(".directory-results a").first().click();
  assert.match(await page.locator(".profile-header").innerText(),/Ronaldinho/);
  await compare(page);
  await page.close();
  console.log(width + "px viewport passed");
}

try {
  await viewport(1440);
  await viewport(390);
  assert.deepEqual(errors,[]);
  console.log(checked + " direct routes passed, plus navigation, search, player comparison and filters");
} finally {
  await browser.close();
}
