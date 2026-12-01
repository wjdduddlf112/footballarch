import fs from "node:fs";
import assert from "node:assert/strict";
import {normalizeName, profileLink} from "../assets/archive.mjs";
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.UECL_SITE || "http://127.0.0.1:8765/";
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true});
try {
  const page = await browser.newPage(), errors = [];
  page.on("pageerror",error => errors.push(error.message));
  for (const season of ["2021-22","2022-23","2023-24","2024-25","2025-26"]) {
    const key = "uecl-" + season;
    const data = JSON.parse(fs.readFileSync(new URL("../data/" + key + ".json",import.meta.url)));
    const active = data.players.filter(p => !/^not_eligible/.test(p.eligibilityStatus || ""));
    const direct = new URL("?league=uecl&season=" + season,base).href;
    await page.goto(direct);
    await page.locator(".season-summary").waitFor();
    assert.match(await page.locator(".season-summary").innerText(),/우승[\s\S]*준우승/);
    await page.locator('[data-tab="table"]').click();
    const round = page.locator('[data-match-filter="round"]');
    await round.waitFor();
    if (season < "2024-25") {
      await round.selectOption("group_stage");
      assert.equal(await page.locator(".tournament-results details.panel").count(),8);
    } else {
      await round.selectOption("league_phase");
      assert.equal(await page.locator('[data-match-filter="day"] option').count(),7);
    }
    await round.selectOption("all");
    while (await page.locator("[data-more]").count()) await page.locator("[data-more]").click();
    assert.equal(await page.locator("[data-match-id]").count(),data.matches.length);
    const text = await page.locator("#content").textContent();
    if (season === "2021-22") assert.match(text,/몰수/);
    if (season === "2022-23") assert.match(text,/2022-10-27 시작 · 2022-10-28 속개/);
    await page.locator('[data-tab="formation"]').click();
    assert.equal(await page.locator(".archive-slot").count(),11);
    assert.equal(await page.locator(".xi-detail-list tbody tr").count(),11);
    await page.locator('[data-tab="tiers"]').click();
    assert.equal(await page.locator("#content tbody tr").count(),active.length);
    for (const id of data.evaluatedClubs) {
      await page.locator('[data-filter="club"]').selectOption(id);
      const people = active.filter(p => p.club === id);
      assert.equal(await page.locator("#content tbody tr").count(),people.length);
      const person = people.find(p => p.position === "GK") || people[0];
      const link = profileLink(person.id,key);
      await page.locator(`#content a[href="${link}"]`).click();
      await page.locator(".profile-header").waitFor();
      const displayed = await page.locator(".profile-header").innerText();
      assert(normalizeName(displayed).includes(normalizeName(person.nameOriginal || person.name)));
      if (person.position === "GK") assert.match(await page.locator("#profile-career").innerText(),/실점/);
      await page.goBack({waitUntil:"domcontentloaded"});
      await page.locator('[data-filter="club"]').waitFor();
    }
    console.log(season,active.length,"active players,",data.matches.length,"matches, 8 club views and XI links");
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
