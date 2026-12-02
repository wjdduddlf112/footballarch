"""Combine FIFA's final 2026 coach register with fixture results and coach changes."""

import argparse
from collections import Counter, defaultdict
import csv
import gzip
import hashlib
from pathlib import Path
import re
import runpy

helpers = runpy.run_path(str(Path(__file__).with_name("import-club-managers.py")))
norm, read_json, write_json = (helpers[key] for key in ("norm","read_json","write_json"))
DATA = Path("data")
FIFA_REGISTER = "https://fdp.fifa.org/assetspublic/ce281/pdf/SquadLists-English.pdf?gsid=1dbbafbb-dd2d-4d6a-989c-8d7556b9db64"
FIFA_FIXTURES = "https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/match-schedule-fixtures-results-teams-stadiums"
FIFA_TUNISIA = "https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/tunisia-part-with-sabri-lamouchi"
FIFA_TUNISIA_REVIEW = "https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/africa-world-cup-2026-impact"
FIFA_TERMS = "https://www.fifa.com/legal/terms-of-service"
CUP = "worldcup-2026"
COUNTRY_NAMES = {
    "bosniaherzegovina":"BIH","capeverde":"CPV","caboverde":"CPV","cotedivoire":"CIV",
    "congodr":"COD","korearepublic":"KOR","republicofkorea":"KOR","turkiye":"TUR",
    "iran":"IRN","iranislamicrepublic":"IRN","usa":"USA","czechia":"CZE"
}
NATIONALITIES = {"USA":"United States","IR Iran":"Iran","Korea Republic":"South Korea",
                 "Bosnia And Herzegovina":"Bosnia and Herzegovina","Côte D'Ivoire":"Ivory Coast"}
DISPLAY = {
    "ALG":"Vladimir Petković","ARG":"Lionel Scaloni","AUS":"Tony Popovic","AUT":"Ralf Rangnick",
    "BEL":"Rudi Garcia","BIH":"Sergej Barbarez","BRA":"Carlo Ancelotti","CPV":"Bubista",
    "CAN":"Jesse Marsch","COL":"Néstor Lorenzo","COD":"Sébastien Desabre","CIV":"Emerse Faé",
    "CRO":"Zlatko Dalić","CUW":"Dick Advocaat","CZE":"Miroslav Koubek","ECU":"Sebastián Beccacece",
    "EGY":"Hossam Hassan","ENG":"Thomas Tuchel","FRA":"Didier Deschamps","GER":"Julian Nagelsmann",
    "GHA":"Carlos Queiroz","HAI":"Sébastien Migné","IRN":"Amir Ghalenoei","IRQ":"Graham Arnold",
    "JPN":"Hajime Moriyasu","JOR":"Jamal Sellami","KOR":"Myung-bo Hong","MEX":"Javier Aguirre",
    "MAR":"Mohamed Ouahbi","NED":"Ronald Koeman","NZL":"Darren Bazeley","NOR":"Ståle Solbakken",
    "PAN":"Thomas Christiansen","PAR":"Gustavo Alfaro","POR":"Roberto Martínez","QAT":"Julen Lopetegui",
    "KSA":"Georgios Donis","SCO":"Steve Clarke","SEN":"Pape Thiaw","RSA":"Hugo Broos",
    "ESP":"Luis de la Fuente","SWE":"Graham Potter","SUI":"Murat Yakin","TUN":"Hervé Renard",
    "TUR":"Vincenzo Montella","URU":"Marcelo Bielsa","USA":"Mauricio Pochettino","UZB":"Fabio Cannavaro"
}
TRANSCRIPTION_ALIASES = {
    "vladimirpetkovic":("Vladimir Petković",),"emersefae":("Émerse Faé",),
    "amirghalenoei":("Amir Ghalenoy","Ardeshir Ghalenoei","Amir Ghalenoyi","Amir Ghalenoei"),
    "myungbohong":("Hong Myung-bo","Hong Myung Bo"),"georgiosdonis":("Giorgos Donis",),
    "steveclarke":("Stephen Clarke",),"luisdelafuente":("Luis de la Fuente Castillo",)
}
KOREAN = {"KOR":"홍명보","BRA":"카를로 안첼로티","ARG":"리오넬 스칼로니","FRA":"디디에 데샹",
          "ENG":"토마스 투헬","GER":"율리안 나겔스만","JPN":"모리야스 하지메","ESP":"루이스 데 라 푸엔테",
          "TUN":"에르베 르나르","USA":"마우리시오 포체티노"}


def registered_heads(path):
    results = {}
    for number,page in enumerate(path.read_text().split("\f"),1):
        if not page.strip():
            continue
        side = re.search(r"^\s*[^\n]+? \(([A-Z]{3})\)\s*\n#",page,re.M)
        coach = re.search(r"^Head coach\s+(.+)$",page,re.M)
        assert side and coach and side[1] not in results,number
        names = re.split(r"\s{2,}",coach[1])
        assert len(names) == 4,(number,names)
        results[side[1]] = (number,names)
    assert len(results) == 48 and results.keys() == DISPLAY.keys()
    return results


def build(source, file):
    original = read_json(DATA / (CUP + ".json"))
    registry = registered_heads(source)
    known_teams = {norm(club["name"]):club["id"] for club in original["clubs"]} | COUNTRY_NAMES
    assert {club["id"] for club in original["clubs"]} == registry.keys()
    assignments = {}
    matched = set()
    compare = defaultdict(list)
    archive = {helpers["date_score_key"](row["date"],row["home"],row["away"],[row["homeGoals"],row["awayGoals"]]):row
               for row in original["matches"]}
    with gzip.open(file,"rt",newline="") as source_file:
        for row in csv.DictReader(source_file):
            if row["competition_id"] != "FIWC" or not row["date"].startswith("2026"):
                continue
            names = [row[f"{side}_club_manager_name"] for side in ("home","away")]
            ids = [known_teams.get(norm(row[f"{side}_club_name"])) for side in ("home","away")]
            score = [row[f"{side}_club_goals"] for side in ("home","away")]
            if not all(ids) or not all(value.isdigit() for value in score):
                continue
            existing = archive.get(helpers["date_score_key"](row["date"],*ids,[int(value) for value in score]))
            if existing:
                matched.add(existing["matchId"])
                for team,name in zip(ids,names,strict=True):
                    if name:
                        compare[existing["matchId"],team].append((name,row["url"]))
    lookup = defaultdict(set)
    master_path = DATA / "manager-master.json"
    master = read_json(master_path)
    for id_, person in master.items():
        for name in [person["nameOriginal"],*person["aliases"]]:
            lookup[norm(name)].add(id_)

    def identity(name,nation,sources,aliases,team):
        possibilities = set().union(*(lookup[norm(value)] for value in (name,*aliases)))
        if len(possibilities) > 1:
            raise ValueError(f"Ambiguous coach identity: {name}, {sorted(possibilities)}")
        id_ = next(iter(possibilities)) if possibilities else "m-fifa-" + hashlib.sha256(norm(name).encode()).hexdigest()[:16]
        person = master.setdefault(id_,{"nameOriginal":name,"nameKo":None,"born":None,"nationalities":[],
            "aliases":[],"playerId":None,"portrait":None,"sources":[],"identityStatus":"fifa_registered_coach"})
        person["nameKo"] = person["nameKo"] or KOREAN.get(team)
        if nation not in person["nationalities"]:
            person["nationalities"].append(nation)
        for link in sources:
            if link not in person["sources"]:
                person["sources"].append(link)
        return id_

    for team,(page,(name_label,given,family,nation)) in registry.items():
        name = DISPLAY[team]
        aliases = TRANSCRIPTION_ALIASES.get(norm(name),())
        canonical = {norm(name),*(norm(value) for value in aliases)}
        # Compare the display name to the registered short or legal name.
        if not (canonical & {norm(name_label),norm(given + " " + family),norm(family + " " + given)} or
                all(norm(piece) in norm(name_label) for piece in name.split())):
            if team not in {"IRN","KOR"}:
                raise ValueError(f"FIFA coach name mismatch: {team} {name_label} {name}")
        source_url = FIFA_REGISTER + f"#page={page}"
        ids = identity(name,NATIONALITIES.get(nation,nation),[source_url],aliases,team)
        assignments[team] = (ids,canonical,source_url)
    lamouchi = identity("Sabri Lamouchi","France",[FIFA_TUNISIA,FIFA_TUNISIA_REVIEW],(),None)
    renard = assignments["TUN"][0]
    for link in (FIFA_TUNISIA,FIFA_TUNISIA_REVIEW):
        if link not in master[renard]["sources"]:
            master[renard]["sources"].append(link)
    term = {"team":"TUN","start":"2026-06-16","end":None,"role":"caretaker","teamType":"national","source":FIFA_TUNISIA}
    if term not in master[renard].setdefault("appointments",[]):
        master[renard]["appointments"].append(term)
    exact, disputed = 0,[]
    games = []
    for row in original["matches"]:
        match = {"id":row["matchId"],"date":row["date"],"score":[row["homeGoals"],row["awayGoals"]]}
        for side in ("home","away"):
            team = row[side]
            id_, spellings, citation = assignments[team]
            if team == "TUN":
                citation = FIFA_TUNISIA_REVIEW
                if row["date"] < "2026-06-16":
                    id_,spellings = lamouchi,{"sabrilamouchi"}
            result = {"team":team,"managers":[id_],"managerSource":citation,"managerEvidence":"tournament_register"}
            if team == "TUN":
                result["managerEvidence"] = "documented_coaching_change"
            if reports := compare[row["matchId"],team]:
                for name,url in reports:
                    if norm(name) in spellings:
                        result["matchManagerSource"] = url
                        result["managerEvidence"] = "match_report"
                        exact += 1
                        break
                if "matchManagerSource" not in result:
                    disputed.append({"match":row["matchId"],"team":team,"managerId":id_,
                                     "primarySource":citation,"reports":[{"name":name,"url":url} for name,url in reports]})
            if formation := row.get(side + "Formation"):
                result["formation"] = formation
            match[side] = result
        if row["extraTime"]:
            match["extraTime"] = True
        if penalties := row["penaltyShootout"]:
            match["penalties"] = [penalties["home"],penalties["away"]]
        games.append(match)

    usage = Counter(side["managerEvidence"] for game in games for side in (game["home"],game["away"]))
    edition = {"competition":"worldcup","season":"2026","teamType":"national","eligibleTeams":original["evaluatedClubs"],
        "matches":games,"evaluations":[],"source":{"url":FIFA_REGISTER,"fixtures":FIFA_FIXTURES,
        "license":FIFA_TERMS,"credit":"FIFA official final squad list, match results and coaching change report",
        "changes":"FIFA tournament registrations associated to fixtures; available match reports separately verified."}}
    write_json(DATA/"managers"/(CUP+".json"),edition,compact=True)
    write_json(master_path,dict(sorted(master.items())))
    write_json(Path("audit/manager-worldcup-2026-2-1-0.json"),{"fixtures":len(games),"registeredTeams":len(registry),
        "sourceReportMatches":len(matched),"matchReportCoachAssignments":exact,"evidenceCounts":dict(usage),
        "sourceDifferences":disputed,"registryTextSha256":hashlib.sha256(source.read_bytes()).hexdigest()})
    print(usage, len(matched),len(disputed))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("register_text",type=Path,help="FIFA final squad PDF converted by pdftotext -layout")
    parser.add_argument("transfermarkt_games",type=Path)
    args = parser.parse_args()
    build(args.register_text,args.transfermarkt_games)
