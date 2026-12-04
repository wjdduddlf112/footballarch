import {execFileSync} from "node:child_process";
import {mkdirSync,readFileSync,writeFileSync,existsSync} from "node:fs";
import {managerCompetitionRecords} from "../assets/manager-data.mjs";

const data = new URL("../data/",import.meta.url);
const audit = new URL("../audit/",import.meta.url);
const output = new URL("manager-foundations/",data);
const read = (path,root=data) => JSON.parse(readFileSync(new URL(path,root),"utf8"));
const save = (path,body,root=output) => writeFileSync(new URL(path,root),JSON.stringify(body,null,2)+"\n");
const season = year => year + "-" + String((year+1)%100).padStart(2,"0");
const competitions = new Map([
  ["uel",Array.from({length:27},(_,i)=>season(1999+i))],
  ["uecl",Array.from({length:5},(_,i)=>season(2021+i))],
  ["worldcup",[2002,2006,2010,2014,2018,2022,2026].map(String)]
]);
const administrative = match => Boolean(match.forfeit || match.awardedResult || match.played === false
  || match.resultTreatment === "administrative_result");
const unknown = {
  confirmed:[], state:"unverified", reason:"No independent dated source added in this batch"
};

function fixtureId(row) {
  return row.id || row.sourceMatchId || row.matchId || [row.date,row.home,row.away].join(":");
}

function inScope(competition,archive,match) {
  return competition === "worldcup" || archive.evaluatedClubs.some(team => team === match.home || team === match.away);
}

function summarize(competition,archive,edition) {
  const scope = new Set(archive.evaluatedClubs);
  const eligible = team => competition === "worldcup" || scope.has(team);
  const raw = archive.matches.filter(match => inScope(competition,archive,match)
    && !match.cancelled && Number.isInteger(match.homeGoals) && Number.isInteger(match.awayGoals));
  const expected = raw.flatMap(match => administrative(match) ? [] :
    [match.home,match.away].filter(eligible));
  const matches = edition.matches.filter(match => !administrative(match));
  const sides = matches.flatMap(match => [match.home,match.away].filter(row => eligible(row.team)));
  const assigned = sides.filter(row => row.managers.length).length;
  const formations = sides.filter(row => row.formation).length;
  return {
    expectedMatches:raw.length, matches:edition.matches.length, playedMatches:raw.filter(row=>!administrative(row)).length,
    administrativeMatches:raw.filter(administrative).length, expectedAssignments:expected.length,
    assigned, assignmentRate:expected.length ? assigned/expected.length : null,
    formations, formationRate:expected.length ? formations/expected.length : null
  };
}

function registrationBaseline(revision) {
  const baseFiles = new Set(execFileSync("git",["ls-tree","--name-only",revision+":data/managers"],{encoding:"utf8"}).trim().split("\n"));
  const files = {};
  for (const [comp,seasons] of competitions) {
    for (const year of seasons) {
      const file = comp+"-"+year+".json", archive = read(file);
      const edition = baseFiles.has(file) ?
        JSON.parse(execFileSync("git",["show",revision+":data/managers/"+file],{encoding:"utf8"})) : {matches:[]};
      files[file.slice(0,-5)] = summarize(comp,archive,edition);
    }
  }
  save("manager-foundations-baseline.json",{revision,editions:files},audit);
}

if (process.argv[2] === "--baseline") {
  if (!process.argv[3]) throw new Error("--baseline requires a Git revision");
  registrationBaseline(process.argv[3]);
  process.exit(0);
}

const base = read("manager-foundations-baseline.json",audit);
const collectionAudit = read("manager-european-foundations.json",audit);
const editorialSources = read("../scripts/data/manager-editorial-sources.json");
const master = read("manager-master.json");
const registry = read("club-master.json").clubs;
const canonical = new Map(Object.entries(registry).flatMap(([id,row])=>row.seasonIds.map(alias=>[alias,id])));
const sameTeam = (left,right) => (canonical.get(left) || left) === (canonical.get(right) || right);
const isWorld = competition => competition === "worldcup";

function documentedRoles(record,match) {
  const side = [match.home,match.away].find(row=>row.team === record.team && row.managers.includes(record.id));
  if (!side) return [];
  if (side.managerRole && side.managerSource) return [{date:match.date,role:side.managerRole,source:side.managerSource}];
  return (master[record.id].appointments || []).filter(term=>sameTeam(term.team,record.team) &&
    term.start && term.source && term.role && term.start <= match.date &&
    (term.end ? match.date <= term.end : match.date === term.start))
    .map(term=>({date:match.date,role:term.role,start:term.start,end:term.end ?? null,source:term.source}));
}

function connectedRuns(games,team) {
  const resolved = games.filter(match=>!administrative(match)
    && [match.home.team,match.away.team].includes(team)).sort((a,b)=>a.date.localeCompare(b.date));
  const runs = [];
  for (const row of resolved) {
    const side = [row.home,row.away].find(entry=>entry.team===team);
    const managers = [...side.managers].sort();
    const current = runs.at(-1);
    if (current?.managers.join("|") === managers.join("|")) {
      current.lastMatch = row.date;
      current.matches++;
    } else {
      runs.push({managers,firstMatch:row.date,lastMatch:row.date,matches:1,
        ...(managers.length ? {} : {status:"unresolved"})});
    }
  }
  return runs;
}

function squadContext(archive,team,competition) {
  const squad = (archive.players || []).filter(row=>
    [row.club,row.clubId,row.team,row.teamId,row.teamCode].includes(team));
  const participant = Array.isArray(archive.participants) ?
    archive.participants.find(entry=>entry?.club===team) : null;
  return {
    archivedEvaluatedPlayers:squad.length, finishedStage:participant?.finalStage ?? null,
    entryRound:participant?.entryRound ?? null, qualificationRoute:participant?.qualificationRoute ?? null,
    reference:"../"+competition+".json", qualifier:archive.evaluatedClubs.includes(team)
  };
}

mkdirSync(output,{recursive:true});
const index = {};
for (const [competition,seasons] of competitions) {
  for (const year of seasons) {
    const key = competition+"-"+year, archive = read(key+".json");
    const file = "managers/"+key+".json";
    if (!existsSync(new URL(file,data))) continue;
    const edition = read(file), progress = summarize(competition,archive,edition);
    const additions = collectionAudit[key]?.newManagers || [];
    const old = base.editions[key];
    const allGames = edition.matches.filter(row=>!administrative(row));
    const assigned = new Map(edition.matches.map(row=>[row.id,row]));
    const gaps = [];
    for (const original of archive.matches) {
      if (!inScope(competition,archive,original) || original.cancelled || administrative(original)
          || !Number.isInteger(original.homeGoals) || !Number.isInteger(original.awayGoals)) continue;
      const id = fixtureId(original), match = assigned.get(id);
      for (const side of ["home","away"]) {
        const team = original[side];
        if (!isWorld(competition) && !archive.evaluatedClubs.includes(team)) continue;
        if (!match?.[side].managers.length) {
          const reasons = collectionAudit[key]?.holds.filter(row=>row.match===id && row.team===team) || [];
          gaps.push({match:id,team,reason:reasons.length ? reasons.map(row=>row.reason).join(" / ") : "No corroborating matchday manager in available reports"});
        }
      }
    }
    const stats = managerCompetitionRecords({...edition,matches:allGames}).map(record=>{
      const games = allGames.filter(row=>[row.home,row.away].some(side=>side.team===record.team && side.managers.includes(record.id)));
      const formations = games.flatMap(game=>[game.home,game.away]
        .filter(side=>side.team===record.team && side.formation).map(side=>({match:game.id,
          formation:side.formation,source:side.formationSource || game.source ||
          (game.sourceMatchId?.match(/^\d+$/) ? "https://www.transfermarkt.co.uk/spielbericht/index/spielbericht/"+game.sourceMatchId : edition.source.url)
        })));
      const stages = [...new Set(games.map(game=>{
        const original = archive.matches.find(row=>fixtureId(row)===game.id);
        return original?.round;
      }).filter(Boolean))];
      const roles = [...new Map(games.flatMap(row=>documentedRoles(record,row))
        .map(row=>[row.role+"|"+(row.start || row.date)+"|"+row.source,row])).values()];
      const byShape = new Map();
      for (const [reported,count] of record.formations) {
        const shape = reported.split(" ",1)[0];
        byShape.set(shape,(byShape.get(shape) || 0) + count);
      }
      const formationShapeCounts = [...byShape].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]));
      return {...record, goalsForPerMatch:record.gf/record.matches, goalsAgainstPerMatch:record.ga/record.matches,
        stages, formationShapeCounts,
        mostUsedFormations:formationShapeCounts.filter(([,count])=>count===formationShapeCounts[0]?.[1]).map(([shape])=>shape),
        matchesWithFormations:formations, documentedRoles:roles,
        matchdaySources:[...new Set(games.flatMap(game=>[game.home,game.away]
          .filter(side=>side.team===record.team).map(side=>side.managerSource || game.source || edition.source.url)))],
        shortObservedSpell:record.matches<=3
      };
    });
    const teams = Array.from(new Set(stats.map(row=>row.team))).map(team=>({
      team, ...squadContext(archive,team,key), observedManagerRuns:connectedRuns(edition.matches,team)
    }));
    const contextSources = Array.isArray(archive.sources) ? archive.sources.filter(row=>/^https:\/\//.test(row?.url))
      .map(row=>({url:row.url,description:row.kind ?? row.type ?? "Archive season source"})) : [];
    const coverage = {...progress, originalArchiveMatches:archive.matches.length,
      existingMatches:old.matches,newMatches:progress.matches-old.matches,newManagerIds:additions};
    const selected = editorialSources[key] || [];
    const sourced = (...types) => {
      const sources = selected.filter(row=>types.includes(row.type));
      return sources.length ? {state:"references_available",sources} : unknown;
    };
    index[key] = {...coverage,reviewedContextReferences:selected.length};
    save(key+".json",{
      competition,season:year,baseRevision:base.revision,coverage:index[key],
      stageAndResultsSource:"../"+key+".json", matchdaySource:"../managers/"+key+".json",
      fixturePolicy:"Club editions include played matches involving an evaluated club, with assignments on evaluated sides. World Cups include all sides. Awarded or forfeited results are excluded from coaching statistics. Shootouts are separate. Observed runs do not imply official appointment or dismissal dates.",
      administrativeResults:edition.matches.filter(administrative).map(row=>({id:row.id,date:row.date,
        score:row.score,treatment:row.resultTreatment ?? "administrative_result",source:row.source})),
      teams,managers:stats,unassigned:gaps,contextSources,
      editorialPreparation:{formationEvidence:{state:progress.formations ? "match_reports" : "unverified"},
        tacticalInterpretation:sourced("technical_report"), squadAndClubContext:{state:"archive_reference",
          sources:[...contextSources,...selected.filter(row=>row.type === "squad_context")]},
        expectations:sourced("expectation_context"), contemporaryAssessment:sourced("contemporary_match_report"),
        reviewedReferences:selected}
    });
  }
}
save("index.json",index);
console.log(Object.keys(index).length+" manager foundation editions");
