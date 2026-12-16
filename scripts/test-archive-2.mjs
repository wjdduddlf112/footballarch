import {readHistoricalWorld} from "./world-history-snapshot.mjs";
import {hasPL2020V3} from "./verify-pl-2020-2023-tier-v3.mjs";
import {hasFinalSource,verifyFinalSource,hasTierV3} from "./verify-final-pl-source.mjs";
import {hasPL2014V3} from "./verify-pl-2014-2017-tier-v3.mjs";
import {hasPL2017V3} from "./verify-pl-2017-2020-tier-v3.mjs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {existsSync, readdirSync, readFileSync} from "node:fs";
import {test} from "node:test";
import {ageAt, ageReference, archivedSelection, eligible, matchesAge, normalizeTier, playerStats, positionLineup, tiers} from "../assets/archive.mjs";
import {competitionLogo,crest,editionFor} from "../assets/emblems.mjs";
import {directorySearch, playerBucket} from "../assets/player-data.mjs";
import {createJsonCache} from "../assets/json-data.mjs";
import {matchKey, round, tournamentModel} from "../assets/tournament.mjs";

const read = path => JSON.parse(readFileSync(new URL("../" + path,import.meta.url)));
const sources = readdirSync(new URL("../data",import.meta.url)).filter(name =>
  /^(laliga|premierleague|seriea|bundesliga|ligue1|ucl|uel|uecl)-\d{4}-\d{2}\.json$|^worldcup-\d{4}\.json$/.test(name));

test("verified statistical backfill resolves only matching held fields", () => {
  const player = {id:"player", appearances:7, starts:5, goals:0};
  const data = {meta:{season:"2006-07"}, audit:{
    uclHistoricalPatch:{held:[{entity:{type:"player", id:player.id}, fields:["appearances","starts","goals"]}]},
    playerStatisticsBackfill:{resolvedHeld:{[player.id]:{appearances:7, goals:0}}}
  }};
  assert.deepEqual(playerStats(player,data,"ucl"),{appearances:7, goals:0});
  assert.deepEqual(playerStats({...player, goals:1},data,"ucl"),{appearances:7});
});

test("age checks exact dates and keeps unknown ages out of every band", () => {
  for (const date of [undefined,null,"1980-02-30","1999-00-01","2027-01-31","1999"]) {
    const result = ageAt(date,"2006-06-30");
    assert.equal(result,null);
    for (const band of ["22","23","28","33"]) assert.equal(matchesAge(result,band),false);
  }
  assert.equal(ageAt("1980-03-21","2006-06-30"),26);
  assert.equal(ageAt("1980-07-01","2006-06-30"),25);
  assert.equal(ageReference("ucl","1999-00"),"2000-06-30");
  assert.equal(ageReference("worldcup",2002,{startDate:"2002-05-31"}),"2002-05-31");
});

test("display tiers and missing statistics preserve source distinctions", () => {
  assert.deepEqual(["A0","B0","C0","S",null].map(normalizeTier),["A","B","C","S",null]);
  const data = {meta:{season:"2005-06"}};
  const player = {leagueGoals:0,leagueAssists:null,threeSeasonReview:{records:{"2005-06":{assists:4}}}};
  assert.deepEqual(playerStats(player,data,"premierleague"),{goals:0});
});

test("all season player links, lineup slots, competitions and stats resolve", () => {
  const shards = name => Object.assign({},...readdirSync(new URL("../data/players/" + name,import.meta.url))
    .map(file => read("data/players/" + name + "/" + file)));
  const profiles = shards("profiles"), aliases = shards("aliases");
  const directory = read("data/players/search.json"), coverage = read("data/players/coverage.json");
  const world = read("data/world-index.json");
  const sourceKeys = new Set(), matchSources = new Map();
  let records = 0, lineups = 0, twoLegAggregates = 0;
  for (const file of sources) {
    const data = read("data/" + file), context = file.slice(0,-5);
    const competition = context.split("-")[0], season = competition === "worldcup" ? String(data.meta.year) : data.meta.season;
    assert(Array.isArray(data.players) && Array.isArray(data.clubs),file);
    assert.equal(new Set(data.players.map(p => p.id)).size,data.players.length,file);
    const selection = archivedSelection(data), picked = new Set(selection.map(slot => slot.id));
    assert.equal(selection.length,(data.bestXi || []).length,file);
    if (selection.length) {
      lineups++;
      const layout = positionLineup(data.meta.formation || data.bestXiReview?.formation,selection);
      assert.equal(layout.length,11,file);
      assert.equal(new Set(layout.map(slot => slot.id)).size,11,file);
      assert.equal(new Set(layout.map(slot => slot.x + "|" + slot.y)).size,11,file);
      assert(layout.every(slot => slot.primary && slot.label && slot.x >= 0 && slot.x <= 100 && slot.y >= 0 && slot.y <= 100),file);
    }
    for (const p of data.players.filter(p => eligible(p) || picked.has(p.id))) {
      const key = context + ":" + p.id, id = aliases[key], profile = profiles[id];
      sourceKeys.add(key);
      assert(profile,key);
      const record = profile.records.find(r => r.competition === competition && r.season === season && r.sourceId === p.id);
      assert(record,key);
      assert.deepEqual(record.stats,playerStats(p,data,competition),key);
      assert.equal(record.teamId,p.club,key);
      assert.equal(record.position,p.position,key);
      assert.equal(record.rank,p.rank ?? null,key);
      assert.equal(record.tier,normalizeTier(p.tier),key);
      assert(record.tier == null || tiers.includes(record.tier),key);
      assert.equal(record.age,ageAt(p.born,ageReference(competition,season,data.meta)),key);
      records++;
    }
    if (!data.matches?.length) continue;
    const model = tournamentModel(data);
    assert.deepEqual(model.matches.map(matchKey).sort(),data.matches.map(matchKey).sort(),context);
    assert.equal(new Set(model.matches.map(m => round(m.round))).size,model.rounds.filter(r => model.matches.some(m => round(m.round) === r)).length,context);
    for (const tie of model.ties.filter(tie => tie.legs.length === 2)) {
      const total = tie.aggregate ?? [tie.homeGoals,tie.awayGoals];
      if (!Array.isArray(total) || !total.every(Number.isInteger)) continue;
      const calculated = [0,0];
      for (const leg of tie.legs) {
        const [home,away] = leg.score ?? [leg.homeGoals,leg.awayGoals];
        const side = leg.home === tie.home ? 0 : 1;
        calculated[side] += home;
        calculated[1-side] += away;
      }
      assert.deepEqual(calculated,total,[context,tie.phase,tie.home,tie.away].join(" "));
      twoLegAggregates++;
    }
    matchSources.set(context,new Map(data.matches.map(match => [matchKey(match),match])));
  }
  for (const id of Object.keys(world.players)) {
    assert(profiles[aliases["world:" + id]],id);
    sourceKeys.add("world:" + id);
  }
  assert.equal(sourceKeys.size,Object.keys(aliases).length);
  assert.equal(records,coverage.records);
  assert.equal(lineups,201);
  assert(twoLegAggregates >= 1700);
  assert.equal(Object.keys(profiles).length,directory[0].length);
  assert(directory[0].every(([id]) => profiles[id]));
  const [ronaldinho] = directorySearch(directory,"Ronaldinho");
  assert.equal(ronaldinho[0],directorySearch(directory,"호나우지뉴")[0][0]);
  assert(profiles[ronaldinho[0]].records.some(r => r.season === "2003-04" && r.competition === "laliga"));
  assert(profiles[ronaldinho[0]].records.some(r => r.season === "2005-06" && r.competition === "laliga"));
  assert.equal(read("data/players/profiles/" + playerBucket(ronaldinho[0]) + ".json")[ronaldinho[0]].born,"1980-03-21");

  const manifest = read("data/scorers/index.json");
  for (const [season, entry] of Object.entries(manifest)) {
    const goals = entry.covered ? read("data/scorers/" + season + ".json") : {};
    const matches = matchSources.get(season) || new Map();
    assert.equal(Object.keys(goals).length,entry.covered,season);
    assert.equal(matches.size,entry.covered + entry.unconfirmed,season);
    for (const [key, {source,goals:events}] of Object.entries(goals)) {
      const match = matches.get(key);
      assert.match(source,/^https:\/\//);
      assert(match,key);
      assert(events.every(g => g.name && /^\d+(?:\+\d+)?$/.test(g.minute) && [match.home,match.away].includes(g.team)),key);
      assert.equal(events.filter(goal => goal.team === match.home).length,match.homeGoals,key);
      assert.equal(events.filter(goal => goal.team === match.away).length,match.awayGoals,key);
    }
  }
});

test("historical asset editions are non-overlapping, attributed and present", () => {
  const data = read("data/emblems.json");
  assert(Object.keys(data.teams).length > 0);
  for (const entries of [...Object.values(data.teams),...Object.values(data.competitions)]) {
    for (const row of entries) {
      assert(Number.isInteger(row.from) && row.from <= row.through);
      assert.equal(entries.filter(other => row.from <= other.through && other.from <= row.through).length,1);
      assert.equal(editionFor(entries,row.from),row);
      assert.equal(editionFor(entries,row.through),row);
      assert(row.license && /^https:\/\//.test(row.source));
      assert(existsSync(new URL("../" + row.image,import.meta.url)),row.image);
    }
  }
  const tottenham = data.teams.tottenham;
  assert.equal(editionFor(tottenham,"2024-25","2024-11-17").through,2023);
  assert.equal(editionFor(tottenham,"2024-25","2024-11-18").from,2024);
  assert.equal(editionFor(tottenham,"2024-25").from,2024);
  for (const row of Object.values(data.photos)) {
    assert(row.license && row.credit && /^https:\/\//.test(row.source) && existsSync(new URL("../" + row.image,import.meta.url)));
  }
});

test("player identity revisions are reproducible and preserve selection totals", () => {
  const directory = read("data/players/search.json");
  const master = read("data/player-master.json");
  const redirects = read("data/players/redirects.json");
  const get = id => read("data/players/profiles/" + playerBucket(id) + ".json")[id];
  const expected = Object.fromEntries(Object.entries(master).flatMap(([id,entry]) => entry.previousIds.map(old => [old,id])));
  assert.deepEqual(redirects,expected);
  for (const [old,id] of Object.entries(redirects)) {
    assert(!Object.hasOwn(redirects,id));
    assert.equal(get(old),undefined);
    assert(get(id)?.born === master[id].born);
  }
  const id = "world-cristianoronaldo-1985-02-05";
  assert.equal(redirects["p-014b7850ab174734a9d1"],id);
  const player = get(id);
  for (const query of ["호날두","CR7","Cristiano Ronaldo dos Santos Aveiro","Cristano Ronaldo"]) {
    const results = directorySearch(directory,query);
    assert.equal(results.filter(row => row[0] === id).length,1,query);
    assert.equal(results[0][0],id,query);
  }
  assert.notEqual(directorySearch(directory,"Rolando")[0][0],id);
  const ronaldoFinalUcl=existsSync(new URL("../audit/evaluation-verified-source/ucl-2003-04.json",import.meta.url)) ? read("audit/evaluation-verified-source/ucl-2003-04.json") : null;
  const newRonaldoRecord=ronaldoFinalUcl?.added?.includes("ucl-2003-04-manutd-cristiano-ronaldo")?1:0;
  assert.equal(player.records.length,42+newRonaldoRecord);
  if(newRonaldoRecord)assert(player.records.some(r=>r.sourceId==="ucl-2003-04-manutd-cristiano-ronaldo"&&r.competition==="ucl"&&r.season==="2003-04"));
  assert(player.records.some(r => r.season === "2018-19" && r.competition === "seriea"));
  assert(player.records.some(r => r.season === "2018-19" && r.competition === "ucl"));
  assert.equal(player.selections.length,new Set(player.selections.map(s => s.season)).size);
  assert.equal(player.hallOfFame,true);
  const directoryIds = new Set(directory[0].map(p => p[0]));
  for (const [id,career] of Object.entries(read("data/early-careers.json"))) {
    assert(directoryIds.has(id),id);
    assert.match(career.source,/^https:\/\//);
    assert(career.spells.every(s => s.from < 1999 && s.through >= s.from && s.clubPage),id);
    assert((career.seasons || []).every(r => Number(r.season.slice(0,4)) < 1999 &&
      Number.isInteger(r.appearances) && Number.isInteger(r.goals) && r.appearances >= 0 && r.goals >= 0),id);
  }
});

test("published image catalogs resolve to attributed local files", () => {
  const flags = read("data/countries.json"), images = read("data/emblems.json");
  const portraits = read("data/portraits.json"), clubs = read("data/clubs.json");
  const ids = new Set(read("data/players/search.json")[0].map(p => p[0]));
  const local = row => {
    assert.match(row.source,/^https:\/\//);
    assert(existsSync(new URL("../" + row.image,import.meta.url)),row.image);
  };
  for (const row of Object.values(flags)) local(row);
  assert.equal(Object.keys(images.cupSymbols).length,7);
  assert.equal(new Set(Object.values(images.cupSymbols).map(r => r.image)).size,7);
  for (const row of Object.values(images.cupSymbols)) { local(row); assert(row.license); }
  for (const row of Object.values(clubs).filter(row => row.image)) local(row);
  for (const [id,row] of Object.entries(portraits)) {
    assert(ids.has(id),id);
    assert(row.license && row.credit,id);
    local(row);
  }
  assert.notEqual(flags.SCG.image,flags.SRB.image);
  assert(flags.GBR.names.includes("United Kingdom"));
  assert.notEqual(flags.GBR.image,flags.ENG.image);
  assert(flags.COD.names.includes("Democratic Republic of the Congo"));
  assert(flags.CGO.names.includes("Republic of the Congo"));
  assert.notEqual(flags.COD.image,flags.CGO.image);
});

test("source corrections resolve to the established profiles and preserve season-age computation", () => {
  const get = id => read("data/players/profiles/" + playerBucket(id) + ".json")[id];
  const redirects = read("data/players/redirects.json");
  const directory = read("data/players/search.json");
  const master = read("data/player-master.json");
  const corrections = read("audit/player-source-corrections-2-0-2.json");
  assert.equal(corrections.filter(row => row.oldBorn !== row.newBorn).length,46);
  assert.equal(corrections.filter(row => row.oldName !== row.newName).length,4);
  const seasons = new Map();
  for (const change of corrections) {
    const key = change.context + ":" + change.id;
    if (!seasons.has(change.context)) seasons.set(change.context,read("data/" + change.context + ".json"));
    const season = seasons.get(change.context);
    const active = season.players.find(p => p.id === change.id);
    const profile = get(change.profile);
    const archived = active ? undefined : profile.archivedRecords?.find(r=>r.archivedSourceKey===key);
    if (!active) {
      const manifest=read("audit/evaluation-verified-source/"+change.context+".json");
      assert(manifest.removed.includes(change.id),key);
      assert(archived && archived.archiveStatus==="excluded_from_active_candidate_pool",key);
      assert(!master[change.profile].sourceKeys.includes(key),key);
    }
    const source=active||archived.originalSourceRecord;
    assert.equal(source.born,change.newBorn,key);
    assert.equal(source.nameOriginal || source.originalName || source.name,change.newName,key);
    assert.equal(profile.born,source.born,key);
    if(active) assert(master[change.profile].sourceKeys.includes(key));
    assert.match(change.source,/^https:\/\//);
    const competition = change.context.split("-")[0];
    const record = active ? profile.records.find(r => r.sourceId === change.id && r.competition === competition) : archived;
    assert(record,key);
    assert.equal(record.age,ageAt(source.born,ageReference(competition,record.season,season.meta)),key);
    if (change.oldProfile !== change.profile) assert.equal(redirects[change.oldProfile],change.profile,key);
  }
  const parkId = "p-5d7b099fb83ce75bcb2a", oldPark = "p-ec4945c869d325a10d8c";
  const park = get(parkId);
  for (const query of ["박지성","Park Ji-sung","Ji-sung Park"]) {
    assert.deepEqual(directorySearch(directory,query).map(row => row[0]),[parkId]);
  }
  assert.equal(get(oldPark),undefined);
  assert.equal(redirects[oldPark],parkId);
  assert.equal(park.born,"1981-02-25");
  assert.deepEqual(park.nationalities,["Korea Republic"]);
  assert.deepEqual(park.nationalTeams,["Korea Republic"]);
  assert.equal(park.records.length,hasFinalSource("2011-12")?16:15);
  if(hasFinalSource("2011-12"))assert(park.records.some(r=>r.sourceId==="pl-2011-12-new-manutd-park"&&r.season==="2011-12"));
  assert.deepEqual(park.records.filter(r => r.competition === "worldcup").map(r => r.season),["2010","2002"]);
  assert(park.records.some(r => r.teamId === "psv"));
  assert.equal(park.records.find(r => r.sourceId === "ucl-2006-07-manutd-parkjisung").age,26);
  assert(read("data/portraits.json")[parkId]?.license);
  assert.notEqual(directorySearch(directory,"Phillip Cocu")[0][0],
    directorySearch(directory,"Edwin van der Sar")[0][0]);
});

test("Club Master maps every catalog ID once and preserves distinct season opponents", async () => {
  const {buildClubRegistry} = await import("../assets/club-identity.mjs");
  const catalog = read("data/clubs.json"), master = read("data/club-master.json");
  const linked = Object.entries(master.clubs).flatMap(([id,c]) => {
    assert(c.seasonIds.includes(id),id);
    return c.seasonIds;
  });
  assert.equal(new Set(linked).size,linked.length);
  assert.deepEqual([...linked,...master.ambiguousIds].sort(),Object.keys(catalog).sort());
  const club = buildClubRegistry(master,catalog);
  for (const [canonical,old] of [["tottenham","tottenham-hotspur"],["barcelona","barca"],
    ["barcelona","fc-barcelona"],["bayern","bayern-munchen"],["mancity","manchester-city"],["manutd","manchester-united"],
    ["inter","internazionale"],["psg","paris-saint-germain"],["monaco","as-monaco"],["sporting","sportingcp"],["roma","as-roma"]]) {
    assert.equal(club({id:old}).id,canonical);
  }
  assert.equal(club({id:"maccabi"}),undefined);
  assert.equal(club({id:"maccabi",name:"Maccabi Haifa FC"}).id,"maccabi-haifa");
  assert.equal(club({id:"maccabi",name:"Maccabi Tel-Aviv FC"}).id,"maccabi-tel-aviv");
  assert.notEqual(club({id:"aris"}).id,club({id:"aris-thessaloniki"}).id);
  for (const name of sources.filter(n => !n.startsWith("worldcup-"))) {
    const teams = read("data/" + name).clubs;
    const ids = teams.map(t => club(t)?.id || t.id);
    assert.equal(new Set(ids).size,ids.length,name);
  }
});

test("corroborated homonyms retain every source row and redirect obsolete IDs", () => {
  const {changed,verifiedDistinct} = read("audit/player-homonym-resolution-2-0-2.json");
  const redirects = read("data/players/redirects.json");
  const get = id => read("data/players/profiles/" + playerBucket(id) + ".json")[id];
  for (const entry of changed) {
    const target = get(entry.canonical);
    assert.equal(target.born,entry.after,entry.name);
    assert.equal(redirects[entry.redirected],entry.canonical,entry.name);
    for (const [season,id] of [...entry.oldRecords,...entry.correctRecords]) {
      const key = season + ":" + id;
      const active=read("data/players/aliases/" + playerBucket(key) + ".json")[key];
      if(active===undefined){
        const manifest=read("audit/evaluation-verified-source/"+season+".json");
        assert(manifest.removed.includes(id),key);
        assert(target.archivedRecords?.some(r=>r.archivedSourceKey===key&&r.originalSourceRecord.id===id&&r.archiveStatus==="excluded_from_active_candidate_pool"),key);
      }else assert.equal(active,entry.canonical,key);
    }
  }
  for (const group of verifiedDistinct) {
    assert.equal(new Set(group.profiles.map(p => get(p.id).born)).size,group.profiles.length,group.name);
  }
});

test("previously confirmed dates keep their canonical player IDs and separate homonyms", () => {
  const {players} = read("data/player-dob-standard.json");
  const directory = new Map(read("data/players/search.json")[0].map(row => [row[0],row]));
  const redirects = read("data/players/redirects.json");
  for (const rule of players) {
    assert.equal(directory.get(rule.canonicalProfileId)[3],rule.born,rule.name);
    for (const id of [...rule.sourceProfiles.map(profile => profile.id),...rule.legacyRedirectIds]) {
      if (id === rule.canonicalProfileId) continue;
      assert(!directory.has(id),id);
      assert.equal(redirects[id],rule.canonicalProfileId,id);
    }
  }
});


test("emblem fallbacks retain the original image role", () => {
  assert.match(crest({id:"missing"},"1999-00"),/class="archive-crest crest-fallback"/);
  assert.match(crest({id:"missing"},null,{country:true}),/class="archive-flag crest-fallback"/);
  assert.match(competitionLogo("missing","1999-00"),/class="competition-logo crest-fallback"/);
});

test("new portraits use one attributed local asset per canonical player", () => {
  const portraitAudit = read("audit/player-portrait-sources-2026-12.json");
  const catalog = read("data/portraits.json");
  const directory = new Map(read("data/players/search.json")[0].map(row => [row[0],row]));
  const redirects = read("data/players/redirects.json");
  const catalogues = {...read("data/emblems.json").photos,...catalog};
  const sizes = new Map(), sources = new Map(), hashes = new Map();
  const verifiedPeople = new Set();
  const increment = (map,key) => map.set(key,(map.get(key) || 0)+1);
  for (const [id,photo] of Object.entries(catalogues)) {
    const image = readFileSync(new URL("../" + photo.image,import.meta.url));
    const hash = createHash("sha256").update(image).digest("hex");
    increment(sizes,photo.image);
    increment(sources,photo.source);
    increment(hashes,hash);
    if (!Object.hasOwn(portraitAudit,id)) continue;
    const {identity,sha256} = portraitAudit[id];
    assert(directory.has(id) && !Object.hasOwn(redirects,id),id);
    assert.equal(identity.birthDate,directory.get(id)[3],id);
    assert(identity.matchedClubs?.length,id);
    if (identity.identityProvider === 'reviewed_official_club') {
      assert(identity.archiveNationality?.length && identity.playerPage && identity.sourceReview,id);
    } else {
      assert(identity.citizenships?.length,id);
    }
    assert.match(identity.wikidata,/^Q[0-9]+$/);
    assert(!verifiedPeople.has(identity.wikidata),id + " shares a verified portrait subject");
    verifiedPeople.add(identity.wikidata);
    assert.match(photo.source,/^https:\/\/commons\.wikimedia\.org\//);
    assert(photo.credit && photo.license && photo.modifications,id);
    assert.equal(image.subarray(0,4).toString(),"RIFF",id);
    assert.equal(image.subarray(8,12).toString(),"WEBP",id);
    assert.equal(sha256,hash,id);
  }
  for (const [id,{sha256}] of Object.entries(portraitAudit)) {
    assert.equal(sizes.get(catalog[id].image),1,id);
    assert.equal(sources.get(catalog[id].source),1,id);
    assert.equal(hashes.get(sha256),1,id);
  }
});

test("source-hosted portrait references keep local verified assets separate", () => {
  const linked = read("data/portraits-external.json");
  const ids = new Set(read("data/players/search.json")[0].map(row => row[0]));
  const redirects = read("data/players/redirects.json");
  const local = {...read("data/emblems.json").photos,...read("data/portraits.json")};
  const images = new Set();
  for (const [id, row] of Object.entries(linked)) {
    assert(ids.has(id) && !Object.hasOwn(redirects,id),id);
    assert(!Object.hasOwn(local,id),id + " already has a local portrait");
    assert.equal(new URL(row.image).protocol,"https:");
    assert.equal(new URL(row.source).protocol,"https:");
    assert(row.name && row.provider,id);
    assert.equal(row.mode,"external-link");
    assert.equal(row.rightsStatus,"unverified");
    assert(!images.has(row.image),id + " repeats an external image");
    images.add(row.image);
  }
});

test("bounded search suggestions keep the full result order including fuzzy and Korean matches", () => {
  const directory = read("data/players/search.json");
  for (const query of ["Ronaldo","Cristano Ronaldo","Lionel Messi","박지성","Park Ji-sung","맨체스터","zzzz",""]) {
    const all = directorySearch(directory,query);
    assert.deepEqual(directorySearch(directory,query,"all",8),all.slice(0,8),query);
  }
  assert.match(directorySearch(directory,"Cristano Ronaldo","all",8)[0][2],/Cristiano Ronaldo/);
});

test("JSON cache coalesces requests, bounds retention, and revalidates stale or failed requests", async t => {
  let time = 0, calls = 0, fail = false;
  t.mock.method(Date,"now",() => time);
  t.mock.method(globalThis,"fetch",async (path,options) => {
    assert.equal(options.cache,"no-cache");
    const revision = ++calls;
    return fail ? {ok:false,status:503} : {ok:true,json:async () => ({path,revision})};
  });
  const readRecent = createJsonCache(2,30);
  const [first,same] = await Promise.all([readRecent("a"),readRecent("a")]);
  assert.strictEqual(first,same);
  await readRecent("b");
  assert.strictEqual(await readRecent("a"),first);
  await readRecent("c");
  assert.equal((await readRecent("b")).revision,4);
  time = 31;
  assert.equal((await readRecent("b")).revision,5);
  fail = true;
  await assert.rejects(readRecent("d"),/HTTP 503/);
  fail = false;
  assert.equal((await readRecent("d")).revision,7);
});

test("PL 2006-07 independent review preserves active candidate and archived identity boundaries", () => {
  const context = "premierleague-2006-07";
  const d = read("data/" + context + ".json");
  const active = d.players.filter(eligible);
  if (hasFinalSource("2006-07")) {
    verifyFinalSource("2006-07");
    const id = "p-82c6fa3a0392d6603614";
    const profile = read("data/players/profiles/" + playerBucket(id) + ".json")[id];
    assert(!profile.records.some(r=>r.competition==="premierleague"&&r.season==="2006-07"));assert.equal(profile.archivedRecords.length,1);assert.equal(profile.archivedRecords[0].sourceId,"pl-2006-07-fresh-everton-18");
    if(hasFinalSource("2007-08")){assert(profile.records.some(r=>r.competition==="premierleague"&&r.season==="2007-08"&&r.sourceId==="pl-2007-08-everton-victoranichebe"));}else assert.equal(profile.records.length,0);
    assert(read("data/portraits.json")[id]);assert(read("data/player-master.json")[id].archivedRecords.length);
    const manager=read("data/manager-assessments.json").editions[context];
    assert.equal(manager.tenureVerification20261208["m-club-e185d4710d0d18d2"].matches,36);
    assert.equal(manager.tenureVerification20261208["m-club-492b38e66836ead5"].matches,2);
    return;
  }
  assert.equal(active.length,151);
  assert.equal(d.meta.candidateCount,active.length);
  assert.equal(new Set(active.map(p => p.id)).size,151);
  assert.equal(d.meta.playerCandidateReview.leagueStartsEntered,151);
  assert.equal(d.meta.playerCandidateReview.leagueStartsMissing,0);
  assert.equal(d.meta.playerCandidateReview.leagueStartsIndependentlyCrossVerified,null);
  const review = d.meta.independentReview20261208;
  assert.equal(review.tierChanges,14);
  assert.equal(review.rankChanges,38);
  assert.equal(review.changedExistingPlayers,43);
  assert.equal(review.heldPositions.length,15);
  assert.equal(review.excludedOriginalRows.length,2);
  const expected = {manutd:19,chelsea:21,liverpool:20,arsenal:20,tottenham:19,everton:18,bolton:16,blackburn:18};
  for (const [club,count] of Object.entries(expected)) {
    const rows = active.filter(p => p.club === club);
    assert.equal(rows.length,count);
    assert(rows.length <= 22);
  }
  for (const [club,position,count] of [["chelsea","GK",2],["arsenal","CB",4],["everton","ST",2],["blackburn","ST",4]]) {
    assert.equal(active.filter(p => p.club === club && p.position === position).length,count);
  }
  for (const position of new Set(active.map(p => p.position))) {
    const rows = active.filter(p => p.position === position).sort((a,b) => a.rank-b.rank);
    rows.forEach((p,i) => {
      assert.equal(p.rank,i+1);
      if (i) assert(tiers.indexOf(normalizeTier(rows[i-1].tier)) <= tiers.indexOf(normalizeTier(p.tier)));
    });
  }
  assert(d.bestXi.some(x => x.playerId === "pl-2006-07-fresh-chelsea-04"));
  assert(!d.bestXi.some(x => x.playerId === "pl-2006-07-fresh-manutd-04"));
  assert(d.bestXi.find(x => x.playerId === "pl-2006-07-fresh-manutd-12").reason.includes("램퍼드와 역할 분담"));
  const sourceEligibility = readHistoricalWorld().seasons["2006-07"].sourceEligibilityByCompetition.premierleague;
  const top = active.filter(p => ["S","A+","A","A-"].includes(p.tier));
  assert.equal(top.length,58);
  assert.equal(sourceEligibility.candidateCount,58);
  assert.equal(sourceEligibility.newlyQualifiedSourceIds.length,4);
  for (const p of top) {
    const row = sourceEligibility.candidates.find(x => x.sourceId === p.id);
    assert(row);
    assert.equal(row.tier,p.tier);
    assert.equal(row.rank,p.rank);
    const alias = context + ":" + p.id;
    assert.equal(read("data/players/aliases/" + playerBucket(alias) + ".json")[alias],row.profileId);
  }
  const id = "p-82c6fa3a0392d6603614";
  const profile = read("data/players/profiles/" + playerBucket(id) + ".json")[id];
  assert.equal(profile.records.length,0);
  assert.equal(profile.archivedRecords.length,1);
  assert.equal(profile.archivedRecords[0].sourceId,"pl-2006-07-fresh-everton-18");
  assert(read("data/portraits.json")[id]);
  assert(read("data/player-master.json")[id].archivedRecords.length);
  const manager = read("data/manager-assessments.json").editions[context];
  assert.equal(manager.tenureVerification20261208["m-club-e185d4710d0d18d2"].matches,36);
  assert.equal(manager.tenureVerification20261208["m-club-492b38e66836ead5"].matches,2);
  assert.equal(manager.rankings[0].id,"m-club-f42203d1c64eb984");
});

test("PL 2007-08 independent review preserves active, archived and source eligibility records", () => {
  const context = "premierleague-2007-08";
  const d = read("data/" + context + ".json"), active = d.players.filter(eligible);
  if(hasFinalSource("2007-08")){
    verifyFinalSource("2007-08");
    assert.equal(active.length,176);
    assert(!active.some(p=>p.id==="pl-2007-08-everton-12"));
    assert(read("data/player-master.json")["p-be2548d2fd421d4cf63a"].archivedRecords.some(x=>x.sourceId==="pl-2007-08-everton-12"));
    const source=readHistoricalWorld().seasons["2007-08"].sourceEligibilityByCompetition.premierleague;
    for(const x of source.candidates){
      const p=active.find(p=>p.id===x.sourceId);
      const prior=hasTierV3("2007-08")?read("audit/evaluation-verified-source/premierleague-2007-08.json").players[p.id]:null;
      assert.equal(x.rank,p.rank);assert.equal(x.tier,p.tier);
      if(prior){const historical=readHistoricalWorld().meta.competitionCandidateSourceSnapshots[context].previousEligibility;const old=historical.candidates.find(y=>y.sourceId===p.id);if(old){assert.equal(old.rank,prior[2]);assert.equal(old.tier,prior[1]);}}
      const key=context+":"+p.id;
      assert.equal(read("data/players/aliases/"+playerBucket(key)+".json")[key],x.profileId);
    }
  }else{
  assert.equal(active.length,172);
  assert.equal(d.meta.candidateCount,active.length);
  assert.equal(new Set(active.map(p=>p.id)).size,172);
  const review=d.meta.independentReview20261208;
  assert.equal(review.tierChanges,14);
  assert.equal(review.rankChanges,48);
  assert.equal(review.changedExistingPlayers,52);
  assert.equal(review.heldPositions.length,14);
  assert.equal(review.excludedOriginalRows.length,1);
  assert.equal(d.bestXi.length,11);
  for (const position of new Set(active.map(p=>p.position))) {
    const rows=active.filter(p=>p.position===position).sort((a,b)=>a.rank-b.rank);
    rows.forEach((p,i)=>{assert.equal(p.rank,i+1);if(i)assert(tiers.indexOf(normalizeTier(rows[i-1].tier))<=tiers.indexOf(normalizeTier(p.tier)));});
  }
  for (const club of new Set(active.map(p=>p.club))) assert(active.filter(p=>p.club===club).length<=22);
  assert.equal(active.filter(p=>p.club==="arsenal"&&p.position==="ST"&&p.role==="backup").length,2);
  assert.equal(active.filter(p=>p.club==="everton"&&p.position==="CM"&&p.role==="backup").length,1);
  assert(!active.some(p=>p.id==="pl-2007-08-everton-12"));
  const archived=read("data/player-master.json")["p-be2548d2fd421d4cf63a"].archivedRecords;
  assert(archived.some(x=>x.sourceId==="pl-2007-08-everton-12"));
  const source=readHistoricalWorld().seasons["2007-08"].sourceEligibilityByCompetition.premierleague;
  assert.equal(source.newlyQualifiedSourceIds.length,6);
  assert.equal(source.candidateCount,76);
  assert.equal(source.candidateCount,active.filter(p=>["S","A+","A","A-"].includes(p.tier)).length);
  for(const x of source.candidates){
    const p=active.find(p=>p.id===x.sourceId);
    assert.equal(x.rank,p.rank);assert.equal(x.tier,p.tier);
    const key=context+":"+p.id;
    assert.equal(read("data/players/aliases/"+playerBucket(key)+".json")[key],x.profileId);
  }
  }
  const matches=read("data/managers/"+context+".json").matches;
  assert.equal(matches.length,270);
  assert.equal(new Set(matches.map(x=>x.id)).size,270);
  assert.equal(matches.filter(x=>x.home.team==="tottenham"||x.away.team==="tottenham").length,38);
  const match=matches.find(x=>x.id==="2007-10-28:tottenham:blackburn");
  assert.deepEqual(match.score,[1,2]);
  assert.equal(match.home.managers.length,2);
  const ed=read("data/manager-assessments.json").editions[context];
  assert.equal(ed.rankings.find(x=>x.id==="m-club-ad3fbff6dac0ab2f").tier,"A+");
  assert.equal(ed.rankings[0].id,"m-club-f42203d1c64eb984");
});

test("PL 2008-09 independent review preserves candidate, profile, and World source eligibility integrity", () => {
  const context="premierleague-2008-09", d=read("data/"+context+".json"), active=d.players.filter(eligible);
  if(hasFinalSource("2008-09")){
    verifyFinalSource("2008-09");
    const key=context+":pl-2008-09-new-liverpool-hyypia", id=read("data/players/aliases/"+playerBucket(key)+".json")[key];assert.equal(id,"world-samihyypia-1973-10-07");
    const h=read("data/players/profiles/"+playerBucket(id)+".json")[id], p=active.find(x=>x.id==="pl-2008-09-new-liverpool-hyypia");
    assert(h.records.some(x=>x.sourceId===p.id&&x.rank===p.rank&&x.tier===p.tier));
    const matches=read("data/managers/"+context+".json").matches;assert.equal(matches.length,224);assert.equal(new Set(matches.map(x=>x.id)).size,224);
    return;
  }
  assert.equal(active.length,123); assert.equal(d.meta.candidateCount,123);
  assert.equal(new Set(active.map(p=>p.id)).size,123);
  assert.equal(d.meta.independentReview20261208.tierChanges,11);
  assert.equal(d.meta.independentReview20261208.rankChanges,24);
  for(const pos of new Set(active.map(p=>p.position))){const rows=active.filter(p=>p.position===pos).sort((a,b)=>a.rank-b.rank);rows.forEach((p,i)=>{assert.equal(p.rank,i+1);if(i)assert(tiers.indexOf(normalizeTier(rows[i-1].tier))<=tiers.indexOf(normalizeTier(p.tier)));});}
  for(const club of new Set(active.map(p=>p.club)))assert(active.filter(p=>p.club===club).length<=22);
  assert.equal(active.filter(p=>p.club==="liverpool"&&p.position==="CB"&&p.role==="backup").length,2);
  assert.equal(d.bestXi.length,11);assert.equal(new Set(d.bestXi.map(x=>x.playerId)).size,11);
  assert(d.bestXi.some(x=>x.playerId==="pl-2008-09-liverpool-11"&&x.actualPosition==="CAM"&&x.position==="CM"));
  assert(!d.bestXi.some(x=>x.playerId==="pl-2008-09-manutd-10"));
  const key=context+":pl-2008-09-new-liverpool-hyypia", id=read("data/players/aliases/"+playerBucket(key)+".json")[key];assert.equal(id,"world-samihyypia-1973-10-07");
  const h=read("data/players/profiles/"+playerBucket(id)+".json")[id];assert(h.records.some(x=>x.sourceId==="pl-2008-09-new-liverpool-hyypia"&&x.rank===21&&x.tier==="B+"));
  const source=readHistoricalWorld().seasons["2008-09"].sourceEligibilityByCompetition.premierleague;
  assert.equal(source.candidateCount,62);assert.equal(source.newlyQualifiedSourceIds.length,5);
  for(const x of source.candidates){const p=active.find(p=>p.id===x.sourceId);assert.equal(x.rank,p.rank);assert.equal(x.tier,p.tier);const k=context+":"+p.id;assert.equal(read("data/players/aliases/"+playerBucket(k)+".json")[k],x.profileId);}
  const matches=read("data/managers/"+context+".json").matches;assert.equal(matches.length,224);assert.equal(new Set(matches.map(x=>x.id)).size,224);
  const ed=read("data/manager-assessments.json").editions[context];assert.equal(ed.rankings[3].id,"m-club-94fa6a65d88ceda0");assert.equal(ed.rankings[3].tier,"A+");assert.equal(ed.rankings[4].id,"m-fjelstul-168");assert.equal(ed.rankings[4].tier,"A+");assert.equal(ed.rankings[0].id,"m-club-f42203d1c64eb984");
});

// Every applied independent final source is rechecked in the standard archive CI.
test("Pinned Premier League final sources preserve exact decisions and factual evidence",()=>{
  for(const s of ["2004-05","2005-06","2006-07","2008-09","2010-11","2011-12","2012-13","2013-14","2014-15"])if(hasFinalSource(s))verifyFinalSource(s);
  for(const s of ["2015-16","2016-17"])if(hasPL2014V3(s))verifyFinalSource(s);
  for(const s of ["2017-18","2018-19","2019-20"])if(hasPL2017V3(s))verifyFinalSource(s);
  if(hasFinalSource("2011-12")){const id="p-4ba0f59db2fab5ba8a91";const p=read("data/players/profiles/"+playerBucket(id)+".json")[id];assert.equal(p.records.length,0);assert.equal(p.archivedRecords.length,1);assert.equal(p.archivedRecords[0].sourceId,"pl-2011-12-arsenal-15");assert(read("data/portraits.json")[id]);}
});
