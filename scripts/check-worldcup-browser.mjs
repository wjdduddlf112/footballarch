import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {profileLink} from "../assets/archive.mjs";

export async function checkWorldCupBrowser({modern = false} = {}) {
  const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
  const root = (process.env.SITE || "http://127.0.0.1:8765").replace(/\/$/,"");
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true});
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror",error => errors.push(error.message));
  try {
    for (const year of [2002,2006,2010,2014,2018,2022,2026]) {
      const data = JSON.parse(readFileSync(new URL("../data/worldcup-" + year + ".json",import.meta.url)));
      const url = view => root + "/worldcup.html?year=" + year + "&view=" + view;
      for (const view of ["overview","groups","knockout","best","top","players","stats"]) {
        await page.goto(url(view),{waitUntil:"domcontentloaded"});
        await page.locator("#content section").first().waitFor();
        assert.equal(await page.locator("h1").textContent(),year + " FIFA World Cup");
        const linkTo = id => profileLink(id,"worldcup-" + year);
        if (view === "overview") {
          assert.equal(await page.locator(".archive-pitch").count(),0);
          assert.equal(await page.locator(".overview-manager").count(),1);
        }
        if (view === "best") {
          const pitch = page.locator(".archive-pitch");
          assert.equal(await pitch.locator(".archive-slot").count(),11);
          assert.equal(await pitch.locator(".slot-team").count(),11);
          assert.deepEqual((await pitch.locator(".archive-slot").evaluateAll(links => links.map(link => link.getAttribute("href")))).sort(),
            data.bestXi.map(slot => linkTo(slot.playerId)).sort());
        }
        if (view === "players") {
          const keeper = data.players.find(p => p.position === "GK");
          assert.match(await page.locator("#content thead").textContent(),/실점 \(GK\)/);
          if (year === 2026) {
            // Current stat-display policy hides incomplete FIFA stoppage-inclusive minutes.
            assert.ok((await page.locator("#content thead th").allTextContents()).includes("시간"));
            assert.doesNotMatch(await page.locator("#content thead").textContent(),/FIFA 시간/);
          }
          await page.locator(`#content a[href="${linkTo(keeper.id)}"]`).click();
          await page.locator(".profile-header").waitFor();
          assert.equal(await page.locator("h1").textContent(),keeper.nameOriginal || keeper.originalName || keeper.name);
          if (year === 2026 && modern) {
            await page.goto(url(view));
            await page.locator(`#content a[href="${linkTo("wc26-bih-24")}"]`).click();
            await page.locator(".profile-header").waitFor();
            assert.match(await page.locator(".profile-header").innerText(),/Arjan Malić[\s\S]*2005-08-28/);
          }
        }
        if (view === "groups" && year === 2018) assert.match(await page.locator("#content").textContent(),/Fair Play/);
        if (view === "knockout" && year === 2002) {
          await page.locator('[data-match-filter="round"]').selectOption("round_of_16");
          assert.match(await page.locator("#content").textContent(),/골든골 117′/);
        }
        if (view === "knockout" && year === 2026) {
          const extra = data.matches.find(match => match.extraTime && match.round !== "group");
          await page.locator('[data-match-filter="round"]').selectOption(extra.round);
          assert.match(await page.locator("#content").textContent(),/90분/);
        }
      }
      console.log(year,"7 views, XI links, national labels and player details");
    }
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
  }
}
