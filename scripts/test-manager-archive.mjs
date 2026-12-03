import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync, readdirSync} from "node:fs";
import {managerCompetitionRecords,managerHonors} from "../assets/manager-data.mjs";

const read = path => JSON.parse(readFileSync(new URL("../data/" + path,import.meta.url)));
const managers = read("manager-master.json");
const assessments = read("manager-assessments.json");
const editions = readdirSync(new URL("../data/managers/",import.meta.url)).filter(file => /^worldcup-\d{4}\.json$/.test(file));

test("World Cup manager records retain exact matches and coaching assignments", () => {
  assert(editions.includes("worldcup-2002.json"));
  assert(Object.keys(managers).every(id => /^m-/.test(id) && managers[id].sources.length));
  for (const file of editions) {
    const edition = read("managers/" + file);
    const original = read(file);
    assert.equal(edition.matches.length,original.matches.length);
    assert.deepEqual(edition.eligibleTeams,original.evaluatedClubs);
    assert.equal(new Set(edition.matches.map(match => match.id)).size,edition.matches.length);
    const originalById = new Map(original.matches.map(match => [match.sourceMatchId || match.matchId,match]));
    for (const match of edition.matches) {
      const game = originalById.get(match.id);
      assert.deepEqual([match.date,match.home.team,match.away.team,...match.score],
        [game.date,game.home,game.away,game.homeGoals,game.awayGoals]);
      for (const side of [match.home,match.away]) {
        assert(side.managers.length > 0);
        assert.equal(new Set(side.managers).size,side.managers.length);
        assert(side.managers.every(id => managers[id]));
      }
    }
    assert(managerCompetitionRecords(edition).every(record => record.matches === record.w + record.d + record.l));
  }
});

test("Korea 2002 and Sweden's joint managers keep distinct documented match records", () => {
  const season = read("managers/worldcup-2002.json");
  const records = managerCompetitionRecords(season);
  const [korea] = records.filter(row => row.team === "KOR");
  assert.equal(managers[korea.id].nameOriginal,"Guus Hiddink");
  assert.deepEqual([korea.matches,korea.w,korea.d,korea.l,korea.shootoutWins],[7,3,2,2,1]);
  const sweden = records.filter(row => row.team === "SWE");
  assert.deepEqual(sweden.map(row => managers[row.id].nameOriginal).sort(),["Lars Lagerbäck","Tommy Söderberg"]);
  assert(sweden.every(row => row.matches === 4));
});

test("club coaching records preserve candidate clubs, fixtures and computed points", () => {
  const files = readdirSync(new URL("../data/managers/",import.meta.url))
    .filter(file => /^(?!worldcup)[a-z0-9]+-\d{4}-\d{2}\.json$/.test(file));
  assert(files.length > 0);
  const byManager = read("managers/index.json").records;
  for (const file of files) {
    const edition = read("managers/" + file);
    const original = read(file);
    const scope = original.standings ? original.qualifiers.map(row => row.club) : original.evaluatedClubs;
    assert.deepEqual(edition.eligibleTeams,[...new Set(scope)].sort(),file);
    const reference = new Map((original.matches || []).map(row => [
      row.id || row.date + ":" + row.home + ":" + row.away,row
    ]));
    const fixtures = new Set();
    for (const match of edition.matches) {
      assert(!fixtures.has(match.id),file + ":" + match.id);
      fixtures.add(match.id);
      assert(match.sourceMatchId);
      assert(match.score.every(value => Number.isInteger(value) && value >= 0));
      if (!original.standings) {
        const row = reference.get(match.id);
        assert.deepEqual([match.date,match.home.team,match.away.team,...match.score],
          [row.date,row.home,row.away,row.homeGoals,row.awayGoals]);
      }
      for (const side of [match.home,match.away]) {
        assert(original.clubs.some(club => club.id === side.team) ||
          original.standings?.some(tableRow => tableRow.club === side.team),file + ":" + side.team);
        assert(side.managers.every(id => managers[id] && scope.includes(side.team)));
      }
    }
    for (const entry of managerCompetitionRecords(edition)) {
      assert.equal(entry.w + entry.d + entry.l,entry.matches);
      assert.equal(entry.w*3 + entry.d,entry.points);
      assert(byManager[entry.id].some(record => record.competition === edition.competition &&
        record.season === edition.season && record.team === entry.team && record.matches === entry.matches));
    }
  }
});

test("historical Premier League assignments use documented club and date windows", () => {
  const index = read("managers/index.json");
  assert.equal(Object.keys(index.editions).filter(key => key.startsWith("premierleague-")).length,27);
  const [id,redknapp] = Object.entries(managers).find(([,person]) => person.nameOriginal === "Harry Redknapp");
  for (const year of ["2007-08","2008-09"]) {
    const edition = read("managers/premierleague-" + year + ".json");
    for (const match of edition.matches) {
      for (const side of [match.home,match.away]) {
        if (side.managers.includes(id)) assert(redknapp.appointments.some(term =>
          term.team === side.team && term.start <= match.date && (!term.end || match.date <= term.end)));
      }
    }
  }
  const tottenham = redknapp.appointments.find(row => row.team === "tottenham");
  assert.equal(tottenham.start,"2008-10-26");
  assert.equal(tottenham.role,"permanent");
});

test("manager assessments preserve scope, rankings, source citations and independent awards", () => {
  const playerIds = new Set(read("players/search.json")[0].map(row => row[0]));
  const tiers = ["S","A+","A0","A-","B+","B0","B-","C+","C0","C-","D"];
  const index = read("managers/index.json");
  assert(Object.keys(managers).every(id => !playerIds.has(id) && (!managers[id].playerId || playerIds.has(managers[id].playerId))));
  for (const [key,edition] of Object.entries(assessments.editions)) {
    const eligible = new Map(managerCompetitionRecords(read("managers/" + key + ".json"))
      .filter(row => row.eligible).map(row => [row.id + ":" + row.team,row]));
    assert(edition.rankings.every(row => eligible.has(row.id + ":" + row.team)),key);
    assert.equal(new Set(edition.rankings.map(row => row.team + ":" + row.id)).size,edition.rankings.length,key);
  }
  for (const [year,edition] of Object.entries(assessments.world)) {
    assert.equal(new Set(edition.rankings.map(row => row.id)).size,edition.rankings.length,year);
    for (const row of edition.rankings) {
      assert(row.competitions.length > 0 && !row.competitions.includes("worldcup"));
      assert(row.competitions.every(competition => index.records[row.id].some(record =>
        record.competition === competition && record.season === year && record.eligible)));
      assert(row.competitions.some(competition => assessments.editions[competition+"-"+year]?.rankings.some(result =>
        result.id === row.id && tiers.indexOf(result.tier) >= 0 && tiers.indexOf(result.tier) <= 3)));
    }
  }
  for (const edition of [...Object.values(assessments.editions),...Object.values(assessments.world)]) {
    assert(edition.context);
    assert(edition.rankings.filter(row => row.bestManager).length <= 1);
    assert(edition.rankings.every((row,i) => row.rank === i+1 && tiers.includes(row.tier) &&
      (!i || tiers.indexOf(row.tier) >= tiers.indexOf(edition.rankings[i-1].tier)) &&
      (!row.bestManager || row.rank === 1) && row.reason && row.tactic &&
      row.status === edition.status && row.sources.length && row.sources.every(source => source.startsWith("https://"))));
  }
});

test("Manager Hall requires five distinct approved club seasons without requiring a win", () => {
  const seasons = ["1999-00","2001-02","2004-05","2007-08","2008-09"];
  const season = status => ({status,rankings:[
    {id:"m-first",tier:"A0",status},{id:"m-first",tier:"A0",status},{id:"m-other",tier:"B+",status}
  ]});
  const world = Object.fromEntries(seasons.map((year,i) => [year,season(i === 4 ? "draft_unapproved" : "approved")]));
  assert.deepEqual(managerHonors(world),[]);
  world["2008-09"] = season("approved");
  const [first] = managerHonors(world);
  assert.equal(first.id,"m-first");
  assert.equal(first.seasons.length,5);
  assert.equal(first.bestManager,0);
});

test("2026 World Cup preserves Tunisia's documented mid-tournament appointment", () => {
  const edition = read("managers/worldcup-2026.json");
  assert.equal(edition.matches.length,104);
  const tunisia = managerCompetitionRecords(edition).filter(row => row.team === "TUN");
  assert.deepEqual(tunisia.map(row => [managers[row.id].nameOriginal,row.matches]),
    [["Sabri Lamouchi",1],["Hervé Renard",2]]);
  assert.equal(tunisia[1].id,"m-fjelstul-353");
  assert(managers[tunisia[1].id].appointments.some(term => term.role === "caretaker" && term.start === "2026-06-16"));
  assert(edition.matches.every(match => [match.home,match.away].every(side =>
    side.managerSource.startsWith("https://") && ["match_report","documented_coaching_change","tournament_register"].includes(side.managerEvidence))));
});

test("historical La Liga matches reconcile matchday leadership for the sourced clubs", () => {
  const edition = read("managers/laliga-1999-00.json");
  const original = read("laliga-1999-00.json");
  const scope = [...new Set(original.qualifiers.map(row => row.club))].sort();
  const total = original.standings.length, outside = total - scope.length;
  const expected = total*(total-1) - outside*(outside-1);
  assert.equal(edition.matches.length,expected);
  assert.equal(edition.expectedMatches,expected);
  assert.deepEqual(edition.eligibleTeams,scope);
  for (const team of scope) {
    const table = original.standings.find(row => row.club === team);
    const stats = {played:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0};
    for (const match of edition.matches) {
      const side = match.home.team === team ? 0 : match.away.team === team ? 1 : -1;
      if (side < 0) continue;
      const own = side === 0 ? match.home : match.away;
      assert.equal(own.managers.length,1,match.id);
      const gf = match.score[side], ga = match.score[1-side];
      stats.played++; stats[gf > ga ? "wins" : gf === ga ? "draws" : "losses"]++;
      stats.goalsFor += gf; stats.goalsAgainst += ga;
    }
    for (const [field,value] of Object.entries(stats)) assert.equal(value,table[field],team+":"+field);
  }
  const records = managerCompetitionRecords(edition);
  const barcelona = records.filter(row => row.team === "barca");
  assert.deepEqual(barcelona.map(row => [managers[row.id].nameOriginal,row.matches]),[["Louis van Gaal",38]]);
  const madrid = records.filter(row => row.team === "madrid");
  assert.deepEqual(madrid.map(row => [managers[row.id].nameOriginal,row.matches]),
    [["John Toshack",11],["Vicente del Bosque",27]]);
  assert.equal(new Set(edition.matches.map(game => game.sourceMatchId)).size,expected);
  assert(edition.matches.every(game => /^\d+$/.test(game.sourceMatchId) ||
    (game.source === edition.source.fixtureSource && game.sourceMatchId === game.date+":"+game.home.team+":"+game.away.team)));
});
