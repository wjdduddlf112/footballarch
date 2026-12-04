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
  const missingSourceIds = files.flatMap(file => read("managers/" + file).matches
    .filter(match => !match.sourceMatchId).map(match => file + ":" + match.id));
  assert.equal(missingSourceIds.length,0,"Missing fixture source IDs:\n" + missingSourceIds.join("\n"));
  const byManager = read("managers/index.json").records;
  for (const file of files) {
    const edition = read("managers/" + file);
    const original = read(file);
    const scope = original.standings ? original.qualifiers.map(row => row.club) : original.evaluatedClubs;
    // Scope is a set; stored qualifier order is not a ranking or a structural invariant.
    assert.equal(new Set(edition.eligibleTeams).size,edition.eligibleTeams.length,file + ": duplicate eligible teams");
    assert.deepEqual([...edition.eligibleTeams].sort(),[...new Set(scope)].sort(),file);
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
  assert.equal(edition.eligibleTeams.length,10);
  assert.equal(edition.expectedMatches,290);
  assert.equal(edition.matches.length,290);
  assert.equal(new Set(edition.matches.map(game => game.sourceMatchId)).size,290);
  for (const team of edition.eligibleTeams) {
    const standing = original.standings.find(row => row.club === team);
    const games = edition.matches.filter(game => game.home.team === team || game.away.team === team);
    const totals = [games.length,0,0,0,0,0];
    for (const game of games) {
      const i = game.home.team === team ? 0 : 1;
      assert(game[i === 0 ? "home" : "away"].managers.length > 0);
      const gf = game.score[i], ga = game.score[1-i];
      totals[gf > ga ? 1 : gf === ga ? 2 : 3]++;
      totals[4] += gf; totals[5] += ga;
    }
    assert.deepEqual(totals,[standing.played,standing.wins,standing.draws,standing.losses,standing.goalsFor,standing.goalsAgainst],team);
  }
  const records = managerCompetitionRecords(edition);
  const barcelona = records.filter(row => row.team === "barca");
  assert.deepEqual(barcelona.map(row => [managers[row.id].nameOriginal,row.matches]),[["Louis van Gaal",38]]);
  const madrid = records.filter(row => row.team === "madrid");
  assert.deepEqual(madrid.map(row => [managers[row.id].nameOriginal,row.matches]),
    [["John Toshack",11],["Vicente del Bosque",27]]);
  assert.equal(edition.matches.filter(game => /^\d+$/.test(game.sourceMatchId)).length,108);
  for (const game of edition.matches.filter(game => !/^\d+$/.test(game.sourceMatchId))) {
    assert.equal(game.sourceMatchId,"football-data:laliga-1999-00:" + game.date + ":" + game.home.team + ":" + game.away.team);
    assert.equal(game.source,edition.source.fixtureSource);
  }
});

test("1999-2008 UCL covers all eligible fixtures, coach records, rankings and exceptional results", () => {
  const directory = read("managers/index.json");
  const coverage = read("managers/coverage.json");
  const seasons = ["1999-00","2000-01","2001-02","2002-03","2003-04","2004-05","2005-06","2006-07","2007-08"];
  for (const [i,season] of seasons.entries()) {
    const key = "ucl-" + season, original = read(key+".json"), edition = read("managers/"+key+".json");
    const scope = new Set(original.evaluatedClubs);
    const expected = original.matches.filter(m=>scope.has(m.home)||scope.has(m.away));
    assert.equal(scope.size,16,key);
    assert.equal(expected.length,i<4?141:109,key);
    assert.equal(edition.expectedMatches,expected.length,key);
    assert.equal(coverage[key],expected.length,key);
    assert.equal(directory.editions[key].coveredMatches,expected.length,key);
    assert.deepEqual(edition.eligibleTeams,original.evaluatedClubs,key);
    assert.deepEqual(edition.matches.map(m=>m.id),expected.map(m=>m.id),key);
    assert.equal(new Set(edition.matches.map(m=>m.sourceMatchId)).size,expected.length,key);
    for(const [j,m] of edition.matches.entries()){
      const o=expected[j];
      assert.equal(m.sourceMatchId,o.sourceMatchId||((o.source.includes("rsssf.org")?"rsssf":"uefa-summary")+":"+key+":"+o.date+":"+o.home+":"+o.away),m.id);
      assert.equal(m.extraTime,!!o.extraTime,m.id);
      assert.deepEqual(m.penalties,o.penaltyShootout?[o.penaltyShootout.home,o.penaltyShootout.away]:undefined,m.id);
      assert.equal(m.awardedResult,o.awardedResult,m.id);
      assert.deepEqual(m.scoreAtAbandonment,o.scoreAtAbandonment,m.id);
      assert.equal(m.awardReason,o.awardReason,m.id);
      for(const side of [m.home,m.away]){
        assert.equal(side.managers.length,scope.has(side.team)?1:0,m.id);
        if(side.managers.length){
          assert(managers[side.managers[0]],m.id);
          assert(side.managerSource.startsWith("https://")&&side.managerEvidence&&side.verificationStatus,m.id);
          if(side.headManager)assert(managers[side.headManager],m.id);
        }
      }
    }
    const records=managerCompetitionRecords(edition);
    for(const team of scope){
      const p=original.participants.find(x=>x.club===team).summary;
      const rec=records.filter(x=>x.team===team);
      const sum=k=>rec.reduce((n,r)=>n+r[k],0);
      assert.deepEqual([sum("matches"),sum("w"),sum("d"),sum("l"),sum("gf"),sum("ga")],[p.played,p.wins,p.draws,p.losses,p.goalsFor,p.goalsAgainst],key+":"+team);
    }
    const a=assessments.editions[key];
    assert.equal(a.status,"draft_unapproved",key);
    assert.equal(a.rankings.length,records.length,key);
    assert.equal(a.rankings.filter(x=>x.bestManager).length,1,key);
    assert(a.rankings[0].bestManager,key);
    for(const record of records){
      const row=a.rankings.find(x=>x.id===record.id&&x.team===record.team);
      assert(row,key);
      assert.deepEqual(directory.records[record.id].find(x=>x.competition==="ucl"&&x.season===season&&x.team===record.team),{...record,competition:"ucl",season,assessment:row},key);
    }
  }
  const chelsea=read("managers/ucl-2004-05.json").matches.filter(m=>[m.home.team,m.away.team].includes("chelsea")&&[m.home.team,m.away.team].includes("bayern"));
  assert.equal(chelsea.length,2);
  for(const m of chelsea){
    const side=m.home.team==="chelsea"?m.home:m.away;
    assert.equal(managers[side.managers[0]].nameOriginal,"Baltemar Brito");
    assert.equal(managers[side.headManager].nameOriginal,"José Mourinho");
  }
  const liverpool=managerCompetitionRecords(read("managers/ucl-2001-02.json")).filter(r=>r.team==="liverpool");
  assert.deepEqual(liverpool.map(r=>managers[r.id].nameOriginal).sort(),["Gérard Houllier","Phil Thompson"]);
});

test("historical UEFA Cup foundations cover all evaluated match sides and isolate administrative results", () => {
  const summary = read("manager-foundations/index.json");
  const base = read("../audit/manager-foundations-baseline.json").editions;
  assert.equal(Object.keys(summary).length,39);
  for (let year = 1999; year <= 2011; year++) {
    const key = "uel-"+year+"-"+String((year+1)%100).padStart(2,"0");
    const edition = read("managers/"+key+".json");
    const prepared = read("manager-foundations/"+key+".json");
    assert.deepEqual(prepared.coverage,summary[key]);
    assert.equal(summary[key].expectedMatches,edition.matches.length,key);
    assert.equal(summary[key].existingMatches,base[key].matches,key);
    assert.deepEqual(prepared.unassigned,[],key);
    const administrativelyDecided = new Set(prepared.administrativeResults.map(row=>row.id));
    for (const game of edition.matches) {
      for (const side of [game.home,game.away]) {
        const assigned = edition.eligibleTeams.includes(side.team) && !administrativelyDecided.has(game.id);
        assert.equal(side.managers.length>0,assigned,game.id+":"+side.team);
        if (assigned) assert.match(side.managerSource,/^https:\/\//);
      }
    }
    for (const record of prepared.managers) {
      assert.equal(record.matches,record.w+record.d+record.l);
      assert.equal(record.goalsForPerMatch,record.gf/record.matches);
      assert.equal(record.formations.reduce((sum,[,n])=>sum+n,0),record.matchesWithFormations.length);
    }
  }
  const slovan = read("manager-foundations/uel-2001-02.json").managers
    .find(row=>row.team==="slovan-liberec");
  assert.equal(managers[slovan.id].nameOriginal,"Ladislav Škorpil");
  assert.equal(slovan.matches,10);
});

test("World Cup starting formations are linked to source reports without replacing coaches", () => {
  for (const year of [2010,2014,2018]) {
    const edition = read("managers/worldcup-"+year+".json");
    for (const game of edition.matches) {
      for (const side of [game.home,game.away]) {
        assert.match(side.formationSource,/^https:\/\/www\.espn\.com\/soccer\/match\/_\/gameId\/\d+$/);
        assert.equal(side.formation.split("-").map(Number).reduce((a,b)=>a+b),10);
      }
    }
  }
});

test("all 39 foundation editions reconcile the evaluated fixture scope and retain the existing manager index", () => {
  const index = read("manager-foundations/index.json");
  for (const [key, coverage] of Object.entries(index)) {
    const edition = read("managers/"+key+".json");
    const preparation = read("manager-foundations/"+key+".json");
    assert.equal(coverage.matches,coverage.expectedMatches,key);
    assert.equal(coverage.assigned,coverage.expectedAssignments,key);
    assert.equal(coverage.newMatches + coverage.existingMatches,edition.matches.length,key);
    assert(coverage.formations <= coverage.expectedAssignments,key);
    assert.deepEqual(preparation.unassigned,[],key);
    assert(preparation.managers.every(row=>managers[row.id] && row.matches===row.w+row.d+row.l),key);
  }
  const roma = read("managers/uel-2023-24.json").matches
    .flatMap(row=>[row.home,row.away]).filter(row=>row.team==="roma" && row.availability==="touchline_suspended");
  assert.equal(roma.length,4);
  assert(roma.every(row=>managers[row.managers[0]].nameOriginal==="Salvatore Foti" &&
    managers[row.headManager].nameOriginal==="José Mourinho"));
  const az = read("managers/uel-2013-14.json").matches.find(row=>row.id==="uel-2013-14-136").home;
  assert.equal(managers[az.managers[0]].nameOriginal,"Martin Haar");
  assert.equal(az.managerRole,"caretaker");
});
