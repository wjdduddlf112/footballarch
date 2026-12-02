"""Reconcile Premier League 1999–2012 coaches using tenure and match sources."""

import argparse
from collections import defaultdict
from datetime import datetime
import csv
import hashlib
from pathlib import Path
import re
import runpy
from urllib.parse import urljoin

from lxml import html

clubs = runpy.run_path(str(Path(__file__).with_name("import-club-managers.py")))
read_json, write_json, norm = (clubs[name] for name in ("read_json","write_json","norm"))
MANAGERS = "https://en.wikipedia.org/wiki/List_of_Premier_League_managers"
FIXTURES = "https://www.football-data.co.uk/englandm.php"
LICENSE = "https://creativecommons.org/licenses/by-sa/4.0/"
DATA = Path("data")
COMPETITION = "premierleague"
FIXTURE_NAMES = {"Sheffield Weds":"Sheffield Wednesday", "Sheffield United":"Sheffield United FC"}


def load_tenures(path):
    document = html.parse(str(path))
    rows = next((table.xpath("./tbody/tr") for table in document.xpath("//table")
                 if [column.text_content().strip() for column in table.xpath("./tbody/tr[1]/th")][:5]
                    == ["Name","Nat.","Club","From","Until"]),[])
    for row in rows:
        headings, values = row.xpath("./th"), row.xpath("./td")
        if len(headings) != 1 or len(values) != 7:
            continue
        links = headings[0].xpath(".//a[1]/@href")
        display = " ".join(headings[0].text_content().replace("‡","").split())
        team = " ".join(values[1].text_content().split())
        dates = [" ".join(value.text_content().split()) for value in values[2:4]]
        if not (display and team and links and re.fullmatch(r"\d+ [A-Za-z]+ \d{4}",dates[0])):
            continue
        start = datetime.strptime(dates[0],"%d %B %Y").date().isoformat()
        end = (datetime.strptime(dates[1],"%d %B %Y").date().isoformat()
               if re.fullmatch(r"\d+ [A-Za-z]+ \d{4}",dates[1]) else None)
        refs = values[-1].xpath(".//a[starts-with(@href,'#cite')]/@href")
        sources = []
        for ref in refs:
            urls = document.xpath('//*[@id=$ref]//a[starts-with(@href,"http")]/@href',ref=ref[1:])
            sources.extend(url for url in urls if "wikipedia.org" not in url)
        yield {"name": display,"team":team,"start":start,"end":end,
               "role":"caretaker" if "‡" in headings[0].text_content() else "permanent",
               "personSource":urljoin(MANAGERS,links[0]),"source":sources[0] if sources else MANAGERS}


def fixtures(path, resolve):
    output = {}
    with path.open(encoding="cp1252",newline="") as file:
        for row in csv.DictReader(file):
            if row.get("Div") != "E0":
                continue
            date = row["Date"]
            date = datetime.strptime(date,"%d/%m/%y" if len(date.rsplit("/",1)[1]) == 2 else "%d/%m/%Y").date().isoformat()
            teams = tuple(resolve([FIXTURE_NAMES.get(row[side],row[side])]) for side in ("HomeTeam","AwayTeam"))
            if not all(teams):
                raise ValueError(f"Unmatched fixture team: {path.name} {row['HomeTeam']} {row['AwayTeam']}")
            score = [int(row[field]) for field in ("FTHG","FTAG")]
            key = clubs["date_score_key"](date,*teams,score)
            if key in output:
                raise ValueError(f"Duplicate fixture: {path.name} {key}")
            output[key] = {"date":date,"teamIds":teams,"score":score}
    return output


def load_matches(directory, tenures_path):
    catalog = read_json(DATA / "clubs.json")
    registry = read_json(DATA / "club-master.json")
    master_path = DATA / "manager-master.json"
    master = read_json(master_path)
    tenures = list(load_tenures(tenures_path))
    assert len(tenures) > 400,len(tenures)
    known = defaultdict(set)
    for id_, person in master.items():
        if person.get("identityStatus") != "team_context_required":
            for name in [person["nameOriginal"],*person.get("aliases",[])]:
                known[norm(name)].add(id_)
    report = {}
    assignments = set()
    for year in range(1999,2012):
        season = f"{year}-{(year+1)%100:02}"
        key = f"{COMPETITION}-{season}"
        archive = read_json(DATA / (key + ".json"))
        resolve = clubs["team_mapping"](archive,catalog,registry,COMPETITION)
        table = {row["club"]:row for row in archive["standings"]}
        eligible = sorted(set(row["club"] for row in archive["qualifiers"]))
        matches = fixtures(directory / (season + ".csv"),resolve)
        for team in table:
            expected = tuple(table[team][field] for field in
                ("played","wins","draws","losses","goalsFor","goalsAgainst"))
            if clubs["final_record"](matches.values(),team) != expected:
                raise ValueError(f"Fixture standings mismatch: {season} {team}")
        terms = defaultdict(list)
        for tenure in tenures:
            club_id = resolve([tenure["team"]])
            if club_id in eligible:
                terms[club_id].append(tenure)
        fixtures_with_managers, pending = [], []
        for _, match in sorted(matches.items()):
            home,away = match["teamIds"]
            date = match["date"]
            if home not in eligible and away not in eligible:
                continue
            sides = []
            for team in (home,away):
                side = {"team":team,"managers":[]}
                sides.append(side)
                if team not in eligible:
                    continue
                active = [term for term in terms[team] if term["start"] <= date and (not term["end"] or date <= term["end"])]
                identities = {term["personSource"] for term in active}
                if len(active) != 1:
                    pending.append({"date":date,"team":team,"reportedManagers":sorted(identities)})
                    continue
                term = active[0]
                name_key = norm(term["name"])
                previous = known[name_key]
                if len(previous) > 1:
                    pending.append({"date":date,"team":team,"reportedManagers":sorted(identities),"archiveIds":sorted(previous)})
                    continue
                id_ = next(iter(previous)) if previous else "m-club-" + hashlib.sha256(name_key.encode()).hexdigest()[:16]
                if (date,id_) in assignments:
                    raise ValueError(f"Overlapping candidate assignment: {date} {id_}")
                assignments.add((date,id_))
                person = master.setdefault(id_,{"nameOriginal":term["name"],"nameKo":None,"born":None,
                    "nationalities":[],"aliases":[],"playerId":None,"portrait":None,
                    "sources":[],"identityStatus":"source_name","identityKey":name_key})
                for source in (term["personSource"],term["source"]):
                    if source not in person["sources"]:
                        person["sources"].append(source)
                stamp = {field:term[field] for field in ("start","end","role","source")}
                stamp["team"] = team
                if stamp not in person.setdefault("appointments",[]):
                    person["appointments"].append(stamp)
                known[name_key].add(id_)
                side["managers"].append(id_)
            if any(side["managers"] for side in sides):
                fixtures_with_managers.append({"id":f"{date}:{home}:{away}","date":date,
                   "home":sides[0],"away":sides[1],"score":match["score"],"sourceMatchId":f"{date}:{home}:{away}"})
        if fixtures_with_managers:
            path = DATA / "managers" / (key + ".json")
            assessments = read_json(path)["evaluations"] if path.exists() else []
            write_json(path,{"competition":COMPETITION,"season":season,"teamType":"club",
                "eligibleTeams":eligible,"matches":fixtures_with_managers,"evaluations":assessments,
                "source":{"url":MANAGERS,"fixtures":FIXTURES,"license":LICENSE,
                          "credit":"List of Premier League managers (Wikipedia contributors) and Football-Data match results",
                          "changes":"Tenures matched to independently reconciled fixture dates; ambiguous dates omitted."}},compact=True)
        report[key] = {"eligibleTeams":len(eligible),"fixtures":len(fixtures_with_managers),"heldTeamMatches":pending}
    write_json(master_path,dict(sorted(master.items())))
    write_json(Path("audit/manager-premier-league-1999-2012-2-1-0.json"),
               {"tenuresSha256":hashlib.sha256(tenures_path.read_bytes()).hexdigest(),"editions":report})
    print({key:(row["fixtures"],len(row["heldTeamMatches"])) for key,row in report.items()})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fixture_directory",type=Path)
    parser.add_argument("tenures",type=Path)
    opts = parser.parse_args()
    load_matches(opts.fixture_directory,opts.tenures)
