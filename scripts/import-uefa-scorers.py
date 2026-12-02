"""Cross-check missing UEFA scoring events against an attributed match export."""

import argparse
from collections import Counter, defaultdict
import csv
import gzip
import hashlib
import json
from pathlib import Path
import re
import runpy

clubs = runpy.run_path(str(Path(__file__).with_name("import-club-managers.py")))
scorers = runpy.run_path(str(Path(__file__).with_name("build-scorers.py")))
read_json, write_json = clubs["read_json"], clubs["write_json"]
OUTPUT = Path("data/scorers")
PLAYER_SOURCE = "https://github.com/dcaribou/transfermarkt-datasets"
LICENSE = "https://creativecommons.org/publicdomain/zero/1.0/"


def rows(directory, name):
    with gzip.open(directory / (name + ".csv.gz"), "rt", newline="") as source:
        yield from csv.DictReader(source)


def candidate_matches(directory):
    catalog = read_json(Path("data/clubs.json"))
    registry = read_json(Path("data/club-master.json"))
    source_clubs = {row["club_id"]: row["name"] for row in rows(directory,"clubs")}
    by_edition = defaultdict(list)
    for report in rows(directory,"games"):
        group = clubs["EUROPE"].get(report["competition_id"])
        if not group or not re.fullmatch(r"\d{4}",report["season"]):
            continue
        year = int(report["season"])
        by_edition[f"{group}-{year}-{(year+1)%100:02}"].append(report)
    index = read_json(OUTPUT / "index.json")
    candidates = {}
    for edition, reports in by_edition.items():
        if edition not in index or not index[edition]["unconfirmed"]:
            continue
        archive = scorers["season"](edition)
        known = read_json(OUTPUT / (edition + ".json")) if (OUTPUT / (edition + ".json")).exists() else {}
        resolve = clubs["team_mapping"](archive,catalog,registry,edition.split("-")[0])
        fixtures = clubs["reconciled_fixtures"](archive["matches"],edition)
        for report in reports:
            sides = [report["home_club_id"], report["away_club_id"]]
            teams = [resolve([report[f"{side}_club_name"],source_clubs.get(side_id,"")])
                     for side,side_id in zip(("home","away"),sides,strict=True)]
            score = [report["home_club_goals"],report["away_club_goals"]]
            if not all(teams) or teams[0] == teams[1] or not all(x.isdigit() for x in score):
                continue
            match = fixtures.get(clubs["date_score_key"](report["date"],*teams,[int(x) for x in score]))
            if match and scorers["key_for"](match) not in known and report["url"].startswith("https://"):
                candidates[report["game_id"]] = (edition,match,dict(zip(sides,teams,strict=True)),report["url"])
    return candidates


def import_goals(directory):
    candidates = candidate_matches(directory)
    players = {row["player_id"]:row["name"] for row in rows(directory,"players")}
    appearances = defaultdict(set)
    for row in rows(directory,"appearances"):
        if row["game_id"] in candidates:
            appearances[row["game_id"],row["player_id"]].add(row["player_club_id"])
    events, invalid, seen_events = defaultdict(list), set(), set()
    for event in rows(directory,"game_events"):
        reference = event["game_id"]
        if event["type"] != "Goals" or reference not in candidates:
            continue
        description = event["description"].casefold()
        if "penalty shootout" in description or "shoot-out" in description:
            continue
        minute = event["minute"]
        name = players.get(event["player_id"])
        by_side = candidates[reference][2]
        scorer_team = by_side.get(event["club_id"])
        if not name or not scorer_team or not re.fullmatch(r"(?:[1-9][0-9]?|1[01][0-9]|120)(?:\+[1-9][0-9]?)?",minute):
            invalid.add(reference)
            continue
        goal_type = description.split(",",2)[1].strip() if "," in description else description.strip()
        own_goal = bool(re.search(r"\bown[- ]goal\b",goal_type))
        scorer_clubs = appearances[reference,event["player_id"]]
        if (len(scorer_clubs) != 1 or not scorer_clubs <= by_side.keys() or
                (event["club_id"] in scorer_clubs) == own_goal or "missing" in description):
            invalid.add(reference)
            continue
        base_minute = int(minute.split("+",1)[0])
        if base_minute > 90 and not candidates[reference][1].get("extraTime"):
            invalid.add(reference)
            continue
        if event["game_event_id"] in seen_events:
            invalid.add(reference)
            continue
        seen_events.add(event["game_event_id"])
        events[reference].append({"name":name,"minute":minute,"team":scorer_team,
                                  "penalty":goal_type == "penalty","ownGoal":own_goal})
    updates = defaultdict(lambda:defaultdict(list))
    for reference,(edition,match,_,url) in candidates.items():
        goals = events[reference]
        if reference not in invalid and scorers["aligned"](goals,match):
            updates[edition][scorers["key_for"](match)].append({
                "source":url,"transcription":PLAYER_SOURCE,"license":LICENSE,
                "goals":sorted(goals,key=lambda goal:tuple(map(int,goal["minute"].split("+"))))
            })
    index = read_json(OUTPUT / "index.json")
    count = {}
    for edition, matches in updates.items():
        path = OUTPUT / (edition + ".json")
        known = read_json(path) if path.exists() else {}
        compatible = {key:record[0] for key,record in matches.items() if len(record) == 1}
        if not compatible:
            continue
        archive = scorers["season"](edition)
        fixtures = {scorers["key_for"](row):row for row in archive["matches"]}
        known.update(compatible)
        assert all(scorers["aligned"](row["goals"],fixtures[key]) for key,row in known.items())
        write_json(path,known,compact=True)
        index[edition] = {"covered":len(known),"unconfirmed":len(fixtures)-len(known)}
        count[edition] = len(compatible)
    write_json(OUTPUT / "index.json",index)
    print(json.dumps({"newFixtures":sum(count.values()),"editions":count,
        "inputHashes":{name:hashlib.sha256((directory / (name + ".csv.gz")).read_bytes()).hexdigest()
                       for name in ("games","game_events","players","clubs","appearances")}},indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    import_goals(parser.parse_args().source)
