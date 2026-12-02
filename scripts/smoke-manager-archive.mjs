import assert from "node:assert/strict";
const {chromium,webkit} = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.PLAYWRIGHT_ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE});
const root = new URL(process.env.SITE || "http://127.0.0.1:8765/");
try {
  for (const width of [320,390,768,1440]) {
    const page = await browser.newPage({viewport:{width,height:900}});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const pageAt = async route => {
      await page.goto(new URL(route,root).href,{waitUntil:"domcontentloaded"});
      await page.locator("#manager-content h1").waitFor({timeout:15000});
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),route);
    };
    await pageAt("managers.html");
    await page.getByRole("searchbox",{name:"이름"}).fill("히딩크");
    const results = page.locator("#manager-results");
    assert.equal(await results.locator("tbody tr").count(),1);
    await results.getByRole("link",{name:"거스 히딩크"}).click();
    await page.getByRole("heading",{name:"거스 히딩크",exact:true}).waitFor({timeout:15000});
    const row = page.locator("tbody tr").filter({has:page.getByText("2002 · FIFA World Cup",{exact:true})});
    assert.equal(await row.locator("td").nth(3).innerText(),"7");
    assert.equal(await row.locator("td").nth(4).innerText(),"3");
    assert.match(await page.locator(".profile-header").innerText(),/1946-11-08/);
    await pageAt("managers.html?view=compare&a=m-fjelstul-168&b=m-fjelstul-151");
    assert.match(await page.locator("#manager-comparison").innerText(),/거스 히딩크/);
    assert.match(await page.locator("#manager-comparison").innerText(),/셰놀 귀네슈/);
    await page.goto(new URL("worldcup.html?year=2002&view=managers",root).href);
    const cup = page.locator("[data-manager-season]");
    await cup.getByRole("link",{name:"거스 히딩크",exact:true}).waitFor();
    assert.match(await cup.innerText(),/64건/);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(new URL("index.html?league=premierleague&season=2023-24&view=managers",root).href);
    const league = page.locator("[data-manager-season]");
    await league.getByRole("link",{name:/Guardiola|과르디올라/}).waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(new URL("worldcup.html?year=2026&view=managers",root).href);
    await page.getByText("이 시즌에 확인된 감독 기록이 없습니다.",{exact:true}).waitFor();
    await page.getByRole("button",{name:"선수·감독 검색"}).click();
    const search = page.getByRole("dialog");
    await search.getByRole("searchbox").fill("히딩크");
    const coachLink = search.getByRole("link",{name:/거스 히딩크.*감독/});
    await coachLink.waitFor();
    assert.match(await coachLink.getAttribute("href"),/managers\.html\?id=m-fjelstul-168/);
    await page.goto(new URL("worldcup.html?year=2002&view=best",root).href);
    const best = page.locator("[data-best-manager]");
    await best.getByRole("heading",{name:"Best Manager · 잠정 평가"}).waitFor();
    await best.getByRole("link",{name:"거스 히딩크",exact:true}).waitFor();
    assert.equal(await page.locator(".archive-pitch .archive-slot").count(),11);
    await page.goto(new URL("world.html?season=2023-24&view=managers",root).href);
    const world = page.locator("[data-world-managers]");
    await world.getByRole("link",{name:/Xabi Alonso|사비 알론소/}).waitFor();
    assert.equal(await world.locator("tbody tr").count(),4);
    await page.goto(new URL("hall-of-fame.html?view=managers",root).href);
    await page.getByText("확정 World Class Manager 평가가 5시즌 이상인 감독이 없습니다.").waitFor();
    await page.goto(new URL("clubs.html?id=manchester-united",root).href);
    const club = page.locator("#club-content");
    await club.getByRole("heading",{name:"감독 경기 이력"}).waitFor();
    await club.getByRole("link",{name:/Alex Ferguson|알렉스 퍼거슨/}).first().waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(width + "px manager directory, profile, comparison, seasons and global search passed");
  }
} finally {
  await browser.close();
}
