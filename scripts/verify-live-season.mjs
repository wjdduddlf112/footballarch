import assert from "node:assert/strict";
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {domestic, eligible, normalizeName, seasonLink, tiers} from "../assets/archive.mjs";
import {topClass} from "../assets/season.mjs";
import {tournamentModel} from "../assets/tournament.mjs";

const production = "https://wjdduddlf112.github.io/footballarch/";
const read = file => readFileSync(new URL("../" + file,import.meta.url));
const readJson = file => JSON.parse(read(file));

function cacheBusted(path, site) {
  const url = new URL(path,site);
  url.searchParams.set("archive-check",String(Date.now()));
  return url;
}

export async function waitForArchiveBuild(site = production) {
  const files = ["index.html","assets/app.js"];
  const deadline = Date.now() + 180_000;
  do {
    const matches = await Promise.all(files.map(async file => {
      try {
        const response = await fetch(cacheBusted(file,site),{cache:"no-store",signal:AbortSignal.timeout(12_000)});
        return response.ok && read(file).equals(Buffer.from(await response.arrayBuffer()));
      } catch {
        return false;
      }
    }));
    if (matches.every(Boolean)) return;
    await new Promise(resolve => setTimeout(resolve,5000));
  } while (Date.now() < deadline);
  throw new Error("GitHub Pages did not serve the matching archive HTML and JavaScript.");
}

export async function verifyLiveSeason(competition, season, {regressions = [], output} = {}) {
  const site = process.env.SITE_URL || process.env.SITE || production;
  const root = site.endsWith("/") ? site : site + "/";
  await waitForArchiveBuild(root);
  const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE});
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors = [];
  page.on("pageerror",error => errors.push(error.message));
  const report = {site:root, competition, season, checked:[], errors};
  if (output) mkdirSync(output,{recursive:true});
  const capture = name => output ? page.screenshot({path:join(output,name + ".png")}) : Promise.resolve();
  const content = page.locator("#content");
  async function go(id) {
    await page.locator('[data-tab="' + id + '"]').click();
    await content.locator(".panel").first().waitFor();
  }
  async function source(id, period) {
    const path = "data/" + id + "-" + period + ".json";
    const expected = readJson(path);
    const response = await fetch(cacheBusted(path,root),{cache:"no-store"});
    assert(response.ok,"Published season data " + path);
    assert.deepEqual(await response.json(),expected,path);
    return expected;
  }
  async function verifyDirectory(data, id, period) {
    await page.goto(cacheBusted(seasonLink(id,period,"tiers"),root).href,{waitUntil:"domcontentloaded"});
    const rows = content.locator("tbody tr");
    await rows.first().waitFor();
    assert.equal(await rows.count(),data.players.filter(eligible).length,id + " " + period + " evaluated players");
  }

  try {
    const data = await source(competition,season), players = data.players.filter(eligible);
    await page.goto(cacheBusted(seasonLink(competition,season),root).href,{waitUntil:"domcontentloaded"});
    await content.locator(".overview-selection").waitFor();
    assert.equal(await content.locator(".archive-pitch").count(),0);
    assert.doesNotMatch(await content.innerText(),/\bDRAFT\b/);
    await capture("overview");
    await go("formation");
    assert.equal(await content.locator(".archive-slot").count(),data.bestXi.length);
    const xi = content.locator(".xi-detail-list a.player-link");
    assert.deepEqual((await xi.evaluateAll(links => links.map(link => new URL(link.href).searchParams.get("id")))).sort(),
      data.bestXi.map(slot => typeof slot === "string" ? slot : slot.playerId || slot.id).sort());
    await capture("formation");

    await go("tiers");
    for (const view of ["clubs","positions","tiers"]) {
      await content.locator('[data-tier-view="' + view + '"]').click();
      assert.equal(await content.locator("tbody tr").count(),players.length,view);
    }
    const position = players.find(p => p.position).position;
    await content.locator('[data-filter="position"]').selectOption(position);
    assert.equal(await content.locator("tbody tr").count(),players.filter(p => p.position === position).length);
    const first = content.locator("a.player-link").first();
    const sourceId = new URL(await first.getAttribute("href"),root).searchParams.get("id");
    const player = players.find(p => p.id === sourceId);
    await first.click();
    await page.locator(".profile-header").waitFor();
    const identity = normalizeName(await page.locator(".profile-header").innerText());
    assert(identity.includes(normalizeName(player.nameOriginal || player.originalName || player.name)));
    await capture("player");
    await page.goBack({waitUntil:"domcontentloaded"});
    await content.locator("a.player-link").first().waitFor();
    await capture("tiers");

    await go("top");
    const top = players.filter(topClass);
    assert.equal(await content.locator("tbody tr").count(),top.length);
    const text = await content.innerText();
    for (const tier of tiers.slice(0,4)) assert(text.includes(tier) || !top.some(p => p.tier === tier));
    await capture("top");

    await go("stats");
    assert.equal(await content.locator('[data-filter="position"]').inputValue(),"all");
    assert((await content.innerText()).includes("필터 결과 " + players.length + "명"));
    await content.locator('[data-filter="position"]').selectOption(position);
    assert((await content.innerText()).includes("필터 결과 " + players.filter(p => p.position === position).length + "명"));
    await content.locator("[data-action=reset]").click();
    assert((await content.innerText()).includes("필터 결과 " + players.length + "명"));
    await capture("stats");

    await go("table");
    if (competition in domestic) {
      assert.equal(await content.locator("tbody tr").count(),data.standings.length);
    } else {
      const model = tournamentModel(data);
      for (const phase of model.rounds.filter(round => round.includes("group"))) {
        await content.locator('[data-match-filter="round"]').selectOption(phase);
        const groups = model.groups.filter(group => group.round ? group.round === phase :
          phase === (model.rounds.includes("second_group_stage") ? group.stage === 2 ? "second_group_stage" : "first_group_stage" : "group_stage"));
        const titles = groups.map(group => group.name || "Group " + (group.code ?? group.id ?? ""));
        const visible = (await content.locator(".tournament-results summary").allTextContents()).filter(title => titles.includes(title));
        assert.deepEqual(visible.sort(),titles.sort());
      }
      await content.locator('[data-match-filter="round"]').selectOption("all");
      while (await content.locator("[data-more]").count()) await content.locator("[data-more]").click();
      assert.equal(await content.locator("[data-match-id]").count(),data.matches.length);
      assert(await content.locator(".bracket").isVisible());
    }
    await capture("table");
    report.checked.push("overview","formation","tiers","player","top","stats","table");
    for (const [id,period] of regressions) {
      await verifyDirectory(await source(id,period),id,period);
      report.checked.push(id + "-" + period);
    }
    assert.deepEqual(errors,[]);
    report.status = "PASS";
  } catch (error) {
    report.status = "FAIL";
    await capture("error");
    throw error;
  } finally {
    if (output) writeFileSync(join(output,"report.json"),JSON.stringify(report,null,2) + "\n");
    await browser.close();
  }
  console.log(JSON.stringify(report));
}
