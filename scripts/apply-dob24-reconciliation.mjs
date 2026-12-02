import assert from "node:assert/strict";
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {normalizeName} from "../assets/archive.mjs";
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const write=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+"\n");
const patch=read("audit/FOOTBALL_AUDIT_DOB_REMAINING_24_PATCH.json");
const cross=read("audit/FOOTBALL_AUDIT_DOB_24_PROFILE_CROSSWALK.json");
const mergeShards=kind=>Object.assign({},...readdirSync("data/players/"+kind).map(f=>read("data/players/"+kind+"/"+f)));
const profiles=mergeShards("profiles"), links=mergeShards("aliases"), master=read("data/player-master.json"), redirects=read("data/players/redirects.json");
const relatedPaths=["data/early-careers.json","data/club-careers.json","data/player-nationalities.json","data/portraits.json"];
const related=relatedPaths.map(p=>[p,read(p)]);
const oldCoverage=read("data/players/coverage.json"), oldWorld=readFileSync("data/world-index.json");
const hash=k=>"p-"+createHash("sha256").update(k).digest("hex").slice(0,20);
const urls=[
["https://www.bdfutbol.com/en/t/t2002-0313.html?t=plantilla"],
["https://www.bdfutbol.com/en/t/t2002-0313.html?t=plantilla"],
["https://www.bdfutbol.com/en/t/t2002-0313.html?t=plantilla"],
["https://www.bdfutbol.com/en/t/t2002-0313.html?t=plantilla","https://www.footballsquads.co.uk/spain/2002-2003/laliga/lacoruna.htm"],
["https://www.bdfutbol.com/es/t/t2002-0324.html?t=plantilla","https://www.livesoccertv.com/player/cortes/3431/"],
["https://www.bdfutbol.com/es/t/t2002-0324.html?t=plantilla","https://www.footballsquads.co.uk/spain/2002-2003/laliga/mallorca.htm"],
["https://www.bdfutbol.com/es/t/t2002-0324.html?t=plantilla"],
["https://www.bdfutbol.com/es/t/t2002-0338.html?t=plantilla","https://www.worldsoccer.com/world-soccer-latest/farinos-joins-mallorca-57360"],
["https://www.bdfutbol.com/es/t/t2002-0338.html?t=plantilla","https://www.fworks.jp/eurofoot/esp/2003-2004/team/villarreal.html"],
["https://www.bdfutbol.com/es/t/t2002-0329.html?t=plantilla"],
["https://www.bdfutbol.com/es/t/t2002-0329.html?t=plantilla","https://www.statscrew.com/worldfootball/roster/t-RACSA477/y-2002"],
["https://www.bdfutbol.com/es/t/t2002-0329.html?t=plantilla","https://www.statscrew.com/worldfootball/roster/t-RACSA477/y-2002"],
["https://national-football-teams.com/app.php/club/2313/2002_1/Racing_Santander.html","https://www.liverpoolfc.com/news/announcements/345427-yossi-benayoun-announces-retirement"],
["https://national-football-teams.com/app.php/club/2313/2002_1/Racing_Santander.html","https://en.wikipedia.org/wiki/Mario_Regueiro"],
["https://www.soccerbase.com/players/player.sd?player_id=34613","https://www.uefa.com/news-media/news/018d-0f8ed7c721cf-1e00ac4b40ac-1000--celta-switch-for-lopez/","https://www.uefa.com/uefaeuropaleague/news/01c4-0e6e7c2b3550-52eaeb1d0544-1000--celta-star-boards-yellow-submarine/"],
["https://players.fcbarcelona.com/en/player/288-fernando-navarro-fernando-navarro-corbacho"],
["https://www.transfermarkt.com/markus-schopp/profil/spieler/5971","https://sksturm.at/n/legende-markus-schopp-ein-fuenfziger"],
["https://datencenter.dfb.de/en/competitions/champions-league/seasons/2000-2001/teams/panathinaikos-fc?datacenter_name=data-center"],
["https://www.tff.org/Default.aspx?kisiID=25358&pageId=526","https://www.fotmob.com/en-GB/players/501753/okan-buruk"],
["https://www.skysports.com/football/player/11313/lomana-lualua","https://www.uefa.com/uefachampionsleague/news/01c4-0e6eb2550597-f1b32f114a03-1000--lualua-makes-olympiacos-move/"],
["https://www.skysports.com/football/player/26111/dmitri-alenichev","https://www.uefa.com/news-media/news/019f-0e6af3a92368-1865d3225bc2-1000--alenichev-back-at-spartak/"],
["https://www.skysports.com/football/player/10743/nikos-spyropoulos","https://www.national-football-teams.com/player/22673/Nikos_Spyropoulos.html"],
["https://www.fff.fr/equipe-nationale/joueur/7599-boly-willy/fiche.html"],
["https://www.uefa.com/news-media/mediaservices/informationkits/competitions/uefachampionsleague/2018/match/2021606/"]
];
assert.equal(patch.changes.length,24);assert.equal(cross.records.length,24);assert.equal(Object.keys(profiles).length,7781);
const files=new Map(), applied=[];
for(const [i,row] of cross.records.entries()){
 const ch=patch.changes[i];assert.equal(ch.entity.id,row.sourcePlayerId);assert.equal(ch.after.value,row.correctedBirth);
 const context=row.sourceFile.slice(5,-5),key=context+":"+row.sourcePlayerId,old=row.oldProfile.id;
 const target=row.canonicalCandidates[0]?.id??old;assert.equal(links[key],old);
 assert.equal(profiles[old].born,null);assert.equal(row.canonicalCandidates.length,target===old?0:1);
 if(target!==old)assert.equal(profiles[target].born,row.correctedBirth);
 assert.equal(profiles[old].records.length,1);assert.equal(profiles[old].selections.length,0);
 assert(!profiles[old].hallOfFame);
 assert(!master[old]||target===old,"Unexpected old master entry "+old);
 const d=files.get(row.sourceFile)??read(row.sourceFile);files.set(row.sourceFile,d);
 const player=d.players.find(p=>p.id===row.sourcePlayerId);assert(player);assert.equal(player.born,null);assert.equal(player.club,ch.entity.clubId);
 const before=structuredClone(player);
 player.born=row.correctedBirth;player.sources=[...new Set([...(Array.isArray(player.sources)?player.sources:[]),...urls[i]])];
 const copy=structuredClone(player);copy.born=before.born;if("sources" in before)copy.sources=before.sources;else delete copy.sources;assert.deepEqual(copy,before);
 const nameOriginal=profiles[target].nameOriginal,nameKo=profiles[target].nameKo;
 const entry=master[target]??{nameOriginal,nameKo,born:row.correctedBirth,previousIds:[]};
 assert.equal(entry.born,row.correctedBirth);
 entry.sourceKeys=[...new Set([...(entry.sourceKeys??[]),key])];
 // Preserve missing-date URL, plus the natural name/date hash when no other player owns it.
 const natural=hash(normalizeName(player.nameOriginal||player.originalName||player.name)+"|"+row.correctedBirth);
 const extra=[...(target!==old?[old]:[]),...(natural!==target&&!profiles[natural]?[natural]:[])];
 for(const alias of extra){assert(!redirects[alias]||redirects[alias]===target);assert(!master[alias]);}
 entry.previousIds=[...new Set([...(entry.previousIds??[]),...extra])].filter(x=>x!==target);
 entry.aliases=[...new Set([...(entry.aliases??[]),...profiles[old].aliases,profiles[old].nameOriginal,profiles[old].nameKo])].filter(x=>x&&x!==nameOriginal&&x!==nameKo);
 master[target]=entry;
 if(target!==old)for(const [path,data] of related){if(Object.hasOwn(data,old)){assert(!Object.hasOwn(data,target)||JSON.stringify(data[old])===JSON.stringify(data[target]),"Conflicting auxiliary data "+path+" "+old);data[target]=data[old];delete data[old];}}
 applied.push({key,old,target,born:row.correctedBirth,sources:urls[i]});
}
assert.equal(applied.filter(x=>x.old!==x.target).length,17);
const bindings=Object.entries(master).flatMap(([id,e])=>(e.sourceKeys??[]).map(k=>[k,id]));assert.equal(new Set(bindings.map(x=>x[0])).size,bindings.length);
const previous=Object.entries(master).flatMap(([id,e])=>(e.previousIds??[]).map(k=>[k,id]));assert.equal(new Set(previous.map(x=>x[0])).size,previous.length);
for(const [path,d] of files)write(path,d);
write("data/player-master.json",master);
for(const [path,data] of related){if(JSON.stringify(data)!==JSON.stringify(read(path)))write(path,data);}
execFileSync(process.execPath,["scripts/build-player-directory.mjs"],{stdio:"inherit"});
const after=mergeShards("profiles"), newLinks=mergeShards("aliases"), newRedirects=read("data/players/redirects.json"), coverage=read("data/players/coverage.json");
assert.equal(Object.keys(after).length,7764);assert.equal(coverage.records,oldCoverage.records);assert.equal(coverage.linkedRecords,oldCoverage.linkedRecords);assert.equal(coverage.withoutBirthDate,0);
assert.deepEqual(readFileSync("data/world-index.json"),oldWorld);
for(const x of applied){assert.equal(newLinks[x.key],x.target);assert.equal(after[x.target].born,x.born);if(x.old!==x.target){assert(!after[x.old]);assert.equal(newRedirects[x.old],x.target);assert.equal(after[x.target].records.length,profiles[x.target].records.length+1);}else assert.equal(after[x.target].records.length,profiles[x.target].records.length);}
assert(after["p-ae3b0288666c227fd5e5"]);assert(after["p-3964ef410a1124a96e7b"]);
execFileSync(process.execPath,["scripts/audit-player-identities.mjs","/tmp/dob24-audit.json"],{stdio:"inherit"});
const audit=read("/tmp/dob24-audit.json");assert.equal(audit.summary.unknownBirth,0);assert.equal(audit.summary.eligibleSeasonRows,31387);assert.equal(audit.summary.worldClass,1077);assert.equal(audit.summary.worldBestXI,297);assert.equal(audit.summary.hall,78);assert.equal(audit.unresolvedLinks.length,0);assert.equal(audit.profileBirthMismatch.length,0);
write("audit/FOOTBALL_AUDIT_DOB_24_APPLIED.json",{applied,summary:audit.summary,profileBirthMismatch:audit.profileBirthMismatch,unresolvedLinks:audit.unresolvedLinks,sourceDisagreements:[{name:"Juanma Delgado",chosen:"1977-01-13",alternative:"1977-01-17",note:"BDFutbol and StatsCrew support chosen date."},{name:"Neru",chosen:"1974-01-20",alternative:"1974-09-09",note:"BDFutbol, FootballSquads and StatsCrew support chosen date."},{name:"Yossi Benayoun",chosen:"1980-05-05",alternative:"1980-06-06",note:"Existing canonical archive, BDFutbol and National Football Teams agree; 11v11 differs."}]});
console.log("24 source dates corrected; 17 profiles merged; 7 stable IDs preserved.");
