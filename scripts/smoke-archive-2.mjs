import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {chromium,webkit} = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const parkOnly = process.env.PLAYWRIGHT_ENGINE === "webkit";
const root = new URL(process.env.SITE || "http://127.0.0.1:8765/");
const executablePath = process.env.CHROMIUM_EXECUTABLE;
const browser = await (parkOnly ? webkit : chromium).launch({executablePath,headless:true});
const read = file => JSON.parse(readFileSync(new URL("../data/" + file + ".json",import.meta.url)));
const route = path => new URL(path,root).href;
const errors = [];
let checked = 0;

async function open(page,path,ready) {
  const diagnostics = [];
  const onError = error => diagnostics.push(String(error));
  const onFailed = request => diagnostics.push(request.url() + " " + request.failure()?.errorText);
  page.on("pageerror",onError);
  page.on("requestfailed",onFailed);
  try {
    await page.goto(route(path),{waitUntil:"domcontentloaded"});
    await page.locator(ready).first().waitFor({timeout:60000});
  } catch (error) {
    console.error("Render diagnostics",path,ready,JSON.stringify(diagnostics),await page.locator("body").innerText().catch(()=>"unavailable"));
    throw error;
  } finally {
    page.off("pageerror",onError);
    page.off("requestfailed",onFailed);
  }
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

async function checkPitchLayout(page) {
  const slotCheck = await page.locator(".archive-pitch").evaluate(pitch => {
    const outer = pitch.getBoundingClientRect();
    const slots = [...pitch.querySelectorAll(".archive-slot")];
    const boxes = slots.map(slot => {
      const box = slot.getBoundingClientRect(), label = slot.querySelector(".slot-label");
      const name = label.getBoundingClientRect();
      if (!slot.title) throw new Error("Missing full player name on pitch");
      return {left:Math.min(box.left,name.left),right:Math.max(box.right,name.right),
        top:box.top,bottom:box.bottom};
    });
    return boxes.every((b,i) => b.left >= outer.left-1 && b.right <= outer.right+1 && b.top >= outer.top-1 && b.bottom <= outer.bottom+1
      && boxes.slice(i+1).every(c => b.right <= c.left+1 || c.right <= b.left+1 || b.bottom <= c.top+1 || c.bottom <= b.top+1));
  });
  assert(slotCheck,"Best XI positions fit the pitch");
}

async function emblemFallbackRegression(page) {
  const path = "worldcup.html?year=2002";
  const symbol = page.locator(".worldcup-edition .cup-symbol");
  const flag = page.locator(".worldcup-hosts .archive-flag").first();
  await open(page,path,".worldcup-edition .cup-symbol");
  const dimensions = element => element.evaluate(node => {
    const {width,height} = node.getBoundingClientRect();
    return [Math.round(width),Math.round(height)];
  });
  const expected = await Promise.all([dimensions(symbol),dimensions(flag)]);
  const images = /(?:wc-2002-symbol|collection\/flags\/|flagcdn\.com)/;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const block = async route => { await pending; await route.abort(); };
  await page.route(images,block);
  try {
    await open(page,path,".worldcup-edition img.cup-symbol");
    assert.equal(await symbol.getAttribute("data-image-ready"),null);
    assert.deepEqual(await Promise.all([dimensions(symbol),dimensions(flag)]),expected);
    release();
    await page.locator(".worldcup-edition .cup-symbol.crest-fallback").waitFor();
    await page.locator(".worldcup-hosts .archive-flag.crest-fallback").first().waitFor();
    assert.deepEqual(await Promise.all([dimensions(symbol),dimensions(flag)]),expected);
  } finally {
    release();
    await page.unroute(images,block);
  }
}

async function newPortraitRegression(page) {
  const ids = ["world-alessandrobastoni-1999-04-13","world-philfoden-2000-05-28"];
  const catalog = read("portraits");
  const verify = async (locator,id) => {
    await locator.waitFor();
    const rendered = await locator.evaluate(async img => {
      await img.decode();
      return {pathname:new URL(img.currentSrc).pathname,width:img.naturalWidth};
    });
    assert(rendered.pathname.endsWith(catalog[id].image.slice(1)),id);
    assert(rendered.width >= 90,id);
  };
  await open(page,"players.html?q=Alessandro+Bastoni",".directory-results a");
  await verify(page.locator('.directory-results a[href*="' + ids[0] + '"] img.player-photo'),ids[0]);
  await open(page,"players.html?id=" + ids[1],".profile-header h1");
  await verify(page.locator(".profile-header img.player-photo"),ids[1]);
  assert.equal(await page.locator(".profile-header .photo-credit").getAttribute("href"),catalog[ids[1]].source);
  await open(page,"compare.html?p1=" + ids[0] + "&p2=" + ids[1],".compare-person img.player-photo");
  for (let i = 0;i < ids.length;i++) {
    await verify(page.locator('[data-slot="' + i + '"] .compare-person img.player-photo'),ids[i]);
  }
}

async function parkRegression(page) {
  const canonical = "p-5d7b099fb83ce75bcb2a";
  for (const query of ["박지성","Park Ji-sung"]) {
    await open(page,"players.html?q=" + encodeURIComponent(query),".directory-results a");
    const links = page.locator(".directory-results a");
    assert.equal(await links.count(),1);
    assert.match(await links.first().getAttribute("href"),new RegExp(canonical));
    assert.match(await links.first().innerText(),/1981-02-25.*Korea Republic/s);
  }
  await open(page,"players.html?id=p-ec4945c869d325a10d8c","#profile-career tbody");
  const header = page.locator(".profile-header");
  assert.match(await header.innerText(),/Park Ji-sung.*1981-02-25.*Korea Republic/s);
  assert.match(await header.getByText("비교에 추가").getAttribute("href"),new RegExp(canonical));
  const photo = header.locator("img.player-photo");
  assert(await photo.evaluate(async img => { await img.decode(); return img.naturalWidth >= 80; }));
  assert.equal(await page.locator("#profile-career tbody tr").count(),16);
  assert.equal(await page.locator("#profile-career tbody tr").filter({hasText:"2011–12 · Premier League"}).count(),1);
  const ucl = page.locator("#profile-career tbody tr").filter({hasText:"2006–07 · UEFA Champions League"});
  assert.equal(await ucl.locator("td").nth(3).innerText(),"26");
  assert.match(await page.locator("#profile-career tbody").innerText(),/PSV/);
  assert.equal(await page.getByRole("heading",{name:"국가대표팀",exact:true}).count(),1);
}

async function clubCareerRegression(page) {
  const samples = [
    ["world-janvertonghen-1987-04-24","tottenham","RKC"],
    ["world-cristianoronaldo-1985-02-05","manutd","2021–2022"],
    ["world-lionelmessi-1987-06-24","barcelona","Inter Miami"],
    ["p-5d7b099fb83ce75bcb2a","psv","임대"],
    ["world-zlatanibrahimovic-1981-10-03","milan","2019–2023"],
    ["world-sergioaguero-1988-06-02","mancity","Independiente"]
  ];
  for (const [id,club,history] of samples) {
    await open(page,"players.html?id=" + id,".career-club");
    const section = page.locator("section").filter({has:page.getByRole("heading",{name:"소속 구단",exact:true})});
    assert.equal(await section.locator(`[data-club-id="${club}"]`).count(),1);
    assert((await section.innerText()).includes(history),id);
  }
}

async function crestRegression(page) {
  await open(page,"?league=premierleague&season=2013-14&view=formation",".archive-pitch");
  const city = page.locator('.slot-crest img[src*="mancity-edition-1999"]').first();
  const peers = page.locator('.slot-crest img[src*="chelsea"],.slot-crest img[src*="liverpool"],.slot-crest img[src*="everton"]');
  assert(await peers.count() >= 3);
  async function visibleSize(image) {
    return image.evaluate(async img => {
      await img.decode();
      const canvas = document.createElement("canvas");
      const width = canvas.width = img.naturalWidth;
      const height = canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d",{willReadFrequently:true});
      ctx.drawImage(img,0,0);
      const {data} = ctx.getImageData(0,0,width,height);
      let left = width, top = height, right = 0, bottom = 0;
      for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
        if (data[(y*width+x)*4+3] < 40) continue;
        left = Math.min(left,x); right = Math.max(right,x);
        top = Math.min(top,y); bottom = Math.max(bottom,y);
      }
      const box = img.getBoundingClientRect(), scale = Math.min(box.width/width,box.height/height);
      return Math.max(right+1-left,bottom+1-top)*scale;
    });
  }
  const visible = await visibleSize(city);
  assert(visible >= Math.max(...await Promise.all((await peers.all()).map(visibleSize))) * .90,
    "Manchester City eagle artwork fills its pitch slot");
  await open(page,"?league=premierleague&season=2016-17&view=table",".datagrid");
  assert(await page.locator('img[src*="mancity-2016"]').first().evaluate(async img => {
    await img.decode(); return img.naturalWidth > 0;
  }));
  await open(page,"players.html?id=world-janvertonghen-1987-04-24",".career-club");
  const tottenham = page.locator('[data-club-id="tottenham"] img[src*="tottenham-edition-2013"]');
  assert(await tottenham.evaluate(async img => { await img.decode(); return img.naturalHeight >= 160; }));
  const photo = page.locator(".profile-header img.player-photo");
  assert(await photo.evaluate(async img => { await img.decode(); return img.naturalWidth >= 80; }));
  for (const [season,name,asset] of [
    ["2002-03","Maccabi Haifa","7b9d6a2cbedda259"],
    ["2004-05","Maccabi Tel Aviv","uefa-57477"]
  ]) {
    await open(page,"?league=ucl&season=" + season + "&view=table",".tournament-results");
    const team = page.locator(".match-row .team-label").filter({hasText:name}).locator('img[src*="' + asset + '"]').first();
    await team.scrollIntoViewIfNeeded({timeout:10000});
    assert(await team.evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
  }
}

async function sortInWebKit(page) {
  await open(page,"?league=premierleague&season=2005-06&view=table",".datagrid");
  const points = page.getByRole("button",{name:"PTS",exact:true});
  const icon = points.locator(".sort-icon");
  assert.equal(await icon.locator("polyline:visible").count(),2);
  const width = (await icon.boundingBox()).width;
  await points.press("Enter");
  assert.equal(await points.locator("..").getAttribute("aria-sort"),"ascending");
  assert(await icon.locator(".sort-up").isVisible());
  await points.click();
  assert.equal(await points.locator("..").getAttribute("aria-sort"),"descending");
  assert(await icon.locator(".sort-down").isVisible());
  assert.equal((await icon.boundingBox()).width,width);
}

async function releaseRegression(page,width) {
  const ronaldo = "world-cristianoronaldo-1985-02-05";
  await open(page,"players.html?q=" + encodeURIComponent("호날두"),".directory-results a");
  const result = page.locator(".directory-results a");
  assert.equal(await result.filter({hasText:"Cristiano Ronaldo"}).count(),1);
  assert.match(await result.first().innerText(),/Cristiano Ronaldo/);
  assert.equal(await result.filter({hasText:"Rolando"}).count(),0);
  await open(page,"players.html?id=p-014b7850ab174734a9d1",".profile-header .player-photo");
  assert.match(await page.locator(".profile-header").innerText(),/Cristiano Ronaldo/);
  for (const label of [/2018–19 · Serie A/,/2018–19 · UEFA Champions League/]) {
    assert(await page.locator("#profile-career tbody").getByText(label).count() > 0);
  }

  await open(page,"players.html?id=world-paolomaldini-1968-06-26",".profile-header");
  assert(await page.getByRole("heading",{name:"1999–00 이전 커리어"}).isVisible());
  await page.getByText("평가 시작 전 시즌별 리그 기록").click();
  assert(await page.getByText("1984-85",{exact:true}).isVisible());

  const comparison = "compare.html?p1=world-erlinghaaland-2000-07-21&p2=world-lionelmessi-1987-06-24&p3=" + ronaldo;
  await open(page,comparison,"#compare-results table");
  const overview = page.locator("#compare-results table").first();
  assert.equal(await overview.locator("th").count(),4);
  assert.match(await overview.innerText(),/주요 소속팀.*최고 World 티어/s);
  assert.equal(await overview.locator("tbody td:first-child").getByText(/^(포지션 순위|나이)$/).count(),0);
  assert.equal(await page.locator(".compare-person .player-photo").count(),3);

  await open(page,"?league=seriea&season=1999-00&view=formation",".archive-pitch");
  await checkPitchLayout(page);

  const blocked = "**/arsenal-2002.webp";
  await page.route(blocked,route => route.fulfill({status:200,contentType:"image/webp",body:"invalid image"}));
  await open(page,"?league=premierleague&season=2005-06&view=table",".datagrid");
  const standings = page.locator(".datagrid");
  assert(await standings.locator("tbody .archive-crest").count() === 20);
  const arsenal = standings.locator("tbody .team-label").filter({hasText:"Arsenal"}).locator("img").first();
  await arsenal.scrollIntoViewIfNeeded();
  await arsenal.evaluate(img => { img.loading = "eager"; });
  await page.waitForFunction(() => [...document.querySelectorAll("tbody .team-label")]
    .some(el => el.textContent.includes("Arsenal") && el.querySelector("img")?.naturalWidth && !el.querySelector("img").src.includes("arsenal-2002")));
  await page.unroute(blocked);
  const pts = standings.getByRole("button",{name:"PTS",exact:true});
  const icon = pts.locator("svg.sort-icon[aria-hidden=true]");
  assert.equal(await icon.locator("polyline:visible").count(),2);
  const iconWidth = (await icon.boundingBox()).width;
  await pts.press("Enter");
  assert.equal(await icon.locator(".sort-up").isVisible(),true);
  assert.equal(await icon.locator(".sort-down").isVisible(),false);
  assert.equal((await icon.boundingBox()).width,iconWidth);
  const col = await pts.evaluate(button => button.closest("th").cellIndex);
  const values = await standings.locator("tbody tr").evaluateAll((rows,i) => rows.map(r => Number(r.cells[i].textContent)),col);
  assert.deepEqual(values,[...values].sort((a,b) => a-b));
  await pts.click();
  assert.equal(await pts.locator("..").getAttribute("aria-sort"),"descending");
  if (await page.locator('[data-action="qualonly"]').count()) {
    await page.locator('[data-action="qualonly"]').click();
    assert.equal(await pts.locator("..").getAttribute("aria-sort"),"descending");
  }

  await open(page,"?league=ucl&season=2008-09&view=table",".match-cards");
  await page.locator('[data-match-filter="round"]').selectOption("round_of_16");
  const tie = page.locator(".tie").filter({hasText:"Arsenal"}).filter({hasText:"Roma"});
  assert.match(await tie.innerText(),/합산.*승부차기 7–6.*Arsenal/s);
  assert.equal(await tie.locator(".match-row").count(),2);
  await tie.locator("summary").first().click();
  assert.match(await tie.locator("details[open]").innerText(),/Robin van Persie/i);
  const columns = await page.locator(".match-cards").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  assert.equal(columns,width >= 1060 ? 2 : 1);

  await open(page,"world.html?season=2001-02&view=xi",".archive-pitch");
  await checkPitchLayout(page);
  await open(page,"world.html?season=2005-06",".datagrid colgroup");
  const widths = await page.locator(".datagrid").evaluateAll(tables => tables.slice(0,3).map(t =>
    [...t.tHead.rows[0].cells].map(c => Math.round(c.getBoundingClientRect().width))));
  assert(widths.length > 1);
  assert(widths.every(w => String(w) === String(widths[0])));
  await page.locator(".datagrid").first().getByRole("button",{name:"세계 티어"}).click();
  assert.equal(await page.locator(".datagrid th[aria-sort]").first().getAttribute("aria-sort"),"ascending");

  await open(page,"hall-of-fame.html",".hof-player");
  const history = page.locator("#hof-results tbody tr").first().locator("td").last().getByRole("button");
  await history.click();
  assert(await page.locator("#hof-detail[open] table").isVisible());
  assert(await page.locator("#hof-results").getByRole("button",{name:"5회 달성 시즌"}).isVisible());
}

async function viewport(width) {
  const page = await browser.newPage({viewport:{width,height:900}});
  const requests = [];
  page.on("pageerror",error => errors.push(error.message));
  page.on("response",response => {
    if (new URL(response.url()).origin === root.origin && response.status() >= 400 && !response.url().endsWith("/favicon.ico")) errors.push(response.status() + " " + response.url());
  });
  page.on("request",request => requests.push(request.url()));
  await open(page,"",".open-board-home");
  assert.equal(await page.locator(".open-board-home .group").count(),3);
  assert.equal(await page.locator(".open-board-home a.directory").count(),6);
  assert.equal(await page.locator(".open-board-home a[data-league]").count(),8);
  assert(!requests.some(url => /data\/(players\/|portraits|clubs|countries|[a-z]+-\d{4})/.test(url)));
  await page.locator(".global-search-button").click();
  await page.locator(".global-search input").fill("티에리 앙리");
  await page.locator(".global-suggestions a").first().click();
  await page.locator(".profile-header").waitFor();
  assert.match(await page.locator("h1").innerText(),/Thierry Henry/);
  assert.doesNotMatch(await page.locator(".profile-header").innerText(),/티에리 앙리/);

  for (const league of ["premierleague","laliga","seriea","bundesliga","ligue1"]) {
    await open(page,"?league=" + league + "&season=2005-06",".overview-selection");
    assert.equal(await page.locator(".archive-pitch").count(),0);
    assert(await page.locator(".player-link .player-original[lang=ko]").count() > 0);
    await page.locator('[data-tab="top"]').click();
    assert(await page.locator(".player-link .player-original[lang=ko]").count() > 0);
    await page.locator('[data-tab="formation"]').click();
    assert.equal(await page.locator(".player-link .player-original").count(),0);
    assert.equal(await page.locator(".archive-slot").count(),11);
    assert.equal(await page.locator(".xi-detail-list tbody tr").count(),11);
    await page.locator('[data-tab="tiers"]').click();
    assert.equal(await page.locator(".player-link .player-original").count(),0);
    await page.locator('[data-filter="position"]').selectOption("LB");
    await page.locator('[data-tab="stats"]').click();
    assert.equal(await page.locator('[data-filter="position"]').inputValue(),"all");
    if (league === "premierleague") {
      const counts = async () => { const m = (await page.locator("#content").innerText()).match(/평가 대상 (\d+)명 · 필터 결과 (\d+)명/); assert(m); return m.slice(1).map(Number); };
      const [total, initial] = await counts();
      assert(total > 0 && initial === total);
      await page.locator('[data-filter="position"]').selectOption("LB");
      const [filteredTotal, filtered] = await counts();
      assert.equal(filteredTotal,total);
      assert(filtered > 0 && filtered < total);
      await page.locator("[data-action=reset]").click();
      assert.deepEqual(await counts(),[total,total]);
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
    await open(page,"worldcup.html?year=" + year,".overview-selection");
    assert.equal(await page.locator(".archive-pitch").count(),0);
    const emblem = page.locator(".cup-symbol");
    await emblem.evaluate(img => { img.loading = "eager"; return img.decode(); });
    assert.match(await emblem.getAttribute("src"),new RegExp("wc-" + year + "-symbol"));
    assert.equal(await page.locator(".worldcup-hosts .archive-flag").count(),year === 2026 ? 3 : year === 2002 ? 2 : 1);
    await page.locator('.main-nav [data-view="best"]').click();
    assert.equal(await page.locator(".archive-slot").count(),11);
    assert.equal(await page.locator(".slot-team").count(),11);
    assert.equal(await page.locator(".slot-crest .archive-flag").count(),11);
    if (year === 2006) await checkPitchLayout(page);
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
  const hallMeta = read("world-index").meta;
  assert.equal(await page.locator(".hof-player").count(),hallMeta.assessmentCounts.hallOfFamePlayers);
  assert.match(await page.locator("#hall-criterion").innerText(), new RegExp((hallMeta.hallOfFame?.minimumWorldClassSeasons ?? 5) + "시즌 이상"));
  const photos = page.locator(".hof-player img.player-photo");
  assert(await photos.count() > 0);
  assert.equal(await page.locator(".hof-player .player-photo").count(),await page.locator(".hof-player").count());
  assert(await photos.evaluateAll(async images => (await Promise.all(images.map(async img => {
    img.loading = "eager";
    await img.decode();
    return img.naturalWidth > 0 && img.naturalHeight > 0;
  }))).every(Boolean)));
  await page.locator("[data-hof-player]").first().click();
  assert(await page.locator("dialog[open] table").isVisible());
  await open(page,"players.html?q=Ronaldinho",".directory-results a");
  await page.locator(".directory-results a").first().click();
  assert.match(await page.locator(".profile-header").innerText(),/Ronaldinho/);
  await compare(page);
  await releaseRegression(page,width);
  await clubCareerRegression(page);
  await crestRegression(page);
  await parkRegression(page);
  await page.close();
  console.log(width + "px viewport passed");
}

try {
  if (!parkOnly) {
    await viewport(1440);
    await viewport(390);
  }
  for (const width of parkOnly ? [320,390,768,1440] : [320,768]) {
    const page = await browser.newPage({viewport:{width,height:900}});
    page.on("pageerror",error => errors.push(error.message));
    await parkRegression(page);
    if (parkOnly) await sortInWebKit(page);
    if (width === 320) {
      await emblemFallbackRegression(page);
      await newPortraitRegression(page);
    }
    await page.close();
    console.log(width + "px Park Ji-sung regression passed");
  }
  assert.deepEqual(errors,[]);
  console.log(checked + " direct routes passed" + (parkOnly ? " in WebKit" : ", plus navigation, search, player comparison and filters"));
} finally {
  await browser.close();
}
