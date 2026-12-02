"""Cross-check recorded La Liga coaching matchdays with league fixtures and standings."""

import argparse
from collections import defaultdict
from datetime import datetime
from pathlib import Path
import re
import runpy

from lxml import html

helpers = runpy.run_path(str(Path(__file__).with_name("import-club-managers.py")))
read_json, write_json, norm = (helpers[k] for k in ("read_json","write_json","norm"))
DATA = Path("data")
BDFUTBOL = "https://www.bdfutbol.com/en"
TEAMS = {"1":"Barcelona","2":"Real Madrid","36":"Valencia"}
FIXTURE_LABELS = {"Atlético de Madrid":"Atlético Madrid","Racing de Santander":"racing",
                  "Real Sociedad de Fútbol":"Real Sociedad","Deportivo de La Coruña":"deportivo",
                  "Nàstic de Tarragona":"Gimnàstic de Tarragona","Numancia de Soria":"Numancia","Sporting de Gijón":"sporting-gijon"}
NAMES = {
    "1566":"Pep Guardiola","2398":"Ronald Koeman","2440":"Voro","2558":"Unai Emery",
    "2818":"Llorenç Serra Ferrer","2921":"John Toshack","2945":"José Antonio Camacho","316":"Bernd Schuster",
    "3179":"Frank Rijkaard","3545":"Antonio López Habas","3658":"Vicente del Bosque","3659":"Mariano García Remón",
    "3685":"José Mourinho","3787":"Rafael Benítez","3936":"Carles Rexach","4094":"Fabio Capello",
    "4204":"Louis van Gaal","4363":"Héctor Cúper","4416":"Claudio Ranieri","5092":"Radomir Antić",
    "5159":"Jesús Antonio de la Cruz","5356":"Juande Ramos","6193":"Carlos Queiroz",
    "6491":"Vanderlei Luxemburgo","692":"Quique Sánchez Flores","7360":"Manuel Pellegrini",
    "7370":"Juan Ramón López Caro","7452":"Óscar Fernández"
}
ALTERNATE = {"316":("Bernhard Schuster",),"3787":("Rafa Benítez",),"6491":("Vanderlei Luxemburgo da Silva",),
             "692":("Quique Flores","Quique Sánchez Flores"),"2440":("Salvador González",)}


def matches_for(file,resolve):
    matches = {}
    for row in html.parse(str(file)).xpath('//table[contains(@class,"taula_estil-16")]//tr[@data-jornada][td]'):
        day = int(row.get("data-jornada"))
        cells = row.xpath("./td")
        date = datetime.strptime(cells[0].text_content().strip(),"%d/%m/%Y").date().isoformat()
        sides = [cells[index].text_content().strip() for index in (1,3)]
        teams = tuple(resolve([FIXTURE_LABELS.get(side,side)]) for side in sides)
        score = [int(part.text_content()) for part in cells[2].xpath('.//div[contains(@class,"resultat-gols")]')]
        source_id = cells[0].xpath("./a/@href")[0].partition("id=")[2]
        assert len(score) == 2 and source_id.isdigit() and source_id not in matches,(file,day)
        if all(teams):
            matches[source_id] = {"teamIds":teams,"date":date,"day":day,"score":score}
    return matches


def coaches_in(file):
    for row in html.parse(str(file)).xpath('//*[@id="taulaentrenadors"]//tr[td]'):
        cells = row.xpath("./td")
        profile = cells[2].xpath(".//a")[0]
        source_id = re.search(r"/l(\d+)\.html",profile.get("href"))[1]
        name_tags = profile.xpath("./span")
        name = name_tags[1].text_content().strip()
        rounds = set()
        for item in re.split(r"\s*,\s*",cells[4].text_content().strip()):
            first,_,last = item.partition("-")
            if not (first.isdigit() and (not last or last.isdigit())):
                raise ValueError(f"Unrecognized matchday range: {file} {item}")
            rounds.update(range(int(first),int(last or first)+1))
        if len(rounds) != int(cells[5].text_content().strip()):
            raise ValueError(f"Coach matchday count mismatch: {file} {name}")
        yield source_id,name,rounds


def build(directory):
    catalog = read_json(DATA/"clubs.json")
    registry = read_json(DATA/"club-master.json")
    master_file = DATA/"manager-master.json"
    master = read_json(master_file)
    names = defaultdict(set)
    for id_,value in master.items():
        for name in [value["nameOriginal"],*value["aliases"]]:
            names[norm(name)].add(id_)
    history = {}
    for year in range(1999,2012):
        season = f"{year}-{(year+1)%100:02}"
        key = "laliga-"+season
        archive = read_json(DATA/(key+".json"))
        resolve = helpers["team_mapping"](archive,catalog,registry,"laliga")
        eligible = sorted({row["club"] for row in archive["qualifiers"]})
        standings = {row["club"]:row for row in archive["standings"]}
        fixtures = matches_for(directory/(f"t{season}.html--tab=results"),resolve)
        assigned,held = {},[]
        for source_id,label in TEAMS.items():
            team = resolve([label])
            if team not in eligible:
                continue
            tally = tuple(standings[team][field] for field in ("played","wins","draws","losses","goalsFor","goalsAgainst"))
            if helpers["final_record"](fixtures.values(),team) != tally:
                held.append({"team":team,"reason":"results and standings do not reconcile"})
                continue
            evidence = BDFUTBOL + f"/t/t{season}{source_id}.html"
            by_round = {}
            for external,full,rounds in coaches_in(directory/f"t{season}{source_id}.html"):
                ids = set().union(*(names[norm(name)] for name in (NAMES[external],full,*ALTERNATE.get(external,()))))
                if len(ids) > 1:
                    raise ValueError(f"Ambiguous BDFutbol manager {external} {full}: {ids}")
                id_ = next(iter(ids)) if ids else "m-bdfutbol-" + external
                person = master.setdefault(id_,{"nameOriginal":NAMES[external],"nameKo":None,"born":None,
                    "nationalities":[],"aliases":[],"playerId":None,"portrait":None,"sources":[],"identityStatus":"source_name"})
                identifiers = person.setdefault("identifiers",{})
                if identifiers.setdefault("bdfutbol",external) != external:
                    raise ValueError(f"Conflicting manager identifier: {id_}")
                source = BDFUTBOL + f"/l/l{external}.html"
                if source not in person["sources"]:
                    person["sources"].append(source)
                names[norm(NAMES[external])].add(id_)
                for day in rounds:
                    if day in by_round:
                        raise ValueError(f"Ambiguous coaching assignment {season} {team} {day}")
                    by_round[day] = id_
            actual_days = [match["day"] for match in fixtures.values() if team in match["teamIds"]]
            if sorted(actual_days) != sorted(by_round):
                held.append({"team":team,"reason":"actual and assigned matchday windows differ"})
                continue
            assigned[team] = (by_round,evidence)
        games = []
        expected = sum(bool(set(fixture["teamIds"]).intersection(eligible)) for fixture in fixtures.values())
        for external,fixture in sorted(fixtures.items(),key=lambda item:(item[1]["date"],item[0])):
            teams = fixture["teamIds"]
            if not set(teams).intersection(assigned):
                continue
            sides = [{"team":team,"managers":[assigned[team][0][fixture["day"]]],"managerSource":assigned[team][1]}
                     if team in assigned else {"team":team,"managers":[]} for team in teams]
            games.append({"id":f'{fixture["date"]}:{teams[0]}:{teams[1]}',"date":fixture["date"],"home":sides[0],"away":sides[1],
                          "score":fixture["score"],"sourceMatchId":external})
        report = {"fixtures":len(games),"coachingTeams":sorted(assigned),"held":held}
        history[key] = report
        if games:
            edition = {"competition":"laliga","season":season,"teamType":"club","eligibleTeams":eligible,
                       "matches":games,"expectedMatches":expected,"evaluations":[],"source":{"url":BDFUTBOL+f"/t/t{season}.html?tab=results",
                       "license":BDFUTBOL+"/c/informacio.html","credit":"BDFutbol historical results and team manager matchday ranges",
                       "changes":"Matchdays reconciled to the Archive standings; candidate clubs limited to sourced coverage."}}
            write_json(DATA/"managers"/(key+".json"),edition,compact=True)
    write_json(master_file,dict(sorted(master.items())))
    write_json(Path("audit/manager-laliga-1999-2012-2-1-0.json"),history)
    print(history)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bdfutbol_cache",type=Path)
    build(parser.parse_args().bdfutbol_cache)
