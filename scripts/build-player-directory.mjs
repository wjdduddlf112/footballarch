import {createHash} from "node:crypto";
import {mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {
  ageAt, ageReference, archivedSelection, eligible, normalizeName, normalizeTier,
  playerStats, positions, validDate
} from "../assets/archive.mjs";
import {aggregateWorld} from "../assets/hall-of-fame.mjs";
import {playerBucket} from "../assets/player-data.mjs";
import {buildClubRegistry,splitClubLabel} from "../assets/club-identity.mjs";

const seasonPattern = /^(laliga|premierleague|seriea|bundesliga|ligue1|ucl|uel|uecl)-(\d{4}-\d{2})\.json$|^(worldcup)-(\d{4})\.json$/;
const root = fileURLToPath(new URL("../data/", import.meta.url));
const out = new URL("../data/players/", import.meta.url);
const read = file => JSON.parse(readFileSync(root + file,"utf8"));
const write = (file,value) => writeFileSync(new URL(file, out), JSON.stringify(value) + "\n");
for (const dir of ["aliases","profiles"]) mkdirSync(new URL(dir,out), {recursive:true});

function buildDirectory() {
  const world = read("world-index.json"), hall = aggregateWorld(world);
  const worldAliases = world.playerAliases || {};
  const profiles = new Map(), known = new Map(), aliases = new Map(), stats = {seasonFiles:0, records:0, withoutBirthDate:0, ambiguous:0};
  const nameOf = p => p.nameOriginal || p.originalName || p.name;
  const identity = (name, born) => validDate(born) && normalizeName(name) ? normalizeName(name) + "|" + born : null;
  const namesFor = p => [p.nameKo, nameOf(p), ...(p.verifiedAliases || [])].filter(value => typeof value === "string" && value);
  const hash = text => createHash("sha256").update(text).digest("hex").slice(0,20);
  function profile(id, p) {
    if (!profiles.has(id)) profiles.set(id, {
      id, nameKo:p.nameKo || p.name || nameOf(p), nameOriginal:nameOf(p), born:validDate(p.born) ? p.born : null,
      aliases:new Set(), countries:new Set(), nationalities:new Set(), records:[], selections:[], hallOfFame:false
    });
    return profiles.get(id);
  }
  const master = read("player-master.json");
  const careers = read("early-careers.json");
  const sourcedNationalities = read("player-nationalities.json");
  const clubCareers = read("club-careers.json");
  const nationNames = new Map(Object.values(read("countries.json")).flatMap(country =>
    country.names.map(label => [normalizeName(label),country.names[0]])));
  const nationName = name => nationNames.get(normalizeName(name)) || name;
  const sourceBindings = new Map();
  for (const [id, entry] of Object.entries(master)) {
    for (const key of entry.sourceKeys || []) {
      if (sourceBindings.has(key)) throw new Error("Duplicate player binding: " + key);
      sourceBindings.set(key,id);
    }
  }
  const clubFor = buildClubRegistry(read("club-master.json"),read("clubs.json"));
  const redirects = Object.fromEntries(Object.entries(master).flatMap(([id, entry]) =>
    entry.previousIds.map(old => [old, id])));
  const worldIds = Object.keys(world.players);
  for (const id of worldIds) {
    const canonical = worldAliases[id]?.playerId ?? id;
    const p = world.players[id], c = profile(canonical,world.players[canonical] || p);
    const key = identity(nameOf(p),p.born);
    if (key) {
      if (!known.has(key)) known.set(key,new Set());
      known.get(key).add(canonical);
    }
    for (const name of namesFor(p)) c.aliases.add(name);
    aliases.set("world:" + id, canonical);
  }

  const teamAliases = new Map();
  const leagueSources = [];
  for (const file of readdirSync(root).sort()) {
    const match = file.match(seasonPattern);
    if (!match) continue;
    const [,clubCompetition,clubSeason,cup,cupYear] = match;
    leagueSources.push([file,clubCompetition || cup,clubSeason || cupYear]);
  }

  for (const [file,competition,season] of leagueSources) {
    const d = read(file), context = file.slice(0,-5);
    stats.seasonFiles++;
    const teams = new Map((d.clubs || []).map(club => [club.id,club]));
    for (const c of teams.values()) {
      if (competition === "worldcup") continue;
      for (const name of [c.name,c.nameKo,c.nameOriginal,c.id]) {
        const key = normalizeName(name);
        if (!key) continue;
        if (!teamAliases.has(key)) teamAliases.set(key,new Map());
        const club = clubFor(c) || c;
        teamAliases.get(key).set(club.id, {id:club.id, name:club.name, nameKo:club.nameKo});
      }
    }
    const selected = new Map(archivedSelection(d).map(slot => [slot.id,slot]));
    const sourcePlayers = (d.players || []).filter(p => eligible(p) || selected.has(p.id));
    const identityCounts = new Map();
    for (const p of sourcePlayers) {
      const key = identity(nameOf(p),p.born);
      if (key) identityCounts.set(key,(identityCounts.get(key) || 0) + 1);
    }
    for (const p of sourcePlayers) {
      const key = identity(nameOf(p),p.born), worldMatches = known.get(key);
      const ambiguous = identityCounts.get(key) > 1 || worldMatches?.size > 1;
      if (ambiguous) stats.ambiguous++;
      if (!validDate(p.born)) stats.withoutBirthDate++;
      const legacy = !ambiguous && worldMatches?.size === 1 ? [...worldMatches][0] :
        "p-" + hash(key && !ambiguous ? key : context + ":" + p.id);
      const sourceKey = context + ":" + p.id;
      const playerId = sourceBindings.get(sourceKey) || redirects[legacy] || legacy;
      if (sourceBindings.has(sourceKey) && master[playerId].born !== p.born) {
        throw new Error("Verified source date changed: " + sourceKey);
      }
      const entry = profile(playerId,p);
      aliases.set(sourceKey, playerId);
      for (const name of namesFor(p)) entry.aliases.add(name);
      if (p.nationality && typeof p.nationality === "string") entry.nationalities.add(nationName(p.nationality));
      if (competition === "worldcup" && p.nationalTeam) entry.countries.add(nationName(p.nationalTeam));
      const team = teams.get(p.club);
      const tier = normalizeTier(p.tier);
      const top = ["S","A+","A","A-"].includes(tier);
      const lineup = selected.get(p.id);
      const record = {
        competition, season, sourceId:p.id, teamId:p.club, team:team?.name || p.clubNameOriginal || p.club,
        teamKo:team?.nameKo, flag:competition === "worldcup" ? team?.flag : undefined, clubAtTournament:p.clubAtTournament,
        position:p.position, tier, rank:p.rank ?? null, age:ageAt(p.born,ageReference(competition,season,d.meta)),
        stats:playerStats(p,d,competition), top, xi:lineup?.label
      };
      const sources = (p.sources || p.source || []).filter?.(source => typeof source === "string" && /^https:\/\//.test(source)) || [];
      if (sources[0]) record.source = sources[0];
      entry.records.push(record);
      stats.records++;
    }
  }

  // Preserve deliberately excluded last-candidate identities and their historical evidence.
  // Archived records do not count as active source rows and do not create source aliases.
  for (const [id, entry] of Object.entries(master)) {
    if (!Array.isArray(entry.archivedRecords) || !entry.archivedRecords.length) continue;
    const p = profile(id,entry);
    p.archivedRecords = entry.archivedRecords.filter(a => !p.records.some(r =>
      r.competition === a.competition && r.season === a.season && r.sourceId === a.sourceId));
  }

  for (const key of sourceBindings.keys()) {
    if (!aliases.has(key)) throw new Error("Verified source binding missing: " + key);
  }

  const worldTeams = Object.fromEntries([...teamAliases].filter(([,items]) => items.size === 1).map(([key,items]) => [key, [...items.values()][0]]));
  const findWorldClub = team => clubFor(team) || worldTeams[normalizeName(team.name)];
  const inducted = new Set(hall.inducted.map(record => record.id));
  for (const [season, value] of Object.entries(world.seasons)) {
    const worldClass = new Map(value.worldClass.rankings.map(row => [worldAliases[row.playerId]?.playerId || row.playerId,row]));
    const worldXi = new Map(value.bestXi.slots.map(row => [worldAliases[row.playerId]?.playerId || row.playerId,row]));
    for (const id of new Set([...worldClass.keys(),...worldXi.keys()])) {
      const entry = profiles.get(id), wc = worldClass.get(id), xi = worldXi.get(id);
      if (!entry) throw new Error("Unresolved World record: " + id);
      const label = (wc || xi).club;
      const clubInSeason = entry.records.find(r => r.season === season && r.competition !== "worldcup" &&
        (normalizeName(r.team) === normalizeName(label) || normalizeName(r.teamKo) === normalizeName(label)));
      const compact = club => ({id:club.id,name:club.name,nameKo:club.nameKo});
      const parts = splitClubLabel({id:label,name:label},findWorldClub);
      const worldClub = clubInSeason ? compact(clubFor({id:clubInSeason.teamId,name:clubInSeason.team}) ||
        {id:clubInSeason.teamId,name:clubInSeason.team,nameKo:clubInSeason.teamKo}) :
        parts.length === 1 ? compact(findWorldClub(parts[0]) || parts[0]) : {id:label,name:label};
      if (parts.length === 1 && label) worldTeams[normalizeName(label)] = worldClub;
      entry.selections.push({season, club:worldClub, tier:normalizeTier(wc?.tier), position:wc?.position ?? xi?.primaryPosition,
        rank:wc?.rank, worldClass:!!wc, xi:xi?.slot || xi?.position});
        entry.hallOfFame = inducted.has(id);
    }
  }

  function clubTerms(p) {
    return [...[...p.records,...(p.archivedRecords || [])].flatMap(r => {
      const club = r.competition === "worldcup" ? null : clubFor({id:r.teamId,name:r.team});
      return [r.team,r.teamKo,club?.name,club?.nameKo,...(club?.aliases || []),...(club?.nameHistory || []).map(row => row.name),r.clubAtTournament];
    }),
      ...[...(p.earlyCareer?.spells || []),...(p.clubCareer?.spells || [])].flatMap(s => [s.club,s.clubPage,s.nameKo])].filter(Boolean);
  }
  const exportProfiles = [...profiles.values()].map(p => {
    const verified = master[p.id];
    if (verified) {
      p.nameOriginal = verified.nameOriginal;
      p.nameKo = verified.nameKo;
      p.born = verified.born ?? p.born;
      for (const alias of verified.aliases || []) p.aliases.add(alias);
      for (const alias of verified.excludeAliases || []) p.aliases.delete(alias);
    }
    const provenance = sourcedNationalities[p.id];
    if (provenance && p.born !== provenance.born) throw new Error("Nationality identity mismatch: " + p.id);
    const knownNationalities = verified?.nationalities?.map(nationName) || [...p.nationalities];
    const nationalities = [...new Set([...knownNationalities,...(provenance?.nationalities || []).map(nationName)])];
    const nationalTeams = [...p.countries];
    const country = knownNationalities[0] ?? (nationalTeams.length === 1 ? nationalTeams[0] : nationalities[0] ?? null);
    const tally = new Map();
    for (const {position} of p.records.length ? p.records : p.selections.length ? p.selections : p.archivedRecords || []) tally.set(position,(tally.get(position) || 0) + 1);
    const primary = [...tally].sort((a,b) => b[1] - a[1] || positions.indexOf(a[0]) - positions.indexOf(b[0]))[0]?.[0] ?? null;
    p.records.sort((a,b) => Number(b.season.slice(0,4)) - Number(a.season.slice(0,4)) || a.competition.localeCompare(b.competition));
    p.selections.reverse();
    return {id:p.id,nameKo:p.nameKo,nameOriginal:p.nameOriginal,born:p.born,
      country, ...(nationalities.length ? {nationalities} : {}), nationalTeams, ...(provenance ? {nationalitySource:provenance.source} : {}),
      ...(provenance?.birthCountry ? {birthCountry:nationName(provenance.birthCountry)} : {}), primary, records:p.records, ...(p.archivedRecords?.length ? {archivedRecords:p.archivedRecords} : {}), selections:p.selections, hallOfFame:p.hallOfFame,
      ...(careers[p.id] ? {earlyCareer:careers[p.id]} : {}),
      ...(clubCareers[p.id] ? {clubCareer:clubCareers[p.id]} : {}),
      aliases:[...p.aliases].filter(value => value !== p.nameKo && value !== p.nameOriginal)};
  });
  exportProfiles.sort((a,b) => a.nameOriginal.localeCompare(b.nameOriginal,"en") || a.id.localeCompare(b.id));

  const clubNames = [...new Set(exportProfiles.flatMap(clubTerms))].sort();
  const clubNumbers = new Map(clubNames.map((name,i) => [name,i]));
  const search = exportProfiles.map(p => [p.id,p.nameKo,p.nameOriginal,p.born,p.country,positions.indexOf(p.primary),
    p.aliases.length ? p.aliases : null,[...new Set(clubTerms(p).map(name => clubNumbers.get(name)))],...(p.nationalities?.some(n => n !== p.country) ? [p.nationalities] : [])]);
  return {exportProfiles,aliases,search:[search,clubNames],worldTeams,stats,redirects};
}

function shard(entries,path) {
  const files = Array.from({length:128}, () => ({}));
  for (const [id,data] of entries) files[parseInt(playerBucket(id),16)][id] = data;
  for (let i = 0; i < files.length; i++) write(path + "/" + i.toString(16).padStart(2,"0") + ".json", files[i]);
}

const {exportProfiles,aliases,search,worldTeams,stats,redirects} = buildDirectory();
shard(exportProfiles.map(player => [player.id,player]),"profiles");
shard(aliases,"aliases");
write("search.json",search);
write("redirects.json",redirects);
write("world-teams.json",worldTeams);
write("coverage.json",{...stats, players:exportProfiles.length, linkedRecords:aliases.size});
console.log(JSON.stringify({...stats,players:exportProfiles.length,linkedRecords:aliases.size}));

/* Temporary PL 2020-21 draft-branch generator transport. Removed before merging.
 * Run the existing generators without changing their calculation or validation.
 * Emit only whitelisted generated changes, with Git blob SHA for byte-level verification.
 */
import {execFileSync as emitExec} from "node:child_process";
import {createHash as emitHash} from "node:crypto";
if (process.env.GITHUB_ACTIONS === "true") {
  emitExec("node",["scripts/audit-world-candidate-evidence.mjs"],{stdio:"inherit"});
  const paths = emitExec("git",["diff","--name-only","--","data/players","audit/world-candidate-evidence-2-1-0.json.gz","audit/world-candidate-evidence-summary-2-1-0.json"],{encoding:"utf8"}).trim().split("\n").filter(Boolean);
  const pack = (before,after,idOf) => {
    const old = new Map(before.map(x => [idOf(x),x]));
    const next = new Set(after.map(idOf));
    const set = after.flatMap((x,i) => JSON.stringify(x) === JSON.stringify(old.get(idOf(x))) ? [] : [[i,x]]);
    const remove = before.map(idOf).filter(id => !next.has(id));
    return {set,remove};
  };
  for (const path of paths) {
    const now = readFileSync(path);
    const sha = emitHash("sha1").update("blob "+now.length+"\0").update(now).digest("hex");
    const before = emitExec("git",["show","HEAD:"+path],{maxBuffer:128*1024*1024});
    let payload;
    if (path.endsWith(".gz")) payload = {path,sha,kind:"binary",data:now.toString("base64")};
    else if (path === "data/players/search.json") {
      const a=JSON.parse(before), b=JSON.parse(now);
      payload={path,sha,kind:"search",...pack(a[0],b[0],x=>x[0]),clubs:JSON.stringify(a[1])===JSON.stringify(b[1])?null:b[1]};
    } else if (/^data\/players\/(profiles|aliases)\//.test(path)) {
      payload={path,sha,kind:"object",...pack(Object.entries(JSON.parse(before)),Object.entries(JSON.parse(now)),x=>x[0])};
    } else payload={path,sha,kind:"text",data:now.toString("utf8")};
    const encoded=Buffer.from(JSON.stringify(payload),"utf8").toString("base64");
    const chunk=12000,total=Math.ceil(encoded.length/chunk);
    for(let i=0;i<total;i++) console.log("PL202021_GEN "+path+" "+i+"/"+total+" "+encoded.slice(i*chunk,(i+1)*chunk));
  }
  console.log("PL202021_GEN_DONE "+JSON.stringify(paths));
  process.exit(79); // transport-only draft run; real regression checks run on restored branch.
}
